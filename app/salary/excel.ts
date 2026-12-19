import ExcelJS from 'exceljs';
import { headings, salaryCells, totals, type Source } from '@/lib/salary';
export function salaryWorkbook(
  rows: Source[],
  business: string,
  period: string,
) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Salary', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '1:2',
    },
  });
  sheet.columns = [
    6, 25, 10, 12, 15, 9, 12, 13, 12, 15, 15, 15, 16, 17, 32,
  ].map((width) => ({ width }));
  sheet.mergeCells('A1:O1');
  sheet.getCell('A1').value =
    business + '   ·   Salary register   ·   ' + period;
  sheet.addRow(headings);
  rows.forEach((s, i) => sheet.addRow(salaryCells(s, i)));
  sheet.addRow(totals(rows));
  sheet.eachRow((row, n) => {
    const last = n === rows.length + 3;
    row.height = n === 2 ? 56 : n === 1 ? 34 : 24;
    row.eachCell({ includeEmpty: true }, (c, k) => {
      const header = n <= 2;
      c.font = {
        name: 'Calibri',
        size: n === 1 ? 15 : 11,
        bold: header || last || k === 13,
        color: { argb: 'FF162F36' },
      };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb:
            n === 1
              ? 'FFABD878'
              : n === 2
                ? 'FFFFCF56'
                : last
                  ? 'FFD4ECE6'
                  : k === 13
                    ? 'FFE5F6F0'
                    : n % 2
                      ? 'FFFFFFFF'
                      : 'FFF4F7FA',
        },
      };
      c.alignment = {
        horizontal: header ? 'center' : k === 2 || k === 15 ? 'left' : 'right',
        vertical: 'middle',
        wrapText: true,
      };
      c.border = { bottom: { style: 'thin', color: { argb: 'FFB9C7CB' } } };
      if (n > 2 && typeof c.value === 'number' && k > 1)
        c.numFmt =
          k === 7 ? '#,##0.00###' : k === 3 || k === 6 ? '0.##' : '#,##0.00';
      if (!header && typeof c.value === 'string')
        row.height = Math.max(
          row.height,
          Math.min(
            405,
            17 *
              c.value
                .split('\n')
                .reduce(
                  (a, line) =>
                    a +
                    Math.max(
                      1,
                      Math.ceil(
                        line.length / ((sheet.getColumn(k).width ?? 12) * 0.8),
                      ),
                    ),
                  0,
                ),
          ),
        );
    });
  });
  return wb;
}
export async function exportSalary(
  rows: Source[],
  business: string,
  period: string,
) {
  const bytes = await salaryWorkbook(rows, business, period).xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Salary - ' + period + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
