import { describe, expect, it } from 'vitest';
import { fieldForHeading, parseContentCsv, parseCsvText } from '../src/importers/csvImport.js';
import { monthThemes } from '../src/importers/commitImport.js';

const HEAD = 'Date,Time,Pillar / Service,Topic,Type,Platforms,Status,Approver,Format,Story board,Caption,Hashtags,Pubmat links,Remarks';

describe('parseCsvText', () => {
  it('handles quotes, commas and line breaks inside cells, and a BOM', () => {
    const rows = parseCsvText('﻿a,b\r\n"x, y","line 1\nline ""2"""\r\n');
    expect(rows).toEqual([['a', 'b'], ['x, y', 'line 1\nline "2"']]);
  });
  it('detects semicolon-separated files', () => {
    expect(parseCsvText('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('fieldForHeading', () => {
  it('matches exact and close headings', () => {
    expect(fieldForHeading('Publishing Date (PH time)')).toBe('date');
    expect(fieldForHeading('FB Caption')).toBe('caption');
    expect(fieldForHeading('Content Pillar')).toBe('pillar');
    expect(fieldForHeading('Link clicks')).toBe('linkClicks');
    expect(fieldForHeading('Day')).toBe(null);
    expect(fieldForHeading('Something else')).toBe(null);
  });
});

describe('parseContentCsv', () => {
  it('accepts a file with only some headings', () => {
    const r = parseContentCsv('Topic,Date\nx,2026-01-01');
    expect(r.posts[0]).toMatchObject({ title: 'x', date: '2026-01-01' });
  });

  it('accepts empty columns; only Topic needs a value', () => {
    const r = parseContentCsv(`${HEAD}\n,,,Just a topic,,,,,,,,,,\n,,,,,,,,,,,,,\n`);
    expect(r.posts).toHaveLength(1);
    expect(r.posts[0]).toMatchObject({ title: 'Just a topic', date: null, status: 'IDEA', kind: 'ORGANIC' });
  });

  it('maps dates, times, platforms, status, type and hashtags', () => {
    const r = parseContentCsv(
      `${HEAD},Day\n12/01/2026,9:30 PM,FBS,Promo,Ad,"Facebook Post, IG Reels; TikTok",For approval,Ms. Ayeca,Carousel,,Buy now #fbs #promo,,https://a.b/c https://d.e/f,Note,Tue\n`,
    );
    expect(r.posts[0]).toMatchObject({
      date: '2026-12-01',
      time: '21:30',
      pillarName: 'FBS-Company',
      kind: 'AD',
      status: 'FOR_APPROVAL',
      placements: ['FB_POST', 'IG_REELS', 'TIKTOK'],
      approverName: 'Ms. Ayeca',
      caption: 'Buy now',
      hashtags: '#fbs #promo',
      pubmatLinks: ['https://a.b/c', 'https://d.e/f'],
    });
    expect(r.warnings).toHaveLength(0);
  });

  it('reads a sheet in its own layout: title rows above, other headings, columns guessed from their cells', () => {
    const csv = [
      'December Content Plan,,,,',
      ',,,,',
      'Post Idea,When,Where,Progress,FB Caption,Notes,Extra notes,Col',
      'Holiday greeting,"Dec 24, 2026 10:00 AM",FB & IG,Draft,Merry Christmas! #fbs,check logo,ask client,https://drive.google.com/x',
    ].join('\n');
    const r = parseContentCsv(csv);
    expect(r.columns[0].heading).toBe('Post Idea');
    expect(r.posts[0]).toMatchObject({
      title: 'Holiday greeting',
      date: '2026-12-24',
      time: '10:00',
      placements: ['FB_POST', 'IG_POST'],
      status: 'IN_PROGRESS',
      caption: 'Merry Christmas!',
      hashtags: '#fbs',
      remarks: 'check logo\nask client',
      pubmatLinks: ['https://drive.google.com/x'],
    });
    expect(r.columns.find((c) => c.heading === 'Col').field).toBe('pubmatLinks');
  });

  it('uses the columns as matched by the person, and asks for a Topic when none is found', () => {
    const csv = 'A,B\n2026-03-01,Launch post\n';
    const auto = parseContentCsv(csv);
    expect(auto.posts[0]).toMatchObject({ title: 'Launch post', date: '2026-03-01' });
    const none = parseContentCsv(csv, { mapping: ['date', null] });
    expect(none.needsTopic).toBe(true);
    const mine = parseContentCsv(csv, { mapping: [null, 'remarks'] });
    expect(mine.needsTopic).toBe(true);
    const ok = parseContentCsv(csv, { mapping: ['date', 'title'] });
    expect(ok.posts[0]).toMatchObject({ title: 'Launch post', date: '2026-03-01' });
  });

  it('warns about values it cannot read and gives stable keys for re-imports', () => {
    const csv = `${HEAD}\nsomeday,25:00,,Same,,Fax,Weird,,,,,,,\n2026-02-03,,,Same,,,,,,,,,,\n2026-02-03,,,Same,,,,,,,,,,\n`;
    const r = parseContentCsv(csv);
    expect(r.warnings.map((w) => w.row)).toEqual([2, 2, 2, 2]);
    expect(r.posts.map((p) => p.importSource)).toEqual(['csv:idea:same', 'csv:2026-02-03:same', 'csv:2026-02-03:same#2']);
    expect(parseContentCsv(csv).posts.map((p) => p.importSource)).toEqual(r.posts.map((p) => p.importSource));
  });
});

describe('2027 "Content Database" layout', () => {
  const head = 'Content ID,Publish Date,Day,Month,Week #,Occasion / Season,Monthly Theme,Featured Solution,Content Pillar,Content Topic,Suggested Hook / Headline,Content Format,Caption Direction,CTA,Campaign Objective,Status,Assigned To,Draft Due,Channels,Post Link,Notes';
  const row = 'C-003,2027-01-06,Wednesday,January,2,Permit renewal season,"Fresh Start, Firm Foundation",FBS Business Compliance,Educational,Business permit renewal checklist,January 20 is closer than you think.,Carousel,Common documents LGUs ask for,Message us PERMIT,Lead Generation,Planned,Carlo,2027-01-01,"Facebook, Instagram",https://facebook.com/p/1,Confirm with LGU';
  it('puts every column in its own field', () => {
    const r = parseContentCsv(`2027 Master Content Database\n\n${head}\n${row}`);
    const byHeading = Object.fromEntries(r.columns.map((c) => [c.heading, c.field]));
    expect(byHeading).toMatchObject({
      'Content ID': 'contentCode', Day: null, Month: null, 'Week #': null, 'Monthly Theme': 'monthlyTheme',
      'Featured Solution': 'featuredSolution', 'Content Pillar': 'pillar', 'Content Topic': 'title', 'Post Link': 'liveLinks',
      CTA: 'cta', 'Campaign Objective': 'objective', 'Caption Direction': 'storyboard', 'Assigned To': 'assignee', 'Draft Due': 'draftDue',
    });
    const [p] = r.posts;
    expect(p).toMatchObject({
      contentCode: 'C-003', title: 'Business permit renewal checklist', featuredSolution: 'FBS Business Compliance', pillarName: 'Educational',
      titleDraft: 'January 20 is closer than you think.', cta: 'Message us PERMIT', objective: 'Lead Generation', assigneeName: 'Carlo',
      draftDue: '2027-01-01', liveLinks: ['https://facebook.com/p/1'], remarks: 'Confirm with LGU', occasion: 'Permit renewal season',
      placements: ['FB_POST', 'IG_POST'], themeTitle: 'Fresh Start, Firm Foundation',
    });
  });

  it('gives each month the theme its rows use most (undated rows and empty cells are skipped)', () => {
    const m = monthThemes([
      { date: '2027-01-06', themeTitle: 'Fresh Start' },
      { date: '2027-01-07', themeTitle: 'Fresh Start' },
      { date: '2027-01-08', themeTitle: 'Typo theme' },
      { date: '2027-02-01', themeTitle: '  Love Your Customers ' },
      { date: '2027-03-01', themeTitle: '' },
      { date: null, themeTitle: 'Idea theme' },
    ]);
    expect(Object.fromEntries(m)).toEqual({ '2027-01': 'Fresh Start', '2027-02': 'Love Your Customers' });
  });
});
