import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../lib/api';
import { useAdminMutation, useOccasions, usePosts, useThemes } from '../../api/hooks';
import { OBJECTIVES } from '../../lib/constants';
import { monthName } from '../../lib/dates';
import { PH_HOLIDAYS } from '../../lib/holidays';
import { FBS_SOLUTIONS, isFbsClient, solutionColor } from '../../lib/solutions';
import { PillarDot, Spinner } from '../../components/ui';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isLive = (p) => p.status === 'PUBLISHED' || p.status === 'BOOSTED';
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const shortDate = (s) => `${MON[Number(s.slice(5, 7)) - 1]} ${Number(s.slice(8, 10))}`;

// same heading look as the Content plan
const th = 'border-b border-slate-200 bg-brand-50 px-3 py-2.5 text-left align-bottom text-xs font-semibold text-slate-600';
const td = 'border-b border-slate-100 px-3 py-2 align-top text-[13px] text-slate-700';

// the month's holidays and seasons, from the Holidays & occasions tab (or the calendar's holiday list)
function monthOccasions(occasions, year, m) {
  const key = `${year}-${String(m).padStart(2, '0')}`;
  const list = occasions.filter((o) => o.start.startsWith(key)).map((o) => (o.end ? o.name : `${o.name} (${shortDate(o.start)})`));
  if (list.length) return list;
  return Object.entries(PH_HOLIDAYS)
    .filter(([d]) => d.startsWith(key))
    .map(([d, n]) => `${n} (${shortDate(d)})`);
}

