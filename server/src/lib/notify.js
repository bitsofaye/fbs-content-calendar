// Copies of the bell notifications (approved / needs edits / rejected, assigned, @mentioned)
// and of "a post is waiting for your approval", sent outside the app: email, Discord, SMS, Viber.
// Each person picks their channels on the Account page (User.emailNotify, discordWebhook, smsNotify, viberNotify).
// Sending never blocks or breaks the request that caused it: failures are only logged.
import { prisma } from './prisma.js';
import { config } from '../config.js';
import { mailConfigured, sendMail } from './mailer.js';
import { sendDiscord, sendSms, sendViber, smsConfigured, viberConfigured } from './channels.js';

export const NOTICE_EMAIL_ACTIONS = ['ASSIGNED', 'NOTIFY', 'MENTIONED'];

/** The website address used in email links (APP_URL, or the live site from CLIENT_ORIGIN). */
export const appUrl = () => (process.env.APP_URL || config.clientOrigins.find((o) => !o.includes('localhost')) || config.clientOrigins[0] || '').replace(/\/$/, '');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STATUS_TEXT = { APPROVED: 'was approved', TO_EDIT: 'needs edits', REJECTED: 'was rejected' };

function postLink(post, tab) {
  const month = post.date ? `&month=${post.date.toISOString().slice(0, 7)}` : '';
  return `${appUrl()}/c/${post.client.slug}?post=${post.id}${month}${tab ? `&ptab=${tab}` : ''}`;
}

const fmtDate = (d) => (d ? d.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : 'No date yet');

/** One email in the FBS look: a heading line, the post card, an optional quote, and a button. */
export function renderEmail({ heading, post, quote, button, footer }) {
  const color = /^#[0-9a-f]{6}$/i.test(post?.client?.brandColor || '') ? post.client.brandColor : '#921259';
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f6f1f4;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#24161e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f1f4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #ece4e8">
<tr><td style="height:6px;background:${color}"></td></tr>
<tr><td style="padding:22px 24px 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6e6169">FBS Content Calendar${post ? ` · ${esc(post.client.name)}` : ''}</td></tr>
<tr><td style="padding:0 24px 14px;font-size:18px;line-height:1.4;font-weight:600;color:#24161e">${esc(heading)}</td></tr>
${post ? `<tr><td style="padding:0 24px 14px"><table role="presentation" width="100%" style="border:1px solid #ece4e8;border-radius:10px"><tr><td style="padding:12px 14px">
<div style="font-size:15px;font-weight:600;color:#24161e">${esc(post.title)}</div>
<div style="font-size:13px;color:#6e6169;margin-top:3px">${esc(fmtDate(post.date))}</div></td></tr></table></td></tr>` : ''}
${quote ? `<tr><td style="padding:0 24px 14px"><div style="border-left:3px solid ${color};padding:6px 12px;font-size:14px;line-height:1.5;color:#43353d;white-space:pre-wrap">${esc(quote)}</div></td></tr>` : ''}
${button ? `<tr><td style="padding:4px 24px 22px"><a href="${esc(button.url)}" style="display:inline-block;background:#630b3c;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:9px">${esc(button.label)}</a></td></tr>` : ''}
<tr><td style="padding:14px 24px 20px;border-top:1px solid #f3edf0;font-size:12px;line-height:1.5;color:#6e6169">${esc(footer || 'You get these emails because email notifications are on for your account. You can turn them off on your Account page in the content calendar.')}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [heading, post ? `${post.title} (${fmtDate(post.date)})` : '', quote ? `"${quote}"` : '', button ? `${button.label}: ${button.url}` : ''].filter(Boolean).join('\n\n');
  return { html, text };
}

/** Subject and body for one bell notice. */
export function noticeEmail(log, post, actorName) {
  const by = actorName || 'Someone';
  const m = log.meta || {};
  if (log.action === 'MENTIONED') {
    return { subject: `${by} mentioned you: ${post.title}`, heading: `${by} mentioned you in a comment`, quote: m.excerpt, button: { label: 'Open the discussion', url: postLink(post, 'discussion') } };
  }
  if (log.action === 'NOTIFY') {
    const what = STATUS_TEXT[m.status] || 'was updated';
    return {
      subject: `${post.title} ${what}`,
      heading: `“${post.title}” ${what}${actorName ? ` by ${actorName}` : ''}`,
      button: { label: m.status === 'APPROVED' ? 'Open the post' : 'See what to change', url: postLink(post, m.status === 'APPROVED' ? null : 'discussion') },
    };
  }
  // ASSIGNED
  const approver = m.as === 'approver';
  if (approver && post.status === 'FOR_APPROVAL') {
    return { subject: `Waiting for your approval: ${post.title}`, heading: `${by} sent a post for your approval`, button: { label: 'Review the post', url: postLink(post) } };
  }
  return {
    subject: approver ? `You are the approver of: ${post.title}` : `Assigned to you: ${post.title}`,
    heading: approver ? `${by} made you the approver of a post` : `${by} assigned a post to you`,
    button: { label: 'Open the post', url: postLink(post) },
  };
}

