// Switch between the FBS apps: Content Calendar (this one), FBS Scrappy (lead generator)
// and FBS Task Management. Each other app is its own website; set its address with
// VITE_SCRAPPY_URL / VITE_TASKS_URL. Until then it shows as "Not connected yet".
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, Check, ChevronsUpDown, ListTodo, Radar } from 'lucide-react';

const APPS = [
  { id: 'calendar', name: 'Content Calendar', blurb: 'Plan, approve and report posts', icon: CalendarDays, color: '#921259', current: true },
  { id: 'scrappy', name: 'FBS Scrappy', blurb: 'Find and track new leads', icon: Radar, color: '#0f766e', url: import.meta.env.VITE_SCRAPPY_URL },
  { id: 'tasks', name: 'FBS Task Management', blurb: 'The team’s tasks and deadlines', icon: ListTodo, color: '#b45309', url: import.meta.env.VITE_TASKS_URL },
];

function AppIcon({ app, size = 'h-8 w-8' }) {
  const Icon = app.icon;
  return (
    <span className={`flex ${size} shrink-0 items-center justify-center rounded-lg text-white shadow-sm`} style={{ background: app.color }}>
      <Icon className="h-4 w-4" />
    </span>
  );
}

/** Wraps the sidebar's top (the "Content Calendar" name) in a button that opens the app list. */
export default function AppSwitcher({ children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch app"
        className="-mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center gap-1 rounded-lg px-1.5 py-1 text-left hover:bg-slate-100"
      >
        <span className="min-w-0 flex-1">{children}</span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div role="menu" aria-label="FBS apps" className="card absolute top-full left-0 z-50 mt-1.5 w-[17rem] p-1.5 shadow-xl">
          <div className="px-2 pt-1 pb-1.5 text-[11px] font-medium tracking-[0.08em] text-slate-500 uppercase">FBS apps</div>
          {APPS.map((app) => {
            const body = (
              <>
                <AppIcon app={app} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800">{app.name}</span>
                  <span className="block text-xs text-slate-500">{app.current ? app.blurb : app.url ? app.blurb : 'Not connected yet'}</span>
                </span>
                {app.current ? (
                  <Check className="h-4 w-4 shrink-0 text-brand-600" aria-label="You are here" />
                ) : app.url ? (
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />
                ) : null}
              </>
            );
            const cls = 'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left';
            if (app.current) {
              return (
                <div key={app.id} role="menuitem" aria-current="true" className={`${cls} bg-brand-50`}>
                  {body}
                </div>
              );
            }
            return app.url ? (
              <a key={app.id} role="menuitem" href={app.url} className={`${cls} hover:bg-slate-100`}>
                {body}
              </a>
            ) : (
              <div key={app.id} role="menuitem" aria-disabled="true" className={`${cls} cursor-not-allowed opacity-60`}>
                {body}
              </div>
            );
          })}
          <div className="mt-1 border-t border-slate-100 px-2 pt-2 pb-1 text-[11px] leading-snug text-slate-500">One FBS login for all three apps.</div>
        </div>
      )}
    </div>
  );
}
