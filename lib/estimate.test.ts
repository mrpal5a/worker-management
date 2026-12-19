import { it, expect, vi, afterEach } from 'vitest';
import {
  measure,
  summary,
  validReferences,
  unitSchema,
  type Estimate,
  type Work,
} from './estimate';
import { localMonth, localSetting, localSave } from '@/app/estimates/local';
const id = () => crypto.randomUUID();
const company = id();
const area = { id: id(), name: 'Plant A', company_id: company };
const second = { ...area, id: id(), name: 'Shed B' };
const unit = {
  id: id(),
  name: 'kg',
  dimensions: ['Length (mm)', 'Kg per metre'],
  factor: '0.001',
};
const work: Work = {
  area: area.id,
  unit: unit.id,
  description: 'Angle',
  rate: '20',
  rows: [
    { day: '2026-11-01', values: ['1600', '4.5'], count: '4' },
    { day: '2026-11-30', values: ['150', '4.5'], count: '4' },
  ],
};
const estimate: Estimate = {
  company_id: company,
  id: id(),
  revision: 0,
  work_month: '2026-11-01',
  document: { title: 'November', notes: '', works: [work] },
};
it('combines two angle lengths before pricing', () => {
  const item = measure(work, unit);
  expect(item.quantities.map((x) => x.toString())).toEqual(['28.8', '2.7']);
  expect(item.quantity.toString()).toBe('31.5');
  expect(item.amount.toString()).toBe('630');
});
it('groups by plant and adds rounded amounts', () => {
  const result = summary(
    [work, { ...work, rate: '0.01' }, { ...work, area: second.id }],
    [unit],
    [area, second],
  );
  expect(result.groups.map((g) => g.total.toString())).toEqual([
    '630.32',
    '630',
  ]);
  expect(result.total.toString()).toBe('1260.32');
});
it('handles count only and four dimensions', () => {
  for (const values of [[], ['2', '3', '4', '5']]) {
    const u = unitSchema.parse({
      ...unit,
      dimensions: values.map((v) => 'D' + v),
      factor: '1',
    });
    expect(
      measure(
        { ...work, rows: [{ count: '2', values, day: '' }] },
        u,
      ).quantity.toNumber(),
    ).toBe(values.length ? 240 : 2);
  }
});
it('rejects a different company area, wrong date or wrong dimensions', () => {
  expect(validReferences(estimate, [unit], [area])).toBe(true);
  expect(
    validReferences(estimate, [unit], [{ ...area, company_id: id() }]),
  ).toBe(false);
  expect(
    validReferences({ ...estimate, work_month: '2026-12-01' }, [unit], [area]),
  ).toBe(false);
  expect(validReferences(estimate, [{ ...unit, dimensions: [] }], [area])).toBe(
    false,
  );
});
afterEach(() => vi.unstubAllGlobals());
it('separates monthly drafts, users and company areas and rejects stale updates', async () => {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => map.get(k),
    setItem: (k: string, v: string) => map.set(k, v),
  });
  const user = id();
  await localSetting(user, 'area', { company_id: company, name: 'Boiler' });
  const initial = await localMonth(user, company, '2026-11');
  const saved = {
    ...estimate,
    document: {
      ...estimate.document,
      works: [
        { ...work, area: initial.areas[0].id, unit: initial.units[6].id },
      ],
    },
  };
  expect(await localSave(user, saved)).toBe(1);
  expect(await localSave(user, saved)).toBeUndefined();
  expect(await localSave(user, { ...saved, id: id() })).toBe(1);
  expect((await localMonth(user, company, '2026-11')).estimates).toHaveLength(
    2,
  );
  expect((await localMonth(user, company, '2026-12')).estimates).toHaveLength(
    0,
  );
  expect((await localMonth(user, id(), '2026-11')).areas).toHaveLength(0);
  expect((await localMonth(id(), company, '2026-11')).estimates).toHaveLength(
    0,
  );
});
