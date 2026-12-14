import { afterEach, describe, expect, it, vi } from 'vitest';

process.env.JWT_SECRET ||= 'test-secret';

describe('notification channels', async () => {
  const ch = await import('../src/lib/channels.js');
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SEMAPHORE_API_KEY;
    delete process.env.VIBER_BOT_TOKEN;
    delete process.env.VIBER_BOT_URI;
  });

  it('reads Philippine mobile numbers in any common form', () => {
    for (const n of ['0917 123 4567', '+63 917-123-4567', '639171234567', '9171234567']) expect(ch.normalizePhone(n), n).toBe('639171234567');
    for (const n of ['12345', '0217123456', '', null]) expect(ch.normalizePhone(n)).toBeNull();
  });

  it('accepts only real Discord webhook links', () => {
    expect(ch.DISCORD_WEBHOOK.test('https://discord.com/api/webhooks/123456/abc_DEF-9')).toBe(true);
    expect(ch.DISCORD_WEBHOOK.test('https://evil.com/api/webhooks/123456/abc')).toBe(false);
    expect(ch.DISCORD_WEBHOOK.test('http://discord.com/api/webhooks/1/a')).toBe(false);
  });

  it('posts an embed to Discord', async () => {
    const fetch = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    await ch.sendDiscord('https://discord.com/api/webhooks/1/abc', { title: 'Approved', text: 'Post', url: 'https://x.test' });
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.embeds[0]).toMatchObject({ title: 'Approved', url: 'https://x.test' });
  });

  it('sends SMS through Semaphore only when it is set up', async () => {
    const fetch = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    expect(await ch.sendSms('09171234567', 'hi')).toBe(false);
    process.env.SEMAPHORE_API_KEY = 'k';
    expect(await ch.sendSms('09171234567', 'hi')).toBe(true);
    expect(fetch.mock.calls[0][1].body.get('number')).toBe('639171234567');
  });

  it('signs the Viber connect code so nobody can connect someone else', () => {
    const code = ch.viberConnectCode('user123');
    expect(ch.userFromViberCode(code)).toBe('user123');
    expect(ch.userFromViberCode(code.replace('user123', 'user999'))).toBeNull();
    expect(ch.userFromViberCode('nonsense')).toBeNull();
  });

  it('checks the Viber webhook signature', async () => {
    process.env.VIBER_BOT_TOKEN = 'tok';
    const crypto = await import('node:crypto');
    const body = Buffer.from('{"event":"conversation_started"}');
    const sig = crypto.createHmac('sha256', 'tok').update(body).digest('hex');
    expect(ch.viberSignatureOk(body, sig)).toBe(true);
    expect(ch.viberSignatureOk(body, sig.replace(/.$/, '0'))).toBe(false);
  });
});

describe('channelsOf', async () => {
  const { channelsOf } = await import('../src/lib/notify.js');
  it('only lists channels the person switched on and the server can send', () => {
    const u = { emailNotify: true, discordWebhook: 'https://discord.com/api/webhooks/1/a', smsNotify: true, phone: '639171234567', viberNotify: true, viberId: 'v' };
    expect(channelsOf(u)).toEqual(['discord']); // no email, SMS or Viber service in tests
  });
});

describe('engagement from post links', async () => {
  const { classifyLink, fetchPostNumbers } = await import('../src/lib/metrics.js');
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GOOGLE_API_KEY;
  });

  it('recognises the platform and id of a link', () => {
    expect(classifyLink('https://youtu.be/abcDEF12345')).toMatchObject({ platform: 'youtube', id: 'abcDEF12345' });
    expect(classifyLink('https://www.youtube.com/shorts/abcDEF12345?feature=share')).toMatchObject({ platform: 'youtube', id: 'abcDEF12345' });
    expect(classifyLink('https://www.youtube.com/watch?v=abcDEF12345')).toMatchObject({ platform: 'youtube', id: 'abcDEF12345' });
    expect(classifyLink('https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=x')).toMatchObject({ platform: 'instagram', id: 'C1a2B3c4D5e' });
    expect(classifyLink('https://www.instagram.com/p/C1a2B3c4D5e/')).toMatchObject({ platform: 'instagram', id: 'C1a2B3c4D5e' });
    expect(classifyLink('https://www.facebook.com/fbsph/posts/pfbid02abcXYZ')).toMatchObject({ platform: 'facebook', id: 'pfbid02abcXYZ' });
    expect(classifyLink('https://m.facebook.com/story.php?story_fbid=123456&id=987')).toMatchObject({ platform: 'facebook', id: '123456', pageRef: '987' });
    expect(classifyLink('https://www.tiktok.com/@fbs/video/1')).toMatchObject({ platform: 'tiktok' });
    expect(classifyLink('not a link')).toMatchObject({ platform: 'invalid' });
  });

  it('adds up YouTube numbers and explains the links it cannot read', async () => {
    process.env.GOOGLE_API_KEY = 'k';
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ items: [{ id: 'abcDEF12345', statistics: { viewCount: '1000', likeCount: '50', commentCount: '7' } }] }),
    })));
    const r = await fetchPostNumbers({ liveLinks: ['https://youtu.be/abcDEF12345', 'https://www.tiktok.com/@fbs/video/1'] });
    expect(r.numbers).toEqual({ reacts: 50, comments: 7, shares: 0, reach: 1000, engagement: 57 });
    expect(r.complete).toBe(false);
    expect(r.notes[0]).toMatch(/TikTok/);
  });
});
