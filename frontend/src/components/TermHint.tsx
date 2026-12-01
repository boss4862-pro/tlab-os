import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { GLOSSARY_TH } from '../memberSafe';

interface Props {
  term: keyof typeof GLOSSARY_TH;
  label?: string;
  size?: number;
}

export const TermHint: React.FC<Props> = ({ term, label, size = 13 }) => {
  const [open, setOpen] = useState(false);
  const entry = GLOSSARY_TH[term];
  if (!entry) return label ? <span>{label}</span> : null;

  return (
    <span
      className="term-hint-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {label && <span>{label}</span>}
      <button
        type="button"
        className="term-hint-btn"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`คำอธิบาย ${entry.title}`}
      >
        <HelpCircle size={size} />
      </button>
      {open && (
        <span className="term-hint-pop" role="tooltip">
          <strong>{entry.title}</strong>
          <span>{entry.meaning}</span>
        </span>
      )}
    </span>
  );
};
