import type { Book } from './quote-book';

type Version = { id: string; revision: number };

// Stable across different sort orders. An unedited blank quotation exists only
// in the browser and must not trigger a download on reconnect.
export function versions(rows: Version[]) {
  return rows
    .filter((row) => row.revision > 0)
    .map((row) => row.id + ':' + row.revision)
    .sort()
    .join(',');
}

export function quoteVersion(rows: Version[], settingsRevision: number) {
  return settingsRevision + '/' + versions(rows);
}

export function monthVersion(data: {
  estimates: Version[];
  units: { id: string }[];
  areas: { id: string }[];
}) {
  // Catalog entries can only be added, not edited.
  return [
    versions(data.estimates),
    data.units
      .map((u) => u.id)
      .sort()
      .join(','),
    data.areas
      .map((a) => a.id)
      .sort()
      .join(','),
  ].join('/');
}

// Only IDs returned by the authorized version query may survive a sync.
export function changedIds(rows: Version[], known: string) {
  const current = new Set(known.split(','));
  return rows
    .filter((r) => !current.has(r.id + ':' + r.revision))
    .map((r) => r.id);
}
export function mergeVersions<T extends Version>(
  local: T[],
  changed: T[],
  order?: string[],
) {
  if (!order) return changed;
  const byId = new Map([...local, ...changed].map((row) => [row.id, row]));
  return order.map((id) => {
    const row = byId.get(id);
    if (!row) throw Error('Incomplete document update');
    return row;
  });
}
export function updatedBook(
  local: Book,
  incoming: Book & { order?: string[] },
): Book {
  const drafts = local.rows.filter((row) => !row.revision);
  const rows = [
    ...mergeVersions(local.rows, incoming.rows, incoming.order),
    ...drafts,
  ];
  const selected = rows.some((row) => row.id === local.selected)
    ? local.selected
    : rows.at(-1)?.id;
  if (!selected) return local;
  return { config: incoming.config, rows, selected };
}
