import { expect, it, vi } from 'vitest';
import { notice, listen } from './document-events';
import { getSupabase } from './supabase';
vi.mock('server-only', () => ({}));
vi.mock('./supabase', () => ({ getSupabase: vi.fn() }));
const personal = { user: 'a', shared: false };
const estimates = { ...personal, company: 'office', month: '2026-12' };
const event = {
  table: 'estimates',
  eventType: 'UPDATE',
  new: {
    id: 'id',
    revision: 4,
    owner_id: 'a',
    company_id: 'office',
    work_month: '2026-12-01',
    document: 'private',
  },
};
it('filters by editor, company, month and owner and forwards only version tokens', () => {
  expect(notice(personal, event)).toBeUndefined();
  expect(notice(estimates, event)).toBe('id:4');
  expect(notice({ ...estimates, user: 'b' }, event)).toBeUndefined();
  expect(notice({ ...estimates, user: 'b', shared: true }, event)).toBe(
    'refresh',
  );
  expect(
    notice({ ...estimates, company: 'other', shared: true }, event),
  ).toBeUndefined();
  expect(notice({ ...estimates, month: '2026-11' }, event)).toBeUndefined();
  expect(notice(personal, { ...event, table: 'quotation_settings' })).toBe(
    'settings:4',
  );
  expect(notice(estimates, { ...event, table: 'estimate_areas' })).toBe('id');
  expect(notice(estimates, { ...event, table: 'estimate_units' })).toBe('id');
  expect(
    notice({ ...personal, user: 'b' }, { ...event, table: 'quotations' }),
  ).toBeUndefined();
});
it('shares a single channel and releases it after the last subscriber', () => {
  const on = vi.fn(),
    subscribe = vi.fn(),
    removeChannel = vi.fn();
  const channel = vi.fn(() => ({ on, subscribe }));
  vi.mocked(getSupabase).mockReturnValue({
    channel,
    removeChannel,
  } as unknown as ReturnType<typeof getSupabase>);
  const a = vi.fn(),
    b = vi.fn();
  const stop = listen(a);
  subscribe.mock.calls[0][0]('SUBSCRIBED');
  const stopB = listen(b);
  expect(a).toHaveBeenCalledWith('ready');
  expect(b).toHaveBeenCalledWith('ready');
  expect(channel).toHaveBeenCalledOnce();
  stop();
  expect(removeChannel).not.toHaveBeenCalled();
  on.mock.calls[0][2](event);
  expect(a).toHaveBeenCalledOnce();
  expect(b).toHaveBeenCalledWith(event);
  stopB();
  expect(removeChannel).toHaveBeenCalledOnce();
});
