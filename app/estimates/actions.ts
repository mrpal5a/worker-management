'use server';
import { documentAccess } from '@/lib/document-access';
import { changedIds, monthVersion } from '@/lib/document-sync';
import { getSupabase } from '@/lib/supabase';
import {
  unitInput,
  areaInput,
  scope,
  estimateSchema,
  validReferences,
  type Estimate,
} from '@/lib/estimate';

async function access(user: string) {
  const access = await documentAccess(user);
  if (!access) throw Error('Account unavailable');
  return access;
}
// A truncated manifest would look like a deletion to the live editor.
async function pages<T>(query: {
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: T[] | null; error: unknown }>;
}) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await query.range(rows.length, rows.length + 499);
    if (error || !data) throw Error('Could not load all estimate data');
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}
async function lists(db: ReturnType<typeof getSupabase>, company: string) {
  const [units, areas] = await Promise.all([
    pages(db.from('estimate_units').select('*').order('name').order('id')),
    pages(
      db
        .from('estimate_areas')
        .select('*')
        .eq('company_id', company)
        .order('name')
        .order('id'),
    ),
  ]);
  return { units, areas };
}
export async function loadMonth(user: string, company: string, month: string) {
  return readMonth(await access(user), company, month);
}
export async function syncEstimates(
  user: string,
  company: string,
  month: string,
  known: string,
) {
  const view = await access(user);
  const { db, ownerFilter } = view;
  const filter = scope.parse({
    company_id: company,
    work_month: month + '-01',
  });
  const [estimates, units, areas] = await Promise.all([
    pages(
      db
        .from('estimates')
        .select('id,revision')
        .match({ ...filter, ...ownerFilter })
        .order('updated_at', { ascending: false })
        .order('id'),
    ),
    pages(db.from('estimate_units').select('id').order('id')),
    pages(
      db
        .from('estimate_areas')
        .select('id')
        .eq('company_id', company)
        .order('id'),
    ),
  ]);
  if (
    monthVersion({
      estimates,
      units,
      areas,
    }) === known
  )
    return null;
  const ids = changedIds(estimates, known.split('/')[0]);
  const partial = ids.length <= 50 && ids.length < estimates.length;
  const update = await readMonth(
    view,
    company,
    month,
    partial ? ids : undefined,
  );
  return {
    ...update,
    order: partial ? estimates.map((r) => r.id) : undefined,
  };
}
async function readMonth(
  { db, ownerFilter }: Awaited<ReturnType<typeof access>>,
  company: string,
  month: string,
  ids?: string[],
) {
  const filter = scope.parse({
    company_id: company,
    work_month: month + '-01',
  });
  let query = db
    .from('estimates')
    .select('id,revision,document,company_id,work_month')
    .match({ ...filter, ...ownerFilter });
  if (ids?.length) query = query.in('id', ids);
  const [catalog, result] = await Promise.all([
    lists(db, company),
    ids?.length === 0
      ? []
      : pages(query.order('updated_at', { ascending: false }).order('id')),
  ]);
  const estimates = result.map((r) => estimateSchema.parse(r));
  if (!estimates.every((e) => validReferences(e, catalog.units, catalog.areas)))
    throw Error('Invalid references');
  return { ...catalog, estimates };
}
export async function addSetting(
  user: string,
  kind: 'unit' | 'area',
  input: unknown,
) {
  const { db } = await access(user);
  const parsed = (kind === 'unit' ? unitInput : areaInput).safeParse(input);
  if (!parsed.success)
    return { error: 'Enter unique dimension names and a positive factor.' };
  const result = await db
    .from(kind === 'unit' ? 'estimate_units' : 'estimate_areas')
    .insert({ ...parsed.data } as Record<string, unknown>)
    .select()
    .single();
  if (result.error)
    return {
      error:
        result.error.code === '23505'
          ? 'This name already exists.'
          : 'Could not save. Try again.',
    };
  return { data: result.data };
}
export async function saveEstimate(user: string, input: Estimate) {
  const { db, ownerFilter, userId } = await access(user);
  const e = estimateSchema.parse(input);
  const { units, areas } = await lists(db, e.company_id);
  if (!validReferences(e, units, areas)) throw Error('Check measurement data');
  const { revision, ...fields } = e;
  const table = db.from('estimates');
  const result = await (
    revision === 0
      ? table.insert({ ...fields, owner_id: userId })
      : table
          .update({
            document: e.document,
            revision: revision + 1,
            updated_at: new Date().toISOString(),
          })
          .match({
            id: e.id,
            company_id: e.company_id,
            work_month: e.work_month,
            revision,
            ...ownerFilter,
          })
  )
    .select('revision')
    .maybeSingle();
  if (result.error && result.error.code !== '23505') throw Error('Save failed');
  return result.data?.revision as number | undefined;
}
