import { it, expect, vi } from 'vitest';
import { changeCell, SalaryQueue } from './inline';
import type { Entry } from '@/lib/salary';
const entry: Entry = {
  worker_id: 'worker',
  pay_month: '2026-11-01',
  revision: 2,
  deduction: 300,
  remark: '',
  fixed_pay: 18000,
  due: 250,
  ot_rate: null,
  voucher: null,
  advance_note: '',
};
it('preserves other pay settings and distinguishes zero from the automatic deduction', () => {
  expect(changeCell(undefined, entry, 'deduction', '0').entry).toEqual({
    ...entry,
    deduction: 0,
  });
  expect(
    changeCell(undefined, entry, 'deduction', '').entry.deduction,
  ).toBeNull();
  expect(changeCell(undefined, entry, 'deduction', '-2').error).toBeTruthy();
  expect(changeCell(undefined, entry, 'deduction', '2.999').error).toBeTruthy();
});
it('serializes a remark typed during a deduction save on the same row', async () => {
  const save = vi.fn<(entry: Entry) => Promise<null>>().mockResolvedValue(null);
  const publish = vi.fn();
  const q = new SalaryQueue(save, publish);
  q.edit(entry, 'deduction', '135.75');
  const request = q.flush(entry.worker_id);
  q.edit(entry, 'remark', 'Installment');
  await request;
  expect(save.mock.calls.map((c) => c[0])).toEqual([
    { ...entry, deduction: 135.75 },
    { ...entry, deduction: 135.75, revision: 3, remark: 'Installment' },
  ]);
  expect(publish).toHaveBeenLastCalledWith(
    {},
    expect.objectContaining({ revision: 4 }),
  );
});
it('keeps the edit after failure and retries without advancing the revision', async () => {
  const publish = vi.fn();
  const save = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue(null);
  const q = new SalaryQueue(save, publish);
  q.edit(entry, 'remark', 'Note');
  await q.flush(entry.worker_id);
  expect(publish).toHaveBeenLastCalledWith({
    worker: expect.objectContaining({
      error: expect.any(String),
      entry: { ...entry, remark: 'Note' },
    }),
  });
  q.retry(entry.worker_id);
  await Promise.resolve();
  expect(publish).toHaveBeenLastCalledWith(
    {},
    { ...entry, remark: 'Note', revision: 3 },
  );
});
