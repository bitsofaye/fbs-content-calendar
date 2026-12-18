// Reads a CSV of content (one post per row) into normalized post objects.
// Pure: no database access, so it can run as a preview before anything is saved.
//
// Any layout is accepted. Each column is matched to a calendar field:
//   1. by its heading (exact names, then close ones: "Publishing Date" → Date, "FB Caption" → Caption),
//   2. for columns whose heading says nothing, by what is in the cells (dates, platform names, statuses),
//   3. or by the person, who can change every match in the preview ("mapping": one field or null per column).
// Only a Topic column is needed. The heading row doesn't have to be the first row (titles above it are skipped).
// The Content plan's "Export CSV" file still imports back as is.

import { canonicalPillar, mapPlacements, mapStatus, splitCaption, toISODate } from './fbsWorkbook.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n').trim();

// field -> header names that are accepted for it (compared with norm())
// join: several columns matched to this field are combined (e.g. "Notes" + "Remarks"), with this separator
export const CSV_COLUMNS = [
  { field: 'title', required: true, label: 'Topic', aliases: ['topic', 'title', 'topic/title', 'topic / post', 'post', 'post title', 'content', 'content idea', 'subject', 'idea', 'post idea', 'content title', 'content topic', 'topics', 'ideas', 'name', 'campaign'] },
  { field: 'date', label: 'Date', aliases: ['date', 'posting date', 'post date', 'publish date', 'schedule', 'scheduled date', 'date posted', 'posting schedule', 'publication date', 'publishing date', 'go live', 'go-live date', 'launch date', 'target date', 'when', 'day/date', 'date & time', 'date and time', 'schedule date', 'dates'] },
  { field: 'time', label: 'Time', aliases: ['time', 'posting time', 'post time', 'publish time', 'schedule time', 'scheduled time', 'hour'] },
  { field: 'monthlyTheme', label: 'Monthly theme', aliases: ['monthly theme', 'theme of the month', 'month theme', 'monthly campaign theme', 'theme for the month', 'campaign theme'] },
  { field: 'pillar', label: 'Pillar / Service', aliases: ['pillar / service', 'pillar', 'service', 'category', 'content pillar', 'service/pillar', 'pillars', 'content category', 'theme', 'content theme', 'topic category', 'bucket', 'content bucket', 'segment'] },
  { field: 'platforms', label: 'Platforms', aliases: ['platforms', 'platform', 'placements', 'placement', 'channels', 'channel', 'channel 1', 'channel 2', 'channel 3', 'channel 4', 'social media', 'socials', 'social platform', 'social media platform', 'network', 'networks', 'where to post', 'post to', 'page', 'pages'], multi: true },
  { field: 'status', label: 'Status', aliases: ['status', 'progress', 'stage', 'state', 'post status', 'content status', 'approval status'] },
  { field: 'type', label: 'Type (organic / ad)', aliases: ['type', 'post type', 'kind', 'organic / ad', 'organic/paid', 'paid / organic', 'ad type', 'boost'] },
  { field: 'approver', label: 'Approver', aliases: ['approver', 'approved by', 'reviewer', 'approval by', 'for approval of', 'checked by'] },
  { field: 'format', label: 'Format', aliases: ['format', 'pubmat type', 'pubmats type', 'pubmats', 'content type', 'post format', 'media type', 'asset type', 'content format', 'medium'] },
  { field: 'storyboard', label: 'Story board', join: '\n\n', aliases: ['story board', 'storyboard', 'content story board', 'description', 'concept', 'brief', 'details', 'content details', 'script', 'outline', 'content description', 'key message', 'key messages', 'caption direction', 'copy direction', 'caption brief'] },
  { field: 'graphicsIdea', label: 'Graphics idea', join: '\n\n', aliases: ['graphics idea', 'graphic idea', 'visual', 'visuals', 'design idea', 'graphics', 'visual idea', 'layout', 'design notes', 'design brief', 'creative direction'] },
  { field: 'titleDraft', label: 'Title draft', aliases: ['title draft', 'thumbnail', 'title / thumbnail', 'headline', 'hook', 'text on image', 'on-screen text', 'suggested hook / headline', 'hook / headline', 'suggested hook', 'suggested headline'] },
  { field: 'caption', label: 'Caption', join: '\n\n', aliases: ['caption', 'caption + hashtags', 'copy', 'post copy', 'captions', 'post caption', 'copywriting', 'copy text', 'body', 'text', 'final caption', 'fb caption', 'ig caption', 'message', 'content copy'] },
  { field: 'hashtags', label: 'Hashtags', join: ' ', aliases: ['hashtags', 'hashtag', 'tags', 'keywords'] },
  { field: 'pubmatLinks', label: 'Pubmat links', join: ' ', aliases: ['pubmat links', 'pubmat link', 'pubmats link', 'pubmat', 'link', 'links', 'file link', 'drive link', 'canva link', 'asset link', 'design link', 'artwork', 'creative link', 'output link', 'material link', 'materials', 'file', 'files', 'url'] },
  { field: 'referenceLink', label: 'Reference link', aliases: ['reference link', 'reference', 'inspiration', 'references', 'peg', 'sample'] },
  { field: 'remarks', label: 'Remarks', join: '\n', aliases: ['remarks', 'notes', 'note', 'comments / remarks', 'remark', 'additional notes', 'others', 'other notes', 'instructions', 'feedback notes'] },
  { field: 'contentCode', label: 'Content ID', aliases: ['content id', 'content code', 'content no', 'post id', 'post code', 'post no', 'code', 'ref no', 'reference no'] },
  { field: 'occasion', label: 'Occasion / season', join: '; ', aliases: ['occasion / season', 'occasion', 'season', 'holiday', 'holidays', 'event', 'special day', 'occasion / holiday', 'holiday / occasion'] },
  { field: 'featuredSolution', label: 'Featured solution', aliases: ['featured solution', 'solution', 'featured product', 'product', 'featured service', 'product / service', 'service featured', 'offer', 'brand / product'] },
  { field: 'cta', label: 'CTA', aliases: ['cta', 'call to action', 'call-to-action', 'ctas'] },
  { field: 'objective', label: 'Campaign objective', aliases: ['campaign objective', 'objective', 'goal', 'campaign goal', 'marketing objective', 'post objective', 'purpose'] },
  { field: 'assignee', label: 'Assigned to', aliases: ['assigned to', 'assignee', 'owner', 'in charge', 'person in charge', 'responsible', 'assigned'] },
  { field: 'draftDue', label: 'Draft due', aliases: ['draft due', 'due date', 'deadline', 'draft deadline', 'due', 'draft date'] },
  { field: 'liveLinks', label: 'Post link (published)', join: ' ', aliases: ['post link', 'live link', 'published link', 'post url', 'live post link', 'published post', 'live url'] },
  { field: 'reacts', label: 'Reacts', aliases: ['reacts', 'reactions', 'likes'] },
  { field: 'comments', label: 'Comments (number)', aliases: ['comments', 'no of comments', 'comment count'] },
  { field: 'shares', label: 'Shares', aliases: ['shares', 'share'] },
  { field: 'reach', label: 'Reach', aliases: ['reach', 'impressions', 'views'] },
  { field: 'engagement', label: 'Engagement', aliases: ['engagement', 'engagements'] },
  { field: 'linkClicks', label: 'Link clicks', aliases: ['link clicks', 'clicks'] },
  { field: 'feedback', label: 'Feedback', aliases: ['feedback', 'rating'] },
];
const COLUMN = Object.fromEntries(CSV_COLUMNS.map((c) => [c.field, c]));
// headings that are never content (the weekday next to a date, a row number…)
const IGNORED = new Set(['day', 'weekday', 'week', 'no', '#', 'number', 'id', 'month', 'weeknumber']);

