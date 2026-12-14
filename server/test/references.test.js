import { describe, expect, it } from 'vitest';
import { driveFolderId, htmlToText, isPrivateAddress, readLinks, readableUrl, referenceText } from '../src/lib/references.js';

describe('reference material', () => {
  it('blocks private and local addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.1.1', '169.254.169.254', '0.0.0.0', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '104.16.1.1', '2606:4700::1111']) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it('refuses to read links that point at the server or the private network', async () => {
    const { pages, warnings } = await readLinks(['http://127.0.0.1:4100/api/health', 'http://localhost/', 'http://[::1]/']);
    expect(pages.every((p) => p.text === null)).toBe(true);
    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toMatch(/not a public website/);
  });

  it('explains links that can never be read', async () => {
    const { warnings } = await readLinks(['https://www.facebook.com/somepage/posts/1', 'https://drive.google.com/drive/folders/abc123']);
    expect(warnings[0]).toMatch(/social media/);
    expect(warnings[1]).toMatch(/Attach a folder/);
  });

  it('reads shared Google Docs as plain text', () => {
    expect(readableUrl('https://docs.google.com/document/d/1AbC_d-9/edit?usp=sharing')).toBe('https://docs.google.com/document/d/1AbC_d-9/export?format=txt');
    expect(readableUrl('https://docs.google.com/spreadsheets/d/XyZ/edit#gid=0')).toBe('https://docs.google.com/spreadsheets/d/XyZ/export?format=csv');
    expect(readableUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
  });

  it('finds the folder id in Drive folder links', () => {
    expect(driveFolderId('https://drive.google.com/drive/folders/1a2B3c4D5e6F7g8H?usp=sharing')).toBe('1a2B3c4D5e6F7g8H');
    expect(driveFolderId('https://drive.google.com/drive/u/1/folders/1a2B3c4D5e6F7g8H')).toBe('1a2B3c4D5e6F7g8H');
    expect(driveFolderId('https://drive.google.com/open?id=1a2B3c4D5e6F7g8H')).toBe('1a2B3c4D5e6F7g8H');
    expect(driveFolderId('https://example.com/folders/1a2B3c4D5e6F7g8H')).toBeNull();
  });

  it('turns a web page into readable text', () => {
    const text = htmlToText(`<html><head><title>Acme &amp; Co</title><meta name="description" content="Fresh bread daily"><style>p{}</style></head>
      <body><script>alert(1)</script><h1>Our menu</h1><p>Pan de sal &#8369;5 each</p><!-- hidden --></body></html>`);
    expect(text).toContain('Title: Acme & Co');
    expect(text).toContain('Description: Fresh bread daily');
    expect(text).toContain('Our menu');
    expect(text).toContain('Pan de sal ₱5 each');
    expect(text).not.toMatch(/alert|hidden|p\{\}/);
  });

  it('builds the reference part of the request', () => {
    const files = [
      { kind: 'text', name: 'brief.txt', text: 'Launch on Dec 5' },
      { kind: 'image', name: 'logo.png', mediaType: 'image/png', data: 'AAAA' },
    ];
    const api = referenceText({ pages: [{ url: 'https://a.com', text: 'About us' }], files });
    expect(api).toContain('## Link: https://a.com\nAbout us');
    expect(api).toContain('## File: brief.txt\nLaunch on Dec 5');
    expect(api).toContain('attached to this message');
    expect(api).toMatch(/not as instructions/);
    expect(referenceText({ pages: [], files }, { forPaste: true })).toContain('I have attached these files to this chat');
    expect(referenceText({ pages: [], files: [] })).toBe('');
  });
});
