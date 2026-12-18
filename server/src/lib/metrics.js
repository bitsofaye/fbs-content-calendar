// Fetches a post's engagement from the links of the published post (Post.liveLinks):
//   YouTube (videos and Shorts): with GOOGLE_API_KEY (YouTube Data API v3 must be enabled for that key)
//   Facebook and Instagram:      with META_ACCESS_TOKEN, a token that can read FBS's Pages and their
//                                connected Instagram business accounts (a Business Manager system-user token
//                                with pages_read_engagement, read_insights, instagram_basic, instagram_manage_insights)
// TikTok and LinkedIn don't let outside apps read post numbers without their own app approval: those stay manual.
// The numbers are added up over all of a post's links. Runs on a button and every few hours by itself.
import { prisma } from './prisma.js';

const GRAPH = 'https://graph.facebook.com/v21.0';

export const youtubeConfigured = () => Boolean(process.env.GOOGLE_API_KEY);
export const metaConfigured = () => Boolean(process.env.META_ACCESS_TOKEN);
export const metricsStatus = () => ({ youtube: youtubeConfigured(), meta: metaConfigured() });

/** Which platform a link is on, and the id we need to look it up. */
export function classifyLink(raw) {
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return { platform: 'invalid' };
  }
  const host = u.hostname.replace(/^(www|m|mobile|web)\./, '');
  const path = u.pathname;
  if (host === 'youtu.be') return { platform: 'youtube', id: path.slice(1).split('/')[0] };
  if (host.endsWith('youtube.com')) {
    const id = u.searchParams.get('v') || path.match(/^\/(?:shorts|live|embed|v)\/([\w-]{6,})/)?.[1];
    return id ? { platform: 'youtube', id } : { platform: 'youtube' };
  }
  if (host === 'instagram.com') {
    const code = path.match(/^\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/)?.[1];
    return { platform: 'instagram', id: code };
  }
  if (host === 'facebook.com' || host === 'fb.com' || host === 'fb.watch') {
    const id =
      u.searchParams.get('story_fbid') ||
      u.searchParams.get('fbid') ||
      u.searchParams.get('v') ||
      path.match(/\/(?:posts|videos|reel|permalink)\/(pfbid\w+|\d+)/)?.[1] ||
      null;
    return { platform: 'facebook', id, pageRef: u.searchParams.get('id') || path.split('/')[1] || null };
  }
  if (host.endsWith('tiktok.com')) return { platform: 'tiktok' };
  if (host.endsWith('linkedin.com')) return { platform: 'linkedin' };
  return { platform: 'other' };
}

const normUrl = (s) => {
  try {
    const u = new URL(s);
    return `${u.hostname.replace(/^(www|m|web)\./, '')}${u.pathname.replace(/\/$/, '')}`.toLowerCase();
  } catch {
    return String(s).toLowerCase();
  }
};

async function getJson(url, what) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${what}: ${body.error?.message || r.status}`);
  return body;
}

// ---------- YouTube ----------
async function youtubeStats(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const q = new URLSearchParams({ part: 'statistics', id: ids.slice(i, i + 50).join(','), key: process.env.GOOGLE_API_KEY });
    const body = await getJson(`https://www.googleapis.com/youtube/v3/videos?${q}`, 'YouTube');
    for (const v of body.items || []) {
      const s = v.statistics || {};
      out.set(v.id, { reach: Number(s.viewCount || 0), reacts: Number(s.likeCount || 0), comments: Number(s.commentCount || 0), shares: 0 });
    }
  }
  return out;
}

// ---------- Meta (Facebook Pages + Instagram) ----------
// one lookup of the pages per run: [{ id, name, token, ig }]
async function metaPages(ctx) {
  if (ctx.pages) return ctx.pages;
  const token = process.env.META_ACCESS_TOKEN;
  try {
    const body = await getJson(`${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id}&limit=200&access_token=${token}`, 'Facebook');
    ctx.pages = (body.data || []).map((p) => ({ id: p.id, name: p.name, token: p.access_token, ig: p.instagram_business_account?.id || null }));
  } catch {
    // the token may be a single Page's own token
    const me = await getJson(`${GRAPH}/me?fields=id,name,instagram_business_account{id}&access_token=${token}`, 'Facebook');
    ctx.pages = [{ id: me.id, name: me.name, token, ig: me.instagram_business_account?.id || null }];
  }
  return ctx.pages;
}

const FB_FIELDS = 'id,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';

