import { documentId } from '@/lib/document-id';
import { z } from 'zod';
import {
  areaSchema,
  unitSchema,
  estimateSchema,
  type Estimate,
} from '@/lib/estimate';
const schema = z.object({
  areas: z.array(areaSchema),
  units: z.array(unitSchema),
  estimates: z.array(estimateSchema),
});
const key = (user: string) => 'wm.estimates.v1.' + user;

function read(user: string) {
  const raw = localStorage.getItem(key(user));
  if (raw) return schema.parse(JSON.parse(raw));
  const units = [
    { name: 'Nos', dimensions: [], factor: '1' },
    { name: 'Metre', dimensions: ['Length (m)'], factor: '1' },
    { name: 'Metre from mm', dimensions: ['Length (mm)'], factor: '0.001' },
    { name: 'm²', dimensions: ['Length (m)', 'Width (m)'], factor: '1' },
    {
      name: 'm³',
      dimensions: ['Length (m)', 'Width (m)', 'Height (m)'],
      factor: '1',
    },
    { name: 'Kg', dimensions: ['Weight (kg)'], factor: '1' },
    {
      name: 'Kg from section',
      dimensions: ['Length (mm)', 'Kg per metre'],
      factor: '0.001',
    },
  ].map((u) => ({ ...u, id: documentId() }));
  const book = schema.parse({ units, areas: [], estimates: [] });
  localStorage.setItem(key(user), JSON.stringify(book));
  return book;
}
export async function localMonth(user: string, company: string, month: string) {
  const book = read(user);
  return {
    units: book.units,
    areas: book.areas.filter((a) => a.company_id === company),
    estimates: book.estimates.filter(
      (e) => e.company_id === company && e.work_month === month + '-01',
    ),
  };
}
export async function localSetting(
  user: string,
  kind: 'area' | 'unit',
  input: object,
) {
  const book = read(user);
  const result = (kind === 'area' ? areaSchema : unitSchema).safeParse({
    ...input,
    id: documentId(),
  });
  if (!result.success)
    return { error: 'Check the name, dimension labels and conversion factor.' };
  const value = result.data;
  const list =
    'company_id' in value
      ? book.areas.filter((a) => a.company_id === value.company_id)
      : book.units;
  if (list.some((u) => u.name.toLowerCase() === value.name.toLowerCase()))
    return { error: 'This name already exists.' };
  if ('company_id' in value) book.areas.push(value);
  else book.units.push(value);
  localStorage.setItem(key(user), JSON.stringify(book));
  return { data: value };
}
export async function localSave(user: string, e: Estimate) {
  const book = read(user);
  const existing = book.estimates.find((x) => x.id === e.id);
  if ((existing?.revision ?? 0) !== e.revision) return;
  const next = estimateSchema.parse({ ...e, revision: e.revision + 1 });
  book.estimates = [next, ...book.estimates.filter((x) => x.id !== e.id)];
  localStorage.setItem(key(user), JSON.stringify(book));
  return next.revision;
}
