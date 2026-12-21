import { createClient } from '@supabase/supabase-js';
import { it, expect, vi } from 'vitest';
import sharp from 'sharp';
import { currentSession } from '@/lib/current-user';
import { getSupabase } from '@/lib/supabase';
import { signature } from './signature';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/current-user', () => ({ currentSession: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ getSupabase: vi.fn() }));

function setup() {
  const owner = crypto.randomUUID();
  vi.mocked(currentSession).mockResolvedValue({
    userId: owner,
    role: 'admin',
    expiresAt: Date.now() + 10000,
  });
  const writes: string[] = [];
  const filters: string[] = [];
  let image = '';
  const db = createClient('https://example.invalid', 'test', {
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/profiles'))
          return Response.json([{ active: true, role: 'admin' }]);
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body));
          writes.push(body.owner_id);
          image = body.image;
        } else {
          filters.push(url.searchParams.get('owner_id') ?? '');
          if (init?.method === 'DELETE') image = '';
        }
        return Response.json(image ? [{ image }] : []);
      },
    },
  });
  vi.mocked(getSupabase).mockReturnValue(db);
  return { owner, writes, filters };
}
it('restricts signature reads, writes and removal to the signed-in owner even for an admin', async () => {
  const { owner, writes, filters } = setup();
  const other = crypto.randomUUID();
  for (const action of ['read', 'save', 'remove'] as const)
    expect((await signature(other, action)).error).toBeTruthy();
  const png = await sharp({
    create: { width: 120, height: 40, channels: 4, background: '#00000000' },
  })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set('signature', new Blob([new Uint8Array(png)]), 'sample.png');
  const saved = await signature(owner, 'save', form);
  expect(saved.image).toMatch(/^data:image\/png;base64,/);
  expect(await signature(owner, 'read')).toEqual(saved);
  expect(await signature(owner, 'remove')).toEqual({ image: '' });
  expect(await signature(owner, 'read')).toEqual({ image: '' });
  expect(writes).toEqual([owner]);
  expect(filters).toEqual(Array(3).fill('eq.' + owner));
});
it('rejects invalid and oversized images before saving', async () => {
  const { owner, writes } = setup();
  for (const data of ['invalid', 'a'.repeat(720001)]) {
    const form = new FormData();
    form.set('signature', new Blob([data], { type: 'image/png' }), 'fake.png');
    expect((await signature(owner, 'save', form)).error).toBeTruthy();
  }
  expect(writes).toEqual([]);
});
