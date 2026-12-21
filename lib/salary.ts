import { businessDate } from './date';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { STANDARD_HOURS, sum } from './payroll';
import type { ReportRow } from './reports';
import type { AdvanceWithPayments } from './repo';
import type { WorkerRow } from './supabase';

const amount = z.number().min(0).max(999999999999.99).multipleOf(0.01);
export const entrySchema = z.object({
  worker_id: z.uuid(),
  pay_month: z.iso.date().refine((s) => s.endsWith('-01')),
  revision: z.number().int().nonnegative(),
  fixed_pay: amount.nullable(),
  ot_rate: amount.nullable(),
  voucher: amount.nullable(),
  due: amount,
  deduction: amount.nullable(),
  advance_note: z.string().max(250),
  remark: z.string().max(1000),
});
export type Entry = z.infer<typeof entrySchema>;
export function salarySource(
  worker: WorkerRow,
  month: string,
  attendance: ReportRow[],
  advances: AdvanceWithPayments[],
  history: Entry[],
) {
  const rows = attendance.filter((r) => r.workerId === worker.id);
  const rates = [...new Set(rows.map((r) => r.payRate.toString()))];
  const loans = advances.filter(
    (a) =>
      a.worker_id === worker.id &&
      businessDate(new Date(a.created_at)).slice(0, 7) <= month.slice(0, 7),
  );
  const payments = advances
    .filter((a) => a.worker_id === worker.id)
    .flatMap((a) =>
      a.advance_payments.filter(
        (p) => p.paid_on.slice(0, 7) === month.slice(0, 7),
      ),
    );
  const records = history.filter((r) => r.worker_id === worker.id);
  const inherited =
    records
      .filter((r) => r.pay_month < month && r.fixed_pay !== null)
      .sort((a, b) => b.pay_month.localeCompare(a.pay_month))[0]?.fixed_pay ??
    0;
  const entry = records.find((r) => r.pay_month === month) ?? {
    worker_id: worker.id,
    pay_month: month,
    revision: 0,
    fixed_pay: null,
    ot_rate: null,
    voucher: null,
    due: 0,
    deduction: null,
    advance_note: '',
    remark: '',
  };
  return {
    entry,
    inherited,
    name: worker.name,
    active: worker.active,
    days: sum(rows.map((r) => r.dayFraction)).toNumber(),
    hours: sum(rows.map((r) => r.otHours)).toNumber(),
    daily: rates.length > 1 ? null : Number(rates[0] ?? worker.pay_rate),
    base: sum(rows.map((r) => r.payRate.times(r.dayFraction)))
      .toDecimalPlaces(2)
      .toNumber(),
    overtime: sum(
      rows.map((r) => r.payRate.div(STANDARD_HOURS).times(r.otHours)),
    )
      .toDecimalPlaces(2)
      .toNumber(),
    repaid: sum(payments.map((p) => new Decimal(p.amount))).toNumber(),
    allTime: sum(loans.map((a) => new Decimal(a.principal))).toNumber(),
  };
}
export type Source = ReturnType<typeof salarySource>;
export function salary(s: Source) {
  const e = s.entry;
  const fixed = e.fixed_pay ?? s.inherited;
  const base = fixed || s.base;
  const hours = fixed ? 0 : s.hours;
  const rate = fixed
    ? null
    : (e.ot_rate ??
      (s.daily === null
        ? null
        : new Decimal(s.daily).div(STANDARD_HOURS).toNumber()));
  const ot = fixed
    ? 0
    : e.ot_rate === null
      ? s.overtime
      : new Decimal(hours).times(e.ot_rate).toDecimalPlaces(2).toNumber();
  const earned = new Decimal(base).plus(ot);
  const voucher = e.voucher ?? earned.toNumber();
  const gross = new Decimal(voucher).plus(e.due);
  const deduction = e.deduction ?? s.repaid;
  const net = gross.minus(deduction);
  return {
    fixed,
    base,
    hours,
    rate,
    ot,
    earned: earned.toNumber(),
    voucher,
    gross: gross.toNumber(),
    deduction,
    net: net.toNumber(),
  };
}
export const headings = [
  'Sr. No.',
  'Name',
  'Days present',
  'Salary per day',
  'Salary amount',
  'OT hours',
  'OT per hour',
  'OT amount',
  'Due amount',
  'Salary as per voucher',
  'Total salary',
  'Advance / loan deduction',
  'Net payment payable',
  'All-time advances',
  'Remark',
];
export function salaryCells(s: Source, index: number) {
  const p = salary(s);
  return [
    index + 1,
    s.name,
    p.fixed ? 'Fixed' : s.days,
    p.fixed ? null : (s.daily ?? 'Varies'),
    p.base,
    p.fixed ? null : p.hours,
    p.fixed ? null : (p.rate ?? 'Varies'),
    p.fixed ? null : p.ot,
    s.entry.due,
    p.voucher,
    p.gross,
    p.deduction,
    p.net,
    s.entry.advance_note || s.allTime,
    s.entry.remark,
  ];
}
export function totals(rows: Source[]) {
  const cells = rows.map(salaryCells);
  return headings.map((_, i) =>
    i === 1
      ? 'Total'
      : [2, 4, 5, 7, 8, 9, 10, 11, 12].includes(i)
        ? sum(
            cells.map((r) => new Decimal(typeof r[i] === 'number' ? r[i] : 0)),
          ).toNumber()
        : null,
  );
}

export type SalaryInputs = {
  history: Entry[] | null;
  advances: AdvanceWithPayments[];
  amounts: Record<string, { principal: string; repaid: string }>;
};
function groupByWorker<T>(items: T[], id: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = id(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
export function salarySources(
  workers: WorkerRow[],
  month: string,
  attendance: ReportRow[],
  inputs: SalaryInputs,
) {
  const days = groupByWorker(attendance, (r) => r.workerId);
  const records = groupByWorker(inputs.history ?? [], (r) => r.worker_id);
  const loans = groupByWorker(inputs.advances, (r) => r.worker_id);
  return workers.map((worker) => {
    const source = salarySource(
      worker,
      month,
      days.get(worker.id) ?? [],
      loans.get(worker.id) ?? [],
      records.get(worker.id) ?? [],
    );
    const amounts = inputs.amounts[worker.id];
    if (amounts) {
      source.repaid = new Decimal(amounts.repaid).toNumber();
      source.allTime = new Decimal(amounts.principal).toNumber();
    }
    return source;
  });
}
