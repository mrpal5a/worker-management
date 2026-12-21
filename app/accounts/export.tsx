'use client';
import { useState } from 'react';
import type { report } from './model';
export default function Export({
  title,
  data,
  filename,
}: {
  title: string[];
  data: ReturnType<typeof report>;
  filename: string;
}) {
  const [message, set] = useState('');
  async function generate(share: boolean) {
    set('Preparing PDF…');
    try {
      const [{ jsPDF }, { autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const pdf = new jsPDF({ orientation: 'landscape' });
      const name = filename.replace(/[^\p{L}\p{N}-]/gu, '_') + '.pdf';
      if (/[^\x20-\xff]/.test(JSON.stringify([title, data]))) {
        set('Use Print → Save as PDF for characters outside the PDF font.');
        return;
      }
      pdf.setFontSize(12);
      const lines = pdf.splitTextToSize(title.join('\n'), 265);
      pdf.text(lines, 14, 16);
      autoTable(pdf, {
        head: [data.headers],
        body: data.rows,
        startY: 20 + lines.length * 5,
        headStyles: { fillColor: [29, 62, 110] },
        styles: { fontSize: 9, cellPadding: 3 },
        didParseCell({ section, column, row, cell }) {
          if (section === 'body' && column.index === data.headers.length - 1) {
            const flow = data.directions[row.index];
            cell.styles.textColor =
              flow === 'incoming'
                ? [8, 118, 80]
                : flow === 'outgoing'
                  ? [186, 37, 60]
                  : [75, 85, 99];
          }
        },
        rowPageBreak: 'avoid',
        margin: { bottom: 21 },
      });
      const count = pdf.getNumberOfPages();
      for (let i = 1; i <= count; i++) {
        pdf.setPage(i);
        pdf.setFontSize(10);
        pdf.text(data.totals, 14, 201);
        pdf.text(i + ' / ' + count, 280, 201, { align: 'right' });
      }
      const file = new File([pdf.output('blob')], name, {
        type: 'application/pdf',
      });
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        set('');
      } else {
        pdf.save(name);
        set(share ? 'PDF downloaded. Attach it in WhatsApp.' : '');
      }
    } catch (e) {
      set(
        e instanceof Error && e.name === 'AbortError'
          ? ''
          : 'Could not export. Try Download PDF or Print.',
      );
    }
  }
  return (
    <>
      <button onClick={() => window.print()}>Print</button>
      <button onClick={() => generate(false)}>Download PDF</button>
      <button onClick={() => generate(true)}>Share</button>
      <span role="status">{message}</span>
    </>
  );
}
