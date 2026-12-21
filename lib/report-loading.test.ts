import { createClient } from '@supabase/supabase-js';
import { it, expect, vi } from 'vitest';
import { loadMonth } from './repo';
import { getSupabase } from './supabase';
import { aggregate } from './reports';
import { businessDate, businessHour } from './date';
import { currentMonth } from './format';
vi.mock('server-only', () => ({}));
vi.mock('./supabase', () => ({ getSupabase: vi.fn() }));

function simulate(size: number, fail = false) {
  const rows = Array.from({ length: size }, (_, i) => ({
    worker_id: String(i % 80),
    company_id: '1',
    date: '2026-12-' + String(1 + Math.floor(i / 80)).padStart(2, '0'),
    workers: { name: 'W', pay_rate: 800 },
    pay_rate_snapshot: 700,
    companies: { name: 'C' },
    ot_hours: 0,
    day_fraction: 1,
  }));
  const db = createClient('https://example.invalid', 'test', {
    global: {
      fetch: async (input) => {
        const u = new URL(String(input)),
          start = Number(u.searchParams.get('offset') ?? 0),
          size = Math.min(1000, Number(u.searchParams.get('limit') ?? 1000));
        if (fail && start)
          return Response.json({ message: 'page missing' }, { status: 400 });
        if (u.searchParams.get('order') !== 'date.asc,worker_id.asc')
          return Response.json({ message: 'unstable order' }, { status: 400 });
        return Response.json(rows.slice(start, start + size));
      },
    },
  });
  vi.mocked(getSupabase).mockReturnValue(db);
}
it.each([999, 1000, 1001, 1023, 2100])(
  'includes all %i attendance rows and uses current wages',
  async (size) => {
    simulate(size);
    const rows = await loadMonth(2026, 12);
    expect(rows).toHaveLength(size);
    expect(aggregate(rows).totals.pay.toNumber()).toBe(size * 800);
  },
);
it('rejects partial reports on a failed second page', async () => {
  simulate(1023, true);
  await expect(loadMonth(2026, 12)).rejects.toThrow('page missing');
});
it.each(['00:00', '01:00', '05:29', '05:30'])(
  'uses India time during year rollover at %s',
  (time) => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2027-01-01T' + time + ':00+05:30'));
      expect(businessDate()).toBe('2027-01-01');
      expect(businessHour()).toBe(Number(time.slice(0, 2)));
      expect(currentMonth()).toEqual({ year: 2027, month: 1 });
    } finally {
      vi.useRealTimers();
    }
  },
);

import { monthlyTotals, overview } from './overview';
import { buildAttendanceHeatmap } from './attendance';
it('uses one overview call and retains zero days, counts and fractional pay', async () => {
  const daily = [
    { dateKey: '2026-12-01', present: 2, days: 1.5, pay: '1250.125' },
    { dateKey: '2026-12-03', present: 1, days: 1, pay: '800.25' },
  ];
  const rpc = vi.fn(async () => ({
    data: { daily, workers: 5, companies: 1 },
    error: null,
  }));
  vi.mocked(getSupabase).mockReturnValue({ rpc } as unknown as ReturnType<
    typeof getSupabase
  >);
  const month = { year: 2026, month: 12 };
  const result = await overview([month]);
  expect(rpc).toHaveBeenCalledExactlyOnceWith('attendance_overview', {
    first_day: '2026-12-01',
    end_exclusive: '2027-01-01',
  });
  const total = monthlyTotals(result.daily, month);
  expect(total.days).toBe(2.5);
  expect(total.pay.toString()).toBe('2050.375');
  const map = buildAttendanceHeatmap(
    result.daily,
    [month],
    result.workers,
    new Date('2026-12-03'),
  );
  expect(map.cells.map((c) => c.present)).toEqual([2, 0, 1]);
});