// ---------- CSV text -> rows (RFC 4180: quotes, "" escapes, line breaks inside quotes) ----------
export function parseCsvText(text) {
  let s = String(text ?? '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1); // Excel's BOM
  // the separator is whichever of , ; or tab appears most in the heading row
  const nl = s.search(/\r?\n/);
  const firstLine = nl === -1 ? s : s.slice(0, nl);
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQ = false;
  for (const ch of firstLine) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch in counts) counts[ch]++;
  }
  const [best, bestCount] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const delim = bestCount > 0 ? best : ',';

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// "February 3, 2026", "3 Feb 2026", "2026-02-03", "02/03/2026" (month first), "Feb 3, 2026 10:00 AM" -> "2026-02-03"
function toDate(raw) {
  const s = clean(raw);
  if (!s) return { date: null };
  const iso = toISODate(s);
  if (iso) return { date: iso };
  const noTime = s.replace(/[\sT,]+\d{1,2}(:\d{2}){1,2}\s*(am|pm)?\s*$/i, '').replace(/(\d)(st|nd|rd|th)\b/gi, '$1');
  const iso2 = toISODate(noTime);
  if (iso2) return { date: iso2 };
  const t = Date.parse(noTime);
  if (!Number.isNaN(t) && /\d{4}/.test(noTime)) {
    const d = new Date(t);
    return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
  }
  return { date: null, bad: s };
}

