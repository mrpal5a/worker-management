import { expect, it } from 'vitest';
import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import {
  salarySource,
  salary,
  salaryCells,
  totals,
  entrySchema,
} from './salary';
import { salaryWorkbook } from '@/app/salary/excel';

const worker = {
  id: crypto.randomUUID(),
  name: 'Example',
  pay_rate: 900,
  active: true,
  created_at: '2026-10-01',
  phone: null,
};
const day = {
  workerId: worker.id,
  workerName: worker.name,
  companyId: 'A',
  companyName: 'Works',
  dateKey: '2026-11-01',
  dayFraction: new Decimal(1),
  payRate: new Decimal(900),
  otHours: new Decimal(2),
};
const month = '2026-11-01';
const daily = salarySource(worker, month, [day], [], []);
const fixed = { ...daily, entry: { ...daily.entry, fixed_pay: 15000 } };
it('uses daily snapshots, half days and a monthly OT override', () => {
  expect(salary(daily)).toMatchObject({
    base: 900,
    rate: 112.5,
    ot: 225,
    net: 1125,
  });
  const mixed = salarySource(
    worker,
    month,
    [day, { ...day, payRate: new Decimal(800), dayFraction: new Decimal(0.5) }],
    [],
    [],
  );
  expect(salary(mixed)).toMatchObject({
    base: 1300,
    ot: 425,
    rate: null,
    net: 1725,
  });
  expect(
    salary({ ...mixed, entry: { ...mixed.entry, ot_rate: 112 } }).net,
  ).toBe(1748);
});
it('ignores attendance and OT for fixed staff, carrying only the salary forward', () => {
  const input = {
    ...fixed.entry,
    ot_rate: 200,
    voucher: 12129,
    due: 50,
    deduction: 100,
  };
  expect(salary({ ...fixed, entry: input })).toMatchObject({
    hours: 0,
    ot: 0,
    base: 15000,
    net: 12079,
  });
  expect(salary(salarySource(worker, '2026-12-01', [], [], [input])).net).toBe(
    15000,
  );
  expect(salary(salarySource(worker, '2026-10-01', [], [], [input])).net).toBe(
    0,
  );
  expect(
    salary(
      salarySource(
        worker,
        '2027-01-01',
        [day],
        [],
        [input, { ...daily.entry, pay_month: '2026-12-01', fixed_pay: 0 }],
      ),
    ).net,
  ).toBe(1125);
});
it('deducts only recorded repayments in the selected month and allows a zero override', () => {
  const advance = {
    id: '1',
    worker_id: worker.id,
    workers: null,
    principal: 5000,
    monthly_deduction: 600,
    note: null,
    created_at: '2026-10-01',
    advance_payments: ['2026-10-10', '2026-11-02', '2026-12-02'].map(
      (paid_on) => ({
        id: paid_on,
        note: null,
        created_at: paid_on,
        advance_id: '1',
        amount: 300,
        paid_on,
      }),
    ),
  };
  const s = salarySource(worker, month, [day], [advance], []);
  expect(s.repaid).toBe(300);
  expect(salary(s).net).toBe(825);
  expect(salary({ ...s, entry: { ...s.entry, deduction: 0 } }).net).toBe(1125);
});
it('validates dates and money before saving', () => {
  expect(entrySchema.safeParse({ ...fixed.entry, due: 100.65 }).success).toBe(
    true,
  );
  expect(entrySchema.safeParse({ ...fixed.entry, ot_rate: -1 }).success).toBe(
    false,
  );
  expect(entrySchema.safeParse({ ...fixed.entry, due: 1.001 }).success).toBe(
    false,
  );
});
it('round trips all fifteen columns and the net total with fixed OT blank', async () => {
  expect(salaryCells(fixed, 1).slice(5, 8)).toEqual([null, null, null]);
  const rows = [daily, fixed];
  expect(totals(rows)[12]).toBe(16125);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(
    await salaryWorkbook(rows, 'Company', 'November 2026').xlsx.writeBuffer(),
  );
  const sheet = wb.worksheets[0];
  expect(sheet.columnCount).toBe(15);
  expect(sheet.getCell('C4').value).toBe('Fixed');
  expect(sheet.getCell('H4').value).toBeNull();
  expect(sheet.getCell('M5').value).toBe(16125);
});
