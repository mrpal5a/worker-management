import { expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Accounts from './screen';
import type { Account } from './model';
vi.mock('./actions', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
it('shows both kinds of overpayment in the appropriate totals', () => {
  vi.stubGlobal('React', React);
  try {
    const accounts: Account[] = ['100', '-30', '60', '-20', '0'].map(
      (balance, i) => ({
        id: String(i),
        name: [
          'Tata Motors',
          'Customer B',
          'Supplier A',
          'Supplier B',
          'Customer C',
        ][i],
        phone: '',
        address: '',
        gstin: '',
        role: 'Both',
        initial: '0',
        opening_date: '2026-01-01',
        book: i === 2 || i === 3 ? 'Purchases' : 'Sales',
        charges: '0',
        payments: '0',
        balance,
      }),
    );
    const html = renderToStaticMarkup(
      React.createElement(Accounts, {
        accounts,
        companies: [],
        now: '2026-01-01',
        from: '2026-01-01',
        to: '2026-01-01',
        business: '',
      }),
    );
    expect(html).toContain('₹120.00');
    expect(html).toContain('₹90.00');
    expect(html).toContain(
      'class="incoming">To receive · ₹20.00 (overpaid to supplier)',
    );
    expect(html).toContain(
      'class="outgoing">To pay · ₹30.00 (overpaid by customer)',
    );
    expect(html).toContain('class="settled">Settled');
  } finally {
    vi.unstubAllGlobals();
  }
});
