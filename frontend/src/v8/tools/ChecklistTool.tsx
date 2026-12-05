import { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { useAuth } from '../../auth';
import { supabase } from '../../lib/supabase';
import { JournalPage } from '../../components/JournalPage';
import { Seg } from './ui';
import { ictDateKey } from './util';

const GATES = [
  { id: 'trend', title: 'เทรนด์และโครงสร้าง H1', desc: 'ทิศทางไม้นี้ไปทางเดียวกับโครงสร้าง H1 ไม่สวนเทรนด์หลัก' },
  { id: 'zone', title: 'โซนสำคัญ', desc: 'จุดเข้าอยู่ที่แนวรับแนวต้านหรือโซนที่วางแผนไว้ ไม่ไล่ราคากลางทาง' },
  { id: 'news', title: 'ไม่มีข่าวแรงใกล้ ๆ', desc: 'เช็กปฏิทินแล้ว ไม่อยู่ในช่วง ±15 นาทีของข่าวสำคัญสหรัฐฯ' },
  { id: 'rr', title: 'R:R ≥ 1.5', desc: 'ระยะกำไรคุ้มความเสี่ยงอย่างน้อย 1.5 เท่า หรือมีแผนแบ่งปิด + บังหน้าทุน' },
  { id: 'risk', title: 'ความเสี่ยงไม่เกินแผน', desc: 'ขนาด lot คุมขาดทุนไม่เกินเปอร์เซ็นต์ที่ตั้งไว้ต่อไม้' },
  { id: 'mind', title: 'อารมณ์นิ่ง', desc: 'ไม่ได้เทรดเพื่อเอาคืน ไม่ FOMO ไม่เหนื่อยล้า' },
] as const;

type Items = Record<string, boolean>;
type SaveState = 'idle' | 'loading' | 'saving' | 'saved' | 'local' | 'error';
const LS_KEY = 'tlab_v8_checklist';

function fromRow(items: unknown): Items {
  const out: Items = {};
  if (Array.isArray(items)) {
    for (const it of items) {
      if (typeof it === 'string') out[it] = true;
      else if (it && typeof it === 'object' && typeof (it as any).id === 'string') out[(it as any).id] = Boolean((it as any).ok);
    }
  }
  return out;
}
const toRow = (items: Items) => GATES.map((g) => ({ id: g.id, ok: Boolean(items[g.id]) }));

function readLocal(date: string): Items {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    return raw && raw.date === date ? fromRow(raw.items) : {};
  } catch {
    return {};
  }
}

interface Props {
  livePrice?: number;
  onFirewallUpdated?: () => void;
  sub: 'check' | 'journal';
  onSub: (s: 'check' | 'journal') => void;
}

export function ChecklistTool({ livePrice, onFirewallUpdated, sub, onSub }: Props) {
  return (
    <div className="tl-stack">
      <div className="v8-row">
        <Seg<'check' | 'journal'> value={sub} onChange={onSub} label="มุมมอง" options={[{ v: 'check', t: 'เช็กลิสต์ 6 ด่าน' }, { v: 'journal', t: 'บันทึกเทรด & Firewall' }]} />
      </div>
      {sub === 'check' ? <Checklist /> : <JournalPage livePrice={livePrice} onFirewallUpdated={onFirewallUpdated} />}
    </div>
  );
}

function Checklist() {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const member = Boolean(uid && supabase);
  const [date] = useState(() => ictDateKey());
  const [items, setItems] = useState<Items>({});
  const [save, setSave] = useState<SaveState>('idle');
  const loaded = useRef(false);
  const dirty = useRef(false);

  // Load: members from Supabase (one row per user per Thai date), visitors from this browser.
  useEffect(() => {
    let cancelled = false;
    loaded.current = false;
    dirty.current = false;
    if (!member || !supabase || !uid) {
      setItems(readLocal(date));
      setSave('local');
      loaded.current = true;
      return;
    }
    setSave('loading');
    supabase
      .from('checklists')
      .select('items')
      .eq('user_id', uid)
      .eq('trade_date', date)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setItems(readLocal(date));
          setSave('error');
        } else {
          setItems(fromRow(data?.items));
          setSave('saved');
        }
        loaded.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [member, uid, date]);

  // Save 400 ms after the last change.
  useEffect(() => {
    if (!loaded.current || !dirty.current) return;
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ date, items: toRow(items) }));
    } catch {
      /* ignore */
    }
    if (!member || !supabase || !uid) {
      setSave('local');
      return;
    }
    setSave('saving');
    const client = supabase;
    const id = window.setTimeout(() => {
      client
        .from('checklists')
        .upsert({ user_id: uid, trade_date: date, items: toRow(items), updated_at: new Date().toISOString() }, { onConflict: 'user_id,trade_date' })
        .then(({ error }) => setSave(error ? 'error' : 'saved'));
    }, 400);
    return () => window.clearTimeout(id);
  }, [items, member, uid, date]);

  const toggle = (id: string) => {
    dirty.current = true;
    setItems((p) => ({ ...p, [id]: !p[id] }));
  };
  const reset = () => {
    dirty.current = true;
    setItems({});
  };
  const passed = GATES.filter((g) => items[g.id]).length;
  const go = passed === GATES.length;

  const saveLabel: Record<SaveState, string> = {
    idle: '',
    loading: 'กำลังโหลด…',
    saving: 'กำลังบันทึก…',
    saved: 'บันทึกในบัญชีแล้ว',
    local: 'บันทึกในเครื่องนี้ (เข้าสู่ระบบเพื่อซิงก์)',
    error: 'บันทึกออนไลน์ไม่สำเร็จ · เก็บในเครื่องไว้ก่อน',
  };

  return (
    <section className="v8-card">
      <div className="v8-card-head">
        <div>
          <h3>เช็กลิสต์ 6 ด่านก่อนเทรด</h3>
          <p>
            วันที่ {date} · <span className={save === 'error' ? 'tl-red' : ''}>{saveLabel[save]}</span>
          </p>
        </div>
        <button type="button" className="v8-btn sm ghost" onClick={reset} disabled={passed === 0}>
          <RotateCcw size={13} /> รีเซ็ต
        </button>
      </div>

      <div className={`tl-verdict ${go ? 'go' : 'wait'}`}>
        <b>{go ? 'GO' : 'WAIT'}</b>
        <div>
          <span className="v8-num">{passed}/6 ด่าน</span>
          <small>{go ? 'ผ่านครบ เข้าไม้ตามแผนได้' : 'ยังไม่ครบ รอให้ผ่านทุกด่านก่อนกดออเดอร์'}</small>
        </div>
        <div className="tl-progress" aria-hidden="true">
          <i style={{ width: `${(passed / 6) * 100}%` }} />
        </div>
      </div>

      <div className="tl-gates">
        {GATES.map((g, i) => {
          const on = Boolean(items[g.id]);
          return (
            <button key={g.id} type="button" className={`tl-gate${on ? ' on' : ''}`} onClick={() => toggle(g.id)} aria-pressed={on}>
              <span className="tl-check">{on ? <Check size={14} /> : <span className="v8-num">{i + 1}</span>}</span>
              <span>
                <b>{g.title}</b>
                <small>{g.desc}</small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
