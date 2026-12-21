'use server';
import { loadBook } from '@/app/quotations/load';
import { changedIds, quoteVersion } from '@/lib/document-sync';
import { documentAccess } from '@/lib/document-access';
import {
  recordSchema,
  configSchema,
  type Row,
  type Config,
} from '@/lib/quote-book';

export async function saveQuotation(userId: string, change: Row | Config) {
  const access = await documentAccess(userId);
  if (!access) return 'Sign in again to save your changes.';
  const { db, ownerFilter } = access;
  const parsed = recordSchema.or(configSchema).safeParse(change);
  if (!parsed.success)
    return 'Invalid or oversized quotation fields. Check your entries.';
  const value = parsed.data;
  const rev = value.revision;
  const result = await (() => {
    if ('document' in value) {
      const table = db.from('quotations');
      return rev === 0
        ? table.insert({
            id: value.id,
            owner_id: access.userId,
            document: value.document,
          })
        : table
            .update({
              document: value.document,
              revision: rev + 1,
              updated_at: new Date().toISOString(),
            })
            .eq('id', value.id)
            .match(ownerFilter)
            .eq('revision', rev);
    }
    const table = db.from('quotation_settings');
    return rev === 0
      ? table.insert({ id: 1, settings: value.settings })
      : table
          .update({ settings: value.settings, revision: rev + 1 })
          .eq('id', 1)
          .eq('revision', rev);
  })()
    .select('revision')
    .maybeSingle();
  if (result.error && result.error.code !== '23505')
    return 'Database save failed.';
  if (!result.data)
    return 'Changed elsewhere. Reload to keep conflicting quotes as copies and use the latest shared settings.';
  return result.data.revision as number;
}

export async function syncQuotations(
  user: string,
  shared: boolean,
  known: string,
) {
  const access = await documentAccess(user);
  if (!access || shared !== access.shared)
    throw Error('Account access changed');
  const { db, ownerFilter } = access;
  const rows = [];
  for (;;) {
    const page = await db
      .from('quotations')
      .select('id,revision')
      .match(ownerFilter)
      .order('created_at')
      .order('id')
      .range(rows.length, rows.length + 499);
    if (page.error) throw Error('Quotations unavailable');
    rows.push(...page.data);
    if (page.data.length < 500) break;
  }
  const config = await db
    .from('quotation_settings')
    .select('revision')
    .eq('id', 1)
    .maybeSingle();
  if (config.error) throw Error('Settings unavailable');
  if (quoteVersion(rows, config.data?.revision ?? 0) === known) return null;
  const ids = changedIds(rows, known.split('/')[1] ?? '');
  // Bound the PostgREST URL for large reconnects.
  const partial = ids.length <= 50 && ids.length < rows.length;
  const book = await loadBook(access, partial ? ids : undefined);
  if (!book) throw Error('Quotations unavailable');
  return { ...book, order: partial ? rows.map((r) => r.id) : undefined };
}
