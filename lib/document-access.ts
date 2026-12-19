import 'server-only';
import { currentSession } from './current-user';
import { getSupabase } from './supabase';

// The service client bypasses RLS. Resolve scope from the current profile on
// every request so a stale session cannot retain administrator access.
export async function documentAccess(expectedUser: string) {
  const session = await currentSession();
  if (!session || session.userId !== expectedUser) return null;
  const db = getSupabase();
  const { data, error } = await db
    .from('profiles')
    .select('active,role')
    .eq('id', session.userId)
    .maybeSingle();
  if (error || !data?.active) return null;
  const shared = data.role === 'admin';
  const ownerFilter: Record<string, string> = shared
    ? {}
    : { owner_id: session.userId };
  return { db, userId: session.userId, ownerFilter, shared };
}

export type DocumentAccess = NonNullable<
  Awaited<ReturnType<typeof documentAccess>>
>;
