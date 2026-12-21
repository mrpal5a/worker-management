import { it, vi, expect } from 'vitest';
import { changedIds, mergeVersions } from './document-sync';
import { timedFetch } from './request-timing';
import { salarySources } from './salary';
it('keeps only authorized versions in server order, replacing one changed document', () => {
  const existing = [
    { id: 'a', revision: 1 },
    { id: 'b', revision: 1 },
    { id: 'removed', revision: 1 },
  ];
  const manifest = [
    { id: 'b', revision: 2 },
    { id: 'a', revision: 1 },
  ];
  expect(changedIds(manifest, 'a:1,b:1,removed:1')).toEqual(['b']);
  expect(mergeVersions(existing, [manifest[0]], ['b', 'a'])).toEqual(manifest);
  expect(mergeVersions(existing, [], [])).toEqual([]);
  expect(() => mergeVersions(existing, [], ['missing'])).toThrow();
});
it('logs slow endpoints without filters or secrets', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const request = timedFetch(0, async () => new Response('private'));
    const response = await request(
      'https://example.invalid/rest/v1/rpc/account_detail?id=private',
      { headers: { authorization: 'private' } },
    );
    expect(await response.text()).toBe('private');
    expect(warn).toHaveBeenCalledWith(
      'Supabase request',
      expect.objectContaining({ resource: 'rpc/account_detail', status: 200 }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private');
  } finally {
    warn.mockRestore();
  }
});
it('matches salary totals to archived and active workers without cross-worker leakage', () => {
  const workers = ['a', 'b'].map((id) => ({
    id,
    name: id,
    phone: null,
    active: id === 'a',
    pay_rate: 100,
    created_at: '2026-01-01',
  }));
  const rows = salarySources(workers, '2026-12-01', [], {
    history: [],
    advances: [],
    amounts: { b: { principal: '100.50', repaid: '15.25' } },
  });
  expect(rows[0]).toMatchObject({ allTime: 0, repaid: 0 });
  expect(rows[1]).toMatchObject({
    allTime: 100.5,
    repaid: 15.25,
    active: false,
  });
});
