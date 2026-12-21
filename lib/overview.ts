import 'server-only';
import { getSupabase } from './supabase';
import { monthRange, toDateKey } from './date';
import { loadMonth } from './repo';
import { calcEntry, sum } from './payroll';
import Decimal from 'decimal.js';

type Month = { year: number; month: number };
type Day = { dateKey: string; present: number; days: number; pay: string };
type Overview = { workers: number; companies: number; daily: Day[] };
export function monthlyTotals(daily: Day[], month: Month) {
  const prefix = toDateKey(monthRange(month.year, month.month).start).slice(
    0,
    7,
  );
  const rows = daily.filter((d) => d.dateKey.startsWith(prefix));
  return {
    days: rows.reduce((n, d) => n + d.days, 0),
    pay: sum(rows.map((d) => new Decimal(d.pay))),
  };
}
export async function overview(months: Month[]): Promise<Overview> {
  const first = months[0],
    last = months[months.length - 1];
  const db = getSupabase();
  const { data, error } = await db.rpc('attendance_overview', {
    first_day: toDateKey(monthRange(first.year, first.month).start),
    end_exclusive: toDateKey(monthRange(last.year, last.month).end),
  });
  if (!error) return data;
  if (error.code !== 'PGRST202')
    throw Error('Could not load attendance totals');
  // Keep dashboards available while migration 0013 is pending.
  const [workers, companies, ...history] = await Promise.all([
    db
      .from('workers')
      .select('id', { head: true, count: 'exact' })
      .eq('active', true),
    db
      .from('companies')
      .select('id', { head: true, count: 'exact' })
      .eq('active', true),
    ...months.map((m) => loadMonth(m.year, m.month)),
  ] as const);
  if (workers.error || companies.error) throw Error('Could not load counts');
  const days = new Map<string, Day>();
  for (const row of history.flat()) {
    const d = days.get(row.dateKey) ?? {
      dateKey: row.dateKey,
      present: 0,
      days: 0,
      pay: '0',
    };
    d.present++;
    d.days += row.dayFraction.toNumber();
    d.pay = new Decimal(d.pay).plus(calcEntry(row).pay).toString();
    days.set(row.dateKey, d);
  }
  return {
    daily: [...days.values()],
    workers: workers.count ?? 0,
    companies: companies.count ?? 0,
  };
}
