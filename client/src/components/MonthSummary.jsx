// Top of the Calendar: the month at a glance, like the header of the Marketing Master Calendar's "Monthly Calendar" tab.
// Theme of the month, the featured solution, and how many posts are planned, published, in progress and waiting for approval.
// The numbers can be clicked to see those posts as a list. For FBS and for client logins.
import { useState } from 'react';
import { CheckCircle2, Clock, Hammer, CalendarRange, Sparkles, Star } from 'lucide-react';
import { usePosts } from '../api/hooks';
import { monthBounds, monthLabel } from '../lib/dates';
import { mainSolution, solutionColor } from '../lib/solutions';
import { RecapList } from './PostsRecap';

const NONE = [];

const BOXES = [
  { id: 'planned', label: 'Planned posts', icon: CalendarRange, color: 'var(--color-brand-600)', statuses: null },
  { id: 'published', label: 'Published', icon: CheckCircle2, color: '#16a34a', statuses: ['PUBLISHED', 'BOOSTED'] },
  { id: 'progress', label: 'In progress', icon: Hammer, color: '#0284c7', statuses: ['IN_PROGRESS', 'CREATED', 'EDITED', 'TO_EDIT'] },
  { id: 'approval', label: 'For approval', icon: Clock, color: '#d97706', statuses: ['FOR_APPROVAL'] },
];

export default function MonthSummary({ client, month, theme, onOpen }) {
  const bounds = monthBounds(month);
  const { data: posts = NONE, isLoading } = usePosts({ clientId: client.id, from: bounds.from, to: bounds.to });
  const [listing, setListing] = useState(null);

  const count = (b) => (b.statuses ? posts.filter((p) => b.statuses.includes(p.status)).length : posts.length);
  const featured = theme?.featured || mainSolution(posts);
  const fromPosts = !theme?.featured && Boolean(featured);
  const sol = solutionColor(featured);
  const range = { from: bounds.from, to: bounds.to, label: monthLabel(month) };

  return (
    <section className="card overflow-hidden">
      <div className="h-1 bg-gradient-to-r from-brand-700 to-brand-500" />
      <div className="grid gap-3 p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]">
        {/* theme of the month */}
        <div className="min-w-0 rounded-lg border border-slate-200 px-3 py-2.5 sm:col-span-2 xl:col-span-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <Sparkles className="h-3.5 w-3.5 text-brand-600" /> Theme of the month
          </div>
          <div className="mt-0.5 text-base leading-snug font-semibold break-words text-brand-700">
            {theme?.title || <span className="font-normal text-slate-400">No theme set for {monthLabel(month)}</span>}
          </div>
          {theme?.weeklyFocus?.length > 0 && (
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600">
              {theme.weeklyFocus.map((w) => (
                <li key={w.week}><span className="font-semibold text-slate-700">W{w.week}:</span> {w.focus}</li>
              ))}
            </ul>
          )}
          {theme?.notes && <p className="mt-1 text-xs text-slate-500">{theme.notes}</p>}
        </div>

        {/* featured solution */}
        <div className="min-w-0 rounded-lg border px-3 py-2.5 sm:col-span-2 xl:col-span-1" style={sol ? { background: sol.bg, borderColor: 'transparent' } : undefined}>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <Star className="h-3.5 w-3.5" style={{ color: sol?.fg }} /> Featured
          </div>
          <div className="mt-0.5 text-base leading-snug font-semibold break-words" style={{ color: sol?.fg }}>
            {featured || <span className="font-normal text-slate-400">—</span>}
          </div>
          {fromPosts && <p className="mt-0.5 text-[11px] text-slate-600">Featured in most posts this month</p>}
        </div>

        {/* the numbers: click to see the posts */}
        {BOXES.map((b) => {
          const n = count(b);
          return (
            <button
              key={b.id}
              type="button"
              disabled={isLoading || !n}
              onClick={() => setListing(b)}
              title={n ? `See the ${n} post${n === 1 ? '' : 's'}` : undefined}
              className="group min-w-0 rounded-lg border border-slate-200 px-3 py-2.5 text-left transition enabled:cursor-pointer enabled:hover:border-slate-400 enabled:hover:shadow-sm focus-visible:outline-2 focus-visible:outline-brand-500"
              style={{ borderTop: `3px solid ${b.color}` }}
            >
              <div className="flex items-center gap-1.5 text-[11px] leading-tight font-semibold tracking-wide text-slate-500 uppercase">
                <b.icon className="h-3.5 w-3.5 shrink-0" style={{ color: b.color }} /> {b.label}
              </div>
              <div className={`mt-0.5 text-2xl font-semibold tabular-nums ${n ? 'underline decoration-slate-300 decoration-dotted underline-offset-4' : ''}`} style={{ color: n ? b.color : '#94a3b8' }}>
                {isLoading ? '…' : n}
              </div>
            </button>
          );
        })}
      </div>
      {listing && (
        <RecapList
          client={client}
          range={range}
          phase={listing.statuses ? { label: listing.label, color: listing.color, statuses: listing.statuses } : null}
          onClose={() => setListing(null)}
          onOpen={(p) => {
            setListing(null);
            onOpen(p);
          }}
        />
      )}
    </section>
  );
}
