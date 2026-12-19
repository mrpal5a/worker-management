import type { Book } from './quote-book';

type Version = { id: string; revision: number };

// Stable across different sort orders. An unedited blank quotation exists only
// in the browser and must not trigger a download on every poll.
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

export function updatedBook(local: Book, incoming: Book): Book {
  const drafts = local.rows.filter((row) => !row.revision);
  const rows = [...incoming.rows, ...drafts];
  const selected = rows.some((row) => row.id === local.selected)
    ? local.selected
    : rows.at(-1)?.id;
  if (!selected) return local;
  return { ...incoming, rows, selected };
}
