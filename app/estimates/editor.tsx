'use client';
import { useDocumentSignature } from '@/components/document-signature';
import { SaveFeedback } from '@/components/ui/save-feedback';
import { documentId } from '@/lib/document-id';
import { DocumentModes } from '@/components/ui/document-modes';
import { Fragment, useCallback, useEffect, useState, useRef } from 'react';
import { dimensionCells } from './dimensions';
import Link from 'next/link';
import { useDocumentSync } from '@/components/use-document-sync';
import { monthVersion, mergeVersions } from '@/lib/document-sync';
import { loadMonth, saveEstimate, syncEstimates } from './actions';
import { Settings } from './settings';
import { money, WorkCard } from './work';
import {
  measurement,
  summary,
  type Area,
  type Estimate,
  type Unit,
  type Work,
} from '@/lib/estimate';
import '../quotations/quotes.css';
import './estimates.css';

type Props = {
  user: string;
  companies: { id: string; name: string; active: boolean }[];
  companyName: string;
  contact: string;
};
type Data = { units: Unit[]; areas: Area[]; estimates: Estimate[] };
export default function Estimates({
  user,
  companies,
  companyName,
  contact,
}: Props) {
  const [company, setCompany] = useState(
    companies.find((c) => c.active)?.id ?? companies[0]?.id ?? '',
  );
  const [month, setMonth] = useState(() =>
    new Date()
      .toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })
      .slice(0, 7),
  );
  const [data, setData] = useState<Data>();
  const [selected, setSelected] = useState('');
  const signing = useDocumentSignature(user, selected);
  const [area, setArea] = useState('');
  const [mode, setMode] = useState('Edit');
  const changes = useRef(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const current = data?.estimates.find((e) => e.id === selected);
  const client = companies.find((c) => c.id === company);
  useEffect(() => {
    if (!company || !month) return;
    let cancelled = false;
    loadMonth(user, company, month)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setSelected(result.estimates[0]?.id ?? '');
        setArea(result.areas[0]?.id ?? '');
      })
      .catch(() => {
        if (!cancelled)
          setMessage(
            'Could not load estimates. Check your connection and try again.',
          );
      });
    return () => {
      cancelled = true;
    };
  }, [user, company, month, attempt]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (!dirty || saving || message || !current) return;
    const timer = setTimeout(async () => {
      const version = changes.current;
      setSaving(true);
      try {
        const revision = await saveEstimate(user, current);
        if (!revision) {
          setMessage(
            'Another device saved this estimate. Save your version as a copy.',
          );
          return;
        }
        setData(
          (prev) =>
            prev && {
              ...prev,
              estimates: prev.estimates.map((e) =>
                e.id === current.id ? { ...e, revision } : e,
              ),
            },
        );
        if (changes.current === version) setDirty(false);
      } catch {
        setMessage('Save failed. Keep this tab open and retry.');
      } finally {
        setSaving(false);
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [current, user, dirty, saving, message]);
  const check = useCallback(async () => {
    if (!data) return;
    const version = changes.current;
    const patch = await syncEstimates(user, company, month, monthVersion(data));
    if (!patch) return;
    const next = {
      units: patch.units,
      areas: patch.areas,
      estimates: mergeVersions(data.estimates, patch.estimates, patch.order),
    };
    return () => {
      if (version !== changes.current) return;
      setData(next);
      setSelected((id) =>
        next.estimates.some((e) => e.id === id)
          ? id
          : (next.estimates[0]?.id ?? ''),
      );
      setArea((id) =>
        next.areas.some((a) => a.id === id) ? id : (next.areas[0]?.id ?? ''),
      );
    };
  }, [user, company, month, data]);
  const syncWarning = useDocumentSync(
    data
      ? new URLSearchParams({ editor: 'estimates', company, month }).toString()
      : '',
    {
      check,
      enabled: !!data && !dirty && !saving && !message,
      known: (token) =>
        !!data &&
        (data.estimates.some((row) => token === row.id + ':' + row.revision) ||
          data.units.some((row) => token === row.id) ||
          data.areas.some((row) => token === row.id)),
    },
  );
  function reset() {
    changes.current++;
    setData(undefined);
    setMode('Edit');
    setMessage('');
    setAttempt((x) => x + 1);
  }
  function create(copy = false) {
    if (!data) return;
    changes.current++;
    const title =
      'Estimate ' + String(data.estimates.length + 1).padStart(2, '0');
    const e: Estimate = {
      id: documentId(),
      revision: 0,
      company_id: company,
      work_month: month + '-01',
      document:
        copy && current
          ? { ...current.document, title: current.document.title + ' (copy)' }
          : { title, works: [], notes: '' },
    };
    setData({ ...data, estimates: [e, ...data.estimates] });
    setSelected(e.id);
    setMode('Edit');
    setMessage('');
    setDirty(true);
  }
  function edit(patch: Partial<Estimate['document']>) {
    if (!data || !current) return;
    changes.current++;
    setData({
      ...data,
      estimates: data.estimates.map((e) =>
        e.id === selected ? { ...e, document: { ...e.document, ...patch } } : e,
      ),
    });
    setDirty(true);
  }
  const doc = current?.document;
  const works = doc?.works ?? [];
  const { groups, total } = summary(
    works,
    data?.units ?? [],
    data?.areas ?? [],
  );
  const complete =
    doc?.title.trim() &&
    works.length > 0 &&
    works.every(
      (w) =>
        w.description.trim() &&
        w.rate &&
        w.rows.every(
          (r) => Number(r.count) > 0 && r.values.every((v) => Number(v) > 0),
        ),
    );
  const period = month
    ? new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      })
    : '';
  const locked = dirty || saving;
  const addWork = (area: string) => {
    const unit = data!.units.find((u) => u.name === 'Nos') ?? data!.units[0];
    const work: Work = {
      area,
      description: '',
      unit: unit.id,
      rate: '',
      rows: [measurement(unit)],
    };
    edit({ works: [...works, work] });
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLInputElement>(
          `[data-work="${works.length}"] .description input`,
        )
        ?.focus(),
    );
  };
  return (
    <main className="quotes est">
      <div className="controls">
        <div className="row">
          <div>
            <h1>Estimates</h1>
            <small role="status">
              {saving ? (
                <SaveFeedback busy text="Saving…" />
              ) : dirty ? (
                'Unsaved changes'
              ) : current ? (
                <SaveFeedback saved text="Saved to Supabase" />
              ) : (
                'Monthly work records'
              )}
              {syncWarning && ' · ' + syncWarning}
            </small>
          </div>
          <Link href="/add/companies">Manage companies ↗</Link>
          <button
            disabled={!data || locked}
            className="primary"
            onClick={() => create()}
          >
            + New estimate
          </button>
        </div>
        <div className="row">
          <label>
            Company
            <select
              disabled={locked}
              value={company}
              onChange={(e) => {
                reset();
                setCompany(e.target.value);
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.active ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Work month
            <input
              type="month"
              disabled={locked}
              value={month}
              onChange={(e) => {
                reset();
                setMonth(e.target.value);
              }}
            />
          </label>
          <label>
            Estimate
            <select
              disabled={!current || locked}
              value={selected}
              onChange={(e) => {
                setSelected(e.target.value);
                setMode('Edit');
              }}
            >
              {!current && <option value="">No estimates</option>}
              {data?.estimates.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.document.title || 'Untitled'} · {e.id.slice(0, 6)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {message && (
          <div role="alert" className="row">
            <span>{message}</span>
            <button onClick={() => (data ? setMessage('') : reset())}>
              Retry
            </button>
            {dirty && (
              <button onClick={() => create(true)}>Save as copy</button>
            )}
          </div>
        )}
        {!company ? (
          <p>Add a company to get started.</p>
        ) : !month ? (
          <p>Select a work month.</p>
        ) : !data && !message ? (
          <p>Loading estimates…</p>
        ) : null}
        {data && (
          <>
            <div className="row tabs">
              <DocumentModes
                mode={mode}
                onChange={setMode}
                canPreview={!!doc}
              />
              {mode !== 'Settings' && doc && (
                <>
                  {mode === 'Edit' && (
                    <b>
                      {works.length} work items · {money(total)}
                    </b>
                  )}
                  {signing.controls}
                  <button
                    disabled={!complete || signing.loading}
                    onClick={() => window.print()}
                  >
                    Print / Save PDF
                  </button>
                </>
              )}
            </div>
            {mode === 'Settings' && signing.settings}
            {mode === 'Settings' ? (
              <Settings
                user={user}
                company={company}
                units={data.units}
                areas={data.areas}
                onArea={(a) => {
                  if (a.company_id !== company) return;
                  setArea(a.id);
                  setData(
                    (prev) => prev && { ...prev, areas: [...prev.areas, a] },
                  );
                }}
                onUnit={(u) =>
                  setData(
                    (prev) => prev && { ...prev, units: [...prev.units, u] },
                  )
                }
              />
            ) : !doc ? (
              <section>
                <h2>
                  {client?.name} · {period}
                </h2>
                <p>
                  No estimates yet. Create an estimate to start recording work,
                  or set up areas in Settings.
                </p>
              </section>
            ) : (
              <>
                {!complete && (
                  <p className="hint">
                    To print, enter a title, work descriptions, rates and
                    positive measurements.
                  </p>
                )}
                {mode === 'Edit' && (
                  <fieldset>
                    <label>
                      Estimate title
                      <input
                        maxLength={150}
                        value={doc.title}
                        onChange={(e) => edit({ title: e.target.value })}
                      />
                    </label>
                    {data.areas.length === 0 || !data.units.length ? (
                      <button onClick={() => setMode('Settings')}>
                        Set up areas and units →
                      </button>
                    ) : (
                      <div className="row">
                        <label>
                          Department or area
                          <select
                            value={area}
                            onChange={(e) => setArea(e.target.value)}
                          >
                            {data.areas.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          className="primary"
                          onClick={() => addWork(area)}
                        >
                          + Add work
                        </button>
                        <button onClick={() => setMode('Settings')}>
                          Manage areas & units
                        </button>
                      </div>
                    )}
                    {groups.map((g) => (
                      <div key={g.area.id}>
                        <div className="row area">
                          <h2>{g.area.name}</h2>
                          <b>{money(g.total)}</b>
                        </div>
                        {g.items.map((item) => (
                          <div data-work={item.i} key={item.i}>
                            <WorkCard
                              item={item}
                              areas={data.areas}
                              units={data.units}
                              month={month}
                              change={(work) =>
                                edit({
                                  works: works.map((w, i) =>
                                    item.i === i ? work : w,
                                  ),
                                })
                              }
                              remove={() =>
                                edit({
                                  works: works.filter((_, i) => i !== item.i),
                                })
                              }
                            />
                          </div>
                        ))}
                        <button onClick={() => addWork(g.area.id)}>
                          + Add work in {g.area.name}
                        </button>
                      </div>
                    ))}
                    <label>
                      Notes
                      <textarea
                        maxLength={5000}
                        value={doc.notes}
                        onChange={(e) => edit({ notes: e.target.value })}
                      />
                    </label>
                  </fieldset>
                )}
              </>
            )}
          </>
        )}
      </div>
      {doc && (
        <article className={mode === 'Preview' ? 'paper' : 'paper off'}>
          <div className="estimate-letterhead">
            <strong>Estimate</strong>
            <h2>{companyName}</h2>
            <p>{contact}</p>
          </div>
          <div
            className="sheet-scroll"
            role="region"
            aria-label="Estimate work details"
            tabIndex={0}
          >
            <table aria-label="Work details by department">
              <colgroup>
                {[4, 25, 8, 8, 8, 8, 6, 11, 10, 12].map((width, i) => (
                  <col key={i} style={{ width: width + '%' }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th className="client" colSpan={7}>
                    M/s {client?.name}
                  </th>
                  <th colSpan={3}>{period}</th>
                </tr>
                <tr>
                  <th className="client" colSpan={7}>
                    {doc.title}
                  </th>
                  <th colSpan={3}>Ref. {selected.slice(0, 6)}</th>
                </tr>
                <tr>
                  <th colSpan={10}>Work Details Sheet</th>
                </tr>
                <tr>
                  {[
                    'No.',
                    'Particulars',
                    'Date',
                    'L',
                    'W',
                    'H',
                    'Nos.',
                    'Quantity',
                    'Rate (₹)',
                    'Amount (₹)',
                  ].map((label) => (
                    <th scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map(({ area, items, total: subtotal }) => (
                <Fragment key={area.id}>
                  <tbody className="area-heading">
                    <tr>
                      <th colSpan={10}>{area.name}</th>
                    </tr>
                  </tbody>
                  {items.map(
                    (
                      { work, unit, quantity, amount, quantities, i },
                      index,
                    ) => {
                      const multiple = work.rows.length > 1;
                      return (
                        <tbody className="estimate-work" key={i}>
                          {work.rows.map((r, j) => {
                            const { cells, other } = dimensionCells(
                              unit,
                              r.values,
                            );
                            return (
                              <tr key={j}>
                                <td>{j === 0 ? index + 1 : null}</td>
                                <td>
                                  {j === 0 && work.description}
                                  {other.length > 0 && (
                                    <div className="extra-dimensions">
                                      {other.join(' × ')}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  {r.day
                                    ? r.day.slice(8) + ' ' + period.slice(0, 3)
                                    : '—'}
                                </td>
                                {cells.map((value, k) => (
                                  <td key={k}>{value}</td>
                                ))}
                                <td>{r.count || '—'}</td>
                                <td>
                                  {quantities[j].toFixed()} {unit.name}
                                </td>
                                <td>{!multiple && work.rate}</td>
                                <td>{!multiple && money(amount)}</td>
                              </tr>
                            );
                          })}
                          {multiple && (
                            <tr className="work-total">
                              <td colSpan={7}>Total</td>
                              <td>
                                {quantity.toFixed()} {unit.name}
                              </td>
                              <td>{work.rate}</td>
                              <td>{money(amount)}</td>
                            </tr>
                          )}
                        </tbody>
                      );
                    },
                  )}
                  {groups.length > 1 && (
                    <tbody className="area-total">
                      <tr>
                        <td colSpan={9}>Area subtotal</td>
                        <td>{money(subtotal)}</td>
                      </tr>
                    </tbody>
                  )}
                </Fragment>
              ))}
              <tbody className="gross">
                <tr>
                  <td colSpan={9}>Gross amount</td>
                  <td>{money(total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="dimension-key">
            L = Length　 W = Width　 H = Height　 Nos. = Count
          </p>
          <footer>
            <p>{doc.notes}</p>
            <div>
              For {companyName}
              {signing.line}
            </div>
          </footer>
        </article>
      )}
    </main>
  );
}
