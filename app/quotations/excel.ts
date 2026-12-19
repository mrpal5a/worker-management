import ExcelJS from 'exceljs';
import type { Quote } from '@/lib/quote-book';
import { calculate } from '@/lib/quotation';
import { displayedTerms } from './quote-data';

const navy = 'FF19364C',
  teal = 'FF08746D',
  white = 'FFFFFFFF',
  pale = 'FFF1F7F7';
const currency = '"₹" #,##0.00';
function lines(text: string, width: number) {
  return text
    .split('\n')
    .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / width)), 0);
}

export function quotationWorkbook(q: Quote) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Quotation', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
    },
    headerFooter: { oddFooter: '&R&P / &N' },
  });
  const widths = q.priced ? [6, 41, 16, 13, 19, 23] : [6, 60, 22, 22];
  const end = widths.length;
  sheet.columns = widths.map((width) => ({ width }));
  function cell(
    row: number,
    start: number,
    stop: number,
    value: ExcelJS.CellValue,
    opts: {
      bg?: string;
      color?: string;
      size?: number;
      bold?: boolean;
      right?: boolean;
      format?: string;
    } = {},
  ) {
    if (stop > start) sheet.mergeCells(row, start, row, stop);
    const c = sheet.getCell(row, start);
    c.value = value;
    c.font = {
      name: 'Calibri',
      size: opts.size ?? 11,
      bold: opts.bold,
      color: { argb: opts.color ?? navy },
    };
    c.alignment = {
      vertical: 'middle',
      horizontal: opts.right ? 'right' : 'left',
      wrapText: true,
      indent: 1,
    };
    if (opts.bg)
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: opts.bg },
      };
    if (opts.format) c.numFmt = opts.format;
  }
  function height(row: number, h: number) {
    sheet.getRow(row).height = Math.min(409, h);
  }
  const title = { bold: true, color: teal };
  const banner = { bg: navy, bold: true, color: white };
  const split = q.priced ? 4 : 2;
  height(1, Math.max(38, lines(q.company, 32) * 26));
  cell(1, 1, split, q.company, { ...banner, size: 18 });
  cell(1, split + 1, end, 'QUOTATION', { ...banner, right: true, size: 14 });
  height(
    2,
    Math.max(52, lines(q.contact, 54) * 16 + 8, lines(q.number, 28) * 17 + 25),
  );
  cell(2, 1, split, q.contact, { bg: pale, size: 10 });
  cell(
    2,
    split + 1,
    end,
    q.number +
      '\n' +
      new Date(q.date + 'T00:00:00').toLocaleDateString('en-GB', {
        dateStyle: 'medium',
      }),
    { ...title, bg: pale, right: true },
  );
  height(3, 27);
  cell(3, 1, end, 'PREPARED FOR', { ...title, size: 10 });
  cell(4, 1, end, q.client, { bold: true, size: 15 });
  height(4, lines(q.client, 60) * 23 + 4);
  cell(5, 1, end, q.subject);
  height(5, lines(q.subject, 86) * 17 + 12);
  const headings = q.priced
    ? ['#', 'Description', 'Unit', 'Qty', 'Rate', 'Amount']
    : ['#', 'Description', 'Unit', 'Rate'];
  headings.forEach((v, i) =>
    cell(6, i + 1, i + 1, v, { ...banner, right: i >= 3 }),
  );
  height(6, 26);
  sheet.pageSetup.printTitlesRow = '6:6';
  const sums = calculate(q.items, q.priced ? q.gst : '0');
  q.items.forEach((item, i) => {
    const r = i + 7;
    const bg = i % 2 ? pale : white;
    height(
      r,
      Math.max(
        lines(item.description, widths[1] - 8),
        lines(item.unit, widths[2] - 5),
      ) *
        17 +
        10,
    );
    cell(r, 1, 1, i + 1, { bg });
    cell(r, 2, 2, item.description, { bg });
    cell(r, 3, 3, item.unit || '—', { bg });
    const rate = q.priced ? 5 : 4;
    cell(r, rate, rate, Number(item.rate), {
      bg,
      right: true,
      format: currency,
    });
    if (q.priced) {
      cell(r, 4, 4, Number(item.qty), { bg, right: true });
      cell(
        r,
        6,
        6,
        {
          formula: 'ROUND(D' + r + '*E' + r + ',2)',
          result: sums.amounts[i].toNumber(),
        },
        { bg, right: true, format: currency, bold: true },
      );
    }
  });
  let r = 7 + q.items.length;
  if (q.priced) {
    const subtotal = r;
    cell(r, 4, 5, 'Subtotal', { right: true });
    cell(
      r,
      6,
      6,
      { formula: 'SUM(F7:F' + (r - 1) + ')', result: sums.subtotal.toNumber() },
      { right: true, format: currency },
    );
    height(r++, 25);
    cell(r, 4, 4, 'GST', { right: true });
    cell(r, 5, 5, Number(q.gst) / 100, {
      right: true,
      format: '0.00%',
      color: teal,
    });
    cell(
      r,
      6,
      6,
      {
        formula: 'ROUND(F' + subtotal + '*E' + r + ',2)',
        result: sums.tax.toNumber(),
      },
      { right: true, format: currency },
    );
    height(r++, 25);
    const totalStyle = { ...banner, bg: teal, right: true };
    cell(r, 4, 5, 'Total', totalStyle);
    cell(
      r,
      6,
      6,
      {
        formula: 'SUM(F' + subtotal + ':F' + (r - 1) + ')',
        result: sums.total.toNumber(),
      },
      { ...totalStyle, format: currency },
    );
    height(r++, 30);
  }
  height(r++, 14);
  if (q.terms) {
    cell(r, 1, split, 'TERMS & NOTES', title);
    cell(r + 1, 1, split, displayedTerms(q), { size: 10 });
  }
  cell(r, split + 1, end, 'For ' + q.company, { bold: true, right: true });
  height(r++, lines('For ' + q.company, 30) * 17 + 8);
  height(r++, Math.max(48, lines(displayedTerms(q), 52) * 16 + 10));
  cell(r, split + 1, end, 'Authorised signatory', { right: true, size: 10 });
  height(r, 22);
  sheet.pageSetup.printArea = 'A1:' + sheet.getCell(r, end).address;
  return workbook;
}

export async function downloadExcel(q: Quote) {
  const bytes = await quotationWorkbook(q).xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download =
    [q.number, q.client]
      .map((s) =>
        s
          .trim()
          .replace(/[\\/:*?"<>|]/g, '-')
          .slice(0, 75),
      )
      .join(' - ') + '.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
