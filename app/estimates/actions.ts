'use server';
import { documentAccess } from '@/lib/document-access';
import { monthVersion } from '@/lib/document-sync';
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
async function lists(db: ReturnType<typeof getSupabase>, company: string) {
  const [units, areas] = await Promise.all([
    db.from('estimate_units').select('*').order('name'),
    db
      .from('estimate_areas')
      .select('*')
      .eq('company_id', company)
      .order('name'),
  ]);
  if (units.error || areas.error) throw Error('Settings unavailable');
  return { units: units.data, areas: areas.data };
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
    db
      .from('estimates')
      .select('id,revision')
      .match({ ...filter, ...ownerFilter })
      .order('updated_at', { ascending: false }),
    db.from('estimate_units').select('id'),
    db.from('estimate_areas').select('id').eq('company_id', company),
  ]);
  if (estimates.error || areas.error || units.error)
    throw Error('Estimates unavailable');
  if (
    monthVersion({
      estimates: estimates.data,
      units: units.data,
      areas: areas.data,
    }) === known
  )
    return null;
  return readMonth(view, company, month);
}
async function readMonth(
  { db, ownerFilter }: Awaited<ReturnType<typeof access>>,
  company: string,
  month: string,
) {
  const filter = scope.parse({
    company_id: company,
    work_month: month + '-01',
  });
  const [catalog, result] = await Promise.all([
    lists(db, company),
    db
      .from('estimates')
      .select('id,revision,document,company_id,work_month')
      .match({ ...filter, ...ownerFilter })
      .order('updated_at', { ascending: false }),
  ]);
  if (result.error) throw Error('Estimates unavailable');
  const estimates = result.data.map((r) => estimateSchema.parse(r));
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
