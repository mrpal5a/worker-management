import 'server-only';
import { getSupabase } from './supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

const tables = [
  'quotations',
  'quotation_settings',
  'estimates',
  'estimate_units',
  'estimate_areas',
] as const;
type Change = {
  table: string;
  new: Record<string, unknown>;
  eventType: string;
};
type Scope = {
  user: string;
  shared: boolean;
  company?: string;
  month?: string;
};

// Only forward an invalidation token. Never pass row contents to the browser.
export function notice(scope: Scope, event: Change) {
  const { table, new: row } = event;
  if (
    scope.company
      ? !table.startsWith('estimate')
      : !table.startsWith('quotation')
  )
    return;
  // Deleted rows can contain only the primary key.
  if (event.eventType === 'DELETE') return 'refresh';
  if (
    (table === 'estimates' || table === 'quotations') &&
    !scope.shared &&
    row.owner_id !== scope.user
  )
    return;
  if (
    (table === 'estimates' || table === 'estimate_areas') &&
    row.company_id !== scope.company
  )
    return;
  if (table === 'estimates' && row.work_month !== scope.month + '-01') return;
  if (table === 'quotation_settings') return 'settings:' + row.revision;
  if (table === 'estimate_units' || table === 'estimate_areas')
    return String(row.id);
  // Do not reveal another owner's IDs on a long-lived admin stream.
  // The subsequent sync checks the current profile before accessing documents.
  if (row.owner_id !== scope.user) return 'refresh';
  return row.id + ':' + row.revision;
}

type Listener = (event: Change | 'ready' | 'paused') => void;
const listeners = new Set<Listener>();
let channel: RealtimeChannel | undefined;
let ready = false;
export function listen(listener: Listener) {
  if (!channel) {
    const db = getSupabase();
    const current = db.channel('document-events-' + crypto.randomUUID(), {
      config: { postgres_changes_options: { wait: true } },
    });
    channel = current;
    for (const table of tables) {
      current.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (event) => {
          if (channel === current)
            for (const notify of listeners) notify(event);
        },
      );
    }
    current.subscribe((status) => {
      if (channel !== current) return;
      ready = status === 'SUBSCRIBED';
      for (const notify of listeners) notify(ready ? 'ready' : 'paused');
    });
  }
  listeners.add(listener);
  if (ready) listener('ready');
  return () => {
    listeners.delete(listener);
    if (!listeners.size && channel) {
      const previous = channel;
      channel = undefined;
      ready = false;
      void getSupabase().removeChannel(previous);
    }
  };
}
