import type { ReactNode } from 'react';
import { cleanNum, num } from './util';

interface FieldProps {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  placeholder?: string;
  hint?: ReactNode;
  allowNeg?: boolean;
  /** Extra validity rule; the field is also invalid when the text is not a number. */
  valid?: (n: number) => boolean;
}

/** Numeric text input with unit suffix and inline validation (red hairline when invalid). */
export function Field({ label, value, onChange, unit, placeholder, hint, allowNeg, valid }: FieldProps) {
  const n = num(value);
  const bad = value !== '' && (!Number.isFinite(n) || (valid ? !valid(n) : false));
  return (
    <label className="v8-field">
      <span>{label}</span>
      <div className="v8-input-wrap">
        <input
          className={`v8-input${bad ? ' tl-bad' : ''}`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={placeholder}
          aria-invalid={bad || undefined}
          onChange={(e) => onChange(cleanNum(e.target.value, allowNeg))}
        />
        {unit && <em>{unit}</em>}
      </div>
      {hint && <small className="tl-hint">{hint}</small>}
    </label>
  );
}

interface StatProps {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'gold' | 'green' | 'red' | '';
}

export function Stat({ label, value, sub, tone = '' }: StatProps) {
  return (
    <div className={`v8-stat ${tone}`}>
      <span>{label}</span>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; t: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="v8-seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" role="tab" aria-selected={o.v === value} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>
          {o.t}
        </button>
      ))}
    </div>
  );
}
