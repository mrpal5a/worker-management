import { useState, useEffect, useCallback, useRef } from 'react';
import { useDocumentSync } from '@/components/use-document-sync';
import { quoteVersion, updatedBook } from '@/lib/document-sync';
import { saveQuotation, syncQuotations } from '@/app/actions/quotations';
import {
  bookSchema,
  legacySchema,
  reconcile,
  draft,
  type Book,
  type Quote,
} from '@/lib/quote-book';
import { defaults } from './quote-data';

export function useBook(
  userId: string,
  remote: Book | null,
  initial: (settings: typeof defaults) => Quote,
  shared: boolean,
) {
  // A demoted admin must never restore the shared book as a personal backup.
  const personalKey = 'wm.quotes.v2.' + userId;
  const key = shared ? personalKey + '.admin' : personalKey;
  const [book, setBook] = useState<Book>();
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const running = useRef(false);
  const latest = useRef<Book | undefined>(undefined);
  const persist = useCallback(
    (next: Book) => {
      latest.current = next;
      setBook(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
        setWarning('');
      } catch {
        setWarning(
          'Browser backup unavailable. Keep this tab open until saved.',
        );
      }
    },
    [key],
  );
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const raw =
          localStorage.getItem(key) ?? localStorage.getItem(personalKey);
        const legacy = !raw && localStorage.getItem('wm.quotes.v1.' + userId);
        let local: Book = {
          rows: [],
          config: { settings: defaults, revision: 0, dirty: false },
          selected: '',
        };
        if (raw) local = bookSchema.parse(JSON.parse(raw));
        else if (legacy) {
          const old = legacySchema.parse(JSON.parse(legacy));
          const rows = old.quotes.map(draft);
          local = {
            rows,
            selected: rows[old.index]?.id ?? '',
            config: { settings: old.settings, revision: 0, dirty: true },
          };
        }
        const next = remote ? reconcile(remote, local) : local;
        if (!next.rows.length) {
          const row = draft(initial(next.config.settings));
          row.dirty = false;
          next.rows.push(row);
        }
        if (!next.rows.some((r) => r.id === next.selected))
          next.selected = next.rows[next.rows.length - 1].id;
        persist(next);
      } catch {
        setError(
          'Unable to read browser drafts. Existing data has been left untouched.',
        );
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [key, personalKey, remote, userId, initial, persist]);

  useEffect(() => {
    if (!book || !remote || error || running.current) return;
    const pending =
      book.rows.find((r) => r.dirty) ??
      (book.config.dirty ? book.config : null);
    if (!pending) return;
    const timer = setTimeout(async () => {
      running.current = true;
      try {
        const revision = await saveQuotation(userId, pending);
        if (typeof revision === 'string') {
          setError(revision);
          return;
        }
        const current = latest.current!;
        if ('document' in pending) {
          persist({
            ...current,
            rows: current.rows.map((row) =>
              row.id === pending.id
                ? { ...row, revision, dirty: row !== pending }
                : row,
            ),
          });
        } else
          persist({
            ...current,
            config: {
              ...current.config,
              revision,
              dirty: current.config !== pending,
            },
          });
      } catch {
        setError('Connection interrupted.');
      } finally {
        running.current = false;
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [book, error, remote, userId, persist]);
  const dirty = book?.config.dirty || book?.rows.some((r) => r.dirty);
  const check = useCallback(async () => {
    if (!book) return;
    const next = await syncQuotations(
      userId,
      shared,
      quoteVersion(book.rows, book.config.revision),
    );
    if (!next) return;
    return () => {
      if (latest.current === book && !running.current)
        persist(updatedBook(book, next));
    };
  }, [book, persist, shared, userId]);
  const syncWarning = useDocumentSync(remote && book ? 'editor=quotes' : '', {
    check,
    enabled: !!book && !!remote && !dirty && !error,
    known: (token) =>
      !!book &&
      (token === 'settings:' + book.config.revision ||
        book.rows.some((row) => token === row.id + ':' + row.revision)),
  });
  const status = !remote
    ? 'Database unavailable. Browser backup only. Reload to reconnect.'
    : error
      ? 'Not synced. ' + error
      : dirty
        ? 'Saving…'
        : book?.rows.some((r) => r.id === book.selected && !r.revision)
          ? 'New draft · edit to save'
          : 'Saved to Supabase';
  return {
    book,
    persist,
    status,
    warning: warning || syncWarning,
    error,
    retry: () => setError(''),
  };
}
