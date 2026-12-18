import { FolderOpen } from 'lucide-react';
import { useThemes } from '../api/hooks';
import { OBJECTIVES, PLACEMENTS, PLAN_FORMATS, FORMATS, STATUSES, WEEKDAYS } from '../lib/constants';
import { formatDate, monthName, todayISO, weekNumber, workdaysBefore } from '../lib/dates';
import { solutionColor, solutionOptions } from '../lib/solutions';
import { REVIEW_STATUSES } from '../lib/workflow';
import { deepen } from '../lib/theme';
import { PillarDot } from './ui';
import MaterialPreview from './MaterialPreview';

const Field = ({ label, hint, children, className = '' }) => (
  <div className={className}>
    <label className="label">{label}</label>
    {children}
    {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
  </div>
);

// read-only values the plan fills in by itself (Day, Month, Week #, Monthly Theme)
const Auto = ({ children }) => (
  <div className="flex min-h-[38px] items-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">{children || '—'}</div>
);

function Section({ n, title, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-brand-700">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-50 text-[11px] text-brand-700">{n}</span>
        {title}
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

// How the caption will read on the post: brand avatar, caption, hashtags
function CaptionPreview({ client, caption, hashtags }) {
  if (!caption?.trim() && !hashtags?.trim()) return <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">The caption preview shows here as you type.</p>;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: client.brandColor || 'var(--color-brand-600)' }}>
          {client.name?.slice(0, 1)}
        </span>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-slate-800">{client.name}</p>
          <p className="text-[11px] text-slate-500">Preview</p>
        </div>
      </div>
      {caption?.trim() && <p className="text-sm whitespace-pre-wrap text-slate-800">{caption}</p>}
      {hashtags?.trim() && <p className="mt-2 text-sm break-words text-brand-600">{hashtags}</p>}
    </div>
  );
}

/** The FBS "New post" page: every Content Plan column on one page, graphics and caption with previews on the right. */
export default function NewPostPlanForm({ client, post, form, set, setForm, togglePlacement, pillars, people, openDrive }) {
  const year = form.date ? Number(form.date.slice(0, 4)) : Number(todayISO().slice(0, 4));
  const { data: themes = [] } = useThemes(client.id, year);
  const month = form.date ? Number(form.date.slice(5, 7)) : null;
  const theme = month ? themes.find((t) => t.month === month) : null;
  const pillar = pillars.find((p) => p.id === form.pillarId);
  const sol = solutionColor(form.featuredSolution);
  const usualDue = form.date ? workdaysBefore(form.date, 3) : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      {/* ---------- left: the plan, in the Content Plan's column order ---------- */}
      <div className="min-w-0 space-y-4">
        <Section n="1" title="When">
          <Field label="Publish date" hint="Leave empty to keep it in the Idea bank.">
            <input type="date" className="input" value={form.date || ''} onChange={set('date')} />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Day"><Auto>{form.date ? WEEKDAYS[new Date(`${form.date}T00:00:00Z`).getUTCDay()] : ''}</Auto></Field>
            <Field label="Month"><Auto>{month ? monthName(month) : ''}</Auto></Field>
            <Field label="Week #"><Auto>{form.date ? weekNumber(form.date) : ''}</Auto></Field>
          </div>
          <Field label="Occasion / season">
            <input className="input" value={form.occasion || ''} onChange={set('occasion')} placeholder="e.g. Labor Day (May 1)" />
          </Field>
          <Field label="Monthly theme" hint={month && !theme ? 'No theme set for this month yet (Pillars & themes).' : 'Comes from the month’s theme.'}>
            <Auto>{theme?.title}</Auto>
          </Field>
        </Section>

        <Section n="2" title="What">
          <Field label="Featured solution">
            <input
              className="input font-medium"
              list="newpost-solutions"
              value={form.featuredSolution || ''}
              onChange={set('featuredSolution')}
              placeholder={theme?.featured ? `e.g. ${theme.featured}` : 'e.g. FBS PAY'}
              style={sol ? { background: sol.bg, color: sol.fg } : undefined}
            />
            <datalist id="newpost-solutions">{solutionOptions(client, post?.featuredSolution, theme?.featured).map((o) => <option key={o} value={o} />)}</datalist>
          </Field>
          <Field label="Content pillar">
            <div className="flex items-center gap-2">
              <PillarDot pillar={pillar} fallback="#e2e8f0" />
              <select className="input" value={form.pillarId || ''} onChange={set('pillarId')}>
                <option value="">Uncategorized</option>
                {pillars.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </Field>
          <Field label="Content topic *" className="sm:col-span-2">
            <input className="input" value={form.title} onChange={set('title')} placeholder="e.g. Free Business Compliance Checklist" autoFocus />
          </Field>
          <Field label="Suggested hook / headline" className="sm:col-span-2">
            <input className="input" value={form.titleDraft || ''} onChange={set('titleDraft')} placeholder="The first line people will read" />
          </Field>
          <Field label="Content format">
            <input className="input" list="newpost-formats" value={form.format || ''} onChange={set('format')} placeholder="Static Graphic, Carousel, Reel…" />
            <datalist id="newpost-formats">{[...new Set([...PLAN_FORMATS, ...FORMATS])].map((f) => <option key={f} value={f} />)}</datalist>
          </Field>
          <Field label="Campaign objective">
            <select className="input" value={form.objective || ''} onChange={set('objective')}>
              <option value="">—</option>
              {OBJECTIVES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Caption direction" className="sm:col-span-2">
            <textarea className="input" rows={4} value={form.storyboard || ''} onChange={set('storyboard')} placeholder="Hook, flow of the graphic / video, key points…" />
          </Field>
          <Field label="CTA (call to action)" className="sm:col-span-2">
            <input className="input" value={form.cta || ''} onChange={set('cta')} placeholder="e.g. Message us DEMO" />
          </Field>
        </Section>

        <Section n="3" title="Who and by when">
          <Field label="Status">
            <select className="input" value={form.status} onChange={set('status')}>
              {STATUSES.filter((s) => !REVIEW_STATUSES.includes(s.value)).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Assigned to">
            <select className="input" value={form.assigneeId || ''} onChange={set('assigneeId')}>
              <option value="">— none —</option>
              {people.filter((u) => u.role === 'ADMIN').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Approver">
            <select className="input" value={form.approverId || ''} onChange={set('approverId')}>
              <option value="">— none —</option>
              {people.map((u) => <option key={u.id} value={u.id}>{u.name}{u.role === 'CLIENT' ? ' (client)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Draft due">
            <input type="date" className="input" value={form.draftDue || ''} onChange={set('draftDue')} />
            {!form.draftDue && usualDue && (
              <button type="button" className="mt-1 cursor-pointer text-[11px] text-slate-500 hover:text-brand-600" onClick={() => setForm((f) => ({ ...f, draftDue: usualDue }))}>
                Usual: {formatDate(usualDue)} (3 working days before)
              </button>
            )}
          </Field>
        </Section>

        <Section n="4" title="Where">
          <Field label="Channels" className="sm:col-span-2">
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
          </Field>
          <Field label="Post link" hint="Once it’s live: one link per platform." className="sm:col-span-2">
            <textarea className="input text-xs" rows={2} value={form.liveLinks} onChange={set('liveLinks')} placeholder="https://www.facebook.com/…" />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <textarea className="input" rows={3} value={form.remarks || ''} onChange={set('remarks')} />
          </Field>
        </Section>
      </div>

      {/* ---------- right: graphics and caption, each with its preview ---------- */}
      <aside className="min-w-0 space-y-4 lg:sticky lg:top-0 lg:self-start">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="mb-3 text-sm font-semibold text-brand-700">Graphics</h3>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="label mb-0">Pubmat links (one per line)</span>
            <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={openDrive}>
              <FolderOpen className="h-3.5 w-3.5" /> Add from Drive
            </button>
          </div>
          <textarea className="input font-mono text-xs" rows={3} value={form.pubmatLinks} onChange={set('pubmatLinks')} placeholder="https://drive.google.com/…  or  https://www.canva.com/…" />
          <p className="mt-1 text-[11px] text-slate-500">Pictures, videos, Google Drive files, Canva designs and YouTube links show a preview below. Share the file as “Anyone with the link” so everyone can see it.</p>
          <div className="mt-3">
            <MaterialPreview links={form.pubmatLinks} title="Preview of the graphics" />
          </div>
        </section>
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-brand-700">Caption</h3>
          <textarea className="input" rows={6} value={form.caption || ''} onChange={set('caption')} placeholder="Write the caption…" />
          <input className="input" value={form.hashtags || ''} onChange={set('hashtags')} placeholder="#FrontlineBusinessSolutions #…" />
          <div>
            <span className="label">Preview of the caption</span>
            <CaptionPreview client={client} caption={form.caption} hashtags={form.hashtags} />
          </div>
        </section>
      </aside>
    </div>
  );
}
