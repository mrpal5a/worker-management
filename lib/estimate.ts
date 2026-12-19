import Decimal from 'decimal.js';
import { z } from 'zod';

export const numeric = /^(?:\d{1,10}(?:\.\d{0,9})?)?$/;
const number = z.string().regex(numeric);
const label = z.string().trim().min(1).max(80);
export const unitInput = z.object({
  name: label,
  dimensions: z
    .array(label)
    .max(8)
    .refine((a) => new Set(a.map((x) => x.toLowerCase())).size === a.length),
  factor: number.refine((x) => Number(x) > 0),
});
export const unitSchema = unitInput.extend({ id: z.uuid() });
export type Unit = z.infer<typeof unitSchema>;
export const areaInput = z.object({
  company_id: z.uuid(),
  name: z.string().trim().min(1).max(120),
});
export const areaSchema = areaInput.extend({ id: z.uuid() });
export type Area = z.infer<typeof areaSchema>;
export const workSchema = z.object({
  area: z.uuid(),
  description: z.string().max(2000),
  unit: z.uuid(),
  rate: number,
  rows: z
    .array(
      z.object({
        day: z.union([z.iso.date(), z.literal('')]),
        count: number,
        values: z.array(number).max(8),
      }),
    )
    .min(1)
    .max(500),
});
export type Work = z.infer<typeof workSchema>;
export const scope = z.object({
  company_id: z.uuid(),
  work_month: z.iso.date().refine((d) => d.endsWith('-01')),
});
export const estimateSchema = scope.extend({
  id: z.uuid(),
  revision: z.number().int().nonnegative(),
  document: z.object({
    title: z.string().max(150),
    notes: z.string().max(5000),
    works: z.array(workSchema).max(500),
  }),
});
export type Estimate = z.infer<typeof estimateSchema>;
export function measurement(unit: Unit, day = '') {
  return { day, count: '1', values: unit.dimensions.map(() => '') };
}
export function validReferences(e: Estimate, units: Unit[], areas: Area[]) {
  return e.document.works.every((w) => {
    const u = units.find((u) => u.id === w.unit);
    return (
      u &&
      areas.some((a) => a.id === w.area && a.company_id === e.company_id) &&
      w.rows.every(
        (r) =>
          r.values.length === u.dimensions.length &&
          (!r.day || r.day.slice(0, 7) === e.work_month.slice(0, 7)),
      )
    );
  });
}
export function measure(work: Work, unit: Unit) {
  const quantities = work.rows.map((row) =>
    row.values.reduce(
      (v, n) => v.times(n || 0),
      new Decimal(row.count || 0).times(unit.factor),
    ),
  );
  const quantity = quantities.reduce((sum, q) => sum.plus(q), new Decimal(0));
  const amount = quantity.times(work.rate || 0).toDecimalPlaces(2);
  return { work, unit, quantity, quantities, amount };
}
export function summary(works: Work[], units: Unit[], areas: Area[]) {
  const groups = areas
    .map((area) => {
      const items = works.flatMap((work, i) =>
        work.area === area.id
          ? [
              {
                ...measure(
                  work,
                  units.find((u) => u.id === work.unit)!,
                ),
                i,
              },
            ]
          : [],
      );
      return {
        area,
        items,
        total: items.reduce((s, x) => s.plus(x.amount), new Decimal(0)),
      };
    })
    .filter((g) => g.items.length);
  return {
    groups,
    total: groups.reduce((s, g) => s.plus(g.total), new Decimal(0)),
  };
}
