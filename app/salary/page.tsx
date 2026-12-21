import { redirect } from 'next/navigation';
import { currentSession } from '@/lib/current-user';
import { getSupabase } from '@/lib/supabase';
import { listWorkers, listAdvances, loadMonth } from '@/lib/repo';
import { currentMonth, monthLabel } from '@/lib/format';
import { salarySources, type Entry, type SalaryInputs } from '@/lib/salary';
import { MonthPicker } from '../reports/month-picker';
import Register from './register';
import './salary.css';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const session = await currentSession();
  if (!session) redirect('/login');
  const db = getSupabase();
  const { data } = await db
    .from('profiles')
    .select('active')
    .eq('id', session.userId)
    .maybeSingle();
  if (!data?.active) return <p>Unable to verify your account.</p>;
  const params = await searchParams;
  const now = currentMonth();
  const year =
    /^\d{4}$/.test(params.year ?? '') && Number(params.year) >= 1900
      ? Number(params.year)
      : now.year;
  const month = /^([1-9]|1[012])$/.test(params.month ?? '')
    ? Number(params.month)
    : now.month;
  const key = year + '-' + String(month).padStart(2, '0') + '-01';
  async function history() {
    const entries: Entry[] = [];
    for (;;) {
      const result = await db
        .from('salary_entries')
        .select('*')
        .lte('pay_month', key)
        .order('pay_month')
        .order('worker_id')
        .range(entries.length, entries.length + 499);
      if (result.error) return null;
      entries.push(...result.data);
      if (result.data.length < 500) return entries;
    }
  }
  async function inputs(): Promise<SalaryInputs> {
    const { data, error } = await db.rpc('salary_inputs', {
      period_start: key,
    });
    if (!error) return { ...data, advances: [] };
    if (error.code !== 'PGRST202') throw Error('Salary inputs unavailable');
    // Compatibility until migration 0014 has been installed.
    const [advances, records] = await Promise.all([listAdvances(), history()]);
    return { advances, history: records, amounts: {} };
  }
  const [workers, attendance, loaded, settings] = await Promise.all([
    listWorkers(true),
    loadMonth(year, month),
    inputs(),
    db.from('quotation_settings').select('settings').eq('id', 1).maybeSingle(),
  ]);
  const records = loaded.history;
  const sources = salarySources(workers, key, attendance, loaded).filter(
    (s) =>
      s.active ||
      s.days ||
      s.hours ||
      s.entry.revision ||
      s.inherited ||
      s.repaid,
  );
  return (
    <main className="salary">
      <div className="salary-title">
        <h1>Salary register</h1>
        <MonthPicker year={year} month={month} />
      </div>
      <Register
        preview={!records}
        key={key + String(!records)}
        sources={sources}
        period={monthLabel(year, month)}
        business={settings.data?.settings?.company ?? 'Worker Management'}
      />
    </main>
  );
}
