import { redirect } from 'next/navigation';
import { currentSession } from '@/lib/current-user';
import { listCompanies } from '@/lib/repo';
import { getSupabase } from '@/lib/supabase';
import Estimates from './editor';
import { defaults } from '../quotations/quote-data';
export default async function Page() {
  const session = await currentSession();
  if (!session) redirect('/login');
  const [companies, settings] = await Promise.all([
    listCompanies(true),
    getSupabase()
      .from('quotation_settings')
      .select('settings')
      .eq('id', 1)
      .maybeSingle(),
  ]);
  const business = settings.data?.settings ?? defaults;
  return (
    <Estimates
      user={session.userId}
      companies={companies.map(({ id, name, active }) => ({
        id,
        name,
        active,
      }))}
      companyName={business.company}
      contact={business.contact}
    />
  );
}
