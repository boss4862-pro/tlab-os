import React from 'react';
import {
  BarChart3,
  CalendarDays,
  CandlestickChart,
  Coins,
  Crosshair,
  Gamepad2,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Lock,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { Persona } from './prefs';

export type PageKey =
  | 'welcome'
  | 'today'
  | 'plan'
  | 'thai'
  | 'map'
  | 'lab'
  | 'market'
  | 'academy'
  | 'chart'
  | 'tools'
  | 'admin';

export interface NavDef {
  id: PageKey;
  label: string;
  short: string;
  icon: React.ReactNode;
  /** Group keys that highlight this pillar in the main navbar */
  matches?: PageKey[];
}

const ic = 16;
const DEF: Record<PageKey, NavDef> = {
  welcome: { id: 'welcome', label: 'หน้าหลัก', short: 'หน้าหลัก', icon: <Sparkles size={ic} />, matches: ['welcome'] },
  today: { id: 'today', label: 'แผนวันนี้', short: 'แผนวันนี้', icon: <LayoutDashboard size={ic} />, matches: ['today'] },
  plan: {
    id: 'plan',
    label: 'วิเคราะห์ & กราฟ',
    short: 'วิเคราะห์',
    icon: <BarChart3 size={ic} />,
    matches: ['plan', 'chart', 'map', 'market'],
  },
  thai: { id: 'thai', label: 'ทองไทย 96.5%', short: 'ทองไทย', icon: <Coins size={ic} />, matches: ['thai'] },
  tools: {
    id: 'tools',
    label: 'เครื่องมือ & เรียนรู้',
    short: 'เครื่องมือ',
    icon: <Wrench size={ic} />,
    matches: ['tools', 'lab', 'academy'],
  },
  // Sub-page definitions (kept for direct routing & sub-hubs)
  chart: { id: 'chart', label: 'กราฟ & โซนราคา', short: 'กราฟ', icon: <CandlestickChart size={ic} /> },
  map: { id: 'map', label: 'สภาพคล่อง & Order Flow', short: 'สภาพคล่อง', icon: <Layers size={ic} /> },
  market: { id: 'market', label: 'ข่าว & ปฏิทิน', short: 'ข่าว', icon: <CalendarDays size={ic} /> },
  lab: { id: 'lab', label: 'สนามซ้อม & จำลองข่าว', short: 'สนามซ้อม', icon: <Gamepad2 size={ic} /> },
  academy: { id: 'academy', label: 'สถาบัน TLaB', short: 'สถาบัน', icon: <GraduationCap size={ic} /> },
  admin: { id: 'admin', label: 'Admin', short: 'Admin', icon: <Lock size={ic} /> },
};

const PRIMARY: PageKey[] = ['welcome', 'today', 'plan', 'thai', 'tools'];

export function isNavActive(item: NavDef, currentPage: PageKey): boolean {
  if (item.matches) return item.matches.includes(currentPage);
  return item.id === currentPage;
}

export type HubGroup = 'analyze' | 'toolkit' | null;

export function hubGroupFor(page: PageKey): HubGroup {
  if (page === 'plan' || page === 'chart' || page === 'map' || page === 'market') return 'analyze';
  if (page === 'tools' || page === 'lab' || page === 'academy') return 'toolkit';
  return null;
}

export const ANALYZE_SUBTABS: { id: PageKey; label: string; desc: string; icon: React.ReactNode }[] = [
  { id: 'plan', label: 'แผนเทรด 3 กลยุทธ์', desc: 'โซนเข้า · SL · TP · บทวิเคราะห์ 3 ระดับ', icon: <Crosshair size={15} /> },
  { id: 'chart', label: 'กราฟ & โซนราคา', desc: 'กราฟแท่งเทียนสดพร้อมเส้นโซนสำคัญ', icon: <CandlestickChart size={15} /> },
  { id: 'map', label: 'สภาพคล่อง & Order Flow', desc: 'จุดดักสภาพคล่อง · แรงซื้อขายรายใหญ่', icon: <Layers size={15} /> },
  { id: 'market', label: 'ข่าว & ปฏิทินเศรษฐกิจ', desc: 'ข่าวแรงกระทบราคาทอง · คลิปสรุป · เปรียบเทียบ', icon: <CalendarDays size={15} /> },
];

export const TOOLKIT_SUBTABS: { id: PageKey; label: string; desc: string; icon: React.ReactNode }[] = [
  { id: 'tools', label: 'เครื่องมือคำนวณ (9 ตัว)', desc: 'Lot/Risk · ATR · Prop Guard · เช็กลิสต์วินัย', icon: <Wrench size={15} /> },
  { id: 'lab', label: 'สนามซ้อม & จำลองข่าว', desc: 'ฝึกอ่านกับดักตลาด · จำลองผลกระทบข่าวช็อก', icon: <Gamepad2 size={15} /> },
  { id: 'academy', label: 'สถาบัน TLaB Academy', desc: 'บทความเชิงลึก · คอร์สเรียน · คำศัพท์ · FAQ', icon: <GraduationCap size={15} /> },
];

export function navFor(_persona: Persona, isAdmin: boolean) {
  const primary = PRIMARY.map((k) => DEF[k]);
  const more = isAdmin ? [DEF.admin] : [];
  return {
    primary,
    more,
    mobilePrimary: primary,
    mobileMore: more,
  };
}