const postSelect = { id: true, title: true, date: true, status: true, client: { select: { name: true, slug: true, brandColor: true } } };
const userSelect = { id: true, email: true, name: true, emailNotify: true, discordWebhook: true, phone: true, smsNotify: true, viberId: true, viberNotify: true };

/** The channels one person gets notices on (only the ones the server can actually send). */
export function channelsOf(user) {
  const out = [];
  if (user.emailNotify && mailConfigured()) out.push('email');
  if (user.discordWebhook) out.push('discord');
  if (user.smsNotify && user.phone && smsConfigured()) out.push('sms');
  if (user.viberNotify && user.viberId && viberConfigured()) out.push('viber');
  return out;
}
// people who might get something outside the app
const anyChannel = { active: true, OR: [{ emailNotify: true }, { discordWebhook: { not: null } }, { smsNotify: true }, { viberNotify: true }] };

/** Short text for SMS and chat apps. */
export function shortText(mail, post) {
  const head = post ? `[${post.client.name}] ` : '';
  return `${head}${mail.subject}${mail.quote ? `: "${mail.quote.slice(0, 120)}"` : ''}${mail.button ? `\n${mail.button.url}` : ''}`;
}

/** Sends one notice on each of the person's channels. One failing channel doesn't stop the others. */
export async function deliver(user, mail, post) {
  const jobs = channelsOf(user).map(async (ch) => {
    if (ch === 'email') {
      const { html, text } = renderEmail({ heading: mail.heading, post, quote: mail.quote, button: mail.button });
      return sendMail({ to: { email: user.email, name: user.name }, subject: mail.subject, html, text });
    }
    if (ch === 'discord') {
      const color = /^#[0-9a-f]{6}$/i.test(post?.client?.brandColor || '') ? post.client.brandColor : '#921259';
      const text = [post ? `**${post.title}** · ${fmtDate(post.date)} · ${post.client.name}` : '', mail.quote ? `> ${mail.quote}` : '', mail.button ? `[${mail.button.label}](${mail.button.url})` : '']
        .filter(Boolean)
        .join('\n');
      return sendDiscord(user.discordWebhook, { title: mail.heading, text, url: mail.button?.url, color });
    }
    if (ch === 'sms') return sendSms(user.phone, shortText(mail, post));
    return sendViber(user.viberId, shortText(mail, post));
  });
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === 'rejected') console.error('[notify]', r.reason?.message);
  return results.filter((r) => r.status === 'fulfilled').length;
}

/** Emails the people named in bell-notice activity rows ({ postId, userId (actor), action, meta: { userId } }). */
export async function emailNotices(logs) {
  const list = (logs || []).filter((l) => NOTICE_EMAIL_ACTIONS.includes(l.action) && l.meta?.userId && l.meta.userId !== l.userId);
  if (!list.length) return 0;
  const [users, posts, actors] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: [...new Set(list.map((l) => l.meta.userId))] }, ...anyChannel }, select: userSelect }),
    prisma.post.findMany({ where: { id: { in: [...new Set(list.map((l) => l.postId))] } }, select: postSelect }),
    prisma.user.findMany({ where: { id: { in: [...new Set(list.map((l) => l.userId).filter(Boolean))] } }, select: { id: true, name: true } }),
  ]);
  const byId = (arr) => new Map(arr.map((x) => [x.id, x]));
  const [u, p, a] = [byId(users), byId(posts), byId(actors)];
  let sent = 0;
  for (const l of list) {
    const user = u.get(l.meta.userId);
    const post = p.get(l.postId);
    if (!user || !post) continue;
    await deliver(user, noticeEmail(l, post, a.get(l.userId)?.name), post);
    sent++;
  }
  return sent;
}

/**
 * "Waiting for your approval": the approver when one is set, otherwise the client's own logins
 * (so a client hears about every post sent to them even when FBS picked no one).
 */
export async function emailApprovalRequest(postId, approverId, actorId) {
  const post = await prisma.post.findUnique({ where: { id: postId }, select: { ...postSelect, clientId: true } });
  if (!post) return 0;
  const people = await prisma.user.findMany({
    where: { ...anyChannel, ...(approverId ? { id: approverId } : { role: 'CLIENT', clientId: post.clientId }) },
    select: userSelect,
  });
  const actor = actorId ? await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } }) : null;
  for (const user of people) {
    if (user.id === actorId) continue;
    await deliver(user, noticeEmail({ action: 'ASSIGNED', meta: { as: 'approver' } }, post, actor?.name), post);
  }
  return people.length;
}

/** Runs an email job after the response, logging (never throwing) failures. */
export function later(job) {
  Promise.resolve()
    .then(job)
    .catch((e) => console.error('[notify]', e.message));
}
