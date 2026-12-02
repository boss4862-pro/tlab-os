import React, { useMemo, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import { TRAP_CASES, loadTrainer, saveTrainer, scoreChoice, type Candle, type Choice, type TrainerState } from '../lib/trapCases';

const LABEL: Record<Choice, string> = { BUY: 'ซื้อ (Buy)', SELL: 'ขาย (Sell)', WAIT: 'รอก่อน (Wait)' };

function Chart({ candles, visible, decisionAt }: { candles: Candle[]; visible: number; decisionAt: number }) {
  const W = 640;
  const H = 260;
  const padX = 10;
  const padY = 14;
  const hi = Math.max(...candles.map((c) => c.h));
  const lo = Math.min(...candles.map((c) => c.l));
  const span = Math.max(1, hi - lo);
  const y = (v: number) => padY + ((hi - v) / span) * (H - padY * 2);
  const bw = (W - padX * 2) / candles.length;
  const decisionX = padX + decisionAt * bw;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="trap-chart" role="img" aria-label="กราฟแท่งเทียนเคสฝึก">
      {[0.25, 0.5, 0.75].map((g) => (
        <line key={g} x1={0} x2={W} y1={padY + g * (H - padY * 2)} y2={padY + g * (H - padY * 2)} className="grid-line" />
      ))}
      {candles.slice(0, visible).map((c, i) => {
        const up = c.c >= c.o;
        const x = padX + i * bw + bw / 2;
        const afterDecision = i >= decisionAt;
        return (
          <g key={i} className={`candle ${up ? 'up' : 'down'} ${afterDecision ? 'revealed' : ''}`}>
            <line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} />
            <rect x={x - bw * 0.3} y={Math.min(y(c.o), y(c.c))} width={bw * 0.6} height={Math.max(1.5, Math.abs(y(c.o) - y(c.c)))} rx={1} />
          </g>
        );
      })}
      {visible > decisionAt && <line x1={decisionX} x2={decisionX} y1={0} y2={H} className="decision-line" />}
      {visible > decisionAt && (
        <text x={decisionX + 4} y={12} className="decision-text">จุดตัดสินใจ</text>
      )}
    </svg>
  );
}

export const TrapTrainer: React.FC = () => {
  const [state, setState] = useState<TrainerState>(() => loadTrainer());
  const firstOpen = useMemo(() => {
    const idx = TRAP_CASES.findIndex((c) => !state.done[c.id]);
    return idx === -1 ? 0 : idx;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [idx, setIdx] = useState(firstOpen);
  const [choice, setChoice] = useState<Choice | null>(null);
  const c = TRAP_CASES[idx];
  const result = choice ? scoreChoice(c, choice) : null;
  const allDone = TRAP_CASES.every((k) => state.done[k.id]);

  const pick = (ch: Choice) => {
    if (choice) return;
    const r = scoreChoice(c, ch);
    setChoice(ch);
    const wasNew = !state.done[c.id];
    const good = r.grade === 'best' || r.grade === 'partial';
    const next: TrainerState = {
      ...state,
      score: state.score + (wasNew ? r.points : 0),
      played: state.played + (wasNew ? 1 : 0),
      streak: good ? state.streak + 1 : 0,
      bestStreak: Math.max(state.bestStreak, good ? state.streak + 1 : 0),
      done: { ...state.done, [c.id]: ch },
    };
    setState(next);
    saveTrainer(next);
  };

  const nextCase = () => {
    setChoice(null);
    setIdx((i) => (i + 1) % TRAP_CASES.length);
  };

  const reset = () => {
    const fresh: TrainerState = { score: 0, played: 0, streak: 0, bestStreak: 0, done: {} };
    setState(fresh);
    saveTrainer(fresh);
    setChoice(null);
    setIdx(0);
  };

  const disciplinePct = state.played > 0 ? Math.max(0, Math.round((state.score / (state.played * 10)) * 100)) : 0;

  return (
    <section className="v7-card trap">
      <header className="liq-head">
        <div>
          <div className="eyebrow">Interactive Market Replay &amp; Trap Trainer</div>
          <h3>สนามซ้อมอ่านกับดักรายย่อย</h3>
        </div>
        <div className="score-box" title="คะแนนวินัยสะสมในเครื่องของคุณ">
          <Trophy size={15} />
          <b className="mono">{state.score}</b>
          <small>วินัย {disciplinePct}% · สตรีค {state.streak}</small>
        </div>
      </header>

      <div className="case-tabs">
        {TRAP_CASES.map((k, i) => (
          <button
            key={k.id}
            className={`chip ${i === idx ? 'on' : ''} ${state.done[k.id] ? 'done' : ''}`}
            onClick={() => { setIdx(i); setChoice(null); }}
          >
            เคส {i + 1}
          </button>
        ))}
      </div>

      <h4 className="case-title">{c.title}</h4>
      <p className="plain strong">{c.news}</p>
      <p className="plain">{c.setup}</p>

      <Chart candles={c.candles} visible={choice ? c.candles.length : c.decisionAt} decisionAt={c.decisionAt} />

      {!choice ? (
        <div className="choice-row">
          {(['BUY', 'SELL', 'WAIT'] as Choice[]).map((ch) => (
            <button key={ch} className={`choice choice-${ch.toLowerCase()}`} onClick={() => pick(ch)}>
              {LABEL[ch]}
            </button>
          ))}
        </div>
      ) : (
        result && (
          <div className={`debrief grade-${result.grade}`}>
            <div className="debrief-head">
              <b>{result.headline}</b>
              <span className="mono">{result.points > 0 ? `+${result.points}` : result.points} คะแนน</span>
            </div>
            <p>คุณเลือก <b>{LABEL[choice as Choice]}</b> · คำตอบที่มีวินัยที่สุดคือ <b>{LABEL[c.best]}</b></p>
            <p><b>เกิดอะไรขึ้น:</b> {c.reveal}</p>
            <p><b>ข้อสรุป:</b> {c.lesson}</p>
            <div className="debrief-actions">
              <button className="btn-v7 primary" onClick={nextCase}>เคสถัดไป</button>
              {allDone && <button className="btn-v7" onClick={reset}><RotateCcw size={14} /> เริ่มใหม่ทั้งหมด</button>}
            </div>
          </div>
        )
      )}
      <div className="basis">
        เคสฝึกจำลองจากรูปแบบข่าวแรงที่พบซ้ำ ตัวเลขราคาเป็นภาพประกอบ ไม่ใช่กราฟย้อนหลังของวันใดวันหนึ่ง · คะแนนเก็บในเครื่องของคุณเท่านั้น
      </div>
    </section>
  );
};
