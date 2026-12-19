import type { Unit } from '@/lib/estimate';

// Use the label, not its position: a section's second input can be kg/m.
export function dimensionCells(unit: Unit, values: string[]) {
  const cells = ['—', '—', '—'];
  const other: string[] = [];
  unit.dimensions.forEach((label, i) => {
    const match = label
      .trim()
      .match(
        /^(l(?:ength)?|w(?:idth)?|h(?:eight)?)\s*(?:\(([^)]+)\)|\[([^\]]+)\]|(mm|cm|m|ft|in))?$/i,
      );
    const index = match ? 'lwh'.indexOf(match[1][0].toLowerCase()) : -1;
    const value = values[i] || '—';
    if (match && cells[index] === '—') {
      const suffix = match[2] || match[3] || match[4];
      cells[index] = suffix && values[i] ? value + ' ' + suffix : value;
    } else other.push(label + ' ' + value);
  });
  if (Number(unit.factor) !== 1) other.push('Factor ' + unit.factor);
  return { cells, other };
}