// the time inside a "date and time" cell, if any
const timeInDate = (raw) => clean(raw).match(/(\d{1,2}:\d{2})(?::\d{2})?\s*(am|pm)?\s*$/i)?.slice(1).filter(Boolean).join(' ') || '';

function toTime(raw) {
  const s = clean(raw).toLowerCase().replace(/\./g, '');
  if (!s) return null;
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm)?$/);
  if (!m) return undefined;
  let h = Number(m[1]);
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  if (h > 23) return undefined;
  return `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
}

function toInt(raw) {
  const s = clean(raw).replace(/,/g, '');
  if (!s) return null;
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s)) : undefined;
}

const FEEDBACK = { excellent: 'EXCELLENT', verygood: 'GOOD', good: 'GOOD', bad: 'BAD', poor: 'BAD' };

// ---------- matching columns to fields ----------

// heading -> field, or null. Exact names first, then the longest known name inside the heading
// ("Publishing Date (PH time)" → date), or the heading inside a known name.
export function fieldForHeading(heading) {
  const key = norm(heading);
  if (!key || IGNORED.has(key)) return null;
  for (const c of CSV_COLUMNS) if (c.aliases.some((a) => norm(a) === key)) return c.field;
  let best = null;
  for (const c of CSV_COLUMNS) {
    for (const a of c.aliases) {
      const ak = norm(a);
      if (ak.length < 4) continue;
      if (key.includes(ak) && (!best || ak.length > best.len)) best = { field: c.field, len: ak.length };
    }
  }
  return best?.field ?? null;
}

// how well a column's cells look like a field (share of filled cells that fit)
function cellsFit(values, test) {
  const filled = values.filter(Boolean);
  if (filled.length < 1) return 0;
  return filled.filter(test).length / filled.length;
}
const looksLikeDate = (v) => !toDate(v).bad && /\d/.test(v) && v.length <= 40;
// "FB & IG", "Facebook; TikTok", "IG and LinkedIn" -> one list
const splitPlatforms = (v) => String(v ?? '').replace(/[;|&+]/g, ',').replace(/\band\b/gi, ',');
const looksLikePlatform = (v) => {
  const r = mapPlacements([splitPlatforms(v)]);
  return r.placements.length > 0 && r.unknown.length === 0;
};
const looksLikeStatus = (v) => Boolean(mapStatus(v).status);
const looksLikeLink = (v) => /^https?:\/\//i.test(v);

// the row with the most known heading names among the first 10 (titles above the table are skipped).
// Only exact names count here, so a data row like "Launch post" isn't taken for headings.
const isExactHeading = (h) => {
  const key = norm(h);
  return Boolean(key) && CSV_COLUMNS.some((c) => c.aliases.some((a) => norm(a) === key));
};
function findHeaderRow(table) {
  let best = 0;
  let bestScore = 0;
  table.slice(0, 10).forEach((row, i) => {
    const score = row.filter(isExactHeading).length;
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

// one field (or null) per column: by heading, then by the cells for columns still unmatched
export function guessMapping(header, rows) {
  const mapping = header.map((h) => fieldForHeading(h));
  const taken = (f) => mapping.includes(f);
  const values = (i) => rows.slice(0, 50).map((r) => clean(r[i]));
  const free = () => header.map((h, i) => i).filter((i) => !mapping[i] && !IGNORED.has(norm(header[i])));

  for (const [field, test, min] of [['date', looksLikeDate, 0.7], ['platforms', looksLikePlatform, 0.6], ['status', looksLikeStatus, 0.6], ['pubmatLinks', looksLikeLink, 0.6]]) {
    if (taken(field) && field !== 'platforms') continue;
    for (const i of free()) if (values(i).some(Boolean) && cellsFit(values(i), test) >= min) {
      mapping[i] = field;
      if (field !== 'platforms') break;
    }
  }
  // no Topic column: take the first mostly-filled text column that isn't something else
  if (!taken('title')) {
    const textCols = free().filter((i) => {
      const v = values(i);
      const filled = v.filter(Boolean);
      return filled.length >= Math.max(1, v.length * 0.5) && cellsFit(v, (x) => !/^\d+([.,]\d+)?$/.test(x)) > 0.8;
    });
    if (textCols.length) mapping[textCols[0]] = 'title';
  }
  return mapping;
}

// ---------- the whole file ----------

// options.mapping: one field (or null) per column, from the preview's "Match your columns" step
// options.headerRow: which row (0-based) holds the headings
export function parseContentCsv(text, { mapping: given, headerRow: givenHeader } = {}) {
  const table = parseCsvText(text);
  if (!table.length) throw new Error('The file is empty.');
  const headerRow = Number.isInteger(givenHeader) && givenHeader >= 0 && givenHeader < table.length ? givenHeader : findHeaderRow(table);
  const header = table[headerRow].map((h) => clean(h));
  const body = table.slice(headerRow + 1);
  const width = Math.max(header.length, ...body.map((r) => r.length));
  while (header.length < width) header.push('');

  const guessed = guessMapping(header, body);
  const mapping = header.map((_, i) => {
    if (!Array.isArray(given)) return guessed[i];
    const f = given[i];
    return f && COLUMN[f] ? f : null;
  });

  const colsFor = {};
  mapping.forEach((f, i) => {
    if (!f) return;
    (colsFor[f] ||= []).push(i);
  });

  const columns = header.map((h, i) => ({
    index: i,
    heading: h || `Column ${i + 1}`,
    field: mapping[i],
    guessed: guessed[i],
    samples: [...new Set(body.map((r) => clean(r[i])).filter(Boolean))].slice(0, 3).map((v) => (v.length > 80 ? `${v.slice(0, 79)}…` : v)),
  }));
  const fields = CSV_COLUMNS.map(({ field, label, required }) => ({ field, label, required: Boolean(required) }));
  const base = { headerRow, columns, fields, columnsFound: CSV_COLUMNS.filter((c) => colsFor[c.field]).map((c) => c.label), unknownHeaders: columns.filter((c) => !c.field && c.heading).map((c) => c.heading) };

  if (!colsFor.title) {
    return { ...base, needsTopic: true, posts: [], warnings: [], skipped: [], summary: { total: 0, dated: 0, ideas: 0 } };
  }

  const posts = [];
  const warnings = [];
  const skipped = [];
  const seen = new Map();
  // a field's value: several columns are joined (text fields) or the first filled one is used
  const get = (r, field) => {
    const idx = colsFor[field];
    if (!idx) return '';
    const vals = idx.map((i) => clean(r[i])).filter(Boolean);
    if (!vals.length) return '';
    return COLUMN[field].join ? vals.join(COLUMN[field].join) : vals[0];
  };

  body.forEach((r, idx) => {
    const line = headerRow + idx + 2; // spreadsheet row number
    const warn = (message) => warnings.push({ sheet: 'CSV', row: line, message });
    const title = get(r, 'title');
    if (!title) {
      if (r.some((c) => clean(c))) skipped.push({ row: line, reason: 'no topic' });
      return;
    }

    const rawDate = get(r, 'date');
    const { date, bad } = toDate(rawDate);
    if (bad) warn(`Date "${bad}" was not understood — the post was put in the Idea bank. Use YYYY-MM-DD, e.g. 2026-02-03.`);

    const rawDue = get(r, 'draftDue');
    const due = toDate(rawDue);
    if (due.bad) warn(`Draft due "${due.bad}" was not understood — left empty.`);
    const draftDue = due.date;

    const rawTime = get(r, 'time') || timeInDate(rawDate);
    let time = toTime(rawTime);
    if (time === undefined) { warn(`Time "${rawTime}" was not understood (use 09:00 or 9:00 AM).`); time = null; }

    const st = mapStatus(get(r, 'status'));
    if (st.unknown) warn(`Unknown status "${st.unknown}" — set to ${date ? 'In progress' : 'Idea'}.`);
    const status = st.status || (date ? 'IN_PROGRESS' : 'IDEA');

    const pl = mapPlacements((colsFor.platforms || []).map((i) => splitPlatforms(r[i])));
    if (pl.unknown.length) warn(`Unknown platform(s): ${pl.unknown.join(', ')}.`);

    const typeKey = norm(get(r, 'type'));
    const kind = ['ad', 'ads', 'paidad', 'paidads', 'sponsored', 'advertisement'].includes(typeKey) ? 'AD' : 'ORGANIC';
    const boost = typeKey === 'boosted' || typeKey === 'boost' ? 'BOOSTED' : typeKey === 'paid' ? 'PAID' : 'ORGANIC';

    let caption = get(r, 'caption') || null;
    let hashtags = get(r, 'hashtags') || null;
    if (caption && !hashtags) ({ caption, hashtags } = splitCaption(caption));

    const metrics = {};
    for (const f of ['reacts', 'comments', 'shares', 'reach', 'engagement', 'linkClicks']) {
      const v = toInt(get(r, f));
      if (v === undefined) warn(`"${get(r, f)}" in ${COLUMN[f].label} is not a number — left empty.`);
      metrics[f] = v ?? null;
    }
    const fbKey = norm(get(r, 'feedback'));
    const feedback = Object.entries(FEEDBACK).find(([k]) => fbKey.startsWith(k))?.[1] ?? null;


    // key that makes re-importing the same row a no-op
    const keyBase = `csv:${date || 'idea'}:${norm(title).slice(0, 150)}`;
    const n = (seen.get(keyBase) || 0) + 1;
    seen.set(keyBase, n);

    posts.push({
      source: 'CSV',
      importSource: n > 1 ? `${keyBase}#${n}` : keyBase,
      line,
      kind,
      boost,
      date,
      time,
      title: title.slice(0, 500),
      status,
      placements: pl.placements,
      pillarName: canonicalPillar(get(r, 'pillar')),
      // goes to the month's theme in Pillars & themes (not stored on the post)
      themeTitle: get(r, 'monthlyTheme').slice(0, 300) || null,
      approverName: get(r, 'approver') || null,
      format: get(r, 'format') || null,
      storyboard: get(r, 'storyboard') || null,
      graphicsIdea: get(r, 'graphicsIdea') || null,
      titleDraft: get(r, 'titleDraft') || null,
      caption,
      hashtags,
      pubmatLinks: get(r, 'pubmatLinks').split(/[\s,]+/).filter((u) => /^https?:\/\//i.test(u)).slice(0, 30),
      referenceLink: get(r, 'referenceLink') || null,
      remarks: get(r, 'remarks') || null,
      contentCode: get(r, 'contentCode').slice(0, 40) || null,
      occasion: get(r, 'occasion').slice(0, 500) || null,
      featuredSolution: get(r, 'featuredSolution').slice(0, 200) || null,
      cta: get(r, 'cta').slice(0, 1000) || null,
      objective: get(r, 'objective').slice(0, 100) || null,
      assigneeName: get(r, 'assignee') || null,
      draftDue,
      liveLinks: get(r, 'liveLinks').split(/[\s,]+/).filter((u) => /^https?:\/\//i.test(u)).slice(0, 20),
      ...metrics,
      feedback,
    });
  });

  return {
    ...base,
    posts,
    warnings,
    skipped,
    summary: { total: posts.length, dated: posts.filter((p) => p.date).length, ideas: posts.filter((p) => !p.date).length },
  };
}
