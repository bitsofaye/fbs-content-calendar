// Writes parsed workbook posts into the database for one client.
// Idempotent: rows are keyed by (clientId, importSource), so re-running skips rows already imported.

const PALETTE = ['#e11d48', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16', '#0ea5e9', '#a855f7'];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const HONORIFICS = /^(sir|ms|mr|mrs|maam|ma'am|madam|miss|dr|engr|atty)\.?\s+/i;

export function approverToken(name) {
  return String(name || '').trim().replace(HONORIFICS, '').split(/\s+/)[0]?.toLowerCase() || '';
}

export function matchApprover(name, users) {
  const token = approverToken(name);
  if (!token) return null;
  const hits = users.filter((u) =>
    u.name
      .toLowerCase()
      .split(/\s+/)
      .some((part) => part === token),
  );
  return hits.length === 1 ? hits[0] : hits.find((u) => u.role === 'ADMIN') || hits[0] || null;
}

// The monthly theme of each month in the file: 'YYYY-MM' -> the title used most in that month
export function monthThemes(posts) {
  const counts = new Map();
  for (const p of posts) {
    const t = String(p.themeTitle || '').trim();
    if (!p.date || !t) continue;
    const key = p.date.slice(0, 7);
    const m = counts.get(key) || new Map();
    m.set(t, (m.get(t) || 0) + 1);
    counts.set(key, m);
  }
  return new Map([...counts].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
}

export async function commitImport(prisma, { clientId, posts, userId = null }) {
  // 1. pillars: reuse by name, create the missing ones
  const existing = await prisma.pillar.findMany({ where: { clientId } });
  const pillarByKey = new Map(existing.map((p) => [norm(p.name), p]));
  const createdPillars = [];
  let colorIdx = existing.length;
  for (const name of new Set(posts.map((p) => p.pillarName).filter(Boolean))) {
    if (pillarByKey.has(norm(name))) continue;
    const pillar = await prisma.pillar.create({
      data: { clientId, name, color: PALETTE[colorIdx++ % PALETTE.length], sortOrder: 100 + colorIdx },
    });
    pillarByKey.set(norm(name), pillar);
    createdPillars.push(name);
  }

  // 2. monthly themes: add the months that have none yet (a theme typed in Pillars & themes is never replaced)
  const themesCreated = [];
  const wanted = monthThemes(posts);
  if (wanted.size) {
    const years = [...new Set([...wanted.keys()].map((k) => Number(k.slice(0, 4))))];
    const have = await prisma.monthlyTheme.findMany({ where: { clientId, year: { in: years } } });
    for (const [key, title] of wanted) {
      const year = Number(key.slice(0, 4));
      const month = Number(key.slice(5, 7));
      const found = have.find((t) => t.year === year && t.month === month);
      if (found?.title?.trim()) continue;
      if (found) await prisma.monthlyTheme.update({ where: { id: found.id }, data: { title } });
      else await prisma.monthlyTheme.create({ data: { clientId, year, month, title } });
      themesCreated.push({ year, month, title });
    }
  }

  // 3. approvers: match "Sir Carlo" → a user whose name contains "Carlo"
  const users = await prisma.user.findMany({
    where: { active: true, OR: [{ role: 'ADMIN' }, { clientId }] },
    select: { id: true, name: true, role: true },
  });
  const matched = {};
  const unmatched = new Set();

  const admins = users.filter((u) => u.role === 'ADMIN');
  const data = posts.map((p) => {
    let approverId = null;
    if (p.approverName) {
      const u = matchApprover(p.approverName, users);
      if (u) {
        approverId = u.id;
        matched[p.approverName] = u.name;
      } else unmatched.add(p.approverName);
    }
    return {
      clientId,
      kind: p.kind,
      date: p.date ? new Date(`${p.date}T00:00:00.000Z`) : null,
      time: p.time || null,
      title: p.title,
      status: p.status,
      boost: p.boost || 'ORGANIC',
      pillarId: p.pillarName ? pillarByKey.get(norm(p.pillarName))?.id ?? null : null,
      placements: p.placements || [],
      format: p.format ?? null,
      storyboard: p.storyboard ?? null,
      graphicsIdea: p.graphicsIdea ?? null,
      titleDraft: p.titleDraft ?? null,
      caption: p.caption ?? null,
      hashtags: p.hashtags ?? null,
      pubmatLinks: p.pubmatLinks || [],
      referenceLink: p.referenceLink ?? null,
      remarks: p.remarks ?? null,
      contentCode: p.contentCode ?? null,
      occasion: p.occasion ?? null,
      featuredSolution: p.featuredSolution ?? null,
      cta: p.cta ?? null,
      objective: p.objective ?? null,
      draftDue: p.draftDue ? new Date(`${p.draftDue}T00:00:00.000Z`) : null,
      liveLinks: p.liveLinks || [],
      // "Assigned To": an FBS team member whose name matches (left empty when nobody matches)
      assigneeId: p.assigneeName ? matchApprover(p.assigneeName, admins)?.id ?? null : null,
      approverId,
      approverName: approverId ? null : p.approverName ?? null,
      reacts: p.reacts ?? null,
      comments: p.comments ?? null,
      shares: p.shares ?? null,
      reach: p.reach ?? null,
      engagement: p.engagement ?? null,
      linkClicks: p.linkClicks ?? null,
      feedback: p.feedback ?? null,
      adDetails: p.adDetails ?? undefined,
      importSource: p.importSource,
      createdById: userId,
    };
  });

  const result = await prisma.post.createMany({ data, skipDuplicates: true });

  return {
    received: posts.length,
    created: result.count,
    alreadyImported: posts.length - result.count,
    pillarsCreated: createdPillars,
    themesCreated,
    approversMatched: matched,
    approversUnmatched: [...unmatched],
  };
}
