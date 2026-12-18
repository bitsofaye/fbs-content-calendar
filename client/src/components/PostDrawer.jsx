import { useEffect, useMemo, useRef, useState } from 'react';
import { AtSign, Check, Copy, ExternalLink, FolderOpen, MessageSquare, Pencil, RotateCcw, Send, Trash2, X, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  useAddComment, useCreatePost, useDeleteComment, useEditComment, useDeletePost, useDuplicatePost, useMetricsStatus, usePost, useSubmitPost, useSyncPostMetrics, useUpdatePost, useUserOptions,
} from '../api/hooks';
import { BOOSTS, FEEDBACK, FORMATS, OBJECTIVES, PLACEMENTS, PLAN_FORMATS, STATUSES, STATUS } from '../lib/constants';
import { solutionColor, solutionOptions } from '../lib/solutions';
import { formatDate, formatDateTime } from '../lib/dates';
import { PillarTag, PlacementChips, Spinner, StatusBadge } from './ui';
import MaterialPreview from './MaterialPreview';
import NewPostPlanForm from './NewPostPlanForm';
import DrivePicker from './DrivePicker';
import { InAppLink } from './DriveViewer';
import { useStatusChange } from './StatusChange';
import { canReviewPost, REVIEW_STATUSES, statusBlock } from '../lib/workflow';
import { deepen } from '../lib/theme';
import { askConfirm } from './ConfirmDialog';

const EMPTY = {
  title: '', date: '', time: '', status: 'IN_PROGRESS', kind: 'ORGANIC', pillarId: '', placements: ['FB_POST', 'IG_POST', 'LINKEDIN_POST'],
  format: '', storyboard: '', graphicsIdea: '', titleDraft: '', caption: '', hashtags: '', pubmatLinks: '', referenceLink: '', remarks: '',
  contentCode: '', occasion: '', featuredSolution: '', cta: '', objective: '', draftDue: '',
  boost: 'ORGANIC', approverId: '', assigneeId: '', reacts: '', comments: '', shares: '', reach: '', engagement: '', linkClicks: '', feedback: '', liveLinks: '',
  ad: { primaryText: '', headline: '', description: '', cta: '', adSets: [], botcakeMessage: '' },
};

function toForm(post) {
  const f = { ...EMPTY };
  for (const k of Object.keys(EMPTY)) if (post[k] !== undefined && post[k] !== null && k !== 'ad') f[k] = post[k];
  f.pubmatLinks = (post.pubmatLinks || []).join('\n');
  f.liveLinks = (post.liveLinks || []).join('\n');
  f.ad = { ...EMPTY.ad, ...(post.adDetails || {}), adSets: post.adDetails?.adSets || [] };
  for (const k of ['reacts', 'comments', 'shares', 'reach', 'engagement', 'linkClicks']) f[k] = post[k] ?? '';
  return f;
}

function toPayload(f) {
  const nul = (v) => (v === '' || v === undefined ? null : v);
  const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  return {
    title: f.title.trim(),
    date: nul(f.date),
    time: f.time || null,
    status: f.status,
    kind: f.kind,
    pillarId: nul(f.pillarId),
    placements: f.placements,
    format: nul(f.format),
    storyboard: nul(f.storyboard),
    graphicsIdea: nul(f.graphicsIdea),
    titleDraft: nul(f.titleDraft),
    caption: nul(f.caption),
    hashtags: nul(f.hashtags),
    pubmatLinks: f.pubmatLinks.split('\n').map((s) => s.trim()).filter(Boolean),
    referenceLink: nul(f.referenceLink),
    remarks: nul(f.remarks),
    contentCode: nul(f.contentCode?.trim()),
    occasion: nul(f.occasion?.trim()),
    featuredSolution: nul(f.featuredSolution?.trim()),
    cta: nul(f.cta?.trim()),
    objective: nul(f.objective),
    draftDue: nul(f.draftDue),
    boost: f.boost,
    approverId: nul(f.approverId),
    assigneeId: nul(f.assigneeId),
    reacts: num(f.reacts),
    comments: num(f.comments),
    shares: num(f.shares),
    reach: num(f.reach),
    engagement: num(f.engagement),
    linkClicks: num(f.linkClicks),
    feedback: nul(f.feedback),
    liveLinks: f.liveLinks.split('\n').map((s) => s.trim()).filter(Boolean),
    adDetails:
      f.kind === 'AD'
        ? { ...f.ad, primaryText: nul(f.ad.primaryText), headline: nul(f.ad.headline), description: nul(f.ad.description), cta: nul(f.ad.cta), botcakeMessage: nul(f.ad.botcakeMessage), adSets: f.ad.adSets.filter((a) => a.targeting?.trim()) }
        : null,
  };
}

const Field = ({ label, children, className = '' }) => (
  <div className={className}>
    <label className="label">{label}</label>
    {children}
  </div>
);

function ReadValue({ value, pre = false }) {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) return <p className="text-sm text-slate-500">—</p>;
  return <p className={`text-sm text-slate-700 ${pre ? 'whitespace-pre-wrap' : ''}`}>{value}</p>;
}

