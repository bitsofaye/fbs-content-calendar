// Featured solution colors, from the 2027 Marketing Master Calendar's legend.
// Each solution gets a light fill and a strong text color; anything else gets a steady color from the same family.

const KNOWN = [
  { match: /^fbs\s*pay\b/i, bg: '#d6e6fb', fg: '#1e6fd9' },
  { match: /^fbs\s*people\b/i, bg: '#e8ddf5', fg: '#7b3fb5' },
  { match: /^fbs\s*stock\b/i, bg: '#fde7cc', fg: '#b45f00' },
  { match: /^fbs\s*connect\b/i, bg: '#d2f1ec', fg: '#0b7d6e' },
  { match: /^fbs\s*learn\b/i, bg: '#f9d6e4', fg: '#c2185b' },
  { match: /^fbs\s*social\s*media/i, bg: '#fff3c4', fg: '#8a6800' },
  { match: /^fbs\s*business\s*compliance|^fbs\s*compliance/i, bg: '#dcefdc', fg: '#2e7d32' },
  { match: /^fbs\s*brand|all\s*solutions/i, bg: '#e3e8eb', fg: '#455a64' },
];
// for other names (a client's own products): the same family of colors, picked from the name
const PALETTE = KNOWN.slice(0, 7);
const GREY = { bg: '#e3e8eb', fg: '#455a64' };

export const FBS_SOLUTIONS = ['FBS PAY', 'FBS PEOPLE', 'FBS STOCK', 'FBS CONNECT', 'FBS LEARN', 'FBS Social Media Solutions', 'FBS Business Compliance', 'FBS Brand (all solutions)'];

export function solutionColor(name) {
  const s = String(name || '').trim();
  if (!s) return null;
  const known = KNOWN.find((k) => k.match.test(s));
  if (known) return { bg: known.bg, fg: known.fg };
  let h = 0;
  for (const ch of s.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length] || GREY;
}

// FBS's own calendar suggests the FBS solutions; client calendars suggest what they already use
export const isFbsClient = (client) => /\bfbs\b|frontline/i.test(`${client?.name || ''} ${client?.slug || ''}`);

export function solutionOptions(client, ...lists) {
  const seen = new Map();
  for (const v of [...(isFbsClient(client) ? FBS_SOLUTIONS : []), ...lists.flat()]) {
    const s = String(v || '').trim();
    if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s);
  }
  return [...seen.values()];
}

// the solution most posts feature (FBS-brand posts only count when there is nothing else)
export function mainSolution(posts) {
  const counts = new Map();
  for (const p of posts) if (p.featuredSolution) counts.set(p.featuredSolution, (counts.get(p.featuredSolution) || 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return (ranked.find(([n]) => !/brand|all solutions/i.test(n)) || ranked[0])?.[0] || null;
}
