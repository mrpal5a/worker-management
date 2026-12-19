import { expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { quotationWorkbook } from './excel';
import { defaults } from './quote-data';
import { sample } from './quote-fixture';

const quote = {
  ...defaults,
  company: 'Example Works',
  contact: 'Test office\ncontact@example.com',
  number: 'Q-001',
  date: '2026-11-21',
  client: 'Example Client',
  subject: 'Quotation for work',
  items: sample,
  priced: false,
  gst: '0',
};
async function reopen(data: typeof quote) {
  const file = await quotationWorkbook(data).xlsx.writeBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file);
  return workbook.worksheets[0];
}
it('exports the full rates-only preview as an A4 sheet', async () => {
  const sheet = await reopen(quote);
  expect(sheet.getCell('A1').value).toBe(quote.company);
  expect(sheet.getCell('A2').value).toBe(quote.contact);
  expect(sheet.getCell('C2').value).toBe('Q-001\n21 Nov 2026');
  expect(sheet.getCell('A4').value).toBe(quote.client);
  expect(sheet.getCell('A5').value).toBe(quote.subject);
  sample.forEach((item, i) => {
    expect(sheet.getCell('B' + (7 + i)).value).toBe(item.description);
    expect(sheet.getCell('C' + (7 + i)).value).toBe(item.unit || '—');
    expect(sheet.getCell('D' + (7 + i)).value).toBe(Number(item.rate));
  });
  expect(sheet.getCell('A21').value).toBe(defaults.terms);
  expect(sheet.getCell('C22').value).toBe('Authorised signatory');
  expect(sheet.pageSetup.printArea).toBe('A1:D22');
});
it('retains editable inputs, formulas and cached amounts in quantity mode', async () => {
  const sheet = await reopen({
    ...quote,
    priced: true,
    gst: '18',
    items: [{ ...sample[0], description: '=1+1', qty: '1.5' }, sample[1]],
  });
  expect(sheet.getCell('B7').value).toBe('=1+1');
  expect(sheet.getCell('D7').value).toBe(1.5);
  expect(sheet.getCell('F7').value).toEqual({
    formula: 'ROUND(D7*E7,2)',
    result: 262.5,
  });
  expect(sheet.getCell('F9').value).toEqual({
    formula: 'SUM(F7:F8)',
    result: 412.5,
  });
  expect(sheet.getCell('E10').value).toBe(0.18);
  expect(sheet.getCell('F10').value).toEqual({
    formula: 'ROUND(F9*E10,2)',
    result: 74.25,
  });
  expect(sheet.getCell('F11').value).toEqual({
    formula: 'SUM(F9:F10)',
    result: 486.75,
  });
  expect(sheet.getCell('A14').value).toBe(defaults.terms.split('\n')[0]);
  expect(sheet.pageSetup.printArea).toBe('A1:F15');
});