// A text cell FBS can edit in place; saves when you click away
function EditCell({ value, onSave, disabled, placeholder = '—', strong = false }) {
  const [v, setV] = useState(value || '');
  useEffect(() => setV(value || ''), [value]);
  if (disabled) return <span className="text-slate-400">{placeholder}</span>;
  return (
    <textarea
      rows={1}
      className={`field-sizing-content block w-full min-w-0 resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] leading-5 text-slate-700 outline-none hover:border-slate-300 focus:border-brand-500 focus:bg-white ${strong ? 'font-semibold text-slate-800' : ''}`}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== (value || '') && onSave(v.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          setV(value || '');
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function SolutionPill({ name }) {
  if (!name) return <span className="text-slate-400">—</span>;
  const c = solutionColor(name);
  return <span className="inline-block rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, color: c.fg }}>{name}</span>;
}

function Bar({ value, color = 'var(--color-brand-500)' }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, value)}%`, background: color }} />
    </div>
  );
}

function Card({ title, hint, children }) {
  return (
    <section className="card overflow-hidden">
      <header className="border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold text-brand-700">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      </header>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

/** The year at a glance, like the Master Calendar's "Yearly Overview" tab: themes, solutions and live post counts. */
export default function YearView({ client, month, isAdmin, onMonth, onOpenMonth }) {
  const year = Number(month.slice(0, 4));
  const { data: posts = [], isFetching } = usePosts({ clientId: client.id, from: `${year}-01-01`, to: `${year}-12-31` });
  const { data: themes = [] } = useThemes(client.id, year);
  const { data: occasions = [] } = useOccasions(client.id, year);
  const save = useAdminMutation((body) => api.put('/themes', body), ['themes'], 'Saved');
  const fbs = isFbsClient(client);

  const byMonth = useMemo(() => {
    const b = Array.from({ length: 12 }, () => []);
    for (const p of posts) if (p.date) b[Number(p.date.slice(5, 7)) - 1].push(p);
    return b;
  }, [posts]);

  // solution exposure: posts per featured solution per month
  const solutions = useMemo(() => {
    const names = new Map((fbs ? FBS_SOLUTIONS : []).map((s) => [s.toLowerCase(), s]));
    for (const p of posts) if (p.featuredSolution && !names.has(p.featuredSolution.toLowerCase())) names.set(p.featuredSolution.toLowerCase(), p.featuredSolution);
    const rows = [...names.values()].map((name) => ({
      name,
      counts: byMonth.map((list) => list.filter((p) => p.featuredSolution?.toLowerCase() === name.toLowerCase()).length),
    }));
    const none = byMonth.map((list) => list.filter((p) => !p.featuredSolution).length);
    if (none.some(Boolean)) rows.push({ name: 'No featured solution', counts: none, muted: true });
    return rows;
  }, [posts, byMonth, fbs]);

  const pillars = useMemo(() => {
    const m = new Map();
    for (const p of posts) {
      const k = p.pillar?.id || 'none';
      const e = m.get(k) || { pillar: p.pillar, n: 0 };
      e.n++;
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [posts]);

  const objectives = useMemo(() => {
    const names = [...OBJECTIVES.map((o) => o.value)];
    for (const p of posts) if (p.objective && !names.includes(p.objective)) names.push(p.objective);
    const rows = names.map((name) => ({ name, n: posts.filter((p) => p.objective === name).length }));
    const none = posts.filter((p) => !p.objective).length;
    if (none) rows.push({ name: 'Not set', n: none, muted: true });
    return rows;
  }, [posts]);

  const total = posts.length;
  const live = posts.filter(isLive).length;

  const saveTheme = (m, theme, field, value) => {
    save.mutate({
      clientId: client.id,
      year,
      month: m,
      title: theme?.title ?? '',
      weeklyFocus: theme?.weeklyFocus ?? null,
      notes: theme?.notes ?? null,
      featured: theme?.featured ?? null,
      headline: theme?.headline ?? null,
      holidays: theme?.holidays ?? null,
      supporting: theme?.supporting ?? null,
      objective: theme?.objective ?? null,
      [field]: field === 'title' ? value || '' : value || null,
    });
  };

  return (
    <div className="space-y-4">
      {/* title and year */}
      <section className="card overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-brand-700 to-brand-500" />
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-brand-700">{client.name}: {year} Marketing Overview</h2>
            <p className="text-xs text-slate-500">
              {isAdmin ? 'Click any cell to fill it in for ' + year + '. ' : ''}Holidays come from the Holidays & occasions tab unless typed in; post counts come live from the calendar. Click a month to open it.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button className="btn-ghost p-1.5" onClick={() => onMonth(`${year - 1}${month.slice(4)}`)} aria-label="Previous year"><ChevronLeft className="h-5 w-5" /></button>
            <span className="min-w-[60px] text-center text-lg font-semibold text-slate-800">{year}</span>
            <button className="btn-ghost p-1.5" onClick={() => onMonth(`${year + 1}${month.slice(4)}`)} aria-label="Next year"><ChevronRight className="h-5 w-5" /></button>
            {isFetching && <Spinner className="ml-1 h-4 w-4" />}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-slate-200 bg-slate-200 sm:grid-cols-4">
          {[
            ['Planned posts', total, 'var(--color-brand-600)'],
            ['Published', live, '#16a34a'],
            ['% published', `${pct(live, total)}%`, '#0284c7'],
            ['Months with a theme', `${themes.length} of 12`, '#d97706'],
          ].map(([label, value, color]) => (
            <div key={label} className="bg-white px-4 py-2.5">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{label}</div>
              <div className="text-xl font-semibold tabular-nums" style={{ color }}>{value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* month by month */}
      <Card title="Month by month">
        <table className="w-full min-w-[1250px] border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={`${th} w-[100px]`}>Month</th>
              <th className={`${th} w-[170px]`}>Monthly Theme</th>
              <th className={`${th} w-[190px]`}>Campaign Headline</th>
              <th className={`${th} w-[160px]`}>Featured Solution</th>
              <th className={`${th} w-[180px]`}>Supporting Solutions</th>
              <th className={th}>Major Holidays & Seasonal Campaigns</th>
              <th className={`${th} w-[210px]`}>Key Marketing Objective</th>
              <th className={`${th} w-[72px] text-right`}>Planned</th>
              <th className={`${th} w-[80px] text-right`}>Published</th>
              <th className={`${th} w-[110px]`}>% Published</th>
            </tr>
          </thead>
          <tbody>
            {byMonth.map((list, i) => {
              const m = i + 1;
              const theme = themes.find((t) => t.month === m);
              const done = list.filter(isLive).length;
              const occ = monthOccasions(occasions, year, m);
              const cell = (field, opts = {}) =>
                isAdmin ? (
                  <EditCell value={theme?.[field]} placeholder={opts.placeholder} strong={opts.strong} onSave={(v) => saveTheme(m, theme, field, v)} />
                ) : (
                  <span className={opts.strong ? 'font-semibold text-slate-800' : ''}>{theme?.[field] || <span className="text-slate-400">—</span>}</span>
                );
              return (
                <tr key={m} className="hover:bg-slate-50/60">
                  <td className={td}>
                    <button className="cursor-pointer font-semibold text-brand-700 hover:underline" onClick={() => onOpenMonth(`${year}-${String(m).padStart(2, '0')}`)}>{monthName(m)}</button>
                  </td>
                  <td className={td}>{cell('title', { strong: true, placeholder: 'Theme…' })}</td>
                  <td className={td}>{cell('headline')}</td>
                  <td className={td}>
                    {isAdmin ? (
                      <>
                        <EditCell value={theme?.featured} onSave={(v) => saveTheme(m, theme, 'featured', v)} placeholder="e.g. FBS PAY" />
                        {theme?.featured && <div className="px-1.5"><SolutionPill name={theme.featured} /></div>}
                      </>
                    ) : <SolutionPill name={theme?.featured} />}
                  </td>
                  <td className={td}>{cell('supporting')}</td>
                  <td className={`${td} text-slate-600`}>
                    {/* typed text wins; left empty, it lists the month's holidays & occasions */}
                    {isAdmin ? (
                      <EditCell value={theme?.holidays} onSave={(v) => saveTheme(m, theme, 'holidays', v)} placeholder={occ.length ? occ.join('; ') : '—'} />
                    ) : theme?.holidays || (occ.length ? occ.join('; ') : <span className="text-slate-400">—</span>)}
                  </td>
                  <td className={td}>{cell('objective')}</td>
                  <td className={`${td} text-right font-semibold tabular-nums`}>{list.length}</td>
                  <td className={`${td} text-right tabular-nums text-green-700`}>{done}</td>
                  <td className={td}>
                    <div className="mb-1 text-right text-xs tabular-nums text-slate-600">{pct(done, list.length)}%</div>
                    <Bar value={pct(done, list.length)} color="#16a34a" />
                  </td>
                </tr>
              );
            })}
            <tr className="bg-brand-50/50 font-semibold">
              <td className={`${td} font-semibold text-slate-800`} colSpan={7}>Total</td>
              <td className={`${td} text-right tabular-nums`}>{total}</td>
              <td className={`${td} text-right tabular-nums text-green-700`}>{live}</td>
              <td className={`${td} text-right tabular-nums`}>{pct(live, total)}%</td>
            </tr>
          </tbody>
        </table>
      </Card>

      {/* solution exposure */}
      <Card title="Solution exposure by month" hint="Posts planned per featured solution. Red cells: a solution with no post that month, a gap to fill.">
        <table className="w-full min-w-[900px] border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={`${th} w-[220px]`}>Solution</th>
              {MON.map((m) => <th key={m} className={`${th} text-center`}>{m}</th>)}
              <th className={`${th} text-center`}>Total</th>
              <th className={`${th} w-[120px]`}>Share</th>
            </tr>
          </thead>
          <tbody>
            {solutions.map((s) => {
              const sum = s.counts.reduce((a, b) => a + b, 0);
              const c = solutionColor(s.name);
              return (
                <tr key={s.name}>
                  <td className={td}>{s.muted ? <span className="text-slate-500 italic">{s.name}</span> : <span className="inline-block rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, color: c.fg }}>{s.name}</span>}</td>
                  {s.counts.map((n, i) => (
                    <td key={i} className={`${td} text-center tabular-nums ${!n && !s.muted && byMonth[i].length ? 'bg-red-50 font-semibold text-red-600' : n ? 'text-slate-800' : 'text-slate-300'}`}>{n}</td>
                  ))}
                  <td className={`${td} text-center font-semibold tabular-nums`}>{sum}</td>
                  <td className={td}>
                    <div className="mb-1 text-right text-xs tabular-nums text-slate-600">{pct(sum, total)}%</div>
                    <Bar value={pct(sum, total)} />
                  </td>
                </tr>
              );
            })}
            <tr className="bg-brand-50/50">
              <td className={`${td} font-semibold text-slate-800`}>Total</td>
              {byMonth.map((l, i) => <td key={i} className={`${td} text-center font-semibold tabular-nums`}>{l.length}</td>)}
              <td className={`${td} text-center font-semibold tabular-nums`}>{total}</td>
              <td className={td} />
            </tr>
          </tbody>
        </table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Content pillar mix">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={th}>Content Pillar</th>
                <th className={`${th} w-[110px] text-right`}>Planned Posts</th>
                <th className={`${th} w-[160px]`}>Share</th>
              </tr>
            </thead>
            <tbody>
              {pillars.map(({ pillar, n }) => (
                <tr key={pillar?.id || 'none'}>
                  <td className={td}>
                    <span className="flex items-center gap-1.5"><PillarDot pillar={pillar} fallback="#e2e8f0" /> {pillar?.name || 'Uncategorized'}</span>
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{n}</td>
                  <td className={td}>
                    <div className="mb-1 text-right text-xs tabular-nums text-slate-600">{pct(n, total)}%</div>
                    <Bar value={pct(n, total)} color={pillar?.color} />
                  </td>
                </tr>
              ))}
              {!pillars.length && <tr><td className={`${td} text-slate-500`} colSpan={3}>No posts planned this year yet.</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card title="Campaign objective mix">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={th}>Objective</th>
                <th className={`${th} w-[110px] text-right`}>Planned Posts</th>
                <th className={`${th} w-[160px]`}>Share</th>
              </tr>
            </thead>
            <tbody>
              {objectives.map((o) => (
                <tr key={o.name}>
                  <td className={`${td} ${o.muted ? 'text-slate-500 italic' : ''}`}>{o.name}</td>
                  <td className={`${td} text-right tabular-nums`}>{o.n}</td>
                  <td className={td}>
                    <div className="mb-1 text-right text-xs tabular-nums text-slate-600">{pct(o.n, total)}%</div>
                    <Bar value={pct(o.n, total)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
