import { useCallback, useState } from 'react';
import type { PortfolioInput } from './thaiGold';

const KEY = 'tlab_v7_portfolio';
const DEFAULT: PortfolioInput = { baht: 5, costPerBaht: 58000 };

export function usePortfolio(): [PortfolioInput, (p: Partial<PortfolioInput>) => void] {
  const [p, setP] = useState<PortfolioInput>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const j = JSON.parse(raw);
        const baht = Number(j.baht);
        const cost = Number(j.costPerBaht);
        if (Number.isFinite(baht) && Number.isFinite(cost) && baht >= 0 && cost > 0) return { baht, costPerBaht: cost };
      }
    } catch {
      // ignore
    }
    return DEFAULT;
  });
  const update = useCallback((patch: Partial<PortfolioInput>) => {
    setP((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  return [p, update];
}
