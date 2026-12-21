import { describe, it, expect } from 'vitest';
import { report, balance, type Statement } from './model';

describe('party statements', () => {
  it('preserves an advance across an empty period', () => {
    const { rows } = report({ opening: '-250.50', rows: [] }, false, false);
    expect(rows.map((r) => r.at(-1))).toEqual([
      'To receive · 250.50 (overpaid to supplier)',
      'To receive · 250.50 (overpaid to supplier)',
    ]);
    expect(balance('-250.50', true)).toBe(
      'To pay · 250.50 (overpaid by customer)',
    );
  });
  it('separates document and payment rows and keeps internal notes private', () => {
    const s: Statement = {
      opening: '0',
      rows: [
        {
          day: '2026-01-01',
          kind: 'Charge',
          ref: 'A1',
          method: '',
          amount: '100000.10',
          balance: '100000.10',
          note: 'private',
        },
        {
          day: '2026-01-01',
          kind: 'Payment',
          ref: 'T1',
          method: 'UPI',
          amount: '-100000.10',
          balance: '0',
          note: 'private',
        },
      ],
    };
    const register = report(s, true, true);
    expect(register.rows[1]).toEqual([
      '2026-01-01',
      'A1',
      '1,00,000.10',
      '',
      '',
      '',
      'To receive · 1,00,000.10',
    ]);
    expect(register.rows[2]).toEqual([
      '',
      '',
      '',
      '2026-01-01',
      '1,00,000.10',
      'UPI · T1',
      'Settled',
    ]);
    expect(report(s, true, false).totals).toBe(register.totals);
    expect(JSON.stringify(report(s, false, false))).not.toContain('private');
  });
  it('excludes brought-forward balances from period sales', () => {
    const r = report(
      {
        opening: '0',
        rows: [
          {
            day: '2026-01-01',
            kind: 'Brought forward',
            amount: '400',
            balance: '400',
            ref: '',
            method: '',
            note: '',
          },
        ],
      },
      true,
      false,
    );
    expect(r.totals).toBe('Total invoices 0.00   /   Received 0.00');
    expect(r.rows.at(-1)?.at(-1)).toBe('To receive · 400.00');
  });
});
