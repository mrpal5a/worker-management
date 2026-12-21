import { it, expect, vi } from 'vitest';
import { GET } from './route';
import { currentSession } from '@/lib/current-user';
import { getSupabase } from '@/lib/supabase';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/current-user', () => ({ currentSession: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ getSupabase: vi.fn() }));

it('rejects anonymous access before opening a channel', async () => {
  vi.mocked(currentSession).mockResolvedValue(null);
  const response = await GET(
    new Request('https://example.invalid/api/document-events?editor=quotes'),
  );
  expect(response.status).toBe(403);
  expect(getSupabase).not.toHaveBeenCalled();
});
it('streams scoped revision notices and releases the channel on abort', async () => {
  const userId = crypto.randomUUID();
  vi.mocked(currentSession).mockResolvedValue({
    userId,
    role: 'user',
    expiresAt: Date.now() + 60000,
  });
  const on = vi.fn(),
    subscribe = vi.fn(),
    removeChannel = vi.fn();
  const profile = {
    select: () => profile,
    eq: () => profile,
    maybeSingle: async () => ({ data: { role: 'user', active: true } }),
  };
  vi.mocked(getSupabase).mockReturnValue({
    from: () => profile,
    channel: () => ({ on, subscribe }),
    removeChannel,
  } as unknown as ReturnType<typeof getSupabase>);
  const controller = new AbortController();
  const response = await GET(
    new Request('https://example.invalid/api/document-events?editor=quotes', {
      signal: controller.signal,
    }),
  );
  const reader = response.body!.getReader();
  const read = async () =>
    new TextDecoder().decode((await reader.read()).value);
  expect(await read()).toContain('retry:');
  subscribe.mock.calls[0][0]('SUBSCRIBED');
  expect(await read()).toBe('data: ready\n\n');
  const send = on.mock.calls.find((args) => args[1].table === 'quotations')![2];
  for (const owner_id of ['other', userId])
    send({
      table: 'quotations',
      new: { owner_id, id: owner_id, revision: 2, document: 'private' },
      eventType: 'UPDATE',
    });
  expect(await read()).toBe('data: ' + userId + ':2\n\n');
  controller.abort();
  expect(removeChannel).toHaveBeenCalledOnce();
  expect((await reader.read()).done).toBe(true);
});
