import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Copy, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useAdminMutation, useClients, useOccasions, useOccasionYears } from '../../api/hooks';
import { WEEKDAYS } from '../../lib/constants';
import { monthName } from '../../lib/dates';
import { categoryTone, isProvisional } from '../../lib/occasions';
import { isFbsClient, solutionColor, solutionOptions } from '../../lib/solutions';
import { askConfirm } from '../../components/ConfirmDialog';
import { Spinner } from '../../components/ui';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (s) => `${MON[Number(s.slice(5, 7)) - 1]} ${Number(s.slice(8, 10))}`;
const dayName = (s) => WEEKDAYS[new Date(`${s}T00:00:00Z`).getUTCDay()];

const CATEGORIES = [
  'Regular Holiday', 'Special Non-Working Day', 'Special Working Day', 'National Observance', 'International Observance',
  'International Celebration', 'Religious Observance', 'Business Season', 'Business Deadline', 'School Season', 'Social Season',
];
const CONFIRMATIONS = ['Official', 'Official (recurring)', 'Provisional', 'Recurring', 'Recurring (statutory)', 'Fixed date', 'Fixed rule'];

const th = 'sticky top-0 z-10 border-b border-slate-200 bg-brand-50 px-2 py-2.5 text-left align-bottom text-xs font-semibold text-slate-600';
const td = 'border-b border-slate-100 px-2 py-1.5 align-top text-[13px] text-slate-700';
const inputCls = 'block w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] leading-5 text-slate-700 outline-none hover:border-slate-300 focus:border-brand-500 focus:bg-white';

// a text cell that saves when you click away (Enter saves, Shift+Enter = new line, Esc cancels)
function TextCell({ value, onSave, placeholder = '—', list, strong = false, required = false }) {
  const [v, setV] = useState(value || '');
  useEffect(() => setV(value || ''), [value]);
  const commit = () => {
    const t = v.trim();
    if (required && !t) return setV(value || '');
    if (t !== (value || '')) onSave(t || null);
  };
  const keys = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      e.currentTarget.blur();
    }
    if (e.key === 'Escape') {
      setV(value || '');
      setTimeout(() => e.target.blur());
    }
  };
  if (list)
    return <input list={list} className={`${inputCls} ${strong ? 'font-semibold text-slate-800' : ''}`} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={keys} />;
  return (
    <textarea
      rows={1}
      className={`${inputCls} field-sizing-content resize-none ${strong ? 'font-semibold text-slate-800' : ''}`}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={keys}
    />
  );
}

function DateInput({ value, onSave, required = false, year }) {
  return (
    <input
      type="date"
      className={`${inputCls} px-1 tabular-nums`}
      value={value || ''}
      min={`${year}-01-01`}
      onChange={(e) => (e.target.value || !required) && e.target.value !== (value || '') && onSave(e.target.value || null)}
    />
  );
}