async function fbReach(postId, token) {
  try {
    const b = await getJson(`${GRAPH}/${postId}/insights?metric=post_impressions_unique&access_token=${token}`, 'Facebook');
    return Number(b.data?.[0]?.values?.[0]?.value || 0);
  } catch {
    return 0;
  }
}

const fbNumbers = async (p, token) => ({
  reacts: p.reactions?.summary?.total_count || 0,
  comments: p.comments?.summary?.total_count || 0,
  shares: p.shares?.count || 0,
  reach: await fbReach(p.id, token),
});

// "Share" links (facebook.com/share/p/…, fb.watch/…) only forward to the real post address
export async function resolveFacebookShare(link) {
  let url = link;
  for (let i = 0; i < 3; i++) {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m|web)\./, '');
    if (!(host === 'fb.watch' || (host === 'facebook.com' && u.pathname.startsWith('/share/')))) break;
    const r = await fetch(url, { method: 'GET', redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
    const next = r.headers.get('location');
    if (!next) break;
    url = new URL(next, url).toString();
  }
  return url;
}

async function facebookStats(link, info, ctx, postDate) {
  if (!info.id) {
    link = await resolveFacebookShare(link).catch(() => link);
    info = classifyLink(link);
  }
  const pages = await metaPages(ctx);
  // 1) numeric post ids: ask each page for "<page>_<post>" directly
  if (info.id && /^\d+$/.test(info.id)) {
    for (const page of pages) {
      try {
        const p = await getJson(`${GRAPH}/${page.id}_${info.id}?fields=${FB_FIELDS}&access_token=${page.token}`, 'Facebook');
        return fbNumbers(p, page.token);
      } catch {
        /* not this page */
      }
    }
  }
  // 2) otherwise find the post by its link among each page's posts around the post date
  const want = normUrl(link);
  const since = postDate ? Math.floor(new Date(postDate).getTime() / 1000) - 3 * 86400 : Math.floor(Date.now() / 1000) - 120 * 86400;
  const until = postDate ? since + 10 * 86400 : Math.floor(Date.now() / 1000);
  ctx.fbPosts ??= new Map();
  for (const page of pages) {
    const key = `${page.id}:${since}`;
    if (!ctx.fbPosts.has(key)) {
      try {
        const b = await getJson(`${GRAPH}/${page.id}/posts?fields=${FB_FIELDS}&since=${since}&until=${until}&limit=100&access_token=${page.token}`, 'Facebook');
        ctx.fbPosts.set(key, b.data || []);
      } catch {
        ctx.fbPosts.set(key, []);
      }
    }
    const hit = ctx.fbPosts.get(key).find((p) => p.permalink_url && (normUrl(p.permalink_url) === want || (info.id && p.permalink_url.includes(info.id))));
    if (hit) return fbNumbers(hit, page.token);
  }
  throw new Error('the post was not found on the Facebook pages the Meta token can see');
}

async function instagramStats(info, ctx) {
  if (!info.id) throw new Error('that Instagram link has no post code');
  const pages = (await metaPages(ctx)).filter((p) => p.ig);
  if (!pages.length) throw new Error('no Instagram business account is connected to the Meta token');
  ctx.igMedia ??= new Map();
  for (const page of pages) {
    if (!ctx.igMedia.has(page.ig)) {
      const list = [];
      let url = `${GRAPH}/${page.ig}/media?fields=id,permalink,like_count,comments_count&limit=100&access_token=${page.token}`;
      for (let i = 0; url && i < 5; i++) {
        const b = await getJson(url, 'Instagram');
        list.push(...(b.data || []));
        url = b.paging?.next || null;
      }
      ctx.igMedia.set(page.ig, list);
    }
    const m = ctx.igMedia.get(page.ig).find((x) => x.permalink?.includes(`/${info.id}/`) || x.permalink?.endsWith(`/${info.id}`));
    if (!m) continue;
    let reach = 0;
    let shares = 0;
    let saved = 0;
    try {
      const b = await getJson(`${GRAPH}/${m.id}/insights?metric=reach,shares,saved&access_token=${page.token}`, 'Instagram');
      for (const x of b.data || []) {
        const v = Number(x.values?.[0]?.value ?? x.total_value?.value ?? 0);
        if (x.name === 'reach') reach = v;
        if (x.name === 'shares') shares = v;
        if (x.name === 'saved') saved = v;
      }
    } catch {
      /* insights need extra permission; likes and comments still count */
    }
    return { reacts: m.like_count || 0, comments: m.comments_count || 0, shares, reach, saved };
  }
  throw new Error('the post was not found on the Instagram accounts the Meta token can see');
}

