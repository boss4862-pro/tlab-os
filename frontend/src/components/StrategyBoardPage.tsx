import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../api';

export const StrategyBoardPage: React.FC = () => {
  const [posts, setPosts] = useState<any[]>([]);
  const [sort, setSort] = useState<'latest' | 'top'>('latest');
  const [symFilter, setSymFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showCompose, setShowCompose] = useState(false);
  const [msg, setMsg] = useState('');

  const [form, setForm] = useState({
    author: 'Boss Trader',
    symbol: 'XAUUSD',
    style_tag: 'Top-down · OI',
    bias: 'BULLISH',
    title: '',
    body: '',
    entry_zone: '',
    invalidation: '',
    target_zone: '',
  });

  const load = async () => {
    const res = await apiGet('/api/community');
    setPosts(res.posts || []);
  };

  useEffect(() => {
    load();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/community', form);
      setForm({ ...form, title: '', body: '', entry_zone: '', invalidation: '', target_zone: '' });
      setShowCompose(false);
      setMsg('โพสต์แผนกลยุทธ์เรียบร้อยแล้ว!');
      await load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const like = async (id: number) => {
    await apiPost(`/api/community/${id}/like`);
    await load();
  };

  const visible = posts
    .filter((p) => (symFilter === 'ALL' || p.symbol === symFilter) && (!search || `${p.title} ${p.body}`.toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => (sort === 'top' ? b.likes - a.likes : b.id - a.id));

  // Leaderboard aggregation
  const byAuthor: Record<string, { posts: number; likes: number; badge: string }> = {};
  posts.forEach((p) => {
    if (!byAuthor[p.author]) byAuthor[p.author] = { posts: 0, likes: 0, badge: p.role_badge };
    byAuthor[p.author].posts += 1;
    byAuthor[p.author].likes += p.likes;
  });
  const topPosters = Object.entries(byAuthor).sort((a, b) => b[1].posts - a[1].posts).slice(0, 3);
  const topLiked = Object.entries(byAuthor).sort((a, b) => b[1].likes - a[1].likes).slice(0, 3);

  return (
    <div className="stack-md">
      <div className="section-heading" style={{ marginBottom: 0 }}>
        <h1>แดชบอร์ดกลยุทธ์</h1>
        <div className="section-accent-bar" />
        <p>แชร์กลยุทธ์ รูปกราฟ โซนเข้า-SL-เป้า และความคิดเห็นระหว่างสมาชิก Trade Like a Boss</p>
      </div>

      {/* Exact image_9.png Lavender Banner */}
      <div className="card-tint row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>กลยุทธ์จากสมาชิก &amp; Boss Desk</h2>
          <div className="text-muted" style={{ fontSize: 12.5 }}>
            {posts.length} โพสต์คุณภาพ · ระบบ Anti-Spam Moderation (บังคับกรอกแผนเทรดชัดเจน)
          </div>
        </div>
        <button className="btn btn-gold" onClick={() => setShowCompose(!showCompose)}>
          เขียนโพสต์
        </button>
      </div>

      {msg && <div className="card-soft" style={{ borderColor: 'var(--gold)', fontWeight: 600 }}>{msg}</div>}

      {showCompose && (
        <form onSubmit={submit} className="card stack-sm">
          <strong>แชร์กลยุทธ์ใหม่ขึ้นแดชบอร์ด</strong>
          <div className="grid-3">
            <input className="input" placeholder="ชื่อผู้โพสต์" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
            <select className="select" value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}>
              <option>XAUUSD</option><option>EURUSD</option><option>USDJPY</option><option>BTCUSD</option>
            </select>
            <select className="select" value={form.bias} onChange={(e) => setForm({ ...form, bias: e.target.value })}>
              <option>BULLISH</option><option>BEARISH</option><option>NEUTRAL</option>
            </select>
          </div>
          <input className="input" required placeholder="หัวข้อแผนเทรด (อย่างน้อย 4 ตัวอักษร)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <textarea className="textarea" rows={3} required placeholder="เหตุผล โครงสร้าง SMC / CME OI และแผนบริหารความเสี่ยง..." value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <div className="grid-3">
            <input className="input" placeholder="โซนเข้า (Entry)" value={form.entry_zone} onChange={(e) => setForm({ ...form, entry_zone: e.target.value })} />
            <input className="input" placeholder="จุดยอมแพ้ (SL)" value={form.invalidation} onChange={(e) => setForm({ ...form, invalidation: e.target.value })} />
            <input className="input" placeholder="เป้าหมาย (TP)" value={form.target_zone} onChange={(e) => setForm({ ...form, target_zone: e.target.value })} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={() => setShowCompose(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-gold btn-sm">เผยแพร่แผนเทรด</button>
          </div>
        </form>
      )}

      {/* Filter & Search Row (Exact image_9.png!) */}
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div className="wrap">
          <button className={`pill ${sort === 'latest' ? 'active' : ''}`} onClick={() => setSort('latest')}>ล่าสุด</button>
          <button className={`pill ${sort === 'top' ? 'active' : ''}`} onClick={() => setSort('top')}>ยอดเยี่ยม</button>
          <span className="text-muted">|</span>
          {['ALL', 'XAUUSD', 'EURUSD', 'USDJPY', 'BTCUSD'].map((s) => (
            <button key={s} className={`pill ${symFilter === s ? 'active' : ''}`} onClick={() => setSymFilter(s)}>
              {s === 'ALL' ? 'ทั้งหมด' : s === 'XAUUSD' ? 'ทอง' : s}
            </button>
          ))}
        </div>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="ค้นหาหัวข้อหรือเนื้อหา..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Main 2-Col Feed + Right Profile/Leaderboard Sidebar (Exact image_9.png!) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: 18, alignItems: 'start' }}>
        <div className="grid-2">
          {visible.map((p) => (
            <article key={p.id} className="card stack-sm" style={{ padding: 16 }}>
              <div className="row-between">
                <div className="wrap" style={{ gap: 8 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 999,
                      background: 'var(--gold-soft)',
                      color: '#b45309',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: 13,
                    }}
                  >
                    {p.author.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="wrap" style={{ gap: 5 }}>
                      <strong style={{ fontSize: 13 }}>{p.author}</strong>
                      <span className="tag tag-gold" style={{ fontSize: 10 }}>{p.role_badge}</span>
                    </div>
                    <div className="text-muted" style={{ fontSize: 11 }}>{p.style_tag}</div>
                  </div>
                </div>
                <span className={`tag ${p.bias === 'BULLISH' ? 'tag-green' : p.bias === 'BEARISH' ? 'tag-red' : 'tag-blue'}`}>
                  {p.bias}
                </span>
              </div>

              <div className="wrap" style={{ gap: 6 }}>
                <span className="tag tag-muted mono">{p.symbol}</span>
                {p.entry_zone && <span className="tag tag-green">เข้า: {p.entry_zone}</span>}
                {p.target_zone && <span className="tag tag-gold">เป้า: {p.target_zone}</span>}
              </div>

              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{p.title}</h3>
              <p className="text-muted" style={{ margin: 0, fontSize: 12.5 }}>{p.body}</p>

              {/* Embedded Clean Chart Snapshot Preview */}
              <div className="card-soft" style={{ padding: 8, position: 'relative' }}>
                <svg viewBox="0 0 320 96" style={{ width: '100%', height: 88 }}>
                  <rect x="0" y="54" width="320" height="18" fill={p.bias === 'BEARISH' ? '#ef444418' : '#10b98118'} />
                  <polyline
                    fill="none"
                    stroke={p.bias === 'BEARISH' ? '#ef4444' : '#7c6cf6'}
                    strokeWidth="2.2"
                    points={p.bias === 'BEARISH' ? '10,20 65,34 125,26 185,54 245,48 310,78' : '10,76 65,60 125,66 185,42 245,48 310,20'}
                  />
                </svg>
                <span className="tag tag-muted mono" style={{ position: 'absolute', left: 12, bottom: 12, fontSize: 10.5 }}>
                  {p.symbol} · {p.bias}
                </span>
              </div>

              <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <div className="wrap" style={{ gap: 6 }}>
                  <button className="btn btn-sm" onClick={() => like(p.id)}>👍 เยี่ยม {p.likes}</button>
                  <button className="btn btn-sm" onClick={() => setMsg(`กำลังเปิดดูรายละเอียด "${p.title}"`)}>💬 ความคิดเห็น</button>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    setMsg('คัดลอกลิงก์แผนกลยุทธ์แล้ว');
                  }}
                >
                  คัดลอกลิงก์
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Right Sidebar: Profile Card + Monthly Leaderboards (Exact image_9.png!) */}
        <aside className="stack-md">
          <div className="card-tint stack-sm" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 12 }} className="text-muted">สวัสดี</div>
            <strong style={{ fontSize: 17 }}>Trade Like a Boss</strong>
            <div className="grid-3 mono" style={{ marginTop: 6 }}>
              <div className="card-soft" style={{ padding: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{posts.length}</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>โพสต์</div>
              </div>
              <div className="card-soft" style={{ padding: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>12</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>คอมเมนต์</div>
              </div>
              <div className="card-soft" style={{ padding: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{posts.reduce((a, b) => a + b.likes, 0)}</div>
                <div className="text-muted" style={{ fontSize: 10.5 }}>ได้รับเยี่ยม</div>
              </div>
            </div>
            <button className="btn btn-gold btn-sm" style={{ width: '100%' }} onClick={() => setShowCompose(true)}>
              เขียนโพสต์แผนใหม่
            </button>
          </div>

          <div className="card stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 13.5 }}>🏆 โพสต์มากที่สุด</strong>
              <span className="text-muted" style={{ fontSize: 11 }}>เดือนนี้</span>
            </div>
            {topPosters.map(([name, info], i) => (
              <div key={name} className="row-between" style={{ fontSize: 12.5 }}>
                <span><strong>{i + 1}.</strong> {name}</span>
                <span className="mono text-muted">{info.posts} โพสต์</span>
              </div>
            ))}
          </div>

          <div className="card stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 13.5 }}>🏅 ได้รับเยี่ยมมากที่สุด</strong>
              <span className="text-muted" style={{ fontSize: 11 }}>เดือนนี้</span>
            </div>
            {topLiked.map(([name, info], i) => (
              <div key={name} className="row-between" style={{ fontSize: 12.5 }}>
                <span><strong>{i + 1}.</strong> {name}</span>
                <span className="mono text-gold" style={{ fontWeight: 700 }}>{info.likes} เยี่ยม</span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
};
