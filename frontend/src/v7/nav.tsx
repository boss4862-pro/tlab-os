import React from 'react';
import { CalendarDays, CandlestickChart, Coins, Crosshair, Gamepad2, LayoutDashboard, Layers, Lock, Wrench } from 'lucide-react';
import type { Persona } from './prefs';

export type PageKey = 'today' | 'plan' | 'thai' | 'map' | 'lab' | 'chart' | 'market' | 'tools' | 'admin';

export interface NavDef {
  id: PageKey;
  label: string;
  short: string;
  icon: React.ReactNode;
}

const ic = 17;
const DEF: Record<PageKey, NavDef> = {
  today: { id: 'today', label: 'ภาพรวม', short: 'ภาพรวม', icon: <LayoutDashboard size={ic} /> },
  plan: { id: 'plan', label: 'แผนเทรด', short: 'แผนเทรด', icon: <Crosshair size={ic} /> },
  market: { id: 'market', label: 'ปฏิทินข่าว', short: 'ปฏิทิน', icon: <CalendarDays size={ic} /> },
  tools: { id: 'tools', label: 'เครื่องมือ', short: 'เครื่องมือ', icon: <Wrench size={ic} /> },
  thai: { id: 'thai', label: 'ทองแท่งไทย', short: 'ทองไทย', icon: <Coins size={ic} /> },
  chart: { id: 'chart', label: 'กราฟ', short: 'กราฟ', icon: <CandlestickChart size={ic} /> },
  map: { id: 'map', label: 'สภาพคล่อง & รายใหญ่', short: 'สภาพคล่อง', icon: <Layers size={ic} /> },
  lab: { id: 'lab', label: 'สนามซ้อม & จำลองข่าว', short: 'สนามซ้อม', icon: <Gamepad2 size={ic} /> },
  admin: { id: 'admin', label: 'Admin', short: 'Admin', icon: <Lock size={ic} /> },
};

const PRIMARY: PageKey[] = ['today', 'plan', 'market', 'tools', 'thai', 'chart'];
const MORE: PageKey[] = ['map', 'lab'];
const MOBILE_PRIMARY = 4;

/** Same menu for both personas. Mobile shows the first four tabs; the rest sit in the menu sheet. */
export function navFor(_persona: Persona, isAdmin: boolean) {
  const primary = PRIMARY.map((k) => DEF[k]);
  const more = [...MORE, ...(isAdmin ? (['admin'] as PageKey[]) : [])].map((k) => DEF[k]);
  return {
    primary,
    more,
    mobilePrimary: primary.slice(0, MOBILE_PRIMARY),
    mobileMore: [...primary.slice(MOBILE_PRIMARY), ...more],
  };
}