// Copy a whole year of occasions (this or another calendar) into the year on screen
function CopyYear({ client, year, onDone }) {
  const { data: years = [] } = useOccasionYears();
  const { data: clients = [] } = useClients();
  const options = years.filter((y) => !(y.clientId === client.id && y.year === year));
  const [pick, setPick] = useState('');
  const copy = useAdminMutation((body) => api.post('/occasions/copy', body).then((r) => r.data), ['occasions'], (d) => `Copied ${d.count} occasions into ${year}`);
  useEffect(() => {
    if (!pick && options.length) {
      // default: this calendar's latest earlier year, else the first one available
      const own = options.filter((o) => o.clientId === client.id && o.year < year).sort((a, b) => b.year - a.year)[0];
      const o = own || options[0];
      setPick(`${o.clientId}|${o.year}`);
    }
  }, [options, pick, client.id, year]);
  if (!options.length) return <p className="text-xs text-slate-500">Add occasions one by one with “Add occasion”.</p>;
  const nameOf = (id) => clients.find((c) => c.id === id)?.name || 'Another calendar';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-slate-600">Start from</span>
      <select className="input w-auto" value={pick} onChange={(e) => setPick(e.target.value)}>
        {options.map((o) => (
          <option key={`${o.clientId}|${o.year}`} value={`${o.clientId}|${o.year}`}>
            {o.clientId === client.id ? 'This calendar' : nameOf(o.clientId)} · {o.year} ({o.count})
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn-secondary"
        disabled={!pick || copy.isPending}
        onClick={async () => {
          const [fromClientId, fromYear] = pick.split('|');
          if (Number(fromYear) !== year && !(await askConfirm({ title: `Copy into ${year}?`, message: `The occasions keep their month and day, moved to ${year}. Holidays that move every year (Holy Week, Eid, Chinese New Year…) are marked “check ${year} date” so you can fix them.`, confirmLabel: 'Copy' }))) return;
          copy.mutate({ clientId: client.id, year, fromClientId, fromYear: Number(fromYear) }, { onSuccess: onDone });
        }}
      >
        <Copy className="h-4 w-4" /> Copy
      </button>
    </div>
  );
}

/** Holidays, observances and business seasons for the chosen year, like the Master Calendar's "Holidays & Occasions" tab. FBS edits every cell. */
export default function HolidaysView({ client, month, isAdmin, onMonth, onCreate }) {
  const year = Number(month.slice(0, 4));
  const fbs = isFbsClient(client);
  const { data: rows = [], isFetching, isLoading } = useOccasions(client.id, year);
  const [q, setQ] = useState('');
  const [m, setM] = useState('');
  const [cat, setCat] = useState('');
  const [onlyProvisional, setOnlyProvisional] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);

  const keys = ['occasions'];
  const add = useAdminMutation((body) => api.post('/occasions', body).then((r) => r.data), keys, 'Occasion added');
  const patch = useAdminMutation(({ id, ...body }) => api.patch(`/occasions/${id}`, body).then((r) => r.data), keys);
  const del = useAdminMutation((id) => api.delete(`/occasions/${id}`), keys, 'Occasion deleted');
  const save = (o, body) => patch.mutate({ id: o.id, ...body });

  const categories = useMemo(() => [...new Set([...CATEGORIES, ...rows.map((o) => o.category).filter(Boolean)])], [rows]);
  const shown = rows.filter(
    (o) =>
      (!m || Number(o.start.slice(5, 7)) === Number(m)) &&
      (!cat || o.category === cat) &&
      (!onlyProvisional || isProvisional(o)) &&
      (!q || `${o.name} ${o.relevance || ''} ${o.solution || ''} ${o.category || ''}`.toLowerCase().includes(q.toLowerCase())),
  );
  const provisional = rows.filter((o) => isProvisional({ confirmation: o.confirmation || '', name: o.name })).length;
  const cols = 9 + (fbs ? 1 : 0) + (isAdmin ? 1 : 0);
  const addOne = () => add.mutate({ clientId: client.id, start: m ? `${year}-${String(m).padStart(2, '0')}-01` : `${year}-01-01`, name: 'New occasion', confirmation: 'Provisional' });

  return (
    <div className="space-y-4">
      <section className="card overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-brand-700 to-brand-500" />
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-brand-700">{year} Holidays, Observances & Business Seasons</h2>
            <p className="text-xs text-slate-500">
              Amber rows are provisional: confirm before posting. Seasons use start and end dates.{isAdmin ? ' Click any cell to edit it.' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button className="btn-ghost p-1.5" onClick={() => onMonth(`${year - 1}${month.slice(4)}`)} aria-label="Previous year"><ChevronLeft className="h-5 w-5" /></button>
            <span className="min-w-[60px] text-center text-lg font-semibold text-slate-800">{year}</span>
            <button className="btn-ghost p-1.5" onClick={() => onMonth(`${year + 1}${month.slice(4)}`)} aria-label="Next year"><ChevronRight className="h-5 w-5" /></button>
            {isFetching && <Spinner className="ml-1 h-4 w-4" />}
          </div>
        </div>
        {provisional > 0 && (
          <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            {provisional} date{provisional === 1 ? ' is' : 's are'} still provisional. Move the post if the official date changes.
          </div>
        )}
      </section>

      {isLoading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : !rows.length ? (
        <section className="card px-4 py-8 text-center">
          <p className="font-medium text-slate-700">No holidays or occasions for {year} yet.</p>
          {isAdmin ? (
            <div className="mt-4 flex flex-col items-center gap-3">
              <CopyYear client={client} year={year} />
              <button type="button" className="btn-primary" onClick={addOne} disabled={add.isPending}><Plus className="h-4 w-4" /> Add occasion</button>
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-500">FBS will add them here.</p>
          )}
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input className="input w-56 pl-8" placeholder="Search occasions…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="input w-auto" value={m} onChange={(e) => setM(e.target.value)}>
              <option value="">All months</option>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}
            </select>
            <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <label className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-600">
              <input type="checkbox" className="accent-brand-600" checked={onlyProvisional} onChange={(e) => setOnlyProvisional(e.target.checked)} /> Provisional only
            </label>
            <span className="text-xs text-slate-500">{shown.length} of {rows.length}</span>
            {isAdmin && (
              <div className="ml-auto flex items-center gap-2">
                <button type="button" className="btn-secondary" onClick={() => setCopyOpen((v) => !v)}><Copy className="h-4 w-4" /> Copy a year</button>
                <button type="button" className="btn-primary" onClick={addOne} disabled={add.isPending}><Plus className="h-4 w-4" /> Add occasion</button>
              </div>
            )}
          </div>
          {isAdmin && copyOpen && (
            <div className="card px-4 py-3">
              <p className="mb-2 text-xs text-slate-500">Adds another year’s occasions to {year} (the ones already here stay).</p>
              <CopyYear client={client} year={year} onDone={() => setCopyOpen(false)} />
            </div>
          )}

          {isAdmin && (
            <>
              <datalist id="occ-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              <datalist id="occ-confirmations">{CONFIRMATIONS.map((c) => <option key={c} value={c} />)}</datalist>
              <datalist id="occ-solutions">{solutionOptions(client, rows.map((o) => o.solution)).map((c) => <option key={c} value={c} />)}</datalist>
            </>
          )}

          <section className="card overflow-hidden">
            <div className="max-h-[75vh] overflow-auto">
              <table className="w-full min-w-[1300px] border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th className={`${th} w-[130px]`}>Date / Start</th>
                    <th className={`${th} w-[130px]`}>End Date</th>
                    <th className={`${th} w-[130px]`}>Day</th>
                    <th className={`${th} w-[220px]`}>Occasion</th>
                    <th className={`${th} w-[180px]`}>Category</th>
                    <th className={`${th} w-[150px]`}>Confirmation</th>
                    <th className={th}>Marketing Relevance</th>
                    {fbs && <th className={`${th} w-[180px]`}>Linked FBS Solution</th>}
                    <th className={`${th} w-[220px]`}>Source / Reference</th>
                    <th className={`${th} w-[90px]`}>Month</th>
                    {isAdmin && <th className={`${th} w-[110px]`} />}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((o, i) => {
                    const prov = isProvisional({ confirmation: o.confirmation || '', name: o.name });
                    const sol = o.solution && solutionColor(o.solution);
                    const mo = Number(o.start.slice(5, 7));
                    const newMonth = i === 0 || shown[i - 1].start.slice(5, 7) !== o.start.slice(5, 7);
                    const day = o.end ? `${dayName(o.start)} to ${dayName(o.end)}` : dayName(o.start);
                    return (
                      <MonthRows key={o.id} label={newMonth ? monthName(mo) : null} cols={cols}>
                        <tr className={prov ? 'bg-amber-50/70' : 'hover:bg-slate-50/60'}>
                          {isAdmin ? (
                            <>
                              <td className={td}><DateInput year={year} value={o.start} required onSave={(v) => save(o, { start: v })} /></td>
                              <td className={td}><DateInput year={year} value={o.end} onSave={(v) => save(o, { end: v })} /></td>
                              <td className={`${td} pt-2.5 text-slate-600`}>{day}</td>
                              <td className={td}><TextCell value={o.name} strong required onSave={(v) => save(o, { name: v })} /></td>
                              <td className={td}>
                                <TextCell value={o.category} list="occ-categories" onSave={(v) => save(o, { category: v })} />
                                {o.category && <span className={`mx-1.5 mt-0.5 inline-block rounded-full px-2 py-px text-[10px] font-medium ring-1 ring-inset ${categoryTone(o.category)}`}>{o.category}</span>}
                              </td>
                              <td className={td}><TextCell value={o.confirmation} list="occ-confirmations" onSave={(v) => save(o, { confirmation: v })} /></td>
                              <td className={td}><TextCell value={o.relevance} onSave={(v) => save(o, { relevance: v })} /></td>
                              {fbs && (
                                <td className={td} style={sol ? { background: sol.bg } : undefined}>
                                  <TextCell value={o.solution} list="occ-solutions" onSave={(v) => save(o, { solution: v })} />
                                </td>
                              )}
                              <td className={td}><TextCell value={o.source} onSave={(v) => save(o, { source: v })} /></td>
                            </>
                          ) : (
                            <>
                              <td className={`${td} font-medium text-slate-800 tabular-nums`}>{shortDate(o.start)}</td>
                              <td className={`${td} tabular-nums`}>{o.end ? shortDate(o.end) : <span className="text-slate-300">—</span>}</td>
                              <td className={`${td} text-slate-600`}>{day}</td>
                              <td className={`${td} font-semibold text-slate-800`}>{o.name}</td>
                              <td className={td}>{o.category ? <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${categoryTone(o.category)}`}>{o.category}</span> : <span className="text-slate-300">—</span>}</td>
                              <td className={`${td} ${prov ? 'font-medium text-amber-800' : 'text-slate-600'}`}>{o.confirmation || <span className="text-slate-300">—</span>}</td>
                              <td className={`${td} text-slate-600`}>{o.relevance || <span className="text-slate-300">—</span>}</td>
                              {fbs && (
                                <td className={td}>{sol ? <span className="inline-block rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: sol.bg, color: sol.fg }}>{o.solution}</span> : <span className="text-slate-300">—</span>}</td>
                              )}
                              <td className={`${td} text-xs break-words text-slate-500`}>{o.source || <span className="text-slate-300">—</span>}</td>
                            </>
                          )}
                          <td className={`${td} ${isAdmin ? 'pt-2.5' : ''} text-slate-600`}>{monthName(mo)}</td>
                          {isAdmin && (
                            <td className={td}>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  className="btn-secondary px-2 py-1 text-xs whitespace-nowrap"
                                  title="Add a post for this occasion"
                                  onClick={() => onCreate({ date: o.start, occasion: o.name, ...(fbs && o.solution ? { featuredSolution: o.solution } : {}) })}
                                >
                                  <Plus className="h-3.5 w-3.5" /> Post
                                </button>
                                <button
                                  type="button"
                                  className="btn-ghost p-1.5 text-slate-400 hover:text-red-600"
                                  title="Delete this occasion"
                                  aria-label="Delete this occasion"
                                  onClick={async () => (await askConfirm({ title: 'Delete this occasion?', message: `“${o.name}” will be removed from ${year}.`, confirmLabel: 'Delete' })) && del.mutate(o.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      </MonthRows>
                    );
                  })}
                  {!shown.length && (
                    <tr><td className={`${td} py-8 text-center text-slate-500`} colSpan={cols}>No occasions match.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// a month heading row above the first occasion of each month
function MonthRows({ label, cols, children }) {
  return (
    <>
      {label && (
        <tr>
          <td colSpan={cols} className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold tracking-wide text-brand-700 uppercase">{label}</td>
        </tr>
      )}
      {children}
    </>
  );
}