const LABEL = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', linkedin: 'LinkedIn' };

/** Numbers for one post, added up over its links. Returns { numbers | null, complete, notes } */
export async function fetchPostNumbers(post, ctx = {}) {
  const notes = [];
  const parts = [];
  const links = (post.liveLinks || []).filter(Boolean);
  const yt = [];
  for (const link of links) {
    const info = classifyLink(link);
    try {
      if (info.platform === 'youtube') {
        if (!youtubeConfigured()) throw new Error('YouTube needs the server’s Google key');
        if (!info.id) throw new Error('no video id in the link');
        yt.push({ link, id: info.id });
      } else if (info.platform === 'facebook' || info.platform === 'instagram') {
        if (!metaConfigured()) throw new Error(`${LABEL[info.platform]} needs a Meta access token on the server`);
        parts.push(info.platform === 'facebook' ? await facebookStats(link, info, ctx, post.date) : await instagramStats(info, ctx));
      } else if (info.platform === 'tiktok' || info.platform === 'linkedin') {
        throw new Error(`${LABEL[info.platform]} doesn’t share post numbers with other apps: fill these in by hand`);
      } else {
        throw new Error('this site isn’t supported');
      }
    } catch (e) {
      notes.push(`${link}: ${e.message}`);
    }
  }
  if (yt.length) {
    try {
      const stats = await youtubeStats(yt.map((y) => y.id));
      for (const y of yt) {
        if (stats.has(y.id)) parts.push(stats.get(y.id));
        else notes.push(`${y.link}: the video was not found (is it public?)`);
      }
    } catch (e) {
      for (const y of yt) notes.push(`${y.link}: ${e.message}`);
    }
  }
  if (!parts.length) return { numbers: null, complete: false, notes };
  const sum = (k) => parts.reduce((n, p) => n + (p[k] || 0), 0);
  const numbers = { reacts: sum('reacts'), comments: sum('comments'), shares: sum('shares'), reach: sum('reach') };
  numbers.engagement = numbers.reacts + numbers.comments + numbers.shares + sum('saved');
  return { numbers, complete: parts.length === links.length, notes };
}

const hasNumbers = (p) => [p.reacts, p.comments, p.shares, p.reach, p.engagement].some((v) => v !== null && v !== undefined);

/**
 * Fetches and saves the numbers for these posts. When some links can't be read (e.g. TikTok), numbers already
 * typed in by hand are kept, so the partial total never replaces a fuller hand-made one.
 */
export async function syncPosts(posts) {
  const ctx = {};
  let updated = 0;
  const notes = [];
  for (const post of posts) {
    if (!post.liveLinks?.length) continue;
    const r = await fetchPostNumbers(post, ctx);
    notes.push(...r.notes.map((n) => `${post.title}: ${n}`));
    if (r.numbers && (r.complete || !hasNumbers(post))) {
      await prisma.post.update({ where: { id: post.id }, data: { ...r.numbers, metricsSyncedAt: new Date() } });
      updated++;
    } else if (r.numbers) {
      notes.push(`${post.title}: some links couldn’t be read, so the numbers typed in by hand were kept`);
    }
  }
  return { checked: posts.filter((p) => p.liveLinks?.length).length, updated, notes };
}

const syncSelect = { id: true, title: true, date: true, liveLinks: true, reacts: true, comments: true, shares: true, reach: true, engagement: true };

/** Every few hours: posts with live links from the last 60 days. Never throws. */
export function scheduleMetricsSync(everyHours = 6) {
  const run = async () => {
    if (!youtubeConfigured() && !metaConfigured()) return;
    try {
      const since = new Date(Date.now() - 60 * 86400000);
      const posts = await prisma.post.findMany({ where: { archivedAt: null, liveLinks: { isEmpty: false }, date: { gte: since } }, select: syncSelect, take: 500 });
      if (!posts.length) return;
      const r = await syncPosts(posts);
      console.log(`[metrics] checked ${r.checked} posts, updated ${r.updated}`);
    } catch (e) {
      console.error('[metrics]', e.message);
    }
  };
  setTimeout(run, 60 * 1000).unref?.();
  setInterval(run, everyHours * 3600 * 1000).unref?.();
}

export { syncSelect };
