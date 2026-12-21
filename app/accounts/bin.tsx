'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { changeBin } from './actions';
import type { Book } from './model';

type Target = 'Entry' | 'Party' | Book;
type Item = {
  id: string;
  target: Target;
  name: string;
  detail: string;
  expires: string;
  blocked: boolean;
};
export function BinAction({
  id,
  target,
  label,
  restore = false,
}: {
  id: string;
  target: Target;
  label: string;
  restore?: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [confirmation, type] = useState(''),
    [busy, setBusy] = useState(false),
    [error, warn] = useState('');
  const party = target === 'Party';
  async function submit() {
    setBusy(true);
    try {
      const message = await changeBin({
        item: id,
        target,
        restore,
        confirmation,
      });
      if (message) warn(message);
      else {
        modal.current?.close();
        if (party && !restore) router.replace('/accounts');
      }
    } catch {
      warn('Connection interrupted. Refresh before retrying.');
    } finally {
      setBusy(false);
    }
  }
  if (restore)
    return (
      <div>
        <button disabled={busy} onClick={submit}>
          Restore
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    );
  return (
    <>
      <button
        className="remove"
        aria-label={'Delete ' + label}
        onClick={() => modal.current?.showModal()}
      >
        {party ? 'Delete party' : 'Delete'}
      </button>
      <dialog
        ref={modal}
        onClose={() => {
          type('');
          warn('');
        }}
        aria-label="Confirm deletion"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && confirmation === 'DELETE') void submit();
          }}
        >
          <h2>Delete {party ? 'party' : 'entry'}?</h2>
          <b>{label}</b>
          <p>
            {party
              ? 'This removes the party and all its sales and purchases. Linked attendance records stay unchanged.'
              : 'This changes the running balance and all later statements.'}{' '}
            You can restore it from the recycle bin for 30 days.
          </p>
          <label>
            Type DELETE to confirm
            <input
              value={confirmation}
              autoComplete="off"
              onChange={(e) => type(e.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="bar">
            <button type="button" onClick={() => modal.current?.close()}>
              Cancel
            </button>
            <button
              disabled={busy || confirmation !== 'DELETE'}
              className="confirm"
            >
              Move to recycle bin
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
export function Bin({ items }: { items: Item[] }) {
  return (
    <main className="accounts">
      <Link href="/accounts">‹ All accounts</Link>
      <h1>Recycle bin</h1>
      <p>
        Items are permanently deleted after 30 days. Restore a party to recover
        its active entries. Previously deleted entries keep their original
        deadlines.
      </p>
      <section className="directory">
        {!items.length && <p>The recycle bin is empty.</p>}
        {items.map((i) => (
          <div key={i.id + i.target} className="party">
            <div>
              <b>{i.name}</b>
              <small>
                {i.target} · {i.detail}
              </small>
              <small>
                Restore before{' '}
                {new Date(i.expires).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Asia/Kolkata',
                })}{' '}
                IST
              </small>
            </div>
            {i.blocked ? (
              <small>Restore party first</small>
            ) : (
              <BinAction {...i} label={i.name} restore />
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
