import Decimal from 'decimal.js';
export type Item = {
  description: string;
  unit: string;
  qty: string;
  rate: string;
};
export function calculate(items: Item[], gst: string) {
  const amounts = items.map((i) =>
    new Decimal(i.rate || 0).times(i.qty || 0).toDecimalPlaces(2),
  );
  const subtotal = amounts.reduce((a, b) => a.plus(b), new Decimal(0));
  const tax = subtotal
    .times(gst || 0)
    .div(100)
    .toDecimalPlaces(2);
  return { amounts, subtotal, tax, total: subtotal.plus(tax) };
}
