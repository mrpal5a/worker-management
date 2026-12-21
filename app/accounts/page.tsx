import { Bin } from './bin';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isAdmin } from '@/lib/auth';
import { currentSession } from '@/lib/current-user';
import { getSupabase } from '@/lib/supabase';
import { today, type Account } from './model';
import Accounts from './screen';
import './accounts.css';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  if (!isAdmin(await currentSession())) redirect('/attendance');
  const q = await searchParams,
    now = today(),
    db = getSupabase();
  if (q.bin === '1') {
    const { data, error } = await db.rpc('account_bin');
    if (error)
      return (
        <main className="accounts" role="alert">
          Cannot load recycle bin. Check that migration 0010 is installed.
        </main>
      );
    return <Bin items={data} />;
  }
  const d1 = z.iso.date().safeParse(q.from).data ?? now.slice(0, 8) + '01',
    d2 = z.iso.date().safeParse(q.to).data ?? now;
  if (d1 > d2)
    return (
      <main className="accounts">
        Start date must precede end date. <a href="/accounts">Reset dates</a>
      </main>
    );
  const detail =
    z.uuid().safeParse(q.id).success &&
    (q.book === 'Sales' || q.book === 'Purchases');
  if (detail) {
    const result = await db.rpc('account_detail', {
      pid: q.id,
      side: q.book,
      d1,
      d2,
      as_of: now,
    });
    if (!result.error) {
      if (!result.data) redirect('/accounts');
      return (
        <Accounts
          key={[q.id, q.book, d1, d2].join()}
          accounts={[]}
          companies={[]}
          party={result.data.party}
          statement={result.data.statement}
          business={result.data.business ?? ''}
          from={d1}
          to={d2}
          now={now}
        />
      );
    }
    if (result.error.code !== 'PGRST202')
      throw Error('Unable to load statement');
  }
  const [summary, companies, settings] = await Promise.all([
    db.rpc('account_summary', { d1: now.slice(0, 8) + '01', d2: now }),
    db.from('companies').select('id,name').eq('active', true).order('name'),
    detail
      ? db
          .from('quotation_settings')
          .select('settings')
          .eq('id', 1)
          .maybeSingle()
      : null,
  ]);
  if (summary.error)
    return (
      <main className="accounts" role="alert">
        {summary.error.code === 'PGRST202'
          ? 'Apply supabase/migrations/0009_accounts.sql in Supabase to enable Accounts.'
          : 'Unable to load accounts. Please retry.'}
      </main>
    );
  const accounts: Account[] = summary.data;
  const party = accounts.find((a) => a.id === q.id && a.book === q.book);
  const statement = party
    ? await db.rpc('account_statement', {
        pid: party.id,
        side: party.book,
        d1,
        d2,
      })
    : null;
  if (statement?.error) throw Error('Unable to load statement');
  const business = settings?.data?.settings;
  return (
    <Accounts
      key={[q.id, q.book, d1, d2].join()}
      accounts={accounts}
      party={party}
      statement={statement?.data}
      companies={companies.data ?? []}
      business={[business?.company, business?.contact]
        .filter(Boolean)
        .join(' · ')}
      from={d1}
      to={d2}
      now={now}
    />
  );
}
