import { documentId } from '@/lib/document-id';
import { z } from 'zod';
const text = z.string().max(20000);
const price = z.string().regex(/^(?:\d{1,8}(?:\.\d{0,2})?)?$/);
export const settingsSchema = z.object({
  company: text,
  contact: text,
  terms: text,
  units: z.array(z.string().max(40)).max(1000),
});
export const quoteSchema = settingsSchema.omit({ units: true }).extend({
  number: text,
  date: z.union([z.literal(''), z.iso.date()]),
  client: text,
  subject: text,
  priced: z.boolean(),
  gst: price,
  items: z
    .array(
      z.object({
        description: text,
        unit: text,
        qty: z.string().regex(/^(?:\d{1,8}(?:\.\d{0,3})?)?$/),
        rate: price,
      }),
    )
    .min(1)
    .max(2000),
});
export type Quote = z.infer<typeof quoteSchema>;
export type Settings = z.infer<typeof settingsSchema>;
const version = {
  revision: z.number().int().nonnegative(),
  dirty: z.boolean(),
};
export const recordSchema = z.object({
  ...version,
  id: z.uuid(),
  document: quoteSchema,
});
export const configSchema = z.object({ ...version, settings: settingsSchema });
export const bookSchema = z.object({
  rows: z.array(recordSchema),
  config: configSchema,
  selected: z.string(),
});
export type Book = z.infer<typeof bookSchema>;
export type Row = z.infer<typeof recordSchema>;
export type Config = z.infer<typeof configSchema>;
export const legacySchema = z.object({
  settings: settingsSchema,
  quotes: z.array(quoteSchema),
  index: z.number().int(),
});
export function draft(document: Quote): Row {
  return { id: documentId(), revision: 0, dirty: true, document };
}
// A stale draft gets its own ID so it never overwrites a newer remote version.
export function reconcile(remote: Book, local: Book) {
  const rows = [...remote.rows];
  let selected = local.selected;
  for (const row of local.rows.filter((r) => r.dirty)) {
    const i = rows.findIndex((r) => r.id === row.id);
    if (i < 0) rows.push(row);
    else if (rows[i].revision === row.revision) rows[i] = row;
    else if (
      JSON.stringify(rows[i].document) !== JSON.stringify(row.document)
    ) {
      const copy = draft({
        ...row.document,
        number: row.document.number + ' (copy)',
      });
      if (selected === row.id) selected = copy.id;
      rows.push(copy);
    }
  }
  const config =
    local.config.dirty && local.config.revision === remote.config.revision
      ? local.config
      : remote.config;
  return { rows, config, selected };
}
