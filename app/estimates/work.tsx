import {
  measurement,
  numeric,
  type summary,
  type Unit,
  type Area,
} from '@/lib/estimate';
import type Decimal from 'decimal.js';
export const money = (value: Decimal) =>
  value
    .toNumber()
    .toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
type Item = ReturnType<typeof summary>['groups'][number]['items'][number];
function field(label: string, value: string, set: (v: string) => void) {
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        placeholder="0"
        value={value}
        onChange={(e) => {
          if (numeric.test(e.target.value)) set(e.target.value);
        }}
      />
    </label>
  );
}
export function WorkCard({
  item,
  areas,
  units,
  month,
  change,
  remove,
}: {
  item: Item;
  areas: Area[];
  units: Unit[];
  month: string;
  change: (work: Item['work']) => void;
  remove: () => void;
}) {
  const { work: w, unit, quantities, quantity, amount } = item;
  function setRow(i: number, patch: Partial<(typeof w.rows)[number]>) {
    change({
      ...w,
      rows: w.rows.map((r, j) => (i === j ? { ...r, ...patch } : r)),
    });
  }
  return (
    <section>
      <div className="row">
        <label className="description">
          Work description
          <input
            maxLength={2000}
            placeholder="e.g. MS angle support"
            value={w.description}
            onChange={(e) => change({ ...w, description: e.target.value })}
          />
        </label>
        <label>
          Area
          <select
            value={w.area}
            onChange={(e) => change({ ...w, area: e.target.value })}
          >
            {areas.map((a) => (
              <option value={a.id} key={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Unit
          <select
            value={w.unit}
            onChange={(e) => {
              const u = units.find((u) => u.id === e.target.value)!;
              if (
                w.rows.some((r) => r.values.some(Boolean)) &&
                !confirm(
                  'Changing units clears the dimension values. Keep counts and dates and continue?',
                )
              )
                return;
              change({
                ...w,
                unit: u.id,
                rows: w.rows.map((r) => ({
                  ...measurement(u, r.day),
                  count: r.count,
                })),
              });
            }}
          >
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        {field('Rate (₹)', w.rate, (rate) => change({ ...w, rate }))}
      </div>
      {w.rows.map((row, i) => (
        <div key={i} className="row measure">
          <b>{i + 1}</b>
          <label>
            Work date
            <input
              type="date"
              min={month + '-01'}
              max={new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
                .toISOString()
                .slice(0, 10)}
              value={row.day}
              onChange={(e) => {
                if (!e.target.value || e.target.value.startsWith(month + '-'))
                  setRow(i, { day: e.target.value });
              }}
            />
          </label>
          {field('Count', row.count, (count) => setRow(i, { count }))}
          {unit.dimensions.map((d, j) => (
            <div className="dim" key={j}>
              {field(d, row.values[j], (v) =>
                setRow(i, {
                  values: row.values.map((x, k) => (k === j ? v : x)),
                }),
              )}
            </div>
          ))}
          {Number(unit.factor) !== 1 && <small>× {unit.factor}</small>}
          <strong>= {quantities[i].toFixed()}</strong>
          {w.rows.length > 1 && (
            <button
              aria-label={'Remove measurement ' + (i + 1)}
              onClick={() =>
                change({ ...w, rows: w.rows.filter((_, j) => j !== i) })
              }
            >
              ×
            </button>
          )}
        </div>
      ))}
      <div className="row">
        <button
          onClick={() =>
            change({
              ...w,
              rows: [
                ...w.rows,
                measurement(unit, w.rows[w.rows.length - 1].day),
              ],
            })
          }
        >
          + Measurement
        </button>
        <b>
          {quantity.toFixed()} {unit.name} × ₹{w.rate || 0} = {money(amount)}
        </b>
        <button
          onClick={() => {
            if (confirm('Remove this work and its measurements?')) remove();
          }}
        >
          Remove work
        </button>
      </div>
    </section>
  );
}
