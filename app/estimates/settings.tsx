import { useState } from 'react';
import { addSetting } from './actions';
import {
  areaSchema,
  unitSchema,
  numeric,
  type Area,
  type Unit,
} from '@/lib/estimate';

export function Settings({
  user,
  company,
  areas,
  units,
  onArea,
  onUnit,
}: {
  user: string;
  company: string;
  areas: Area[];
  units: Unit[];
  onArea: (a: Area) => void;
  onUnit: (u: Unit) => void;
}) {
  const [area, setArea] = useState('');
  const [name, setName] = useState('');
  const [dims, setDims] = useState(['Length', 'Width']);
  const [factor, setFactor] = useState('1');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(kind: 'area' | 'unit') {
    setBusy(true);
    try {
      const result = await addSetting(
        user,
        kind,
        kind === 'area'
          ? { name: area, company_id: company }
          : { name, dimensions: dims, factor },
      );
      if (result.error) {
        setMessage(result.error);
        return;
      }
      if (kind === 'area') {
        onArea(areaSchema.parse(result.data));
        setArea('');
      } else {
        onUnit(unitSchema.parse(result.data));
        setName('');
        setFactor('1');
      }
      setMessage('Saved to Supabase');
    } catch {
      setMessage('Could not save. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section>
        <h2>Departments & areas</h2>
        <p>Only available for the selected company.</p>
        <div className="row">
          {areas.map((a) => (
            <span className="chip" key={a.id}>
              {a.name}
            </span>
          ))}
        </div>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            submit('area');
          }}
        >
          <label>
            New area
            <input
              required
              maxLength={120}
              placeholder="Boiler room, Plant 01…"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
          </label>
          <button disabled={busy}>+ Create area</button>
        </form>
      </section>
      <section>
        <h2>Measurement units</h2>
        <p>
          Available across companies. Quantity = count × all dimensions ×
          conversion factor.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit('unit');
          }}
        >
          <div className="row">
            <label>
              Unit name
              <input
                required
                maxLength={80}
                value={name}
                placeholder="e.g. Steel section (kg)"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Dimensions
              <select
                value={dims.length}
                onChange={(e) =>
                  setDims(
                    Array.from(
                      { length: Number(e.target.value) },
                      (_, i) =>
                        dims[i] ?? ['Length', 'Width', 'Height'][i] ?? '',
                    ),
                  )
                }
              >
                {Array.from({ length: 9 }, (_, i) => (
                  <option key={i} value={i}>
                    {i || 'None · count only'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Conversion factor
              <input
                required
                inputMode="decimal"
                value={factor}
                onChange={(e) => {
                  if (numeric.test(e.target.value)) setFactor(e.target.value);
                }}
              />
            </label>
          </div>
          <div className="row">
            {dims.map((d, i) => (
              <label key={i}>
                Dimension {i + 1}
                <input
                  required
                  maxLength={80}
                  value={d}
                  onChange={(e) =>
                    setDims(dims.map((v, j) => (j === i ? e.target.value : v)))
                  }
                />
              </label>
            ))}
          </div>
          <p>
            Use 1 for direct multiplication or 0.001 to convert millimetres to
            metres.
          </p>
          <button className="primary" disabled={busy}>
            + Create unit
          </button>
        </form>
        {units.map((u) => (
          <div className="row rule" key={u.id}>
            <b>{u.name}</b>
            <span>
              {[
                'Count',
                ...u.dimensions,
                ...(Number(u.factor) === 1 ? [] : [u.factor]),
              ].join(' × ')}
            </span>
          </div>
        ))}
      </section>
      <p role="status" className="notice">
        {message}
      </p>
    </>
  );
}
