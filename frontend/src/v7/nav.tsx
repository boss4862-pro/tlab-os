import React from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CalendarDays,
  CandlestickChart,
  Coins,
  Crown,
  Gamepad2,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LineChart,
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
  | 'journal'
  | 'autotrade'
  | 'indicators'
  | 'ai_insights'
  | 'alerts'
  | 'membership'
  | 'admin';

export interface NavDef {
  id: PageKey;
  label: string;
  short: string;
  desc?: string;
  icon: React.ReactNode;
  matches?: PageKey[];
}

export interface ServiceMenuItem {
  id: PageKey;
  title: string;
  desc: string;
  icon: React.ReactNode;
}

const ic = 16;

export const SERVICE_MENU_ITEMS: ServiceMenuItem[] = [
  {
    id: 'journal',
    title: 'Trading Journal',
    desc: 'ฟรี 1 บัญชี: ดึงเทรดจริงจาก MT5 อัตโนมัติ & วัดวินัย',
    icon: <BookOpen size={17} />,
  },
  {
    id: 'autotrade',
    title: 'ระบบเทรดอัตโนมัติ',
    desc: 'บอททองคำ XAUUSD สำหรับ MT5 & ผลลัพธ์จริง',
    icon: <Bot size={17} />,
  },
  {
    id: 'indicators',
    title: 'อินดิเคเตอร์',
    desc: 'เครื่องมือวิเคราะห์บน TradingView (Pine v6)',
    icon: <LineChart size={17} />,
  },
  {
    id: 'ai_insights',
    title: 'AI Insights',
    desc: 'ข่าวตลาดรายวัน ทองหลังข่าว 15 นาที และผู้ช่วยวิเคราะห์',
    icon: <Sparkles size={17} />,
  },
  {
    id: 'today',
    title: 'Data-Driven Trade',
    desc: 'ระดับราคาทองคำจากข้อมูลสถาบัน & กราฟ 7 ชั้น',
    icon: <LayoutDashboard size={17} />,
  },
];

const DEF: Record<PageKey, NavDef> = {
  welcome: { id: 'welcome', label: 'หน้าหลัก', short: 'หน้าหลัก', icon: <Sparkles size={ic} />, matches: ['welcome'] },
  today: {
    id: 'today',
    label: 'บริการ',
    short: 'บริการ',
    icon: <LayoutDashboard size={ic} />,
    matches: ['today', 'journal', 'autotrade', 'indicators', 'ai_insights', 'plan', 'chart', 'map', 'market'],
  },
  thai: { id: 'thai', label: 'ทองไทย 96.5%', short: 'ทองไทย', icon: <Coins size={ic} />, matches: ['thai'] },
  tools: {
    id: 'tools',
    label: 'เครื่องมือ',
    short: 'เครื่องมือ',
    icon: <Wrench size={ic} />,
    matches: ['tools', 'lab'],
  },
  alerts: { id: 'alerts', label: 'แจ้งเตือน', short: 'แจ้งเตือน', icon: <Bell size={ic} />, matches: ['alerts'] },
  membership: { id: 'membership', label: 'แพ็กเกจสมาชิก', short: 'สมาชิก', icon: <Crown size={ic} />, matches: ['membership'] },
  academy: { id: 'academy', label: 'คอร์ส & คู่มือ', short: 'คอร์ส', icon: <GraduationCap size={ic} />, matches: ['academy'] },
  // Direct routes & sub-hubs
  plan: { id: 'plan', label: 'วิเคราะห์ & กราฟ', short: 'วิเคราะห์', icon: <BarChart3 size={ic} /> },
  chart: { id: 'chart', label: 'กราฟ & โซนราคา', short: 'กราฟ', icon: <CandlestickChart size={ic} /> },
  map: { id: 'map', label: 'สภาพคล่อง & Order Flow', short: 'สภาพคล่อง', icon: <Layers size={ic} /> },
  market: { id: 'market', label: 'ข่าว & ปฏิทิน', short: 'ข่าว', icon: <CalendarDays size={ic} /> },
  lab: { id: 'lab', label: 'สนามซ้อม & จำลองข่าว', short: 'ซ้อม', icon: <Gamepad2 size={ic} /> },
  journal: { id: 'journal', label: 'Trading Journal', short: 'Journal', icon: <BookOpen size={ic} /> },
  autotrade: { id: 'autotrade', label: 'ระบบเทรดอัตโนมัติ', short: 'บอท EA', icon: <Bot size={ic} /> },
  indicators: { id: 'indicators', label: 'อินดิเคเตอร์', short: 'อินดิเคเตอร์', icon: <LineChart size={ic} /> },
  ai_insights: { id: 'ai_insights', label: 'AI Insights', short: 'AI Insights', icon: <Sparkles size={ic} /> },
  admin: { id: 'admin', label: 'หลังบ้านบอส', short: 'Admin', icon: <Lock size={ic} /> },
};

export interface NavLayout {
  primary: NavDef[];
  more: NavDef[];
  mobilePrimary: NavDef[];
  mobileMore: NavDef[];
}

export function isNavActive(def: NavDef, page: PageKey): boolean {
  if (def.id === page) return true;
  return Boolean(def.matches && def.matches.includes(page));
}

export type HubGroup = 'analyze' | 'toolkit' | null;

export const ANALYZE_SUBTABS: NavDef[] = [
  { ...DEF.plan, desc: 'แผนเทรด 3 กลยุทธ์ (เก็บสั้น · เบรกเอาต์ · สไนเปอร์)' },
  { ...DEF.chart, desc: 'กราฟแท่งเทียนสดพร้อมโซนราคาและอินดิเคเตอร์' },
  { ...DEF.map, desc: 'แผนที่สภาพคล่อง Order Flow และสถานะกองทุน' },
  { ...DEF.market, desc: 'ข่าวตลาด ปฏิทินเศรษฐกิจ และคลิปสรุปรายวัน' },
];
export const TOOLKIT_SUBTABS: NavDef[] = [
  { ...DEF.tools, desc: 'เครื่องมือคำนวณ Lot ความเสี่ยง ATR และ Prop Guard' },
  { ...DEF.lab, desc: 'สนามซ้อมอ่านกับดักกราฟและจำลองข่าวช็อกตลาด' },
  { ...DEF.academy, desc: 'สถาบันความรู้ บทความ คู่มือ และศัพท์เทรดทอง' },
];

export function hubGroupFor(page: PageKey): HubGroup {
  if (page === 'plan' || page === 'chart' || page === 'map' || page === 'market') return 'analyze';
  if (page === 'tools' || page === 'lab') return 'toolkit';
  return null;
}

export function navFor(_persona: Persona, isAdmin: boolean): NavLayout {
  const primary: NavDef[] = [
    DEF.today,
    DEF.thai,
    DEF.tools,
    DEF.alerts,
    DEF.membership,
    DEF.academy,
  ];
  const more: NavDef[] = isAdmin ? [DEF.admin] : [];

  const mobilePrimary: NavDef[] = [DEF.welcome, DEF.today, DEF.thai, DEF.alerts];
  const mobileMore: NavDef[] = [
    DEF.journal,
    DEF.autotrade,
    DEF.indicators,
    DEF.ai_insights,
    DEF.membership,
    DEF.tools,
    DEF.academy,
    DEF.plan,
    ...(isAdmin ? [DEF.admin] : []),
  ];

  return { primary, more, mobilePrimary, mobileMore };
}
