import { createClient } from '@supabase/supabase-js';
import { beforeEach, expect, it, vi } from 'vitest';
import { currentSession } from './current-user';
import { getSupabase } from './supabase';
import Quotations from '@/app/quotations/page';
import { saveQuotation, syncQuotations } from '@/app/actions/quotations';
import {
  loadMonth,
  saveEstimate,
  syncEstimates,
} from '@/app/estimates/actions';
import { quoteVersion, monthVersion, updatedBook } from './document-sync';
import { sample } from '@/app/quotations/quote-fixture';

vi.mock('server-only', () => ({}));
vi.mock('./current-user', () => ({ currentSession: vi.fn() }));
vi.mock('./supabase', () => ({ getSupabase: vi.fn() }));
vi.mock('@/app/quotations/editor', () => ({ default: () => null }));

const viewer = crypto.randomUUID();
const creator = crypto.randomUUID();
const company = crypto.randomUUID();
const quote = {
  id: crypto.randomUUID(),
  revision: 1,
  dirty: false,
  document: {
    company: 'Works',
    contact: '',
    terms: '',
    number: 'Q-001',
    client: 'Client',
    subject: 'Work',
    date: '2026-11-21',
    priced: false,
    gst: '0',
    items: sample,
  },
};
const estimate = {
  id: crypto.randomUUID(),
  company_id: company,
  work_month: '2026-11-01',
  revision: 1,
  document: { title: 'November', notes: '', works: [] },
};

beforeEach(() => {
  vi.mocked(currentSession).mockResolvedValue({
    userId: viewer,
    role: 'admin',
    expiresAt: Date.now() + 60000,
  });
});

// Exercise the actual PostgREST filters without sending requests to Supabase.
function database(role: string, active = true) {
  const requests: URL[] = [];
  const stored = {
    quote: structuredClone(quote),
    estimate: structuredClone(estimate),
  };
  const db = createClient('https://example.invalid', 'test', {
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        requests.push(url);
        const table = url.pathname.split('/').pop();
        if (table === 'profiles') return Response.json([{ role, active }]);
        const row =
          table === 'estimates'
            ? stored.estimate
            : table === 'quotations'
              ? stored.quote
              : null;
        if (!row) return Response.json([]);
        const cols: Record<string, unknown> = { ...row, owner_id: creator };
        for (const [k, v] of url.searchParams) {
          if (v.startsWith('eq.') && v !== 'eq.' + cols[k])
            return Response.json([]);
        }
        if (init?.method === 'PATCH') {
          const patch = JSON.parse(String(init.body));
          if ('owner_id' in patch) throw Error('Creator changed');
          Object.assign(row, {
            revision: patch.revision,
            document: patch.document,
          });
          return Response.json([{ revision: patch.revision }]);
        }
        return Response.json([row]);
      },
    },
  });
  vi.mocked(getSupabase).mockReturnValue(db);
  return requests;
}

it('lets another admin read and update both documents while retaining revision checks', async () => {
  database('admin');
  const page = await Quotations();
  expect(page.props.remote.rows).toEqual([quote]);
  expect((await loadMonth(viewer, company, '2026-11')).estimates).toEqual([
    estimate,
  ]);
  expect((await loadMonth(viewer, company, '2026-12')).estimates).toEqual([]);
  expect(
    (await loadMonth(viewer, crypto.randomUUID(), '2026-11')).estimates,
  ).toEqual([]);
  expect(await saveQuotation(viewer, quote)).toBe(2);
  expect(await saveEstimate(viewer, estimate)).toBe(2);
  expect(await saveQuotation(viewer, { ...quote, revision: 3 })).toMatch(
    /Changed elsewhere/,
  );
  expect(
    await saveEstimate(viewer, { ...estimate, revision: 3 }),
  ).toBeUndefined();
});

it('honors a demotion even when the signed session still says admin', async () => {
  database('user');
  expect((await Quotations()).props.remote.rows).toEqual([]);
  expect((await loadMonth(viewer, company, '2026-11')).estimates).toEqual([]);
  expect(await saveQuotation(viewer, quote)).not.toBe(2);
  expect(await saveEstimate(viewer, estimate)).toBeUndefined();
});

it('keeps personal documents accessible to their creator', async () => {
  database('user');
  vi.mocked(currentSession).mockResolvedValue({
    userId: creator,
    role: 'user',
    expiresAt: Date.now() + 60000,
  });
  expect((await Quotations()).props.remote.rows).toEqual([quote]);
  expect((await loadMonth(creator, company, '2026-11')).estimates).toEqual([
    estimate,
  ]);
  expect(await saveQuotation(creator, quote)).toBe(2);
  expect(await saveEstimate(creator, estimate)).toBe(2);
});

