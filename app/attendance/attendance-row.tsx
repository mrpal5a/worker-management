'use client';

import { useRef, useState, useTransition } from 'react';
import { setAttendance, clearAttendance, type DayFraction } from '@/app/actions/attendance';
import { Select } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { useSearchMatch } from '@/components/ui/search';
import { calcPay } from '@/lib/payroll';
import { toDecimal } from '@/lib/num';
import { money } from '@/lib/format';

interface Props {
  dateKey: string;
  workerId: string;
  workerName: string;
  companies: { id: string; name: string }[];
  initialCompanyId: string | null;
  initialOt: string;
  initialDayFraction: DayFraction;
  /** Day rate used for the pay preview: the entry's snapshot, else the current rate. */
  payRate: string;
  /** Searchable text for this row: the worker's name and phone. */
  searchText: string;
}

/**
 * One worker's entry for one day.
 *
 * Renders as a two-line block on a phone — name and pay above, controls below —
 * and as a grid row from the `md` breakpoint up. One component serves both, so
 * the two layouts cannot drift apart.
 */
export function AttendanceRow({
  dateKey,
  workerId,
  workerName,
  companies,
  initialCompanyId,
  initialOt,
  initialDayFraction,
  payRate,
  searchText,
}: Props) {
  const [companyId, setCompanyId] = useState(initialCompanyId ?? '');
  const [ot, setOt] = useState(initialOt);
  const savedOt = useRef(initialOt);
  const [dayFraction, setDayFraction] = useState<DayFraction>(initialDayFraction);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hidden = !useSearchMatch(searchText);

  const present = companyId !== '';
  const half = dayFraction === '0.5';
  const otNumber = Number(ot);
  const pay =
    present && Number.isFinite(otNumber) && otNumber >= 0
      ? calcPay(toDecimal(payRate), toDecimal(ot || '0'), toDecimal(dayFraction))
      : null;

  function onCompanyChange(next: string) {
    const previous = companyId;
    setCompanyId(next);
    setError(null);

    startTransition(async () => {
      if (next === '') {
        await clearAttendance(dateKey, workerId);
        savedOt.current = '0';
        setOt('0');
        setDayFraction('1');
        return;
      }
      const result = await setAttendance(dateKey, workerId, next, ot, dayFraction);
      if ('error' in result) {
        setError(result.error);
        setCompanyId(previous); // roll back the optimistic change
      } else savedOt.current = ot;
    });
  }

  function onOtCommit(next: string) {
    if (!present || Number(next) === Number(savedOt.current)) return;
    setError(null);

    startTransition(async () => {
      const result = await setAttendance(dateKey, workerId, companyId, next, dayFraction);
      if ('error' in result) {
        setError(result.error);
        setOt(savedOt.current);
      } else savedOt.current = next;
    });
  }

  function onDayFractionChange(next: DayFraction) {
    if (!present || next === dayFraction) return;
    const previous = dayFraction;
    setDayFraction(next);
    setError(null);

    startTransition(async () => {
      const result = await setAttendance(dateKey, workerId, companyId, ot, next);
      if ('error' in result) {
        setError(result.error);
        setDayFraction(previous);
      } else savedOt.current = ot;
    });
  }

  return (
    <li
      className={`border-b border-border-base py-3 transition-opacity attendance-grid md:items-center md:gap-3 md:py-2 ${
        hidden ? 'hidden' : 'md:grid'
      } ${pending ? 'opacity-50' : ''}`}
    >
      {/* Phone: name left, pay right. From md up, both become grid cells. */}
      <div className="mb-2 flex items-start justify-between gap-2 md:contents">
        <div className="flex min-w-0 items-center gap-2 font-medium wrap-anywhere">
          <div className="worker-identity">
            <span>{workerName}</span>
            <span className="attendance-status" data-state={error?'error':pending?'pending':!present?'absent':half?'half':'present'}>
              {error?'Not saved':pending?'Saving…':!present?'Absent':half?'Half day':'Present'}
            </span>
            {error && <div role="alert" className="text-xs font-normal text-danger">{error}</div>}
          </div>
        </div>

        <div className="text-right text-sm tabular-nums attendance-pay" aria-live="polite">
          {pay ? (
            <span className="font-medium">
              {money(pay)}
            </span>
          ) : (
            <span className="text-text-muted">—</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-[1fr_5rem] gap-2 min-[480px]:flex md:contents attendance-controls">
        <Select
          value={companyId}
          onChange={(e) => onCompanyChange(e.target.value)}
          aria-label={`Company for ${workerName}`}
          className="attendance-company min-w-0 flex-1"
        >
          <option value="">— Absent —</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>

        <DayToggle
          value={dayFraction}
          disabled={!present}
          onChange={onDayFractionChange}
          workerName={workerName}
        />

        <Input
          type="number"
          step="0.5"
          min="0"
          max="24"
          value={ot}
          disabled={!present}
          onChange={(e) => setOt(e.target.value)}
          onBlur={(e) => onOtCommit(e.target.value)}
          aria-label={`Overtime hours for ${workerName}`}
          className="attendance-ot w-full min-[480px]:w-16 md:w-full"
        />
      </div>
    </li>
  );
}

/** Full / Half segmented switch — one tap to change, no dropdown to open. */
function DayToggle({
  value,
  disabled,
  onChange,
  workerName,
}: {
  value: DayFraction;
  disabled: boolean;
  onChange: (next: DayFraction) => void;
  workerName: string;
}) {
  const options: { value: DayFraction; label: string; active: string }[] = [
    { value: '1', label: 'Full', active: 'bg-surface text-text-base shadow-sm' },
    { value: '0.5', label: 'Half', active: 'bg-warning-soft text-warning shadow-sm' },
  ];

  return (
    <div
      role="group"
      aria-label={`Full or half day for ${workerName}`}
      className={`inline-flex min-h-11 shrink-0 rounded-md border border-border-strong bg-surface-sunken p-0.5 md:min-h-10 ${
        disabled ? 'opacity-50' : ''
      }`}
    >
      {options.map((o) => {
        // Full shows as selected even on an absent row: it is the default the
        // entry will be saved with when the worker is marked present.
        const selected = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 disabled:cursor-not-allowed ${
              selected ? o.active : 'text-text-muted hover:text-text-base'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
