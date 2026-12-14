// One-time setup for Viber notifications: tells Viber where to send bot events.
//   VIBER_BOT_TOKEN=... API_URL=https://your-api.onrender.com node scripts/viber-webhook.js
const token = process.env.VIBER_BOT_TOKEN;
const api = (process.env.API_URL || '').replace(/\/$/, '');
if (!token || !api) {
  console.error('Set VIBER_BOT_TOKEN and API_URL (the server address, e.g. https://your-api.onrender.com).');
  process.exit(1);
}
const r = await fetch('https://chatapi.viber.com/pa/set_webhook', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'X-Viber-Auth-Token': token },
  body: JSON.stringify({ url: `${api}/api/viber/webhook`, event_types: ['conversation_started', 'message'], send_name: true }),
});
const out = await r.json().catch(() => ({}));
console.log(out.status === 0 ? `Viber webhook set to ${api}/api/viber/webhook` : `Viber said: ${out.status_message || r.status}`);
