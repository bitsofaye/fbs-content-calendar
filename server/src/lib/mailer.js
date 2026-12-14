// Sends email through an email service's web API (no SMTP, which many hosts block).
// Set ONE of these on the server (Render → Environment):
//   BREVO_API_KEY   (brevo.com, free 300 emails/day; verify the sender address in Brevo first)
//   RESEND_API_KEY  (resend.com, free 3,000 emails/month; verify your domain in Resend first)
// plus MAIL_FROM, the sender, e.g. "FBS Content Calendar <marketing@yourdomain.com>".
// Without them, emails are skipped and the bell keeps working as before.

const parseFrom = (from) => {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from || '');
  return m ? { name: m[1] || 'FBS Content Calendar', email: m[2] } : { name: 'FBS Content Calendar', email: (from || '').trim() };
};

export function mailProvider() {
  if (!process.env.MAIL_FROM) return null;
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.RESEND_API_KEY) return 'resend';
  return null;
}

export const mailConfigured = () => Boolean(mailProvider());

/** Sends one email. Resolves true when sent, false when email is not set up; throws when the service refuses it. */
export async function sendMail({ to, subject, html, text }) {
  const provider = mailProvider();
  if (!provider) return false;
  const from = parseFrom(process.env.MAIL_FROM);
  let r;
  if (provider === 'brevo') {
    r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: from, to: [{ email: to.email, name: to.name }], subject, htmlContent: html, textContent: text }),
      signal: AbortSignal.timeout(15000),
    });
  } else {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `${from.name} <${from.email}>`, to: [to.name ? `${to.name} <${to.email}>` : to.email], subject, html, text }),
      signal: AbortSignal.timeout(15000),
    });
  }
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    throw new Error(`${provider} refused the email (${r.status}): ${body.slice(0, 300)}`);
  }
  return true;
}
