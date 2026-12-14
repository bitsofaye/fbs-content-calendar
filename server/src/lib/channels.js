// Notifications outside the app, besides email (mailer.js):
//   Discord: each person pastes a webhook link of their own Discord channel (no server setup needed)
//   SMS:     Semaphore (semaphore.co, Philippine SMS). Server needs SEMAPHORE_API_KEY (and optionally SEMAPHORE_SENDER,
//            an approved sender name). Each person adds their mobile number.
//   Viber:   a Viber bot. Server needs VIBER_BOT_TOKEN and VIBER_BOT_URI (the bot's URI, from the Viber admin panel);
//            each person connects once by opening the bot from their Account page.
import crypto from 'node:crypto';

export const DISCORD_WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export const smsConfigured = () => Boolean(process.env.SEMAPHORE_API_KEY);
export const viberConfigured = () => Boolean(process.env.VIBER_BOT_TOKEN && process.env.VIBER_BOT_URI);

/** Philippine mobile numbers in any common form → 639XXXXXXXXX, or null. */
export function normalizePhone(raw) {
  const digits = String(raw || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (/^09\d{9}$/.test(digits)) return `63${digits.slice(1)}`;
  if (/^9\d{9}$/.test(digits)) return `63${digits}`;
  if (/^639\d{9}$/.test(digits)) return digits;
  return null;
}

const failed = async (name, r) => {
  const body = await r.text().catch(() => '');
  throw new Error(`${name} refused the message (${r.status}): ${body.slice(0, 200)}`);
};

/** Discord: a short embed with a link button-like title. */
export async function sendDiscord(webhook, { title, text, url, color = '#921259' }) {
  if (!DISCORD_WEBHOOK.test(webhook || '')) throw new Error('That is not a Discord webhook link');
  const r = await fetch(webhook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      username: 'FBS Content Calendar',
      embeds: [{ title: title.slice(0, 250), description: (text || '').slice(0, 1800), url: url || undefined, color: parseInt(color.replace('#', ''), 16) || 0x921259 }],
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) await failed('Discord', r);
  return true;
}

/** SMS through Semaphore. Kept short: one SMS is 160 characters. */
export async function sendSms(phone, message) {
  if (!smsConfigured()) return false;
  const number = normalizePhone(phone);
  if (!number) throw new Error('Invalid mobile number');
  const body = new URLSearchParams({ apikey: process.env.SEMAPHORE_API_KEY, number, message: message.slice(0, 300) });
  if (process.env.SEMAPHORE_SENDER) body.set('sendername', process.env.SEMAPHORE_SENDER);
  const r = await fetch('https://api.semaphore.co/api/v4/messages', { method: 'POST', body, signal: AbortSignal.timeout(15000) });
  if (!r.ok) await failed('Semaphore', r);
  return true;
}

/** Viber bot message to a connected person. */
export async function sendViber(viberId, text) {
  if (!viberConfigured() || !viberId) return false;
  const r = await fetch('https://chatapi.viber.com/pa/send_message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Viber-Auth-Token': process.env.VIBER_BOT_TOKEN },
    body: JSON.stringify({ receiver: viberId, type: 'text', sender: { name: 'FBS Calendar' }, text: text.slice(0, 7000) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) await failed('Viber', r);
  const out = await r.json().catch(() => ({}));
  if (out.status && out.status !== 0) throw new Error(`Viber refused the message: ${out.status_message || out.status}`);
  return true;
}

// ---- connecting a Viber account: the bot link carries a signed code that names the person ----

const sign = (userId) => crypto.createHmac('sha256', `viber-link:${process.env.JWT_SECRET || ''}`).update(userId).digest('base64url').slice(0, 16);

export const viberConnectCode = (userId) => `${userId}.${sign(userId)}`;

/** The user id inside a code from the bot link, or null when it was changed. */
export function userFromViberCode(code) {
  const [userId, mac] = String(code || '').split('.');
  if (!userId || !mac) return null;
  const want = sign(userId);
  return mac.length === want.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want)) ? userId : null;
}

export const viberConnectLink = (userId) =>
  viberConfigured() ? `viber://pa?chatURI=${encodeURIComponent(process.env.VIBER_BOT_URI)}&context=${encodeURIComponent(viberConnectCode(userId))}` : null;

/** Viber signs each webhook call with the bot token. */
export function viberSignatureOk(rawBody, signature) {
  if (!process.env.VIBER_BOT_TOKEN || !signature || !rawBody) return false;
  const want = crypto.createHmac('sha256', process.env.VIBER_BOT_TOKEN).update(rawBody).digest('hex');
  return want.length === signature.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(signature));
}
