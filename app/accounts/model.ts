import Decimal from 'decimal.js';
export type Book = 'Sales' | 'Purchases';
export type Account = {
  id: string;
  name: string;
  phone: string;
  address: string;
  gstin: string;
  role: string;
  book: Book;
  balance: string;
  initial: string;
  opening_date: string;
  charges: string;
  payments: string;
};
export type Statement = {
  opening: string;
  rows: {
    id?: string;
    day: string;
    kind: string;
    ref: string;
    method: string;
    note: string;
    amount: string;
    balance: string;
  }[];
};
export const methods = ['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Other'];
export { businessDate as today } from '@/lib/date';
export function money(n: Decimal.Value) {
  const [whole, fraction] = new Decimal(n).abs().toFixed(2).split('.');
  return BigInt(whole).toLocaleString('en-IN') + '.' + fraction;
}
export function direction(n: Decimal.Value, sales: boolean) {
  const v = new Decimal(n);
  return v.isZero() ? 'settled' : v.gt(0) === sales ? 'incoming' : 'outgoing';
}
export function balance(n: Decimal.Value, sales: boolean) {
  const flow = direction(n, sales);
  if (flow === 'settled') return 'Settled';
  const extra = new Decimal(n).lt(0)
    ? sales
      ? ' (overpaid by customer)'
      : ' (overpaid to supplier)'
    : '';
  return (
    (flow === 'incoming' ? 'To receive · ' : 'To pay · ') + money(n) + extra
  );
}
export function report(s: Statement, sales: boolean, register: boolean) {
  const headers = register
    ? sales
      ? [
          'Date of tax invoice',
          'Tax invoice no.',
          'Invoice amount',
          'Payment received date',
          'Amount received',
          'Payment method',
          'Balance',
        ]
      : [
          'Date',
          'Bill no.',
          'Bill amount',
          'Date of payment',
          'Amount',
          'Method of payment',
          'Balance',
        ]
    : [
        'Date',
        'Particulars',
        'Reference',
        sales ? 'Invoice' : 'Bill',
        sales ? 'Received' : 'Paid',
        'Balance',
      ];
  let charges = new Decimal(0),
    payments = new Decimal(0);
  const rows = s.rows.map((r) => {
    const charge = r.kind === 'Charge',
      paid = r.kind === 'Payment';
    if (charge) charges = charges.plus(r.amount);
    if (paid) payments = payments.minus(r.amount);
    const c = charge ? money(r.amount) : '',
      p = paid ? money(r.amount) : '',
      b = balance(r.balance, sales);
    const label = charge
      ? sales
        ? 'Invoice'
        : 'Bill'
      : paid
        ? r.method
        : r.kind;
    return register
      ? [
          paid ? '' : r.day,
          paid ? '' : charge ? r.ref : label,
          c,
          paid ? r.day : '',
          p,
          paid ? [r.method, r.ref].filter(Boolean).join(' · ') : '',
          b,
        ]
      : [r.day, label, r.ref, c, p, b];
  });
  const closing = s.rows.at(-1)?.balance ?? s.opening;
  const line = (title: string, value: string) => [
    title,
    ...(Array(headers.length - 2).fill('') as string[]),
    balance(value, sales),
  ];
  return {
    directions: [s.opening, ...s.rows.map((r) => r.balance), closing].map((v) =>
      direction(v, sales),
    ),
    headers,
    rows: [line('Opening', s.opening), ...rows, line('Closing', closing)],
    totals:
      'Total ' +
      (sales ? 'invoices' : 'bills') +
      ' ' +
      money(charges) +
      '   /   ' +
      (sales ? 'Received' : 'Paid') +
      ' ' +
      money(payments),
  };
}
