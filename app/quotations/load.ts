import 'server-only';
import type { DocumentAccess } from '@/lib/document-access';
import { bookSchema, type Book } from '@/lib/quote-book';
import { defaults } from './quote-data';

export async function loadBook({
  db,
  ownerFilter,
}: DocumentAccess): Promise<Book | null> {
  const { data, error } = await db
    .from('quotation_settings')
    .select('settings,revision')
    .eq('id', 1)
    .maybeSingle();
  if (error) return null;
  const rows = [];
  for (;;) {
    const page = await db
      .from('quotations')
      .select('id,revision,document')
      .match(ownerFilter)
      .order('created_at')
      .order('id')
      .range(rows.length, rows.length + 99);
    if (page.error) return null;
    rows.push(...page.data.map((row) => ({ ...row, dirty: false })));
    if (page.data.length < 100) break;
  }
  const book = bookSchema.safeParse({
    rows,
    config: {
      settings: data?.settings ?? defaults,
      revision: data?.revision ?? 0,
      dirty: false,
    },
    selected: '',
  });
  return book.success ? book.data : null;
}
