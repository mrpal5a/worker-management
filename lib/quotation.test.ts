import { it, expect } from 'vitest';
import { calculate } from './quotation';
it('rounds each item to paise before adding GST', () => {
  const result = calculate(
    ['1.005', '2.005'].map((qty) => ({
      qty,
      description: 'Work',
      unit: 'Mtr',
      rate: '1',
    })),
    '18',
  );
  expect(result.subtotal.toString()).toBe('3.02');
  expect(result.tax.toString()).toBe('0.54');
  expect(result.total.toString()).toBe('3.56');
});
