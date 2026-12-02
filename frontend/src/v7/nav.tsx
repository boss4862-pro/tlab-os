import React from 'react';
import { Calculator, CandlestickChart, Coins, Crosshair, Gamepad2, Globe2, Home, Layers, Lock } from 'lucide-react';
import type { Persona } from './prefs';

export type PageKey = 'today' | 'plan' | 'thai' | 'map' | 'lab' | 'chart' | 'market' | 'tools' | 'admin';

export interface NavDef {
  id: PageKey;
  label: string;
  short: string;
  icon: React.ReactNode;
}

const ic = 18;
const DEF: Record<PageKey, (persona: Persona) => NavDef> = {
  today: () => ({ id: 'today', label: 'หน้าแรก', short: 'หน้าแรก', icon: <Home size={ic} /> }),
  plan: (p) => ({ id: 'plan', label: p === 'thai' ? 'แผนถือรอบ' : 'แผนสด', short: p === 'thai' ? 'แผนถือรอบ' : 'แผนสด', icon: <Crosshair size={ic} /> }),
  thai: () => ({ id: 'thai', label: 'ทองแท่งไทย', short: 'ทองไทย', icon: <Coins size={ic} /> }),
  map: () => ({ id: 'map', label: 'สภาพคล่อง & รายใหญ่', short: 'สภาพคล่อง', icon: <Layers size={ic} /> }),
  lab: (p) => ({ id: 'lab', label: p === 'thai' ? 'จำลองข่าว' : 'สนามซ้อม', short: p === 'thai' ? 'จำลอง' : 'ซ้อม', icon: <Gamepad2 size={ic} /> }),
  chart: () => ({ id: 'chart', label: 'กราฟ & โซนราคา', short: 'กราฟ', icon: <CandlestickChart size={ic} /> }),
  market: () => ({ id: 'market', label: 'ข่าว & ตลาด', short: 'ข่าวตลาด', icon: <Globe2 size={ic} /> }),
  tools: () => ({ id: 'tools', label: 'คำนวณ Lot & พอร์ต', short: 'Lot/พอร์ต', icon: <Calculator size={ic} /> }),
  admin: () => ({ id: 'admin', label: 'Boss Admin', short: 'Admin', icon: <Lock size={ic} /> }),
};

const ORDER: Record<Persona, { primary: PageKey[]; more: PageKey[] }> = {
  thai: { primary: ['today', 'thai', 'plan', 'lab'], more: ['market', 'tools', 'map', 'chart'] },
  xau: { primary: ['today', 'plan', 'map', 'chart'], more: ['lab', 'market', 'tools', 'thai'] },
};

export function navFor(persona: Persona, isAdmin: boolean) {
  const o = ORDER[persona];
  const primary = o.primary.map((k) => DEF[k](persona));
  const more = [...o.more, ...(isAdmin ? (['admin'] as PageKey[]) : [])].map((k) => DEF[k](persona));
  return { primary, more };
}
