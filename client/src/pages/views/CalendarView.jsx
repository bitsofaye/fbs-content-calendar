import { useMemo } from 'react';
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { MessageSquare, Plus } from 'lucide-react';
import { useBulkUpdate } from '../../api/hooks';
import { STATUS, WEEKDAYS } from '../../lib/constants';
import { solutionColor } from '../../lib/solutions';
import { monthGrid, todayISO, weekday, weekOf } from '../../lib/dates';
import { PH_HOLIDAYS } from '../../lib/holidays';
import { PillarDot, PlacementChips } from '../../components/ui';

function tint(hex, alpha = 0.18) {
  const h = (hex || '#94a3b8').replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Each post in a day box shows: Featured solution · Content topic · Content format · Status · Approver
// colored by the featured solution (the Master Calendar's colors); posts without one use their pillar's color
function PostChip({ post, onOpen, draggable, compact }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: post.id, data: { post }, disabled: !draggable });
  const sol = solutionColor(post.featuredSolution);
  const color = sol?.fg || post.pillar?.color || '#94a3b8';
  const status = STATUS[post.status];
  const style = {
    background: sol ? sol.bg : tint(color),
    borderLeftColor: color,
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.85 : 1,
  };
  const approver = post.approver?.name || post.approverName;
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(post);
      }}
      title={[post.featuredSolution, post.title, post.format, status?.label, approver && `Approver: ${approver}`].filter(Boolean).join(' · ')}
      className={`group min-w-0 cursor-pointer overflow-hidden break-words rounded-md border-l-[3px] px-1.5 py-1 text-[11px] leading-tight text-slate-800 shadow-xs hover:ring-1 hover:ring-slate-300 ${draggable ? 'touch-none' : ''} ${isDragging ? 'shadow-lg' : ''}`}
    >
      {/* 1. featured solution */}
      <div className="truncate text-[10px] font-bold tracking-wide uppercase" style={{ color }}>
        {post.featuredSolution || <span className="font-medium normal-case text-slate-400">No featured solution</span>}
      </div>
      {/* 2. content topic */}
      <div className={`mt-0.5 font-semibold text-slate-900 ${compact ? 'line-clamp-2' : 'line-clamp-3'}`}>
        {post.kind === 'AD' && <b className="text-fuchsia-700">AD · </b>}
        {post.time && <span className="font-normal text-slate-500">{post.time} </span>}
        {post.title}
      </div>
      {/* 3. format */}
      <div className="mt-1 truncate text-[10px] text-slate-600">
        <span className="text-slate-500">Format:</span> <span className="font-medium text-slate-700">{post.format || '—'}</span>
      </div>
      {/* 4. status */}
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {status && (
          <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[10px] font-medium ring-1 ring-inset ${status.cls}`}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: status.dot }} />
            {status.label}
          </span>
        )}
        {!compact && post._count?.commentList > 0 && (
          <span className="ml-auto inline-flex items-center gap-0.5 text-[10px] text-slate-500">
            <MessageSquare className="h-2.5 w-2.5" />
            {post._count.commentList}
          </span>
        )}
      </div>
      {/* 5. approver */}
      {approver && (
        <div className="mt-1 truncate text-[10px] text-slate-600">
          <span className="text-slate-500">Approver:</span> <span className="font-medium text-slate-700">{approver}</span>
        </div>
      )}
    </div>
  );
}

function DayCell({ date, inMonth, posts, onOpen, onCreate, isAdmin, canCreate, tall, weekdayPillar }) {
  const { setNodeRef, isOver } = useDroppable({ id: date, disabled: !isAdmin });
  const isToday = date === todayISO();
  const holiday = PH_HOLIDAYS[date];
  const dayNum = Number(date.slice(8));
  const create = () => onCreate({ date, pillarId: weekdayPillar?.id });
  return (
    <div
      ref={setNodeRef}
      // clicking an empty part of the day opens a new post on that date (posts stop the click themselves)
      onClick={() => canCreate && create()}
      className={`group relative flex min-w-0 flex-col gap-1 border-r border-b border-slate-200 p-1.5 ${tall ? 'min-h-[420px]' : 'min-h-[120px]'} ${
        inMonth ? 'bg-white' : 'bg-slate-50/70'
      } ${canCreate ? 'cursor-pointer hover:bg-brand-50/40' : ''} ${isOver ? 'bg-brand-50 ring-2 ring-brand-500 ring-inset' : ''}`}
    >
      <div className="flex items-center gap-1">
        <span
          className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${
            isToday ? 'bg-brand-600 text-white' : inMonth ? 'text-slate-700' : 'text-slate-500'
          }`}
        >
          {dayNum}
        </span>
        {holiday && <span className="truncate rounded bg-rose-50 px-1 text-[10px] font-medium text-rose-700" title={holiday}>{holiday}</span>}
      </div>
      <div className="flex flex-col gap-1">
        {posts.map((p) => (
          <PostChip key={p.id} post={p} onOpen={onOpen} draggable={isAdmin} compact={!tall && posts.length > 3} />
        ))}
      </div>
      {canCreate && (
        // a light "+" in the middle of the free space: bigger on an empty day, smaller under existing posts
        <div className="flex flex-1 items-center justify-center py-0.5">
          <button
            type="button"
            className={`flex cursor-pointer items-center justify-center rounded-full border border-dashed border-brand-200 bg-brand-50/70 text-brand-600 opacity-50 transition group-hover:opacity-100 hover:border-brand-500 hover:bg-brand-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-80 ${
              posts.length ? 'h-6 w-6' : 'h-9 w-9'
            }`}
            title={`Add a post on ${date}`}
            aria-label={`Add a post on ${date}`}
            onClick={(e) => {
              e.stopPropagation();
              create();
            }}
          >
            <Plus className={posts.length ? 'h-3.5 w-3.5' : 'h-5 w-5'} />
          </button>
        </div>
      )}
    </div>
  );
}

