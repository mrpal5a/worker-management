import { expect, it } from 'vitest';
import {
  draft,
  reconcile,
  legacySchema,
  recordSchema,
  type Book,
} from './quote-book';
import { defaults } from '@/app/quotations/quote-data';
import { sample } from '@/app/quotations/quote-fixture';
const doc = {
  company: 'Works',
  contact: '',
  terms: '',
  number: 'Q-001',
  client: 'Foods',
  subject: 'Work',
  date: '2026-11-21',
  priced: false,
  gst: '0',
  items: sample,
};
const row = draft(doc);
const local: Book = {
  rows: [row],
  config: { settings: defaults, revision: 0, dirty: true },
  selected: row.id,
};
const remote: Book = {
  rows: [{ ...row, revision: 1, dirty: false }],
  config: { settings: defaults, revision: 1, dirty: false },
  selected: '',
};
it('accepts existing browser quotes and sample units', () => {
  expect(
    legacySchema.parse({ settings: defaults, quotes: [doc], index: 0 })
      .quotes[0],
  ).toEqual(doc);
  expect(reconcile({ ...remote, rows: [] }, local).rows).toEqual([row]);
});
it('avoids duplicate imports after a lost save acknowledgement', () => {
  expect(reconcile(remote, local).rows).toEqual(remote.rows);
});
it('preserves both versions of conflicting edits and loads current settings', () => {
  const result = reconcile(remote, {
    ...local,
    rows: [{ ...row, document: { ...doc, client: 'New' } }],
  });
  expect(result.rows).toHaveLength(2);
  expect(result.rows[0]).toEqual(remote.rows[0]);
  expect(result.rows[1].document.client).toBe('New');
  expect(result.selected).toBe(result.rows[1].id);
  expect(result.config).toEqual(remote.config);
});
it('rejects invalid monetary fields before a save', () => {
  expect(
    recordSchema.safeParse({
      ...row,
      document: { ...doc, items: [{ ...sample[0], rate: 'NaN' }] },
    }).success,
  ).toBe(false);
});
