import { afterEach, describe, expect, it, vi } from 'vitest';

// set before the modules load (config.js reads them at import time)
process.env.JWT_SECRET ||= 'test';
process.env.APP_URL = 'https://calendar.example.com/';

const post = { id: 'p1', title: 'Payday promo <b>', date: new Date('2026-12-05T00:00:00Z'), status: 'FOR_APPROVAL', client: { name: 'Demo Co', slug: 'demo-co', brandColor: '#4c76d6' } };

describe('noticeEmail', async () => {
  const { noticeEmail } = await import('../src/lib/notify.js');

  it('asks the approver to review a post waiting for approval', () => {
    const m = noticeEmail({ action: 'ASSIGNED', meta: { as: 'approver' } }, post, 'Ayeca');
    expect(m.subject).toBe('Waiting for your approval: Payday promo <b>');
    expect(m.heading).toBe('Ayeca sent a post for your approval');
    expect(m.button.url).toBe('https://calendar.example.com/c/demo-co?post=p1&month=2026-12');
  });

  it('says who approved, and who asked for edits with a link to the discussion', () => {
    const ok = noticeEmail({ action: 'NOTIFY', meta: { status: 'APPROVED' } }, post, 'Carlo');
    expect(ok.heading).toBe('“Payday promo <b>” was approved by Carlo');
    const edit = noticeEmail({ action: 'NOTIFY', meta: { status: 'TO_EDIT' } }, post, null);
    expect(edit.heading).toBe('“Payday promo <b>” needs edits');
    expect(edit.button.url).toContain('&ptab=discussion');
  });

  it('quotes the comment of a mention', () => {
    const m = noticeEmail({ action: 'MENTIONED', meta: { excerpt: 'Please check the logo' } }, post, 'Mae');
    expect(m.subject).toBe('Mae mentioned you: Payday promo <b>');
    expect(m.quote).toBe('Please check the logo');
  });

  it('tells an assignee the post is theirs', () => {
    const m = noticeEmail({ action: 'ASSIGNED', meta: { as: 'assignee' } }, { ...post, status: 'IN_PROGRESS' }, 'Mae');
    expect(m.subject).toBe('Assigned to you: Payday promo <b>');
  });
});

describe('renderEmail', async () => {
  const { renderEmail } = await import('../src/lib/notify.js');
  it('escapes text and uses the client colour', () => {
    const { html, text } = renderEmail({ heading: 'Hi <x>', post, quote: 'a & b', button: { label: 'Open', url: 'https://x.test/?a=1&b=2' } });
    expect(html).not.toContain('<b>');
    expect(html).toContain('Payday promo &lt;b&gt;');
    expect(html).toContain('a &amp; b');
    expect(html).toContain('#4c76d6');
    expect(text).toContain('Open: https://x.test/?a=1&b=2');
  });
});

describe('sendMail', async () => {
  const { sendMail, mailConfigured } = await import('../src/lib/mailer.js');
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });

  it('does nothing when no email service is set up', async () => {
    delete process.env.BREVO_API_KEY;
    delete process.env.RESEND_API_KEY;
    expect(mailConfigured()).toBe(false);
    expect(await sendMail({ to: { email: 'a@b.c' }, subject: 's', html: 'h', text: 't' })).toBe(false);
  });

  it('sends through Brevo with the sender from MAIL_FROM', async () => {
    process.env.BREVO_API_KEY = 'k';
    process.env.MAIL_FROM = 'FBS Content Calendar <hello@fbs.test>';
    const fetch = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    expect(await sendMail({ to: { email: 'a@b.c', name: 'A' }, subject: 's', html: 'h', text: 't' })).toBe(true);
    const [url, req] = fetch.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(req.headers['api-key']).toBe('k');
    expect(JSON.parse(req.body)).toMatchObject({ sender: { name: 'FBS Content Calendar', email: 'hello@fbs.test' }, to: [{ email: 'a@b.c', name: 'A' }], subject: 's' });
  });

  it('sends through Resend, and reports a refusal', async () => {
    process.env.RESEND_API_KEY = 'r';
    process.env.MAIL_FROM = 'hello@fbs.test';
    const fetch = vi.fn(async () => ({ ok: false, status: 403, text: async () => 'domain not verified' }));
    vi.stubGlobal('fetch', fetch);
    await expect(sendMail({ to: { email: 'a@b.c' }, subject: 's', html: 'h', text: 't' })).rejects.toThrow(/resend refused the email \(403\): domain not verified/);
    expect(fetch.mock.calls[0][0]).toBe('https://api.resend.com/emails');
    expect(JSON.parse(fetch.mock.calls[0][1].body).from).toBe('FBS Content Calendar <hello@fbs.test>');
  });
});
