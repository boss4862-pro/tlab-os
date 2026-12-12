// Trade journal storage: signed-in members keep it in Supabase (private by RLS); visitors keep it on this device.
import { currentSession, supabase } from './supabase';

const LS_JOURNAL = 'tlab_real_journal_v2';
/** Sample rows that older versions wrote into the journal. They were never real trades. */
const SAMPLE_TICKETS = ['TL-1001', 'TL-1002', 'TL-1003', 'TL-1004', 'TL-1005'];

function readDevice(): any[] {
  try {
    const list = JSON.parse(localStorage.getItem(LS_JOURNAL) || '[]');
    return Array.isArray(list) ? list.filter((t) => !SAMPLE_TICKETS.includes(t?.ticket)) : [];
  } catch {
    return [];
  }
}

function writeDevice(list: any[]) {
  try {
    localStorage.setItem(LS_JOURNAL, JSON.stringify(list));
  } catch {
    throw new Error('บันทึกลงเครื่องนี้ไม่สำเร็จ (พื้นที่เต็มหรือถูกปิดกั้น)');
  }
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function toRow(t: any) {
  return {
    ticket: String(t.ticket || ''),
    symbol: String(t.symbol || 'XAUUSD').toUpperCase().slice(0, 20),
    side: String(t.side).toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
    lots: num(t.lots) || 0.01,
    entry_price: num(t.entry_price),
    exit_price: num(t.exit_price),
    pnl: num(t.pnl),
    r_multiple: num(t.r_multiple),
    risk_usd: num(t.risk_usd),
    session: String(t.session || 'NY'),
    setup_tag: String(t.setup_tag || 'General'),
    followed_plan: Boolean(t.followed_plan),
    notes: String(t.notes || '').slice(0, 2000),
    closed_at: t.closed_at || new Date().toISOString(),
  };
}

const fromRow = (r: any) => ({
  ...r,
  lots: num(r.lots),
  entry_price: num(r.entry_price),
  exit_price: num(r.exit_price),
  pnl: num(r.pnl),
  r_multiple: num(r.r_multiple),
  risk_usd: num(r.risk_usd),
  commission: num(r.commission),
  swap: num(r.swap),
  pips: num(r.pips),
  duration_sec: num(r.duration_sec),
  followed_plan: r.followed_plan ? 1 : 0,
});

export async function loadTrades(): Promise<any[]> {
  if (!(await currentSession())) return readDevice();
  const { data, error } = await supabase!.from('journal_trades').select('*').order('closed_at', { ascending: true }).limit(2000);
  if (error) throw new Error(`โหลดบันทึกเทรดไม่สำเร็จ: ${error.message}`);
  return (data ?? []).map(fromRow);
}

export async function addTrades(items: any[]): Promise<void> {
  if (!items.length) return;
  if (!(await currentSession())) {
    writeDevice([...readDevice(), ...items]);
    return;
  }
  const { error } = await supabase!.from('journal_trades').insert(items.map(toRow));
  if (error) throw new Error(`บันทึกเทรดไม่สำเร็จ: ${error.message}`);
}

export async function deleteTrade(id: number): Promise<void> {
  if (!(await currentSession())) {
    writeDevice(readDevice().filter((t) => t.id !== id));
    return;
  }
  const { error } = await supabase!.from('journal_trades').delete().eq('id', id);
  if (error) throw new Error(`ลบรายการไม่สำเร็จ: ${error.message}`);
}

export async function clearTrades(): Promise<void> {
  const session = await currentSession();
  if (!session) {
    writeDevice([]);
    return;
  }
  const { error } = await supabase!.from('journal_trades').delete().eq('user_id', session.user.id);
  if (error) throw new Error(`ล้างประวัติไม่สำเร็จ: ${error.message}`);
}
