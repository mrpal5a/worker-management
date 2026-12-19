import { currentSession } from '@/lib/current-user';
import { documentAccess } from '@/lib/document-access';
import { loadBook } from './load';
import { redirect } from 'next/navigation';
import Editor from './editor';

export default async function Quotations() {
  const session = await currentSession();
  if (!session) redirect('/login');
  const access = await documentAccess(session.userId);
  if (!access)
    return (
      <p className="p-8">
        Could not verify an active account. Please sign in again.
      </p>
    );
  return (
    <Editor
      key={session.userId + String(access.shared)}
      shared={access.shared}
      userId={session.userId}
      remote={await loadBook(access)}
    />
  );
}
