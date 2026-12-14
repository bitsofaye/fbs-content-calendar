// The first-time tour: a short walk through the menu and top bar, one highlighted part at a time.
// It starts by itself on a new login's first visit to the Dashboard, and anyone can replay it
// from the "?" in the top bar. Each step points at an element marked data-tour="<name>"; when that
// part isn't on screen (e.g. the menu is folded away on a phone) it points at the menu button,
// or shows the step in the middle of the screen.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

const START_EVENT = 'cc-start-tour';
/** Replays the tour (from the "?" button, or anywhere else). */
export const startTour = () => window.dispatchEvent(new Event(START_EVENT));

const seenKey = (id) => `cc_tour_done_${id}`;
const seenHere = (id) => {
  try {
    return localStorage.getItem(seenKey(id)) === '1';
  } catch {
    return false;
  }
};

const PHONE_NOTE = 'On a phone, tap the menu button (☰) at the top left to find it.';

function clientSteps(user) {
  const first = (user?.name || '').trim().split(/\s+/)[0];
  return [
    { title: `Welcome${first ? `, ${first}` : ''}!`, body: `This is ${user?.client?.name ? `${user.client.name}'s` : 'your'} content calendar from FBS. Here you can see every post planned for you, review and approve them, and share ideas. This quick tour takes about a minute.` },
    { target: 'dashboard', menu: true, title: 'Your dashboard', body: 'Your home page: what is waiting for your approval, what is coming up next, and how this month is going.' },
    { target: 'approvals', menu: true, title: 'Approvals', body: 'When FBS sends you a post to review, it shows up here (the number tells you how many are waiting). Open a post, then choose Approve, Request changes or Reject. For changes, tell us what to edit in a short comment.' },
    { target: 'today', menu: true, title: "What's today", body: 'The posts going out today, with their captions and designs, at a glance.' },
    { target: 'plan', menu: true, title: 'Calendar and content plan', body: 'See every post by date in the Calendar, or as a table in the Content plan. Click any post to open it: the caption, the design, the files and the discussion with FBS.' },
    { target: 'ideas', menu: true, title: 'Ideas and files', body: 'Share post ideas in the Idea bank, and find the Drive folders and file links for your materials.' },
    { target: 'report', menu: true, title: 'Results', body: 'How your posts performed each month: reach, engagement and more.' },
    { target: 'bell', title: 'Notifications', body: 'The bell tells you when a post is waiting for you, when someone mentions you with @, and when there are replies. Click it to see them all.' },
    { title: 'Talking with FBS', body: 'Inside a post, open the Discussion tab to leave a comment. Type @ and a name to mention someone, so they get notified.' },
    { target: 'theme', title: 'Day or night', body: 'Switch between day and night mode, whichever is easier on your eyes.' },
    { target: 'account', menu: true, title: 'Your account', body: 'Change your password, and choose whether you also get notifications by email.' },
    { target: 'help', title: "You're all set!", body: 'Want to see this tour again? Click this ? button anytime.' },
  ];
}

function adminSteps(user) {
  const first = (user?.name || '').trim().split(/\s+/)[0];
  return [
    { title: `Welcome${first ? `, ${first}` : ''}!`, body: 'This is the FBS Content Calendar: where we plan every client’s posts, send them for approval, and track results. This quick tour shows you around in about a minute.' },
    { target: 'dashboard', menu: true, title: 'Dashboard', body: 'Everything across all clients on one page: what is due, what is waiting for approval, posts sent back for edits, and ideas that need attention.' },
    { target: 'approvals', menu: true, title: 'Approvals', body: 'Posts waiting for your review, and posts a client sent back with changes to make.' },
    { target: 'calendars', menu: true, title: 'Calendars', body: 'Open a client’s calendar from here. The arrow lists every client, and you can pin the ones you use most. The search (Ctrl K) jumps straight to any client.' },
    { title: 'Inside a calendar', body: 'Each client has a Calendar, a Content plan (a table to fill in quickly), a Status board, the Idea bank, Drive and file links, and Results. Add a post with the + on a calendar day or with Add row in the Content plan, then open it and use Send for approval when it is ready for the client.' },
    { target: 'manage', menu: true, title: 'Manage', body: 'Set up clients (their colours and logo), content pillars and themes, user logins for the team and clients, and import posts from a CSV file.' },
    { target: 'bell', title: 'Notifications', body: 'The bell tells you when posts are assigned to you, when a client approves or asks for edits, and when someone mentions you with @.' },
    { target: 'theme', title: 'Day or night', body: 'Switch between day and night mode.' },
    { target: 'account', menu: true, title: 'Your account', body: 'Change your password, and choose whether you also get notifications by email.' },
    { target: 'help', title: "You're all set!", body: 'Want to see this tour again? Click this ? button anytime.' },
  ];
}

// the first visible element marked data-tour=name (the menu exists twice on phones: folded and open)
function findTarget(name) {
  if (!name) return null;
  for (const el of document.querySelectorAll(`[data-tour="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth) return el;
  }
  return null;
}

const PAD = 6; // space around the highlighted part
const GAP = 12; // space between it and the card
const CARD_W = 340;

// where the card goes: beside the part (menu items sit on the left), else below or above it
function placeCard(rect, cardH) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(CARD_W, vw - 32);
  const clampX = (x) => Math.max(16, Math.min(x, vw - w - 16));
  const clampY = (y) => Math.max(16, Math.min(y, vh - cardH - 16));
  if (!rect) return { left: (vw - w) / 2, top: Math.max(16, (vh - cardH) / 2), width: w };
  if (rect.right + PAD + GAP + w <= vw - 16) return { left: rect.right + PAD + GAP, top: clampY(rect.top + rect.height / 2 - cardH / 2), width: w };
  if (rect.bottom + PAD + GAP + cardH <= vh - 16) return { left: clampX(rect.left + rect.width / 2 - w / 2), top: rect.bottom + PAD + GAP, width: w };
  if (rect.top - PAD - GAP - cardH >= 16) return { left: clampX(rect.left + rect.width / 2 - w / 2), top: rect.top - PAD - GAP - cardH, width: w };
  return { left: clampX(rect.left - PAD - GAP - w), top: clampY(rect.top), width: w };
}

export default function Tour() {
  const { user, isAdmin, markTourDone } = useAuth();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const dashboardPath = isAdmin ? '/admin' : '/overview';
  const [step, setStep] = useState(-1); // -1: not running
  const [rect, setRect] = useState(null);
  const [usedMenu, setUsedMenu] = useState(false);
  const [cardH, setCardH] = useState(220);
  const cardRef = useRef(null);
  const nextRef = useRef(null);

  const steps = isAdmin ? adminSteps(user) : clientSteps(user);
  const current = step >= 0 ? steps[step] : null;

  // a new login's first page: the Dashboard, or for the FBS team the calendar they land on
  // (not when they arrive from a link to a post, e.g. in an email; it waits for a later visit)
  const landing = pathname === dashboardPath || (isAdmin && pathname.startsWith('/c/') && !search.includes('post='));
  useEffect(() => {
    if (!user || user.tourDone || seenHere(user.id) || !landing || step >= 0) return;
    const t = setTimeout(() => {
      // the tour walks the main menu, which shows in full on the Dashboard
      if (window.location.pathname !== dashboardPath) navigate(dashboardPath);
      setStep(0);
    }, 800); // let the page draw first
    return () => clearTimeout(t);
  }, [user, landing, dashboardPath, step, navigate]);

  // replay from the "?" button: start on the Dashboard, where the whole menu shows
  useEffect(() => {
    const onStart = () => {
      if (window.location.pathname !== dashboardPath) navigate(dashboardPath);
      setStep(0);
    };
    window.addEventListener(START_EVENT, onStart);
    return () => window.removeEventListener(START_EVENT, onStart);
  }, [dashboardPath, navigate]);

  const finish = useCallback(() => {
    setStep(-1);
    if (!user) return;
    try {
      localStorage.setItem(seenKey(user.id), '1');
    } catch {
      // private window: the server still remembers
    }
    if (!user.tourDone) {
      api.post('/auth/tour/done').then(() => markTourDone()).catch(() => {});
    }
  }, [user, markTourDone]);

  // keep the highlight on its part while the page loads, scrolls or resizes
  const target = current?.target;
  const viaMenu = Boolean(current?.menu);
  useLayoutEffect(() => {
    if (step < 0) return;
    let el = findTarget(target);
    let menu = false;
    if (!el && viaMenu) {
      el = findTarget('menu');
      menu = Boolean(el);
    }
    el?.scrollIntoView({ block: 'nearest' });
    setUsedMenu(menu);
    const measure = () => {
      const now = findTarget(target) || (viaMenu ? findTarget('menu') : null);
      const r = now?.getBoundingClientRect();
      setRect((prev) => {
        if (!r) return null;
        const next = { top: r.top, left: r.left, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
        return prev && ['top', 'left', 'width', 'height'].every((k) => Math.abs(prev[k] - next[k]) < 0.5) ? prev : next;
      });
      if (cardRef.current) setCardH(cardRef.current.offsetHeight);
    };
    measure();
    const timer = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', measure);
    };
  }, [step, target, viaMenu]);

  useEffect(() => {
    if (step >= 0) nextRef.current?.focus();
  }, [step]);

  // keys: → / Enter next, ← back, Esc closes
  useEffect(() => {
    if (step < 0) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        step < steps.length - 1 ? setStep(step + 1) : finish();
      } else if (e.key === 'ArrowLeft' && step > 0) {
        e.preventDefault();
        setStep(step - 1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [step, steps.length, finish]);

  if (!current) return null;
  const last = step === steps.length - 1;
  // night mode needs a deeper dim and a lighter outline for the highlighted part to stand out
  const dark = document.documentElement.classList.contains('dark');
  const dim = dark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(20, 10, 16, 0.55)';
  const outline = dark ? 'rgba(255, 255, 255, 0.85)' : 'var(--color-brand-400)';
  const pos = placeCard(rect, cardH);

  return createPortal(
    <div className="fixed inset-0 z-[90]" aria-live="polite">
      {/* the dimmed page, with a window cut around the highlighted part; clicks don't reach the page */}
      {rect ? (
        <div
          aria-hidden
          data-tour-spotlight
          className="pointer-events-none fixed rounded-xl transition-all duration-200"
          style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, boxShadow: `0 0 0 2px ${outline}, 0 0 0 9999px ${dim}` }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0" style={{ background: dim }} />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="card fixed p-4 shadow-xl transition-[top,left] duration-200"
        style={{ top: pos.top, left: pos.left, width: pos.width }}
      >
        <div className="flex items-start gap-2">
          {step === 0 && (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <Sparkles className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
              {step === 0 ? 'Quick tour' : `Step ${step} of ${steps.length - 1}`}
            </div>
            <h2 id="tour-title" className="mt-0.5 text-base font-semibold text-slate-800">
              {current.title}
            </h2>
          </div>
          <button type="button" className="btn-ghost -mt-1 -mr-1 p-1" onClick={finish} aria-label="Close the tour" title="Close the tour">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p id="tour-body" className="mt-2 text-sm leading-relaxed text-slate-600">
          {current.body}
          {usedMenu && <span className="mt-1.5 block text-slate-500">{PHONE_NOTE}</span>}
        </p>
        <div className="mt-3 flex items-center gap-1" aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-4 bg-brand-500' : 'w-1.5 bg-slate-200'}`} />
          ))}
        </div>
        <div className="mt-4 flex items-center gap-2">
          {!last && (
            <button type="button" className="cursor-pointer text-sm text-slate-500 hover:text-slate-800 hover:underline" onClick={finish}>
              Skip tour
            </button>
          )}
          <span className="flex-1" />
          {step > 0 && (
            <button type="button" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setStep(step - 1)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
          )}
          <button ref={nextRef} type="button" className="btn-primary px-3 py-1.5 text-sm" onClick={() => (last ? finish() : setStep(step + 1))}>
            {step === 0 ? 'Show me around' : last ? 'Done' : 'Next'} {!last && <ArrowRight className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
