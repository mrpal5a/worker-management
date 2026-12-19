import { expect, it } from 'vitest';
import { dimensionCells } from './dimensions';

const unit = {
  id: 'sample',
  name: 'm²',
  dimensions: ['Length (m)', 'Width (m)'],
  factor: '1',
};
it('keeps area and volume in the same columns', () => {
  expect(dimensionCells(unit, ['1.8', '1']).cells).toEqual([
    '1.8 m',
    '1 m',
    '—',
  ]);
  expect(
    dimensionCells({ ...unit, dimensions: ['W', 'H', 'L'] }, ['2', '1.5', '3'])
      .cells,
  ).toEqual(['3', '2', '1.5']);
});
it('keeps other dimensions and conversions out of width and height', () => {
  expect(
    dimensionCells(
      { ...unit, dimensions: ['Length (mm)', 'Kg per metre'], factor: '0.001' },
      ['1600', '4.5'],
    ),
  ).toEqual({
    cells: ['1600 mm', '—', '—'],
    other: ['Kg per metre 4.5', 'Factor 0.001'],
  });
});
