'use client';
import { useDocumentSignature } from '@/components/document-signature';
import { SaveFeedback } from '@/components/ui/save-feedback';
import { DocumentModes } from '@/components/ui/document-modes';
import { useState } from 'react';
import { calculate, type Item } from '@/lib/quotation';
import { defaults, displayedTerms } from './quote-data';
import './quotes.css';
import { useBook } from './use-book';
import { draft, type Book, type Quote } from '@/lib/quote-book';

const blank = (): Item => ({ description: '', unit: '', rate: '', qty: '1' });
function create(n: number, settings: typeof defaults) {
  return {
    number: 'Q-' + String(n).padStart(3, '0'),
    date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }),
    client: '',
    subject: 'Quotation for work',
    terms: settings.terms,
    company: settings.company,
    contact: settings.contact,
    items: [blank()],
    priced: false,
    gst: '0',
  };
}
function initial(settings: typeof defaults) {
  return create(1, settings);
}
const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});
const amount = (v: { toNumber(): number }) => money.format(v.toNumber());
export default function Editor({
  userId,
  shared,
  remote,
}: {
  userId: string;
  shared: boolean;
  remote: Book | null;
}) {
  const { book, persist, status, error, warning, retry } = useBook(
    userId,
    remote,
    initial,
    shared,
  );
  const [exportState, setExportState] = useState<'idle' | 'busy' | 'failed'>(
    'idle',
  );
  const [mode, setMode] = useState('Edit');
  const [unit, setUnit] = useState('');
  const signing = useDocumentSignature(userId, book?.selected ?? '');
  if (!book) return <p className="p-8">{error || 'Loading quotations…'}</p>;
  const { rows, config, selected } = book;
  const { settings } = config;
  const q = rows.find((row) => row.id === selected)!.document;
  const { priced, items } = q;
  const sums = calculate(items, priced ? q.gst : '0');
  const update = (patch: Partial<Quote>) =>
    persist({
      ...book,
      rows: rows.map((row) =>
        row.id === selected
          ? { ...row, document: { ...q, ...patch }, dirty: true }
          : row,
      ),
    });
  const change = (i: number, patch: Partial<Item>) =>
    update({ items: items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const configure = (patch: Partial<typeof defaults>) =>
    persist({
      ...book,
      config: { ...config, dirty: true, settings: { ...settings, ...patch } },
    });
  const add = () => {
    const saved = rows.filter((r) => r.revision || r.dirty);
    const row = draft(create(saved.length + 1, settings));
    row.dirty = false;
    persist({ ...book, rows: [...saved, row], selected: row.id });
    setMode('Edit');
  };
  const numeric = (
    label: string,
    value: string,
    onChange: (s: string) => void,
    places = 2,
  ) => (
    <input
      aria-label={label}
      inputMode="decimal"
      placeholder="0"
      value={value}
      onChange={(e) => {
        const s = e.target.value;
        if (
          new RegExp('^(?:[0-9]{1,8}(?:[.][0-9]{0,' + places + '})?)?$').test(s)
        )
          onChange(s);
      }}
    />
  );
  const ready =
    q.client.trim() &&
    q.company.trim() &&
    q.date &&
    q.number.trim() &&
    items.every(
      (i) => i.description.trim() && i.rate && (!priced || Number(i.qty) > 0),
    ) &&
    (!priced || Number(q.gst) <= 100);
  return (
    <main className="quotes">
      <div className="controls">
        <div className="row">
          <div>
            <h1>Quotations</h1>
            <small role="status">
              <SaveFeedback
                text={status}
                saved={status === 'Saved to Supabase'}
                busy={status === 'Saving…'}
              />{' '}
              {warning}
            </small>
            {error && <button onClick={retry}>Retry save</button>}
          </div>
          <button className="primary" onClick={add}>
            + New quote
          </button>
        </div>
        <div className="row">
          <select
            aria-label="Open quotation"
            value={selected}
            onChange={(e) => {
              persist({ ...book, selected: e.target.value });
              setMode('Edit');
            }}
          >
            {rows.map(({ document: x, id }) => (
              <option key={id} value={id}>
                {x.number} · {x.client || 'Untitled'}
              </option>
            ))}
          </select>
          <DocumentModes mode={mode} onChange={setMode} />
          {mode !== 'Settings' && (
            <>
              <button
                disabled={!ready || exportState === 'busy'}
                onClick={async () => {
                  setExportState('busy');
                  try {
                    const { downloadExcel } = await import('./excel');
                    await downloadExcel(q);
                    setExportState('idle');
                  } catch {
                    setExportState('failed');
                  }
                }}
              >
                {exportState === 'busy' ? 'Preparing Excel…' : 'Export Excel'}
              </button>
              {exportState === 'failed' && (
                <span role="alert">Excel export failed. Please retry.</span>
              )}
            </>
          )}
          {mode !== 'Settings' && (
            <>
              {signing.controls}
              <button
                className="primary"
                disabled={!ready || signing.loading}
                onClick={() => window.print()}
              >
                Print / Save PDF
              </button>
            </>
          )}
        </div>
        {mode === 'Settings' && signing.settings}
        {mode === 'Settings' ? (
          <section>
            <h2>Units</h2>
            <p>
              Units and business defaults are shared with all users. Existing
              quotes keep their details.
            </p>
            <div className="row">
              {settings.units.map((u) => (
                <button
                  key={u}
                  aria-label={'Remove ' + u}
                  onClick={() =>
                    configure({ units: settings.units.filter((v) => v !== u) })
                  }
                >
                  {u} ×
                </button>
              ))}
            </div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                configure({ units: [...settings.units, unit.trim()] });
                setUnit('');
              }}
            >
              <input
                placeholder="New unit"
                aria-label="New unit"
                maxLength={40}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
              <button
                disabled={
                  !unit.trim() ||
                  settings.units.some(
                    (u) => u.toLowerCase() === unit.trim().toLowerCase(),
                  )
                }
              >
                Add unit
              </button>
            </form>
            <small>Removing a unit keeps it on existing lines.</small>
            <h2>Defaults for new quotes</h2>
            <label>
              Business name
              <input
                value={settings.company}
                onChange={(e) => configure({ company: e.target.value })}
              />
            </label>
            <label>
              Addresses and phone
              <textarea
                rows={3}
                value={settings.contact}
                onChange={(e) => configure({ contact: e.target.value })}
              />
            </label>
            <label>
              Terms
              <textarea
                value={settings.terms}
                onChange={(e) => configure({ terms: e.target.value })}
              />
            </label>
            <button
              onClick={() => {
                update({
                  company: settings.company,
                  contact: settings.contact,
                  terms: settings.terms,
                });
                setMode('Edit');
              }}
            >
              Apply business details and terms to current quote
            </button>
          </section>
        ) : (
          <>
            {!ready && (
              <p className="hint">
                To print, complete the business name, client, number, date,
                descriptions and rates.{' '}
                {priced &&
                  'Quantities must be positive and GST must be 0–100%.'}
              </p>
            )}
            {mode === 'Edit' && (
              <>
                <section>
                  <div className="row">
                    <label>
                      Prepared for
                      <input
                        placeholder="Client name"
                        value={q.client}
                        onChange={(e) => update({ client: e.target.value })}
                      />
                    </label>
                    <label>
                      Quote no.
                      <input
                        value={q.number}
                        onChange={(e) => update({ number: e.target.value })}
                      />
                    </label>
                    <label>
                      Date
                      <input
                        type="date"
                        value={q.date}
                        onChange={(e) => update({ date: e.target.value })}
                      />
                    </label>
                  </div>
                  <label>
                    Subject
                    <input
                      value={q.subject}
                      onChange={(e) => update({ subject: e.target.value })}
                    />
                  </label>
                </section>
                <section>
                  <div className="row">
                    <h2>Line items</h2>
                    <button
                      aria-pressed={!priced}
                      onClick={() => update({ priced: false })}
                    >
                      Rates only
                    </button>
                    <button
                      aria-pressed={priced}
                      onClick={() => update({ priced: true })}
                    >
                      With quantities
                    </button>
                  </div>
                  {items.map((item, i) => (
                    <div className="line" key={i}>
                      <label>
                        {i + 1}. Description
                        <input
                          value={item.description}
                          onChange={(e) =>
                            change(i, { description: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Unit
                        <select
                          value={item.unit}
                          onChange={(e) => change(i, { unit: e.target.value })}
                        >
                          <option value="">—</option>
                          {Array.from(new Set([...settings.units, item.unit]))
                            .filter(Boolean)
                            .map((u) => (
                              <option key={u}>{u}</option>
                            ))}
                        </select>
                      </label>
                      {priced && (
                        <label>
                          Qty
                          {numeric(
                            'Quantity ' + (i + 1),
                            item.qty,
                            (qty) => change(i, { qty }),
                            3,
                          )}
                        </label>
                      )}
                      <label>
                        Rate (₹)
                        {numeric('Rate ' + (i + 1), item.rate, (rate) =>
                          change(i, { rate }),
                        )}
                      </label>
                      {priced && (
                        <label>
                          Amount<strong>{amount(sums.amounts[i])}</strong>
                        </label>
                      )}
                      <button
                        aria-label={'Remove line ' + (i + 1)}
                        onClick={() =>
                          update({
                            items:
                              items.length === 1
                                ? [blank()]
                                : items.filter((_, j) => j !== i),
                          })
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <div className="row">
                    <button
                      onClick={() => update({ items: [...items, blank()] })}
                    >
                      + Add line
                    </button>
                    {priced && (
                      <>
                        <label>
                          GST %
                          {numeric('GST percentage', q.gst, (gst) =>
                            update({ gst }),
                          )}
                        </label>
                        <b>
                          {amount(sums.subtotal)} + {amount(sums.tax)} GST ={' '}
                          {amount(sums.total)}
                        </b>
                      </>
                    )}
                  </div>
                </section>
                <section>
                  <label>
                    Terms and notes
                    <textarea
                      rows={3}
                      value={q.terms}
                      onChange={(e) => update({ terms: e.target.value })}
                    />
                  </label>
                  <button
                    className="primary"
                    onClick={() => {
                      setMode('Preview');
                      window.scrollTo(0, 0);
                    }}
                  >
                    Preview quotation →
                  </button>
                </section>
              </>
            )}
          </>
        )}
      </div>
      <article className={mode === 'Preview' ? 'paper' : 'paper off'}>
        <div className="mast">
          <div>
            <h2>{q.company}</h2>
            <p>{q.contact}</p>
          </div>
          <div>
            <b>QUOTATION</b>
            <br />
            {q.number}
            <br />
            {q.date &&
              new Date(q.date + 'T00:00:00').toLocaleDateString('en-GB', {
                dateStyle: 'medium',
              })}
          </div>
        </div>
        <small>PREPARED FOR</small>
        <h2>{q.client}</h2>
        <p>{q.subject}</p>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Description</th>
              <th>Unit</th>
              {priced && <th>Qty</th>}
              <th>Rate</th>
              {priced && <th>Amount</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{item.description}</td>
                <td>{item.unit || '—'}</td>
                {priced && <td>{item.qty}</td>}
                <td>{item.rate ? money.format(Number(item.rate)) : '—'}</td>
                {priced && <td>{amount(sums.amounts[i])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {priced && (
          <div className="totals">
            Subtotal　{amount(sums.subtotal)}
            <br />
            GST ({q.gst || 0}%)　{amount(sums.tax)}
            <h2>Total　{amount(sums.total)}</h2>
          </div>
        )}
        <footer>
          <div>
            {q.terms && (
              <>
                <small>TERMS &amp; NOTES</small>
                <p>{displayedTerms(q)}</p>
              </>
            )}
          </div>
          <div>
            For {q.company}
            {signing.line}
          </div>
        </footer>
      </article>
    </main>
  );
}
