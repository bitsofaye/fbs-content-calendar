// A period picker shared by the posts recap and the Results page:
// This week · This month · This year · Custom range (with arrows to step to the previous/next period).
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, formatDate, monthBounds, monthKey, monthLabel, shiftMonth, todayISO, weekOf } from '../lib/dates';

export const PRESETS = [
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'year', label: 'This year' },
  { id: 'custom', label: 'Custom range' },
];

/** The from/to dates and a readable label for a period. `anchor` is any day inside it. */
export function periodRange({ preset, anchor, from, to }) {
  const a = anchor || todayISO();
  if (preset === 'week') {
    const w = weekOf(a);
    return { from: w[0], to: w[6], label: `${formatDate(w[0], { withDay: false })} – ${formatDate(w[6], { withDay: false, withYear: true })}` };
  }
  if (preset === 'year') {
    const y = a.slice(0, 4);
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: y };
  }
  if (preset === 'custom') {
    const f = from || monthBounds(monthKey(a)).from;
    const t = to && to >= f ? to : f;
    return { from: f, to: t, label: `${formatDate(f, { withDay: false, withYear: true })} – ${formatDate(t, { withDay: false, withYear: true })}` };
  }
  const b = monthBounds(monthKey(a));
  return { from: b.from, to: b.to, label: monthLabel(monthKey(a)) };
}

/** Move a period back or forward by one of itself. */
export function shiftPeriod(value, delta) {
  const a = value.anchor || todayISO();
  if (value.preset === 'week') return { ...value, anchor: addDays(a, 7 * delta) };
  if (value.preset === 'year') return { ...value, anchor: `${Number(a.slice(0, 4)) + delta}${a.slice(4)}` };
  if (value.preset === 'month') return { ...value, anchor: `${shiftMonth(monthKey(a), delta)}-01` };
  return value;
}

export const defaultPeriod = (preset = 'month') => ({ preset, anchor: todayISO() });

/** value = { preset, anchor, from?, to? } */
export default function RangePicker({ value, onChange, className = '' }) {
  const r = periodRange(value);
  const isCurrent = value.preset !== 'custom' && periodRange({ ...value, anchor: todayISO() }).from === r.from;
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <div role="group" aria-label="Period" className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={value.preset === p.id}
            onClick={() => onChange(p.id === 'custom' ? { preset: 'custom', anchor: value.anchor, from: r.from, to: r.to } : { preset: p.id, anchor: todayISO() })}
            className={`cursor-pointer rounded-md px-2.5 py-1 whitespace-nowrap ${value.preset === p.id ? 'bg-brand-700 font-medium text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {value.preset === 'custom' ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
          <input
            type="date"
            className="input h-8 w-auto py-1 text-xs"
            aria-label="From"
            value={r.from}
            onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value, to: value.to && value.to < e.target.value ? e.target.value : value.to })}
          />
          <span>to</span>
          <input
            type="date"
            className="input h-8 w-auto py-1 text-xs"
            aria-label="To"
            min={r.from}
            value={r.to}
            onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
          />
        </div>
      ) : (
        <div className="flex items-center gap-0.5">
          <button type="button" className="btn-ghost p-1" onClick={() => onChange(shiftPeriod(value, -1))} aria-label={`Previous ${value.preset}`}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[8.5rem] text-center text-sm font-semibold text-slate-700">{r.label}</span>
          <button type="button" className="btn-ghost p-1" onClick={() => onChange(shiftPeriod(value, 1))} aria-label={`Next ${value.preset}`}>
            <ChevronRight className="h-4 w-4" />
          </button>
          {!isCurrent && (
            <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => onChange({ ...value, anchor: todayISO() })}>
              Back to now
            </button>
          )}
        </div>
      )}
    </div>
  );
}
