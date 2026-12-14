// Posts recap on the calendar pages: how many posts in a period, where they are in the process,
// which platforms and pillars. For FBS and for client logins.
import { useState } from 'react';
import { ChevronDown, ClipboardList } from 'lucide-react';
import { useClientDashboard } from '../api/hooks';
import { PLACEMENT, STATUSES } from '../lib/constants';
import { fmtNumber, Spinner } from './ui';
import PillarMix from './PillarMix';
import RangePicker, { defaultPeriod, periodRange } from './RangePicker';

const PHASES = [
  { id: 'live', label: 'Published', color: '#16a34a' },
  { id: 'ready', label: 'Approved / scheduled', color: '#0d9488' },
  { id: 'review', label: 'Waiting for approval', color: '#d97706' },
  { id: 'production', label: 'Being made', color: '#0284c7' },
  { id: 'ideas', label: 'Ideas with a date', color: '#94a3b8' },
];

const openKey = 'cc.recapOpen';
const readOpen = () => {
  try {
    return localStorage.getItem(openKey) === '1';
  } catch {
    return false;
  }
};

export default function PostsRecap({ client }) {
  const [open, setOpen] = useState(readOpen);
  const [period, setPeriod] = useState(() => defaultPeriod('month'));
  const range = periodRange(period);
  const { data: d, isFetching } = useClientDashboard(open ? client.id : null, { from: range.from, to: range.to });

  const toggle = () =>
    setOpen((v) => {
      try {
        localStorage.setItem(openKey, v ? '0' : '1');
      } catch {
        /* storage blocked */
      }
      return !v;
    });

  const phaseCounts = Object.fromEntries(PHASES.map((p) => [p.id, 0]));
  for (const s of STATUSES) phaseCounts[s.phase] = (phaseCounts[s.phase] || 0) + (d?.byStatus?.[s.value] || 0);
  const total = d?.totals?.total || 0;
  const platforms = Object.entries(d?.placementMix || {}).sort((a, b) => b[1] - a[1]);
  const platformMax = Math.max(1, ...platforms.map(([, n]) => n));

  return (
    <section className="card overflow-hidden">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left hover:bg-slate-50"
      >
        <ClipboardList className="h-4 w-4 text-brand-600" />
        <span className="text-sm font-semibold text-brand-700">Posts recap</span>
        {open && d && <span className="text-xs text-slate-500">· {range.label} · {total} post{total === 1 ? '' : 's'}</span>}
        {open && isFetching && <Spinner className="h-3.5 w-3.5" />}
        <ChevronDown className={`ml-auto h-4 w-4 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-slate-100 px-4 py-3">
          <RangePicker value={period} onChange={setPeriod} />
          {!d ? (
            <div className="flex justify-center py-6"><Spinner className="h-5 w-5" /></div>
          ) : !total ? (
            <p className="py-4 text-center text-sm text-slate-500">No posts in {range.label}.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label="Total posts" value={total} strong />
                {PHASES.map((p) => (
                  <Stat key={p.id} label={p.label} value={phaseCounts[p.id]} color={p.color} />
                ))}
              </div>
              {/* the share of each phase as one bar */}
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                {PHASES.map((p) => phaseCounts[p.id] > 0 && (
                  <span key={p.id} style={{ width: `${(phaseCounts[p.id] / total) * 100}%`, background: p.color }} title={`${p.label}: ${phaseCounts[p.id]}`} />
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <PillarMix mix={d.pillarMix} total={total} title="Posts per pillar" />
                {platforms.length > 0 && (
                  <div className="card px-4 py-3">
                    <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500">
                      <span>Posts per platform</span>
                      {d.totals.ads > 0 && <span>{d.totals.ads} ad{d.totals.ads === 1 ? '' : 's'}</span>}
                    </div>
                    <ul className="space-y-1.5">
                      {platforms.map(([k, n]) => (
                        <li key={k} className="grid grid-cols-[110px_1fr_32px] items-center gap-2 text-xs">
                          <span className="truncate text-slate-600">{PLACEMENT[k]?.label || k}</span>
                          <span className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <span className="block h-full rounded-full" style={{ width: `${(n / platformMax) * 100}%`, background: PLACEMENT[k]?.color || '#94a3b8' }} />
                          </span>
                          <span className="text-right font-medium tabular-nums">{n}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {(d.metrics?.reach || d.metrics?.engagement) ? (
                <p className="text-xs text-slate-500">
                  Results so far: <b className="text-slate-700">{fmtNumber(d.metrics.reach)}</b> reach · <b className="text-slate-700">{fmtNumber(d.metrics.engagement)}</b> engagement. See the Results page for details.
                </p>
              ) : null}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, color, strong }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${strong ? 'border-brand-200 bg-brand-50' : 'border-slate-200'}`}>
      <div className="flex items-start gap-1.5 text-[11px] leading-tight text-slate-500">
        {color && <span className="mt-[3px] h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />}
        <span>{label}</span>
      </div>
      <div className={`text-xl font-semibold tabular-nums ${strong ? 'text-brand-700' : 'text-slate-800'}`}>{value}</div>
    </div>
  );
}