it('rejects inactive accounts and mismatched identities before accessing documents', async () => {
  const requests = database('admin', false);
  await expect(loadMonth(viewer, company, '2026-11')).rejects.toThrow();
  expect(await saveQuotation(viewer, quote)).toMatch(/Sign in/);
  await expect(saveEstimate(creator, estimate)).rejects.toThrow();
  expect(await saveQuotation(creator, quote)).toMatch(/Sign in/);
  expect(requests.map((r) => r.pathname)).toEqual([
    '/rest/v1/profiles',
    '/rest/v1/profiles',
  ]);
});

it('downloads new records and newer revisions saved by a different admin', async () => {
  const requests = database('admin');
  const book = await syncQuotations(viewer, true, quoteVersion([], 0));
  const month = await syncEstimates(
    viewer,
    company,
    '2026-11',
    monthVersion({ estimates: [], units: [], areas: [] }),
  );
  expect(book?.rows).toEqual([quote]);
  expect(month?.estimates).toEqual([estimate]);
  const qv = quoteVersion(book!.rows, book!.config.revision);
  const mv = monthVersion(month!);
  requests.length = 0;
  expect(await syncQuotations(viewer, true, qv)).toBeNull();
  expect(await syncEstimates(viewer, company, '2026-11', mv)).toBeNull();
  expect(
    requests.some((r) => r.searchParams.get('select')?.includes('document')),
  ).toBe(false);
  vi.mocked(currentSession).mockResolvedValue({
    userId: creator,
    role: 'admin',
    expiresAt: Date.now() + 60000,
  });
  expect(
    await saveQuotation(creator, {
      ...quote,
      document: { ...quote.document, subject: 'Changed' },
    }),
  ).toBe(2);
  expect(
    await saveEstimate(creator, {
      ...estimate,
      document: { ...estimate.document, title: 'Updated' },
    }),
  ).toBe(2);
  vi.mocked(currentSession).mockResolvedValue({
    userId: viewer,
    role: 'admin',
    expiresAt: Date.now() + 60000,
  });
  const next = await syncQuotations(viewer, true, qv);
  expect(next?.rows[0].document.subject).toBe('Changed');
  const draft = { ...quote, id: crypto.randomUUID(), revision: 0 };
  const merged = updatedBook(
    { ...book!, rows: [quote, draft], selected: draft.id },
    next!,
  );
  expect(merged.selected).toBe(draft.id);
  expect(merged.rows).toEqual([...next!.rows, draft]);
  expect(quoteVersion(merged.rows, 0)).toBe(quoteVersion(next!.rows, 0));
  expect(
    (await syncEstimates(viewer, company, '2026-11', mv))?.estimates[0].document
      .title,
  ).toBe('Updated');
  expect(
    (await syncEstimates(viewer, company, '2026-12', mv))?.estimates,
  ).toEqual([]);
});

it('checks account and owner scope again on each live request', async () => {
  database('user');
  await expect(syncQuotations(viewer, true, '')).rejects.toThrow();
  expect((await syncQuotations(viewer, false, ''))?.rows).toEqual([]);
  expect(
    (await syncEstimates(viewer, company, '2026-11', ''))?.estimates,
  ).toEqual([]);
  database('admin', false);
  await expect(syncQuotations(viewer, true, '')).rejects.toThrow();
  await expect(syncEstimates(viewer, company, '2026-11', '')).rejects.toThrow();
});

it('fetches only the modified document in each editor and keeps owner filters', async () => {
  const requests: URL[] = [];
  const other = crypto.randomUUID();
  const db = createClient('https://example.invalid', 'test', {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url);
        const table = url.pathname.split('/').pop();
        if (table === 'profiles')
          return Response.json([{ role: 'user', active: true }]);
        if (table !== 'quotations' && table !== 'estimates')
          return Response.json([]);
        const row = table === 'quotations' ? quote : estimate;
        if (url.searchParams.get('select')?.includes('document'))
          return Response.json([{ ...row, revision: 2 }]);
        return Response.json([
          { id: row.id, revision: 2 },
          { id: other, revision: 1 },
        ]);
      },
    },
  });
  vi.mocked(getSupabase).mockReturnValue(db);
  const saved = await syncQuotations(
    viewer,
    false,
    '0/' + quote.id + ':1,' + other + ':1',
  );
  expect(saved?.order).toEqual([quote.id, other]);
  const update = await syncEstimates(
    viewer,
    company,
    '2026-11',
    estimate.id + ':1,' + other + ':1//',
  );
  expect(update?.order).toEqual([estimate.id, other]);
  const reads = requests.filter((url) =>
    url.searchParams.get('select')?.includes('document'),
  );
  expect(reads.map((url) => url.searchParams.get('id'))).toEqual([
    'in.(' + quote.id + ')',
    'in.(' + estimate.id + ')',
  ]);
  expect(
    reads.every((url) => url.searchParams.get('owner_id') === 'eq.' + viewer),
  ).toBe(true);
});
