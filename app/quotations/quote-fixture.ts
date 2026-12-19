// Synthetic quotation lines for workbook and schema tests.
export const sample = Array.from({ length: 12 }, (_, index) => ({
  description: 'Example service ' + (index + 1),
  unit: index % 3 === 2 ? '' : 'Nos',
  rate: String(index === 0 ? 175 : 125 + index * 25),
  qty: '1',
}));
