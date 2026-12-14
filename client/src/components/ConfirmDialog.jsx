// A warning pop-up in the middle of the screen, in place of the browser's confirm() box (which
// shows small at the top of the window and is easy to click through by accident).
// Use: if (!(await askConfirm('Delete this post?'))) return;
//      askConfirm({ title, message, confirmLabel, tone: 'danger' | 'warning' })
// "Cancel" has the focus, so an accidental Enter / double click does not go ahead.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

let show = null; // set by <ConfirmHost />

export function askConfirm(opts) {
  const o = typeof opts === 'string' ? { message: opts } : opts;
  // the host is mounted once in main.jsx; fall back to the browser box just in case
  if (!show) return Promise.resolve(window.confirm(o.message));
  return new Promise((resolve) => show({ ...o, resolve }));
}

const DANGER = /\b(delete|remove|archive|disable|discard|for good|cannot be undone)\b/i;

export function ConfirmHost() {
  const [req, setReq] = useState(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    show = (r) =>
      setReq((prev) => {
        prev?.resolve(false); // a second ask replaces the first
        return r;
      });
    return () => {
      show = null;
    };
  }, []);

  const close = (ok) => {
    req?.resolve(ok);
    setReq(null);
  };

  useEffect(() => {
    if (!req) return;
    cancelRef.current?.focus();
    // capture first, so the page behind (a post pop-up, a menu) doesn't also react to Escape
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  if (!req) return null;
  const danger = req.tone ? req.tone === 'danger' : DANGER.test(`${req.title || ''} ${req.message || ''}`);
  const title = req.title || (danger ? 'Are you sure?' : 'Please confirm');
  const confirmLabel = req.confirmLabel || (danger ? 'Yes, continue' : 'Continue');

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]" onMouseDown={() => close(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-msg"
        className={`card w-full max-w-md animate-[confirm-pop_.15s_ease-out] border-t-4 ${danger ? 'border-t-red-500' : 'border-t-amber-500'} p-6 text-center shadow-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${danger ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'}`}>
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h2 id="confirm-title" className="text-lg font-semibold text-slate-900">{title}</h2>
        <p id="confirm-msg" className="mt-2 whitespace-pre-line text-sm text-slate-600">{req.message}</p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <button ref={cancelRef} type="button" className="btn-secondary min-w-[120px] justify-center" onClick={() => close(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={`${danger ? 'btn-danger' : 'btn bg-amber-600 text-white hover:bg-amber-700'} min-w-[120px] justify-center`}
            onClick={() => close(true)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
