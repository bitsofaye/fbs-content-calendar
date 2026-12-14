// Shown in the middle of the screen when the FBS team opens a different client's calendar,
// so nobody edits the wrong client by mistake. Goes away by itself, or on a click / Esc.
import { useEffect } from 'react';
import { CalendarDays } from 'lucide-react';
import { ClientMark } from './ui';

export default function CalendarSwitchNotice({ client, onClose, duration = 2800 }) {
  useEffect(() => {
    const t = setTimeout(onClose, duration);
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, duration]);

  const color = client.brandColor || '#921259';
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]" onMouseDown={onClose} role="status" aria-live="assertive">
      <div
        className="card relative w-full max-w-sm animate-[confirm-pop_.18s_ease-out] overflow-hidden px-6 pt-7 pb-5 text-center shadow-2xl"
        style={{ borderTop: `5px solid ${color}` }}
      >
        <div className="mx-auto mb-3 flex justify-center">
          <ClientMark client={client} size="h-16 w-16" />
        </div>
        <p className="flex items-center justify-center gap-1.5 text-xs font-medium tracking-[0.08em] text-slate-500 uppercase">
          <CalendarDays className="h-3.5 w-3.5" /> You switched calendars
        </p>
        <p className="mt-1.5 text-sm text-slate-600">You are now viewing</p>
        <h2 className="mt-0.5 text-xl font-semibold break-words" style={{ color }}>{client.name}’s calendar</h2>
        <p className="mt-4 text-[11px] text-slate-400">Click anywhere to continue</p>
        {/* time left before it closes by itself */}
        <span
          className="absolute bottom-0 left-0 h-1 origin-left animate-[notice-timer_linear_forwards]"
          style={{ width: '100%', background: color, animationDuration: `${duration}ms` }}
        />
      </div>
    </div>
  );
}
