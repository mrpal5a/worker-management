'use client';
import { QueryField } from '@/components/ui/query-field';
import { SaveFeedback } from '@/components/ui/save-feedback';
import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  headings,
  salaryCells,
  totals,
  salary,
  entrySchema,
  type Source,
  type Entry,
} from '@/lib/salary';
import { SalaryQueue, type Draft } from './inline';
import { saveSalary } from './actions';

const format = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 5 });
function display(v: string | number | null) {
  return typeof v === 'number' ? format.format(v) : v || '—';
}
const rupees = (v: number) => '₹' + format.format(v);

function Edit({
  source,
  period,
  close,
  apply,
  preview,
}: {
  source: Source;
  period: string;
  close: () => void;
  apply: (e: Entry) => void;
  preview: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [entry, set] = useState(source.entry);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fixed, setFixed] = useState((entry.fixed_pay ?? source.inherited) > 0);
  const pay = salary({ ...source, entry });
  function number(
    key: 'fixed_pay' | 'ot_rate' | 'due' | 'voucher' | 'deduction',
    label: string,
    hint: string,
    required = false,
  ) {
    return (
      <label key={key + String(fixed)}>
        {label}
        <input
          type="number"
          step=".01"
          required={required}
          min={required ? 0.01 : 0}
          max="999999999999.99"
          placeholder={hint}
          defaultValue={entry[key] ?? ''}
          onChange={(e) =>
            set({
              ...entry,
              [key]:
                e.target.value === ''
                  ? key === 'due'
                    ? 0
                    : null
                  : Number(e.target.value),
            })
          }
        />
      </label>
    );
  }
  return (
    <dialog
      ref={dialog}
      aria-label={'Salary for ' + source.name}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = entrySchema.safeParse(entry);
          if (!parsed.success || (fixed && !pay.fixed)) {
            setError('Check salary amounts and decimal places.');
            return;
          }
          setBusy(true);
          try {
            const problem = preview ? null : await saveSalary(parsed.data);
            if (problem) setError(problem);
            else apply({ ...entry, revision: entry.revision + 1 });
          } catch {
            setError('Unable to save. Check your connection and try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <div className="bar">
            <div>
              <small>{period}</small>
              <h2>{source.name}</h2>
            </div>
            <button type="button" onClick={close}>
              Cancel
            </button>
          </div>
          <label>
            Pay type
            <select
              value={fixed ? 'fixed' : 'daily'}
              onChange={(e) => {
                const next = e.target.value === 'fixed';
                setFixed(next);
                set({
                  ...entry,
                  fixed_pay: next
                    ? source.entry.fixed_pay || source.inherited || null
                    : 0,
                  ot_rate: null,
                  voucher: null,
                });
              }}
            >
              <option value="daily">Daily wage + overtime</option>
              <option value="fixed">Fixed monthly salary · no OT</option>
            </select>
          </label>
          {fixed ? (
            <label>
              Monthly salary (₹)
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                defaultValue={entry.fixed_pay ?? (source.inherited || '')}
                onChange={(e) =>
                  set({ ...entry, fixed_pay: Number(e.target.value) })
                }
              />
            </label>
          ) : (
            <p>
              {source.days} days · {source.hours} OT hours · Base{' '}
              {rupees(source.base)}
            </p>
          )}
          <p>
            Pay type and fixed salary continue from {period} until changed.
            Fixed pay ignores attendance and OT.
          </p>
          <h3>This month only</h3>
          <div className="fields">
            {!fixed &&
              number(
                'ot_rate',
                'OT rate per hour (₹)',
                source.daily === null
                  ? 'From attendance'
                  : String(source.daily / 8),
              )}
            {number(
              'voucher',
              'Voucher override (₹)',
              format.format(pay.earned),
            )}
            {number('due', 'Due to add (₹)', '0')}
            {number(
              'deduction',
              'Advance / loan deduction (₹)',
              format.format(source.repaid),
            )}
            <label>
              All-time advance note
              <input
                maxLength={250}
                placeholder={rupees(source.allTime)}
                value={entry.advance_note}
                onChange={(e) =>
                  set({ ...entry, advance_note: e.target.value })
                }
              />
            </label>
          </div>
          <label>
            Remark
            <textarea
              maxLength={1000}
              rows={2}
              value={entry.remark}
              onChange={(e) => set({ ...entry, remark: e.target.value })}
            />
          </label>
          <p>
            Leave overrides blank for automatic values. Recorded repayments
            total {rupees(source.repaid)}. A deduction override only changes
            this register. Record actual repayments in Advances.
          </p>
          <div className="summary">
            <span>
              Voucher<b>{rupees(pay.voucher)}</b>
            </span>
            <span>
              Total salary<b>{rupees(pay.gross)}</b>
            </span>
            <span>
              Net payable<b>{rupees(pay.net)}</b>
            </span>
          </div>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="primary">
            {busy ? (
              <SaveFeedback busy text="Saving…" />
            ) : preview ? (
              'Apply to preview'
            ) : (
              'Save salary'
            )}
          </button>
        </fieldset>
      </form>
    </dialog>
  );
}
export default function Register({
  sources,
  business,
  period,
  preview,
}: {
  sources: Source[];
  business: string;
  period: string;
  preview: boolean;
}) {
  const [local, setLocal] = useState<Record<string, Entry>>({});
  const [editing, setEditing] = useState<Source>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [exportState, setExportState] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [typing, setTyping] = useState<{ id: string; text: string }>();
  const [saved, setSaved] = useState(false);
  const [queue] = useState(
    () =>
      new SalaryQueue(
        preview ? async () => null : saveSalary,
        (pending, entry) => {
          setDrafts(pending);
          if (entry) {
            setLocal((prev) => ({ ...prev, [entry.worker_id]: entry }));
            setSaved(true);
          }
        },
      ),
  );
  const pending = Object.keys(drafts).length > 0;
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);
  const failures = sources.filter((s) => drafts[s.entry.worker_id]?.error);
  function cell(
    s: Source,
    column: 'remark' | 'deduction',
    value: string | number | null,
  ) {
    const id = s.entry.worker_id;
    const draft = drafts[id];
    const amount = column === 'deduction';
    return (
      <>
        <input
          className="inline-edit"
          data-column={column}
          aria-label={(amount ? 'Deduction for ' : 'Remark for ') + s.name}
          aria-invalid={!!draft?.error}
          inputMode={amount ? 'decimal' : 'text'}
          maxLength={amount ? 18 : 1000}
          placeholder={amount ? format.format(s.repaid) : 'Add remark'}
          value={
            amount
              ? typing?.id === id
                ? typing.text
                : (draft?.amount ?? String(s.entry.deduction ?? ''))
              : s.entry.remark
          }
          onFocus={(e) => {
            if (amount) e.target.select();
          }}
          onChange={(e) => {
            if (amount) setTyping({ id, text: e.target.value });
            queue.edit(s.entry, column, e.target.value);
          }}
          onBlur={() => {
            if (amount) setTyping(undefined);
            void queue.flush(id);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const input = e.currentTarget;
            const next = input
              .closest('tr')
              ?.nextElementSibling?.querySelector<HTMLInputElement>(
                `[data-column="${column}"]`,
              );
            if (next) next.focus();
            else input.blur();
          }}
        />
        <span className="print-value">{display(value)}</span>
      </>
    );
  }
  const rows = sources
    .map((s) => ({
      ...s,
      entry:
        (local[s.entry.worker_id]?.revision ?? 0) > s.entry.revision
          ? local[s.entry.worker_id]
          : s.entry,
    }))
    .filter((s) => {
      const p = salary(s);
      return (
        s.name.toLowerCase().includes(query.trim().toLowerCase()) &&
        (filter === 'all' ||
          (filter === 'fixed'
            ? p.fixed > 0
            : filter === 'daily'
              ? !p.fixed
              : p.gross !== 0 || p.deduction !== 0))
      );
    });
  const visible = rows.map((s) => ({
    ...s,
    entry: drafts[s.entry.worker_id]?.entry ?? s.entry,
  }));
  const total = totals(visible);
  return (
    <>
      {preview && (
        <p role="alert">
          Preview only. Supabase salary records are unavailable. Fixed salaries
          and adjustments are missing. Changes here are temporary. Apply
          migration 0008 and refresh before payroll.
        </p>
      )}
      <div className="bar salary-tools">
        <div className="salary-caption">
          {business}
          <span> · {period}</span>
        </div>
        <Link href="/add/workers">Manage workers ↗</Link>
        <button
          className="primary"
          disabled={pending || !rows.length || exportState === 'busy'}
          onClick={async () => {
            setExportState('busy');
            try {
              const { exportSalary } = await import('./excel');
              await exportSalary(
                rows,
                business,
                preview ? 'DRAFT - ' + period : period,
              );
              setExportState('');
            } catch {
              setExportState('failed');
            }
          }}
        >
          {exportState === 'busy'
            ? 'Exporting…'
            : preview
              ? 'Export draft Excel'
              : 'Export Excel'}
        </button>
        <button
          disabled={pending || preview || !rows.length}
          onClick={() => window.print()}
        >
          Print / Save PDF
        </button>
      </div>
      {exportState === 'failed' && (
        <p role="alert">Export failed. Please retry.</p>
      )}
      <div className="summary">
        {[10, 11, 12].map((i) => (
          <span key={i}>
            <em className="not-italic">{headings[i]}</em>
            <b className="salary-amount">
              {Array.from(rupees(total[i] as number), (digit, position) => (
                <i
                  key={position + digit}
                  style={{ animationDelay: Math.min(position, 7) * 12 + 'ms' }}
                >
                  {digit}
                </i>
              ))}
            </b>
          </span>
        ))}
      </div>
      <div className="bar filters">
        <QueryField
          value={query}
          onChange={setQuery}
          placeholder="Find a worker"
        />
        <select
          aria-label="Filter salary"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All workers</option>
          <option value="paid">With salary or deductions</option>
          <option value="daily">Daily wage</option>
          <option value="fixed">Fixed salary</option>
        </select>
        <span>
          {rows.length} of {sources.length} workers
        </span>
      </div>
      <details className="salary-help">
        <summary>Editing and calculation guide</summary>
        <p>
          Select a name for pay settings. Edit deductions and remarks in the
          table. Enter moves down and Tab moves across. Clear a deduction to use
          recorded repayments, or enter 0 to deduct nothing.
        </p>
        <p>
          Voucher = salary amount + OT unless overridden. Total = voucher +
          dues. Net = total − deduction. All-time advances show principal issued
          through this month or a custom note.
        </p>
      </details>
      <div className="save-state" role="status">
        {failures.length ? (
          'Unsaved changes'
        ) : pending ? (
          <SaveFeedback busy text="Saving…" />
        ) : saved ? (
          preview ? (
            'Applied to preview'
          ) : (
            <SaveFeedback saved text="Changes saved" />
          )
        ) : (
          'Totals and exports follow the current filter.'
        )}
      </div>
      {failures.map((s) => (
        <p role="alert" key={s.entry.worker_id}>
          {s.name} · {drafts[s.entry.worker_id].error}{' '}
          <button onClick={() => queue.retry(s.entry.worker_id)}>Retry</button>
        </p>
      ))}
      {rows.some((s) => !s.active && salary(s).fixed > 0) && (
        <p role="alert">
          Inactive staff with fixed salaries are included. Review their
          effective pay type before processing payroll.
        </p>
      )}
      <div className="grid-wrap">
        <table>
          <thead>
            <tr>
              {headings.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((s, i) => (
              <tr key={s.entry.worker_id}>
                {salaryCells(s, i).map((v, j) => (
                  <td key={j}>
                    {j === 1 ? (
                      <button
                        className="name"
                        disabled={!!drafts[s.entry.worker_id]}
                        onClick={() => setEditing(s)}
                      >
                        {s.name}
                        {!s.active ? ' (inactive)' : ''}
                      </button>
                    ) : j === 11 ? (
                      cell(s, 'deduction', v)
                    ) : j === 14 ? (
                      cell(s, 'remark', v)
                    ) : (
                      display(v)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              {total.map((v, i) => (
                <td key={i}>{v === null ? '' : display(v)}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {!rows.length && <p>No workers in this view.</p>}
      {editing && (
        <Edit
          source={editing}
          preview={preview}
          period={period}
          close={() => setEditing(undefined)}
          apply={(entry) => {
            setLocal((prev) => ({ ...prev, [entry.worker_id]: entry }));
            setEditing(undefined);
          }}
        />
      )}
    </>
  );
}
