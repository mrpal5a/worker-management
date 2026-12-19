'use server';
import { currentSession } from '@/lib/current-user';
import { getSupabase } from '@/lib/supabase';
import { entrySchema, type Entry } from '@/lib/salary';
import { revalidatePath } from 'next/cache';

export async function saveSalary(input: Entry) {
  const session = await currentSession();
  if (!session) return 'Sign in again to save salary.';
  const db = getSupabase();
  const { data } = await db
    .from('profiles')
    .select('active')
    .eq('id', session.userId)
    .maybeSingle();
  if (!data?.active) return 'Could not verify your account.';
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success)
    return 'Check the amounts. Use positive values or zero, with at most two decimals.';
  const { worker_id, pay_month, revision, ...values } = parsed.data;
  const table = db.from('salary_entries');
  const result = await (
    revision
      ? table
          .update({ ...values, revision: revision + 1 })
          .match({ worker_id, pay_month, revision })
      : table.insert({ ...values, worker_id, pay_month })
  )
    .select('revision')
    .maybeSingle();
  if (result.error && result.error.code !== '23505')
    return 'Could not save. Check the salary migration and connection.';
  if (!result.data)
    return 'This salary changed elsewhere. Refresh before editing.';
  revalidatePath('/salary');
  return null;
}