function Links({ links }) {
  if (!links?.length) return <p className="text-sm text-slate-500">—</p>;
  return (
    <ul className="space-y-1">
      {links.map((l) => (
        <li key={l} className="truncate text-sm">
          {/^https?:\/\//.test(l) ? (
            <InAppLink href={l} className="inline-flex items-center gap-1 text-brand-600 hover:underline">
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{l.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}</span>
            </InAppLink>
          ) : (
            <span className="text-slate-700">{l}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

// A comment's text with every "@Name" of a known person highlighted
function CommentBody({ body, people }) {
  const names = people.map((p) => p.name).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!names.length) return body;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = body.split(new RegExp(`(@(?:${names.map(esc).join('|')}))`, 'g'));
  return parts.map((part, i) =>
    i % 2 ? <span key={i} className="rounded bg-brand-100 px-0.5 font-medium text-brand-800">{part}</span> : part,
  );
}

// Comment box: typing "@" opens a list of people to mention (FBS team and this client's users)
function CommentBox({ post, people, me }) {
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState([]); // people mentioned so far
  const [query, setQuery] = useState(null); // text typed after "@", or null when the list is closed
  const [active, setActive] = useState(0);
  const ref = useRef(null);
  const add = useAddComment();
  const others = people.filter((p) => p.id !== me);
  const matches = query === null ? [] : others.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8);

  // the "@word" just before the cursor, if any
  const findQuery = (text, caret) => {
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(text.slice(0, caret));
    return m ? m[2] : null;
  };
  const onChange = (e) => {
    setBody(e.target.value);
    setQuery(findQuery(e.target.value, e.target.selectionStart));
    setActive(0);
  };
  const choose = (person) => {
    const el = ref.current;
    const caret = el?.selectionStart ?? body.length;
    const before = body.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${person.name} `);
    const next = before + body.slice(caret);
    setBody(next);
    setPicked((list) => (list.some((p) => p.id === person.id) ? list : [...list, person]));
    setQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  };
  const startMention = () => {
    const sep = body && !/\s$/.test(body) ? ' ' : '';
    const next = `${body}${sep}@`;
    setBody(next);
    setQuery('');
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(next.length, next.length);
    });
  };
  const send = async (e) => {
    e?.preventDefault();
    if (!body.trim()) return;
    // only people whose "@Name" is still in the text
    const mentions = picked.filter((p) => body.includes(`@${p.name}`)).map((p) => p.id);
    await add.mutateAsync({ id: post.id, body, mentions });
    setBody('');
    setPicked([]);
    setQuery(null);
  };
  const onKeyDown = (e) => {
    if (matches.length) {
      if (e.key === 'ArrowDown') return e.preventDefault(), setActive((a) => (a + 1) % matches.length);
      if (e.key === 'ArrowUp') return e.preventDefault(), setActive((a) => (a - 1 + matches.length) % matches.length);
      if (e.key === 'Enter' || e.key === 'Tab') return e.preventDefault(), choose(matches[active]);
    }
    if (e.key === 'Escape' && query !== null) {
      e.stopPropagation();
      setQuery(null);
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e);
  };

  return (
    <form onSubmit={send} className="relative mt-3">
      {matches.length > 0 && (
        <ul className="absolute bottom-full left-0 z-10 mb-1 max-h-56 w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lift" role="listbox">
          <li className="px-3 pt-1 pb-1.5 text-[11px] text-slate-500">Mention someone</li>
          {matches.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(p)}
                className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-sm ${i === active ? 'bg-brand-50 text-brand-800' : 'text-slate-700 hover:bg-slate-50'}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-800">{p.name.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="text-[10px] text-slate-500">{p.role === 'CLIENT' ? 'client' : 'FBS'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <textarea
          ref={ref}
          className="input min-h-[38px] flex-1"
          rows={2}
          placeholder="Write a comment… type @ to mention someone"
          value={body}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onClick={(e) => setQuery(findQuery(body, e.target.selectionStart))}
          onBlur={() => setTimeout(() => setQuery(null), 150)}
        />
        <div className="flex flex-col justify-end gap-1">
          <button type="button" className="btn-secondary px-2.5" onClick={startMention} title="Mention someone" aria-label="Mention someone">
            <AtSign className="h-4 w-4" />
          </button>
          <button className="btn-primary px-2.5" disabled={add.isPending || !body.trim()} title="Send (Ctrl + Enter)" aria-label="Send comment">
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
      {picked.some((p) => body.includes(`@${p.name}`)) && (
        <p className="mt-1 text-[11px] text-slate-500">
          Will notify: {picked.filter((p) => body.includes(`@${p.name}`)).map((p) => p.name).join(', ')}
        </p>
      )}
    </form>
  );
}

// One comment. Its author can edit it; its author or the FBS team can delete it.
function Comment({ c, post, people, me, isAdmin }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.body);
  const edit = useEditComment();
  const del = useDeleteComment();
  const mine = c.user.id === me;
  const canDelete = mine || isAdmin;

  const save = async (e) => {
    e?.preventDefault();
    if (!text.trim()) return;
    if (text.trim() !== c.body) await edit.mutateAsync({ id: post.id, commentId: c.id, body: text });
    setEditing(false);
  };
  const cancel = () => {
    setText(c.body);
    setEditing(false);
  };
  const remove = async () => {
    const who = mine ? 'your comment' : `${c.user.name}’s comment`;
    if (!(await askConfirm({ title: 'Delete this comment?', message: `This removes ${who} for everyone. It cannot be undone.`, confirmLabel: 'Delete comment' }))) return;
    await del.mutateAsync({ id: post.id, commentId: c.id });
  };

  return (
    <div className={`group rounded-lg px-3 py-2 text-sm ${c.user.role === 'CLIENT' ? 'bg-amber-50' : 'bg-slate-100'}`}>
      <div className="mb-0.5 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span className="font-medium text-slate-700">
          {c.user.name} {c.user.role === 'CLIENT' && <span className="font-normal text-amber-700">· client</span>}
        </span>
        <span className="flex items-center gap-1">
          <span>{formatDateTime(c.createdAt)}{c.editedAt && <span title={`Edited ${formatDateTime(c.editedAt)}`}> · edited</span>}</span>
          {!editing && (mine || canDelete) && (
            <span className="flex items-center opacity-60 transition group-hover:opacity-100 focus-within:opacity-100">
              {mine && (
                <button type="button" className="cursor-pointer rounded p-1 hover:bg-white hover:text-brand-700" title="Edit comment" aria-label="Edit comment" onClick={() => setEditing(true)}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {canDelete && (
                <button type="button" className="cursor-pointer rounded p-1 hover:bg-white hover:text-red-600" title="Delete comment" aria-label="Delete comment" disabled={del.isPending} onClick={remove}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </span>
          )}
        </span>
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-1">
          <textarea
            className="input min-h-[60px] w-full"
            rows={3}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                cancel();
              }
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(e);
            }}
          />
          <div className="mt-1.5 flex justify-end gap-1.5">
            <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={cancel}>Cancel</button>
            <button className="btn-primary px-2.5 py-1 text-xs" disabled={edit.isPending || !text.trim()}>{edit.isPending ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      ) : (
        <p className="whitespace-pre-wrap text-slate-700"><CommentBody body={c.body} people={people} /></p>
      )}
    </div>
  );
}

function Discussion({ post, people, me, isAdmin }) {
  const ACTION_LABEL = {
    CREATED: 'created the post', UPDATED: 'edited', STATUS_CHANGED: 'changed status', RESCHEDULED: 'rescheduled', SUBMITTED: 'sent for approval',
    APPROVED: 'approved', CHANGES_REQUESTED: 'requested changes', REJECTED: 'rejected', IMPORTED: 'imported',
  };
  return (
    <div className="space-y-5">
      <div>
        <h3 className="mb-2 text-sm font-medium text-slate-700">Comments</h3>
        <div className="space-y-2">
          {post.commentList?.length ? (
            post.commentList.map((c) => <Comment key={c.id} c={c} post={post} people={people} me={me} isAdmin={isAdmin} />)
          ) : (
            <p className="text-sm text-slate-500">No comments yet.</p>
          )}
        </div>
        <CommentBox post={post} people={people} me={me} />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-medium text-slate-700">History</h3>
        <ul className="space-y-1.5 border-l border-slate-200 pl-3">
          {post.activities?.map((a) => (
            <li key={a.id} className="text-xs text-slate-500">
              <span className="font-medium text-slate-700">{a.user?.name ?? 'System'}</span> {ACTION_LABEL[a.action] ?? a.action.toLowerCase()}
              {a.meta?.to && a.action !== 'RESCHEDULED' && <> → {STATUS[a.meta.to]?.label ?? a.meta.to}</>}
              {a.action === 'RESCHEDULED' && <> {a.meta?.from ?? 'idea'} → {a.meta?.to ?? 'idea bank'}</>}
              {a.action === 'UPDATED' && a.meta?.fields && <> ({a.meta.fields.join(', ')})</>}
              <span className="ml-1 text-slate-500">· {formatDateTime(a.createdAt)}</span>
            </li>
          ))}
          {!post.activities?.length && <li className="text-xs text-slate-500">No history (imported from the workbook).</li>}
        </ul>
      </div>
    </div>
  );
}

// Approve / Request changes / Reject — each opens the pop-up (a comment is required for changes and rejection)
function ReviewBar({ post, change }) {
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-5 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm font-medium text-amber-900">This post is waiting for your approval</span>
        <button className="btn-success" onClick={() => change(post, 'APPROVED')}>
          <Check className="h-4 w-4" /> Approve
        </button>
        <button className="btn-secondary" onClick={() => change(post, 'TO_EDIT')}>
          <RotateCcw className="h-4 w-4" /> Request changes
        </button>
        <button className="btn-ghost text-red-600" onClick={() => change(post, 'REJECTED')}>
          <XCircle className="h-4 w-4" /> Reject
        </button>
      </div>
    </div>
  );
}

export default function PostDrawer({ client, postId, draft, onClose, onCreated, initialTab }) {
  const { user, isAdmin } = useAuth();
  const isNew = !postId;
  const { data: post, isLoading } = usePost(postId);
  const { data: people = [] } = useUserOptions(client.id);
  const [form, setForm] = useState(() => ({ ...EMPTY, ...(draft || {}) }));
  // what the form looked like when it was opened / last saved — used to warn about unsaved edits
  const [snapshot, setSnapshot] = useState(() => JSON.stringify({ ...EMPTY, ...(draft || {}) }));
  // clients mostly care about the content (caption + pubmat), so they land on that tab
  const [tab, setTab] = useState(initialTab && postId ? initialTab : isAdmin || !postId ? 'details' : 'content');
  const create = useCreatePost();
  const update = useUpdatePost();
  const del = useDeletePost();
  const dup = useDuplicatePost();
  const submit = useSubmitPost();
  const syncMetrics = useSyncPostMetrics();
  const { data: metricsOk } = useMetricsStatus(isAdmin);
  const [syncNotes, setSyncNotes] = useState([]);

  useEffect(() => {
    if (post) {
      const f = toForm(post);
      setForm(f);
      setSnapshot(JSON.stringify(f));
    }
  }, [post]);

  // FBS edits anything; a client can add posts and edit the ones they added while still Idea / In progress
  const canEdit = isAdmin || isNew || (post ? post.createdById === user.id && ['IDEA', 'IN_PROGRESS'].includes(post.status) : false);
  const dirty = canEdit && JSON.stringify(form) !== snapshot;
  const requestClose = async () => {
    if (dirty && !(await askConfirm({ title: 'Unsaved changes', message: 'You have unsaved changes. Close without saving?', confirmLabel: 'Close without saving', tone: 'warning' }))) return;
    onClose();
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const setAd = (k) => (e) => setForm((f) => ({ ...f, ad: { ...f.ad, [k]: e.target.value } }));
  const togglePlacement = (p) =>
    setForm((f) => ({ ...f, placements: f.placements.includes(p) ? f.placements.filter((x) => x !== p) : [...f.placements, p] }));

  const pillars = useMemo(() => (client.pillars || []).filter((p) => p.active || p.id === form.pillarId), [client.pillars, form.pillarId]);
  const pillar = (client.pillars || []).find((p) => p.id === form.pillarId);
  const readOnly = !canEdit;
  // FBS adding a post: every Content Plan field on one page instead of tabs
  const onePage = isNew && isAdmin;
  // approve / request changes only while a post is waiting for approval, and (FBS) only by its approver
  const canReview = canReviewPost(user, post);
  const waitingOnOther = post?.status === 'FOR_APPROVAL' && !canReview;
  const hasApprover = Boolean(form.approverId || post?.approverName);
  const statusChange = useStatusChange();
  const [driveOpen, setDriveOpen] = useState(false);
  // after the pop-up confirms, the post already has its new status: keep the form in step without marking it unsaved
  const onStatusDone = (s) => {
    setForm((f) => ({ ...f, status: s }));
    setSnapshot((snap) => JSON.stringify({ ...JSON.parse(snap), status: s }));
  };
  const pickStatus = (s) => {
    if (!isNew && (REVIEW_STATUSES.includes(s) || statusBlock(user, post, s))) statusChange.change(post, s, { onDone: onStatusDone });
    else setForm((f) => ({ ...f, status: s }));
  };

  async function save() {
    const payload = toPayload(form);
    if (!payload.title) return setTab('details');
    if (isNew) {
      const created = await create.mutateAsync({ ...payload, clientId: client.id });
      setSnapshot(JSON.stringify(form));
      onCreated?.(created);
    } else {
      await update.mutateAsync({ id: post.id, ...payload });
      setSnapshot(JSON.stringify(form));
    }
  }

  // Esc closes (with the unsaved-changes check); Ctrl/⌘ + S saves
  useEffect(() => {
    const onKey = (e) => {
      if (statusChange.open || driveOpen) return; // the pop-ups handle their own keys
      if (e.key === 'Escape') requestClose();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && canEdit) {
        e.preventDefault();
        if (form.title.trim()) save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const tabs = [
    ['details', 'Details'],
    ['content', 'Content'],
    ...(form.kind === 'AD' ? [['ad', 'Ad setup']] : []),
    ...(!isNew ? [['metrics', 'Results']] : []),
    ...(!isNew ? [['discussion', `Discussion${post?.commentList?.length ? ` (${post.commentList.length})` : ''}`]] : []),
  ];

  return (
    // a full-screen pop-up over the page; the page behind is blurred (a thin blurred edge shows on larger screens)
    <div className="fixed inset-0 z-40 flex items-stretch justify-center sm:p-4 lg:p-6" role="dialog" aria-modal="true" aria-label={isNew ? 'New post' : form.title || 'Post'}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-md" onClick={requestClose} />
      <aside className="relative flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl">
        <header className="flex items-start gap-3 border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="h-2 w-2 rounded-full" style={{ background: client.brandColor }} />
              {client.name}
              {form.kind === 'AD' && <span className="rounded bg-fuchsia-100 px-1.5 font-medium text-fuchsia-700">AD</span>}
              {post?.importSource && <span title={post.importSource}>· from workbook</span>}
            </div>
            <h2 className="truncate text-lg font-semibold text-brand-700">{isNew ? 'New post' : form.title || 'Untitled'}</h2>
            {isNew && !isAdmin && <p className="mt-1 text-xs text-slate-500">Tell FBS what you’d like posted and when. The team will pick it up from here.</p>}
            {!isNew && !isAdmin && canEdit && <p className="mt-1 text-xs text-slate-500">You added this post. You can still change it until FBS picks it up.</p>}
            {!isNew && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <StatusBadge status={form.status} />
                <span className="text-xs text-slate-500">{form.date ? formatDate(form.date, { withYear: true }) : 'Idea bank (no date)'}</span>
                <PillarTag pillar={pillar} />
              </div>
            )}
          </div>
          <button className="btn-ghost p-1.5" onClick={requestClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </header>

        {canReview && <ReviewBar post={post} change={statusChange.change} />}
        {waitingOnOther && isAdmin && (
          <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-sm text-amber-900">
            Waiting for approval from <span className="font-medium">{post.approver?.name || post.approverName}</span>. Only the approver can approve it or ask for edits.
          </div>
        )}
        {statusChange.dialog}
        <DrivePicker
          open={driveOpen}
          onClose={() => setDriveOpen(false)}
          client={client}
          isAdmin={isAdmin}
          onAdd={(urls) =>
            setForm((f) => {
              const current = f.pubmatLinks.split('\n').map((s) => s.trim()).filter(Boolean);
              return { ...f, pubmatLinks: [...current, ...urls.filter((u) => !current.includes(u))].join('\n') };
            })
          }
        />

        {!onePage && (
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-3 sm:px-5">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`-mb-px shrink-0 cursor-pointer border-b-2 px-3 py-2 text-sm whitespace-nowrap ${tab === id ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              {label}
            </button>
          ))}
        </nav>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <div className={`mx-auto w-full ${onePage ? 'max-w-7xl' : 'max-w-6xl'}`}>
          {onePage ? (
            <NewPostPlanForm client={client} post={post} form={form} set={set} setForm={setForm} togglePlacement={togglePlacement} pillars={pillars} people={people} openDrive={() => setDriveOpen(true)} />
          ) : !isNew && isLoading ? (
            <div className="flex justify-center py-10"><Spinner /></div>
          ) : (
            <>
              {tab === 'details' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Topic / title *" className="sm:col-span-2 lg:col-span-4">
                    {readOnly ? <ReadValue value={form.title} /> : <input className="input" value={form.title} onChange={set('title')} placeholder="e.g. Free Business Compliance Checklist" autoFocus={isNew} />}
                  </Field>
                  <Field label="Date (empty = Idea bank)">
                    {readOnly ? <ReadValue value={form.date ? formatDate(form.date, { withYear: true }) : ''} /> : <input type="date" className="input" value={form.date || ''} onChange={set('date')} />}
                  </Field>
                  <Field label="Time">
                    {readOnly ? <ReadValue value={form.time} /> : <input type="time" className="input" value={form.time || ''} onChange={set('time')} />}
                  </Field>
                  <Field label="Pillar / service">
                    {readOnly ? (
                      <PillarTag pillar={pillar} />
                    ) : (
                      <select className="input" value={form.pillarId || ''} onChange={set('pillarId')}>
                        <option value="">Uncategorized</option>
                        {pillars.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    )}
                  </Field>
                  <Field label="Status">
                    {readOnly || !isAdmin ? (
                      <StatusBadge status={form.status} />
                    ) : (
                      <select className="input" value={form.status} onChange={(e) => pickStatus(e.target.value)}>
                        {STATUSES.filter((s) => !isNew || !REVIEW_STATUSES.includes(s.value)).map((s) => {
                          const blocked = !isNew && s.value !== form.status && statusBlock(user, post, s.value);
                          return <option key={s.value} value={s.value} disabled={Boolean(blocked)} title={blocked || undefined}>{s.label}{blocked ? ' (approver / assignee only)' : ''}</option>;
                        })}
                      </select>
                    )}
                  </Field>
                  <Field label="Platforms" className="sm:col-span-2 lg:col-span-4">
                    {readOnly ? (
                      <PlacementChips placements={form.placements} />
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {PLACEMENTS.map((p) => {
                          const on = form.placements.includes(p.value);
                          return (
                            <button
                              type="button"
                              key={p.value}
                              onClick={() => togglePlacement(p.value)}
                              className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs ${on ? 'border-transparent text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                              style={on ? { background: deepen(p.color, 0.175) } : undefined}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Field>
                  {isAdmin && (
                  <>
                  <Field label="Approver">
                    {readOnly ? (
                      <ReadValue value={post?.approver?.name || post?.approverName} />
                    ) : (
                      <>
                        <select className="input" value={form.approverId || ''} onChange={set('approverId')}>
                          <option value="">{post?.approverName ? `${post.approverName} (from sheet)` : '— none —'}</option>
                          {people.map((u) => <option key={u.id} value={u.id}>{u.name}{u.role === 'CLIENT' ? ' (client)' : ''}</option>)}
                        </select>
                      </>
                    )}
                  </Field>
                  <Field label="Assigned to">
                    {readOnly ? (
                      <ReadValue value={post?.assignee?.name} />
                    ) : (
                      <select className="input" value={form.assigneeId || ''} onChange={set('assigneeId')}>
                        <option value="">— none —</option>
                        {people.filter((u) => u.role === 'ADMIN').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    )}
                  </Field>
                  </>
                  )}
                  <Field label="Format / pubmat type">
                    {readOnly ? (
                      <ReadValue value={form.format} />
                    ) : (
                      <>
                        <input className="input" list="formats" value={form.format || ''} onChange={set('format')} placeholder="Static Graphic, Carousel, Reel…" />
                        <datalist id="formats">{[...new Set([...PLAN_FORMATS, ...FORMATS])].map((f) => <option key={f} value={f} />)}</datalist>
                      </>
                    )}
                  </Field>
                  {isAdmin && (
                  <Field label="Type / boost">
                    {readOnly ? (
                      <ReadValue value={`${form.kind === 'AD' ? 'Ad' : 'Organic post'} · ${BOOSTS.find((b) => b.value === form.boost)?.label}`} />
                    ) : (
                      <div className="flex gap-2">
                        <select className="input" value={form.kind} onChange={set('kind')}>
                          <option value="ORGANIC">Organic post</option>
                          <option value="AD">Ad</option>
                        </select>
                        <select className="input" value={form.boost} onChange={set('boost')}>
                          {BOOSTS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                        </select>
                      </div>
                    )}
                  </Field>
                  )}
                  <Field label="Featured solution">
                    {readOnly ? (
                      <ReadValue value={form.featuredSolution} />
                    ) : (
                      <>
                        <input className="input font-medium" list="drawer-solutions" value={form.featuredSolution || ''} onChange={set('featuredSolution')} placeholder="e.g. FBS PAY" style={form.featuredSolution ? { background: solutionColor(form.featuredSolution).bg, color: solutionColor(form.featuredSolution).fg } : undefined} />
                        <datalist id="drawer-solutions">{solutionOptions(client, post?.featuredSolution).map((o) => <option key={o} value={o} />)}</datalist>
                      </>
                    )}
                  </Field>
                  <Field label="Campaign objective">
                    {readOnly ? (
                      <ReadValue value={form.objective} />
                    ) : (
                      <select className="input" value={form.objective || ''} onChange={set('objective')}>
                        <option value="">—</option>
                        {OBJECTIVES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        {form.objective && !OBJECTIVES.some((o) => o.value === form.objective) && <option value={form.objective}>{form.objective}</option>}
                      </select>
                    )}
                  </Field>
                  <Field label="Content ID">
                    {readOnly ? <ReadValue value={form.contentCode} /> : <input className="input" value={form.contentCode || ''} onChange={set('contentCode')} placeholder="C-001" />}
                  </Field>
                  <Field label="Draft due">
                    {readOnly ? <ReadValue value={form.draftDue ? formatDate(form.draftDue, { withYear: true }) : ''} /> : <input type="date" className="input" value={form.draftDue || ''} onChange={set('draftDue')} />}
                  </Field>
                  <Field label="Occasion / season" className="sm:col-span-2">
                    {readOnly ? <ReadValue value={form.occasion} /> : <input className="input" value={form.occasion || ''} onChange={set('occasion')} placeholder="e.g. Labor Day (May 1)" />}
                  </Field>
                  <Field label="CTA (call to action)" className="sm:col-span-2">
                    {readOnly ? <ReadValue value={form.cta} /> : <input className="input" value={form.cta || ''} onChange={set('cta')} placeholder="e.g. Message us DEMO" />}
                  </Field>
                  <Field label="Remarks / reviewer notes" className="sm:col-span-2 lg:col-span-4">
                    {readOnly ? <ReadValue value={form.remarks} pre /> : <textarea className="input" rows={3} value={form.remarks || ''} onChange={set('remarks')} />}
                  </Field>
                </div>
              )}

              {tab === 'content' && (
                // wide screens: the writing on the left, the materials and their previews on the right
                <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
                <div className="space-y-3">
                  <Field label="Caption direction / story board">
                    {readOnly ? <ReadValue value={form.storyboard} pre /> : <textarea className="input" rows={4} value={form.storyboard || ''} onChange={set('storyboard')} placeholder="Hook, flow of the graphic / video, key points…" />}
                  </Field>
                  <Field label="Graphics idea">
                    {readOnly ? <ReadValue value={form.graphicsIdea} pre /> : <textarea className="input" rows={2} value={form.graphicsIdea || ''} onChange={set('graphicsIdea')} />}
                  </Field>
                  <Field label="Suggested hook / headline (title draft)">
                    {readOnly ? <ReadValue value={form.titleDraft} /> : <input className="input" value={form.titleDraft || ''} onChange={set('titleDraft')} />}
                  </Field>
                  <Field label="Caption">
                    {readOnly ? <ReadValue value={form.caption} pre /> : <textarea className="input" rows={7} value={form.caption || ''} onChange={set('caption')} />}
                  </Field>
                  <Field label="Hashtags">
                    {readOnly ? <ReadValue value={form.hashtags} /> : <input className="input" value={form.hashtags || ''} onChange={set('hashtags')} placeholder="#FrontlineBusinessSolutions #…" />}
                  </Field>
                </div>
                <div className="min-w-0 space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="label mb-0">Pubmat links (one per line)</span>
                      {!readOnly && (
                        <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => setDriveOpen(true)}>
                          <FolderOpen className="h-3.5 w-3.5" /> Add from Drive
                        </button>
                      )}
                    </div>
                    {readOnly ? <Links links={post?.pubmatLinks} /> : <textarea className="input font-mono text-xs" rows={3} value={form.pubmatLinks} onChange={set('pubmatLinks')} placeholder="https://drive.google.com/…  or  https://www.canva.com/…" />}
                    {!readOnly && <p className="mt-1 text-[11px] text-slate-500">Pictures, videos, Google Drive files, Canva designs and YouTube links show a preview below. Share the file as “Anyone with the link” so everyone can see it.</p>}
                  </div>
                  <MaterialPreview links={form.pubmatLinks} />
                  <Field label="Reference link (original source)">
                    {readOnly ? <Links links={form.referenceLink ? [form.referenceLink] : []} /> : <input className="input" value={form.referenceLink || ''} onChange={set('referenceLink')} placeholder="https://…" />}
                  </Field>
                  <MaterialPreview links={form.referenceLink ? [form.referenceLink] : []} title="Preview of the reference" />
                </div>
                </div>
              )}

              {tab === 'ad' && (
                <div className="space-y-3">
                  <Field label="Primary text">
                    {readOnly ? <ReadValue value={form.ad.primaryText} pre /> : <textarea className="input" rows={5} value={form.ad.primaryText || ''} onChange={setAd('primaryText')} />}
                  </Field>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Headline">{readOnly ? <ReadValue value={form.ad.headline} /> : <input className="input" value={form.ad.headline || ''} onChange={setAd('headline')} />}</Field>
                    <Field label="Call to action">{readOnly ? <ReadValue value={form.ad.cta} /> : <input className="input" value={form.ad.cta || ''} onChange={setAd('cta')} placeholder="Send Message" />}</Field>
                  </div>
                  <Field label="Description">{readOnly ? <ReadValue value={form.ad.description} /> : <input className="input" value={form.ad.description || ''} onChange={setAd('description')} />}</Field>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="label mb-0">Targeting (ad sets)</span>
                      {!readOnly && (
                        <button
                          type="button"
                          className="btn-ghost px-2 py-0.5 text-xs"
                          onClick={() => setForm((f) => ({ ...f, ad: { ...f.ad, adSets: [...f.ad.adSets, { name: `Ad set ${f.ad.adSets.length + 1}`, targeting: '' }] } }))}
                        >
                          + Add ad set
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {form.ad.adSets.map((a, i) => (
                        <div key={i} className="rounded-lg border border-slate-200 p-2">
                          {readOnly ? (
                            <>
                              <p className="text-xs font-medium text-slate-600">{a.name}</p>
                              <ReadValue value={a.targeting} pre />
                            </>
                          ) : (
                            <>
                              <div className="mb-1 flex gap-2">
                                <input
                                  className="input py-1 text-xs"
                                  value={a.name}
                                  onChange={(e) => setForm((f) => ({ ...f, ad: { ...f.ad, adSets: f.ad.adSets.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) } }))}
                                />
                                <button type="button" className="btn-ghost px-2" onClick={() => setForm((f) => ({ ...f, ad: { ...f.ad, adSets: f.ad.adSets.filter((_, j) => j !== i) } }))}>
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <textarea
                                className="input text-xs"
                                rows={3}
                                placeholder="Location, age range, interests…"
                                value={a.targeting}
                                onChange={(e) => setForm((f) => ({ ...f, ad: { ...f.ad, adSets: f.ad.adSets.map((x, j) => (j === i ? { ...x, targeting: e.target.value } : x)) } }))}
                              />
                            </>
                          )}
                        </div>
                      ))}
                      {!form.ad.adSets.length && <p className="text-sm text-slate-500">No ad sets yet.</p>}
                    </div>
                  </div>
                  <Field label="Botcake message">{readOnly ? <ReadValue value={form.ad.botcakeMessage} /> : <input className="input" value={form.ad.botcakeMessage || ''} onChange={setAd('botcakeMessage')} />}</Field>
                </div>
              )}

              {tab === 'metrics' && (
                <div>
                  <div className="mb-4 space-y-1.5 rounded-lg border border-slate-200 p-3">
                    <span className="label">Links to the published post</span>
                    {readOnly ? (
                      <Links links={form.liveLinks ? form.liveLinks.split('\n').filter(Boolean) : []} />
                    ) : (
                      <textarea
                        className="input min-h-16 text-xs"
                        placeholder={'One link per platform, e.g.\nhttps://www.facebook.com/…/posts/…\nhttps://www.instagram.com/p/…\nhttps://youtube.com/shorts/…'}
                        value={form.liveLinks}
                        onChange={set('liveLinks')}
                      />
                    )}
                    {isAdmin && post && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn-secondary px-3 py-1.5 text-xs"
                          disabled={syncMetrics.isPending || dirty || !post.liveLinks?.length}
                          title={dirty ? 'Save the post first' : !post.liveLinks?.length ? 'Add and save the links first' : 'Fetch reacts, comments, shares and reach from the links'}
                          onClick={() => syncMetrics.mutate(post.id, { onSuccess: (d) => setSyncNotes(d.notes || []) })}
                        >
                          {syncMetrics.isPending ? <Spinner className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />} Fetch the numbers now
                        </button>
                        {dirty && <span className="text-xs text-amber-700">Save first</span>}
                        {post.metricsSyncedAt && <span className="text-xs text-slate-500">Last fetched {formatDateTime(post.metricsSyncedAt)}</span>}
                      </div>
                    )}
                    <p className="text-xs text-slate-500">
                      Numbers from Facebook and Instagram{metricsOk && !metricsOk.meta ? ' (once the Meta token is added on the server)' : ''} and YouTube
                      {metricsOk && !metricsOk.youtube ? ' (once the Google key is added)' : ''} are fetched by themselves every few hours. TikTok and LinkedIn don’t share their numbers: type those in below.
                    </p>
                    {syncNotes.length > 0 && (
                      <ul className="list-disc space-y-0.5 rounded bg-amber-50 py-1.5 pr-2 pl-6 text-xs break-words text-amber-800">
                        {syncNotes.map((n, i) => <li key={i}>{n}</li>)}
                      </ul>
                    )}
                  </div>
                  <p className="mb-3 text-xs text-slate-500">Or fill these in by hand after the post goes live (from Meta Business Suite insights).</p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[['reacts', 'Reacts'], ['comments', 'Comments'], ['shares', 'Shares'], ['reach', 'Reach'], ['engagement', 'Engagement'], ['linkClicks', 'Link clicks']].map(([k, label]) => (
                      <Field key={k} label={label}>
                        {readOnly ? <ReadValue value={form[k] === '' ? null : Number(form[k]).toLocaleString()} /> : <input type="number" min="0" className="input" value={form[k]} onChange={set(k)} />}
                      </Field>
                    ))}
                    <Field label="Feedback" className="col-span-2 sm:col-span-3">
                      {readOnly ? (
                        <ReadValue value={FEEDBACK.find((f) => f.value === form.feedback)?.label} />
                      ) : (
                        <select className="input" value={form.feedback || ''} onChange={set('feedback')}>
                          <option value="">—</option>
                          {FEEDBACK.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                        </select>
                      )}
                    </Field>
                  </div>
                </div>
              )}

              {tab === 'discussion' && post && <div className="max-w-3xl"><Discussion post={post} people={people} me={user.id} isAdmin={isAdmin} /></div>}
            </>
          )}
          </div>
        </div>

        {canEdit && (
          <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 sm:px-6">
            {!isNew && (
              <>
                <button
                  className="btn-ghost text-red-600"
                  title="Delete"
                  onClick={async () => {
                    if (!(await askConfirm({ title: 'Delete this post?', message: 'This cannot be undone.', confirmLabel: 'Delete post' }))) return;
                    await del.mutateAsync(post.id);
                    onClose();
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                {isAdmin && (
                  <button className="btn-ghost" title="Duplicate" onClick={() => dup.mutateAsync({ id: post.id })}>
                    <Copy className="h-4 w-4" />
                  </button>
                )}
                {isAdmin && post && !['FOR_APPROVAL', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'BOOSTED', 'IDEA'].includes(post.status) && !statusBlock(user, post, 'FOR_APPROVAL') && (
                  <button
                    className="btn-secondary"
                    disabled={submit.isPending}
                    onClick={async () => {
                      if (!hasApprover && !(await askConfirm({ title: 'No approver set', message: 'No approver is set for this post, so it won’t show in anyone’s “My approvals”. Send it anyway?', confirmLabel: 'Send anyway', tone: 'warning' }))) {
                        setTab('details');
                        return;
                      }
                      submit.mutateAsync({ id: post.id, approverId: form.approverId || undefined });
                    }}
                    title={hasApprover ? 'Set status to For approval and notify the approver' : 'Tip: pick an approver in Details first'}
                  >
                    <Send className="h-4 w-4" /> Send for approval
                  </button>
                )}
                <button className="btn-ghost" onClick={() => setTab('discussion')} title="Comments">
                  <MessageSquare className="h-4 w-4" />
                </button>
              </>
            )}
            <div className="ml-auto flex items-center gap-2">
              {dirty && <span className="hidden text-xs text-amber-700 sm:inline">Unsaved changes</span>}
              <button className="btn-secondary" onClick={requestClose}>Close</button>
              <button className="btn-primary" onClick={save} disabled={!form.title.trim() || create.isPending || update.isPending} title="Save (Ctrl + S)">
                {create.isPending || update.isPending ? 'Saving…' : isNew ? 'Create post' : 'Save changes'}
              </button>
            </div>
          </footer>
        )}
      </aside>
    </div>
  );
}
