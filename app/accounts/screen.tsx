'use client';
import { useState, useRef } from 'react';
import Link from 'next/link';
import Decimal from 'decimal.js';
import { save } from './actions';
import {
  type Account,
  type Statement,
  methods,
  money,
  balance,
  report,
} from './model';
import { BinAction } from './bin';
import { direction } from './model';
import Export from './export';
type Company = { id: string; name: string };
const books = ['Sales', 'Purchases'] as const;
const href = (a: Account) => '/accounts?id=' + a.id + '&book=' + a.book;
function Amount({ value, sales }: { value: Decimal.Value; sales: boolean }) {
  return (
    <strong className={direction(value, sales)}>
      {balance(value, sales).replace(/([0-9])/, '₹$1')}
    </strong>
  );
}
function Directory({ accounts }: { accounts: Account[] }) {
  const [query, search] = useState(''),
    [filter, set] = useState('All');
  const visible = accounts.filter(
    (a) =>
      (filter === 'All' ||
        filter === a.book ||
        (filter === 'Outstanding' && Number(a.balance) !== 0)) &&
      (a.name + ' ' + a.phone)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="metrics">
        {books.map((book) => {
          const list = accounts.filter((a) => a.book === book),
            sales = book === 'Sales';
          const total = accounts.reduce(
            (sum, a) =>
              direction(a.balance, a.book === 'Sales') ===
              (sales ? 'incoming' : 'outgoing')
                ? sum.plus(new Decimal(a.balance).abs())
                : sum,
            new Decimal(0),
          );
          const sum = (field: 'charges' | 'payments') =>
            money(
              list.reduce(
                (n, a) => n.plus(Decimal.max(a[field], 0)),
                new Decimal(0),
              ),
            );
          return (
            <section key={book}>
              <small>{sales ? 'To receive' : 'To pay'} · Today</small>
              <h2>₹{money(total)}</h2>
              <p>Month to date</p>
              {book} ₹{sum('charges')} · {sales ? 'Received' : 'Paid'} ₹
              {sum('payments')}
            </section>
          );
        })}
      </div>
      <div className="bar">
        <input
          type="search"
          placeholder="Search name or phone"
          aria-label="Search accounts"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {['All', 'Sales', 'Purchases', 'Outstanding'].map((x, i) => (
          <button key={x} aria-pressed={filter === x} onClick={() => set(x)}>
            {['All', 'Customers', 'Suppliers', 'Outstanding'][i]}
          </button>
        ))}
      </div>
      <section className="directory">
        {visible.map((a) => (
          <Link className="party" key={href(a)} href={href(a)} prefetch={false}>
            <span>
              <b>{a.name}</b>
              <small>
                {a.book === 'Sales' ? 'Customer' : 'Supplier'} {a.phone}
              </small>
            </span>
            <Amount value={a.balance} sales={a.book === 'Sales'} />
            <span aria-hidden="true">›</span>
          </Link>
        ))}
        {!visible.length && (
          <p>
            {accounts.length
              ? 'No matching accounts.'
              : 'Add a customer or supplier to start your ledger.'}
          </p>
        )}
      </section>
    </>
  );
}
function Entry({
  party: a,
  companies,
  now,
  kind,
  close,
}: {
  party?: Account;
  companies: Company[];
  now: string;
  kind: string;
  close: () => void;
}) {
  const [role, setRole] = useState('Customer'),
    [name, setName] = useState(''),
    [amount, setAmount] = useState(''),
    [paid, setPaid] = useState(''),
    [immediate, toggle] = useState(false),
    [busy, pending] = useState(false),
    [error, warn] = useState('');
  const [id] = useState(() => crypto.randomUUID());
  const sales = a?.book === 'Sales',
    charge = kind === 'Charge';
  const yesterday = new Date(Date.parse(now) - 86400000)
    .toISOString()
    .slice(0, 10);
  const numeric = {
    inputMode: 'decimal',
    pattern: '[0-9]{1,12}([.][0-9]{1,2})?',
    placeholder: '0.00',
  } as const;
  const valid = (x: string) => (/^\d{1,12}(\.\d{1,2})?$/.test(x) ? x : '0');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        pending(true);
        try {
          const message = await save(new FormData(e.currentTarget));
          if (message) warn(message);
          else close();
        } catch {
          warn('Connection interrupted. Check your ledger before retrying.');
        } finally {
          pending(false);
        }
      }}
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <h2>
        {a
          ? charge
            ? sales
              ? 'Sales invoice'
              : 'Purchase bill'
            : sales
              ? 'Payment received'
              : 'Payment made'
          : 'Add party'}
      </h2>
      {a ? (
        <>
          <b>{a.name}</b>
          <input type="hidden" name="party" value={a.id} />
          <input type="hidden" name="book" value={a.book} />
          <label>
            {charge
              ? sales
                ? 'Tax invoice no.'
                : 'Bill no.'
              : 'Payment reference'}
            <input name="ref" required={charge} />
          </label>
          <label>
            Amount (₹)
            <input
              {...numeric}
              required
              name="amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          {!charge && Number(a.balance) > 0 && (
            <button type="button" onClick={() => setAmount(a.balance)}>
              Full due
            </button>
          )}
          {charge && (
            <label>
              <input
                type="checkbox"
                checked={immediate}
                onChange={(e) => toggle(e.target.checked)}
              />{' '}
              {sales ? 'Received' : 'Paid'} on the same day
            </label>
          )}
          {immediate && (
            <>
              <label>
                Payment amount
                <input
                  {...numeric}
                  required
                  name="paid"
                  value={paid}
                  onChange={(e) => setPaid(e.target.value)}
                />
              </label>
              <label>
                Payment reference
                <input name="paymentRef" />
              </label>
            </>
          )}
          {(!charge || immediate) && (
            <label>
              Payment method
              <select name="method" required defaultValue="">
                <option value="">Choose method</option>
                {methods.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Internal remarks
            <input name="note" maxLength={250} />
          </label>
          <p>
            After saving ·{' '}
            <Amount
              value={new Decimal(a.balance)
                .plus(charge ? valid(amount) : '-' + valid(amount))
                .minus(immediate ? valid(paid) : 0)}
              sales={sales}
            />
          </p>
        </>
      ) : (
        <>
          <label>
            Link existing company
            <select
              name="company"
              onChange={(e) =>
                setName(
                  companies.find((c) => c.id === e.target.value)?.name ?? '',
                )
              }
            >
              <option value="">Standalone party</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Party name
            <input
              name="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Relationship
            <select
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {['Customer', 'Supplier', 'Both'].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            Phone
            <input type="tel" name="phone" />
          </label>
          <label>
            GSTIN
            <input name="gstin" />
          </label>
          <label>
            Address
            <input name="address" />
          </label>
          {books
            .filter(
              (b) =>
                role === 'Both' || (b === 'Sales') === (role === 'Customer'),
            )
            .map((b) => (
              <div key={b}>
                <label>
                  {b} · opening amount to {b === 'Sales' ? 'receive' : 'pay'}
                  <input {...numeric} name={b} />
                </label>
                <label>
                  <input type="checkbox" name={b + 'Advance'} />{' '}
                  {b === 'Sales'
                    ? 'Overpayment by customer'
                    : 'Overpayment to supplier'}
                </label>
              </div>
            ))}
        </>
      )}
      <label>
        {a ? 'Transaction date' : 'Opening balance as of (end of day)'}
        <input
          required
          name="day"
          type="date"
          max={now}
          defaultValue={a ? now : yesterday}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="bar">
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save ' + kind.toLowerCase()}
        </button>
      </div>
    </form>
  );
}
export default function Accounts({
  accounts,
  party: a,
  statement,
  companies,
  now,
  from,
  to,
  business,
}: {
  accounts: Account[];
  party?: Account;
  statement?: Statement;
  companies: Company[];
  now: string;
  from: string;
  to: string;
  business: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, set] = useState(''),
    [register, switchView] = useState(false);
  const [start, begin] = useState(from),
    [end, finish] = useState(to);
  const sales = a?.book === 'Sales';
  const open = (k: string) => {
    set(k);
    dialog.current?.showModal();
  };
  const data = statement && report(statement, sales, register);
  const title = a
    ? [
        business,
        a.name,
        [a.phone, a.gstin, a.address].filter(Boolean).join(' · '),
        a.book +
          (register ? ' register' : ' statement') +
          ' · ' +
          from +
          ' to ' +
          to +
          ' · INR',
      ].filter(Boolean)
    : [];
  return (
    <main className="accounts">
      <div className="tools">
        <div className="binbar">
          {a && <Link href="/accounts">‹ All accounts</Link>}
          <Link href="/accounts?bin=1" prefetch={false}>
            Recycle bin
          </Link>
          {a && <BinAction id={a.id} label={a.name} target="Party" />}
        </div>
        <div className="bar">
          <h1>{a?.name ?? 'Accounts'}</h1>
          {a ? (
            <>
              <button onClick={() => open('Charge')}>
                + {sales ? 'Sales invoice' : 'Purchase bill'}
              </button>
              <button className="primary" onClick={() => open('Payment')}>
                + Payment {sales ? 'received' : 'made'}
              </button>
            </>
          ) : (
            <button className="primary" onClick={() => open('Party')}>
              + Add party
            </button>
          )}
        </div>
        {a && (
          <>
            <p>
              {a.book} · Current balance (INR) ·{' '}
              <Amount value={a.balance} sales={sales} />
            </p>
            {a.role === 'Both' && (
              <Link
                href={
                  href({ ...a, book: sales ? 'Purchases' : 'Sales' }) +
                  '&from=' +
                  from +
                  '&to=' +
                  to
                }
              >
                View {sales ? 'purchases' : 'sales'} →
              </Link>
            )}
            <form className="bar">
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="book" value={a.book} />
              <label>
                Month
                <input
                  type="month"
                  onChange={(e) => {
                    const m = e.target.value;
                    if (m) {
                      begin(m + '-01');
                      const [y, n] = m.split('-').map(Number);
                      finish(
                        new Date(Date.UTC(y, n, 0)).toISOString().slice(0, 10),
                      );
                    }
                  }}
                />
              </label>
              <label>
                From
                <input
                  required
                  type="date"
                  name="from"
                  value={start}
                  onChange={(e) => begin(e.target.value)}
                />
              </label>
              <label>
                Through
                <input
                  required
                  type="date"
                  min={start}
                  name="to"
                  value={end}
                  onChange={(e) => finish(e.target.value)}
                />
              </label>
              <button>Apply</button>
            </form>
            <div className="bar">
              <button
                aria-pressed={!register}
                onClick={() => switchView(false)}
              >
                Ledger
              </button>
              <button aria-pressed={register} onClick={() => switchView(true)}>
                Register
              </button>
              {data && (
                <Export
                  title={title}
                  data={data}
                  filename={a.name + '-' + a.book + '-' + from + '-' + to}
                />
              )}
            </div>
          </>
        )}
      </div>
      {a && data ? (
        <section>
          {title.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {data.headers.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                  <th className="manage">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => {
                  const entry = statement?.rows[i - 1];
                  return (
                    <tr key={entry?.id ?? i}>
                      {r.map((v, j) => (
                        <td
                          className={
                            j === r.length - 1 ? data.directions[i] : undefined
                          }
                          key={j}
                        >
                          {v}
                        </td>
                      ))}
                      <td className="manage">
                        {entry?.id && (
                          <BinAction
                            id={entry.id}
                            target={
                              entry.kind === 'Brought forward'
                                ? a.book
                                : 'Entry'
                            }
                            label={[
                              a.name,
                              entry.day,
                              entry.kind,
                              entry.ref,
                              entry.method,
                              '₹' + money(entry.amount),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <b>{data.totals}</b>
        </section>
      ) : (
        <Directory accounts={accounts} />
      )}
      <dialog ref={dialog} onClose={() => set('')}>
        {kind && (
          <Entry
            party={a}
            companies={companies}
            now={now}
            kind={kind}
            close={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </main>
  );
}