// Phones: a simple day-by-day list instead of a 7-column grid that needs sideways scrolling
function Agenda({ weeks, month, mode, byDate, onOpen, onCreate, canCreate, weekdayPillars }) {
  const today = todayISO();
  const days = weeks.flat().filter((d) => mode === 'week' || d.startsWith(month));
  // people who can add posts see every date (empty ones as a slim row to tap); others only days with posts
  const shown = canCreate ? days : days.filter((d) => byDate[d]?.length || d === today);
  if (!shown.length)
    return (
      <div className="card px-4 py-8 text-center text-sm text-slate-500">
        Nothing planned in this {mode === 'week' ? 'week' : 'month'} yet.
        {canCreate && (
          <div className="mt-3">
            <button className="btn-primary" onClick={() => onCreate({ date: days.includes(today) ? today : days[0] })}>
              <Plus className="h-4 w-4" /> Add post
            </button>
          </div>
        )}
      </div>
    );
  return (
    <div className="space-y-2">
      {shown.map((d) => {
        const list = byDate[d] || [];
        if (!list.length && canCreate && d !== today)
          return (
            <button
              key={d}
              type="button"
              onClick={() => onCreate({ date: d, pillarId: weekdayPillars[weekday(d)]?.id })}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white/60 px-3 py-2 text-left text-sm text-slate-500 hover:border-brand-200 hover:bg-brand-50"
            >
              <span className="w-16 shrink-0 font-medium text-slate-600">{WEEKDAYS[weekday(d)].slice(0, 3)}, {Number(d.slice(8))}</span>
              {PH_HOLIDAYS[d] && <span className="truncate rounded bg-rose-50 px-1.5 text-[10px] font-medium text-rose-700">{PH_HOLIDAYS[d]}</span>}
              <span className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-brand-200 bg-brand-50/70 text-brand-600">
                <Plus className="h-4 w-4" />
              </span>
            </button>
          );
        return (
          <section key={d} className="card overflow-hidden">
            <header className={`flex items-center gap-2 border-b border-slate-100 px-3 py-2 ${d === today ? 'bg-brand-50' : ''}`}>
              <span className={`text-sm font-semibold ${d === today ? 'text-brand-700' : 'text-slate-700'}`}>
                {WEEKDAYS[weekday(d)].slice(0, 3)}, {Number(d.slice(8))}
                {d === today && <span className="ml-1.5 text-xs font-medium">· Today</span>}
              </span>
              {PH_HOLIDAYS[d] && <span className="truncate rounded bg-rose-50 px-1.5 text-[10px] font-medium text-rose-700">{PH_HOLIDAYS[d]}</span>}
              {canCreate && (
                <button className="btn-ghost ml-auto px-2 py-1 text-xs" onClick={() => onCreate({ date: d, pillarId: weekdayPillars[weekday(d)]?.id })}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              )}
            </header>
            {list.length ? (
              <ul className="divide-y divide-slate-100">
                {list.map((p) => (
                  <li key={p.id}>
                    <button className="flex w-full cursor-pointer items-start gap-2 px-3 py-2.5 text-left hover:bg-slate-50" onClick={() => onOpen(p)}>
                      <span className="mt-1 h-3 w-1 shrink-0 rounded-full" style={{ background: solutionColor(p.featuredSolution)?.fg || p.pillar?.color || '#cbd5e1' }} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-800">
                          {p.kind === 'AD' && <b className="text-fuchsia-700">AD · </b>}
                          {p.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          {p.featuredSolution ? (
                            <span className="rounded px-1.5 text-[11px] font-semibold" style={{ background: solutionColor(p.featuredSolution).bg, color: solutionColor(p.featuredSolution).fg }}>{p.featuredSolution}</span>
                          ) : (
                            <span className="text-xs text-slate-400">No featured solution</span>
                          )}
                          <span className="text-xs text-slate-500">Format: <span className="font-medium text-slate-700">{p.format || '—'}</span></span>
                          {STATUS[p.status] && (
                            <span className={`inline-flex items-center gap-1 rounded-full px-1.5 text-[11px] font-medium ring-1 ring-inset ${STATUS[p.status].cls}`}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[p.status].dot }} />
                              {STATUS[p.status].label}
                            </span>
                          )}
                          <PlacementChips placements={p.placements} size="xs" />
                        </span>
                        {(p.approver?.name || p.approverName) && (
                          <span className="mt-1 block text-xs text-slate-500">
                            Approver: <span className="font-medium text-slate-700">{p.approver?.name || p.approverName}</span>
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-3 text-xs text-slate-500">Nothing planned today.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default function CalendarView({ client, posts, ideas, month, day, isAdmin, canCreate, onOpen, onCreate, mode }) {
  const bulk = useBulkUpdate();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const weeks = mode === 'week' ? [weekOf(day)] : monthGrid(month).weeks;

  const byDate = useMemo(() => {
    const m = {};
    for (const p of posts) (m[p.date] ||= []).push(p);
    return m;
  }, [posts]);

  const weekdayPillars = useMemo(() => {
    const m = {};
    for (const p of client.pillars || []) if (p.weekday !== null && p.weekday !== undefined && p.active) m[p.weekday] = p;
    return m;
  }, [client.pillars]);

  const inView = mode === 'week' ? posts : posts.filter((x) => x.date?.startsWith(month));
  const solutions = [...new Set(inView.map((x) => x.featuredSolution).filter(Boolean))].sort();
  const legend = solutions.length ? [] : (client.pillars || []).filter((p) => p.active && posts.some((x) => x.pillarId === p.id));

  function onDragEnd({ active, over }) {
    if (!over) return;
    const post = active.data.current.post;
    if (over.id === post.date) return;
    bulk.mutate([{ id: post.id, data: { date: over.id, ...(post.status === 'IDEA' ? { status: 'IN_PROGRESS' } : {}) } }]);
  }

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="sm:hidden">
        <Agenda weeks={weeks} month={month} mode={mode} byDate={byDate} onOpen={onOpen} onCreate={onCreate} canCreate={canCreate} weekdayPillars={weekdayPillars} />
      </div>
      <div className="hidden sm:block">
      {(solutions.length > 0 || legend.length > 0) && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          <span className="font-semibold tracking-wide text-slate-500 uppercase">Key:</span>
          {solutions.map((n) => (
            <span key={n} className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm ring-1" style={{ background: solutionColor(n).bg, '--tw-ring-color': solutionColor(n).fg }} />
              {n}
            </span>
          ))}
          {solutions.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-rose-50 ring-1 ring-rose-300" /> Holiday / occasion
            </span>
          )}
          {legend.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1.5">
              <PillarDot pillar={p} className="h-3 w-3 rounded-sm ring-1 ring-black/10" emojiClass="text-sm" />
              {p.name}
            </span>
          ))}
        </div>
      )}
      <div className="flex items-start gap-3">
        {/* all 7 days always fit the width (no sideways scrolling that hides Friday and Saturday) */}
        <div className="card min-w-0 flex-1 overflow-hidden">
          <div>
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
              {WEEKDAYS.map((w, i) => (
                <div key={w} className="min-w-0 truncate border-r border-slate-200 px-2 py-2 last:border-r-0">
                  {w}
                  {weekdayPillars[i] && (
                    <span className="mt-0.5 flex items-center gap-1 text-[10px] font-medium tracking-normal text-slate-500 normal-case">
                      <PillarDot pillar={weekdayPillars[i]} className="h-2 w-2 rounded-sm" emojiClass="text-xs" />
                      <span className="truncate">{weekdayPillars[i].name}</span>
                    </span>
                  )}
                </div>
              ))}
            </div>
            {weeks.map((week) => (
              <div key={week[0]} className="grid grid-cols-7 [&>*:nth-child(7n)]:border-r-0">
                {week.map((date) => (
                  <DayCell
                    key={date}
                    date={date}
                    inMonth={mode === 'week' || date.startsWith(month)}
                    posts={byDate[date] || []}
                    onOpen={onOpen}
                    onCreate={onCreate}
                    isAdmin={isAdmin}
                    canCreate={canCreate}
                    tall={mode === 'week'}
                    weekdayPillar={weekdayPillars[weekday(date)]}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {canCreate && (
        <p className="mt-2 text-xs text-slate-500">
          {isAdmin ? 'Tip: drag a post to another day to reschedule. ' : ''}Click a day (or its +) to add a post on that date.
        </p>
      )}
      </div>
    </DndContext>
  );
}
