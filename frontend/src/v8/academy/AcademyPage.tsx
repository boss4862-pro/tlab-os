import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  GraduationCap,
  HelpCircle,
  Printer,
  Search,
  Sparkles,
  Video,
} from 'lucide-react';
import type { PageKey } from '../../v7/nav';
import { ARTICLE_CATEGORIES, ARTICLES, type Article } from './data/articles';
import { COURSE_LEVELS, LESSONS, type Lesson } from './data/courses';
import { EBOOKS, type Ebook } from './data/ebooks';
import { AUDIENCE_TRACKS, WORKSHOPS } from './data/webinars';
import { FAQ_CATEGORIES, FAQS } from './data/faqs';
import { GLOSSARY, GLOSSARY_CATS } from './data/glossary';
import './academy.css';

export type AcademyTab = 'overview' | 'articles' | 'courses' | 'ebooks' | 'webinars' | 'faqs' | 'glossary';

const LS_DONE = 'tlab_v8_academy_done';
function readDone(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_DONE) || '[]');
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const AcademyPage: React.FC<{ onNavigate: (p: PageKey) => void }> = ({ onNavigate }) => {
  const [tab, setTab] = useState<AcademyTab>('overview');
  const [doneIds, setDoneIds] = useState<string[]>(readDone);

  // Sub-views
  const [artCat, setArtCat] = useState<string>('ทั้งหมด');
  const [artQ, setArtQ] = useState('');
  const [openArticle, setOpenArticle] = useState<Article | null>(null);

  const [activeLessonId, setActiveLessonId] = useState<string>(LESSONS[0].id);
  const [quizChoice, setQuizChoice] = useState<Record<string, number>>({});

  const [openEbook, setOpenEbook] = useState<Ebook | null>(null);

  const [faqCat, setFaqCat] = useState<string>('ทั้งหมด');
  const [faqQ, setFaqQ] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQS[0].id);

  const [glossCat, setGlossCat] = useState<string>('ทั้งหมด');
  const [glossLetter, setGlossLetter] = useState<string>('ALL');
  const [glossQ, setGlossQ] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(LS_DONE, JSON.stringify(doneIds));
    } catch {
      /* ignore */
    }
  }, [doneIds]);

  const toggleDone = (id: string) => {
    setDoneIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const progressPct = Math.round((doneIds.length / LESSONS.length) * 100);
  const activeLesson: Lesson = LESSONS.find((l) => l.id === activeLessonId) || LESSONS[0];

  const filteredArticles = useMemo(() => {
    const needle = artQ.trim().toLowerCase();
    return ARTICLES.filter((a) => {
      if (artCat !== 'ทั้งหมด' && a.category !== artCat) return false;
      if (needle && !`${a.title} ${a.summary} ${a.category}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [artCat, artQ]);

  const filteredFaqs = useMemo(() => {
    const needle = faqQ.trim().toLowerCase();
    return FAQS.filter((f) => {
      if (faqCat !== 'ทั้งหมด' && f.category !== faqCat) return false;
      if (needle && !`${f.q} ${f.a} ${f.category}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [faqCat, faqQ]);

  const letters = useMemo(() => Array.from(new Set(GLOSSARY.map((g) => g.letter))).sort(), []);
  const filteredGlossary = useMemo(() => {
    const needle = glossQ.trim().toLowerCase();
    return GLOSSARY.filter((g) => {
      if (glossCat !== 'ทั้งหมด' && g.category !== glossCat) return false;
      if (glossLetter !== 'ALL' && g.letter !== glossLetter) return false;
      if (needle && !`${g.term} ${g.def} ${g.example}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [glossCat, glossLetter, glossQ]);

  const TABS: { id: AcademyTab; label: string }[] = [
    { id: 'overview', label: 'ภาพรวม' },
    { id: 'articles', label: 'บทความ' },
    { id: 'courses', label: 'คอร์สเรียน' },
    { id: 'ebooks', label: 'E-Book' },
    { id: 'webinars', label: 'สัมมนาออนไลน์' },
    { id: 'faqs', label: 'คำถามที่พบบ่อย' },
    { id: 'glossary', label: 'ศัพท์การเทรด' },
  ];

  const switchTab = (t: AcademyTab) => {
    setTab(t);
    setOpenArticle(null);
    setOpenEbook(null);
  };

  return (
    <div className="v8-page ac-page">
      <header className="v8-head ac-no-print">
        <div>
          <span className="v8-eyebrow">TLaB Academy · คลังความรู้การเทรดทองคำ</span>
          <h1>สถาบันการเรียนรู้ Trade Like a Boss</h1>
          <p>บทความเชิงลึก คอร์สเรียน 3 ระดับ E-Book พิมพ์เป็น PDF ได้ เวิร์กชอป คำถามพบบ่อย และพจนานุกรมศัพท์เทรดฉบับคนทำตลาดจริง</p>
        </div>
      </header>

      <div className="v8-seg ac-no-print" role="tablist" aria-label="หมวดสถาบันการเรียนรู้">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => switchTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="v8-page v8-fade-in">
          <section className="v8-card ac-hero">
            <div>
              <span className="v8-eyebrow">Structured Gold Trading Curriculum</span>
              <h2>เรียนเป็นระบบจากพื้นฐานทองโลก–ทองไทย สู่การคุมความเสี่ยงแบบมืออาชีพ</h2>
              <p>
                เนื้อหาทุกบทเขียนขึ้นใหม่โดยทีม Trade Like a Boss เชื่อมตรงเข้ากับเครื่องมือคำนวณสดและปฏิทินเศรษฐกิจบนแพลตฟอร์มนี้ เพื่อให้เรียนจบแล้วนำไปใช้หน้างานได้ทันที
              </p>
              <div className="v8-row" style={{ marginTop: 14 }}>
                <button type="button" className="v8-btn sm primary" onClick={() => switchTab('courses')}>
                  เริ่มเรียนคอร์ส 3 ระดับ <ArrowRight size={13} />
                </button>
                <button type="button" className="v8-btn sm" onClick={() => switchTab('ebooks')}>
                  อ่าน E-Book (พิมพ์ PDF ได้)
                </button>
              </div>
            </div>
            <div className="ac-prog-box">
              <div className="ac-prog-top">
                <span className="v8-eyebrow">ความคืบหน้าของคุณ</span>
                <b>{progressPct}%</b>
              </div>
              <div className="ac-prog-bar"><i style={{ width: `${progressPct}%` }} /></div>
              <span className="v8-muted v8-small">เรียนจบแล้ว {doneIds.length} / {LESSONS.length} บทเรียน · บันทึกอัตโนมัติในเครื่องนี้</span>
            </div>
          </section>

          <div className="ac-jump-grid">
            <button type="button" className="ac-jump" onClick={() => switchTab('articles')}>
              <div className="ac-jump-top"><FileText size={18} /><span className="v8-num v8-small">{ARTICLES.length} บทความ</span></div>
              <b>บทความเจาะลึก</b>
              <span>ทองคำ XAU/USD, ทองแท่งไทย 96.5%, มหภาค, สภาพคล่อง และ MT5</span>
            </button>
            <button type="button" className="ac-jump" onClick={() => switchTab('courses')}>
              <div className="ac-jump-top"><GraduationCap size={18} /><span className="v8-num v8-small">3 ระดับ · {LESSONS.length} บท</span></div>
              <b>คอร์สเรียนพร้อมแบบทดสอบ</b>
              <span>เริ่มต้น → กลยุทธ์ → ระดับสูง พร้อมควิซทบทวนทุกบทเรียน</span>
            </button>
            <button type="button" className="ac-jump" onClick={() => switchTab('ebooks')}>
              <div className="ac-jump-top"><BookOpen size={18} /><span className="v8-num v8-small">{EBOOKS.length} เล่ม</span></div>
              <b>E-Book คู่มือภาคสนาม</b>
              <span>อ่านเต็มเล่มบนเว็บหรือกดพิมพ์/บันทึกเป็นไฟล์ PDF เก็บไว้อ่านได้ทันที</span>
            </button>
            <button type="button" className="ac-jump" onClick={() => switchTab('webinars')}>
              <div className="ac-jump-top"><Video size={18} /><span className="v8-num v8-small">{WORKSHOPS.length} หัวข้อ</span></div>
              <b>สัมมนาออนไลน์ &amp; เวิร์กชอป</b>
              <span>Liquidity Lab, Rewind the Tape, Macro Playbook และ Prop Risk Clinic</span>
            </button>
            <button type="button" className="ac-jump" onClick={() => switchTab('faqs')}>
              <div className="ac-jump-top"><HelpCircle size={18} /><span className="v8-num v8-small">{FAQS.length} คำถาม</span></div>
              <b>คำถามที่พบบ่อย (FAQs)</b>
              <span>ตอบชัดทุกข้อสงสัยเรื่องทองโลก ทองไทย ความเสี่ยง Prop Firm และ MT5</span>
            </button>
            <button type="button" className="ac-jump" onClick={() => switchTab('glossary')}>
              <div className="ac-jump-top"><BookMarked size={18} /><span className="v8-num v8-small">{GLOSSARY.length} คำศัพท์</span></div>
              <b>ศัพท์การเทรด A–Z</b>
              <span>ค้นหาไวพร้อมคำอธิบายภาษาไทยเข้าใจง่ายและตัวอย่างหน้างานจริง</span>
            </button>
          </div>

          <section className="v8-card">
            <div className="v8-card-head">
              <div>
                <h3>เส้นทางการเรียนรู้ 3 ระดับ</h3>
                <p>เลือกเริ่มตามประสบการณ์จริงของคุณ</p>
              </div>
              <button type="button" className="v8-btn sm ghost" onClick={() => switchTab('courses')}>
                ดูคอร์สทั้งหมด <ArrowRight size={13} />
              </button>
            </div>
            <div className="ac-levels">
              {COURSE_LEVELS.map((lv) => {
                const lvLessons = LESSONS.filter((l) => l.levelId === lv.id);
                const lvDone = lvLessons.filter((l) => doneIds.includes(l.id)).length;
                return (
                  <div key={lv.id} className="v8-card soft ac-level-card">
                    <div className="v8-row between">
                      <span className="v8-badge gold">{lv.badge}</span>
                      <span className="v8-muted v8-small v8-num">{lvDone}/{lvLessons.length} บท</span>
                    </div>
                    <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{lv.title}</h4>
                    <p className="v8-muted v8-small" style={{ margin: 0, lineHeight: 1.6 }}>{lv.desc}</p>
                    <button
                      type="button"
                      className="v8-btn sm"
                      style={{ marginTop: 'auto' }}
                      onClick={() => {
                        setActiveLessonId(lvLessons[0].id);
                        switchTab('courses');
                      }}
                    >
                      เข้าเรียนระดับนี้ <ArrowRight size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* 2. ARTICLES */}
      {tab === 'articles' && (
        <div className="v8-page v8-fade-in">
          {openArticle ? (
            <article className="v8-card ac-reader">
              <div className="v8-row between">
                <button type="button" className="v8-btn sm ghost" onClick={() => setOpenArticle(null)}>
                  <ArrowLeft size={14} /> กลับหน้ารวมบทความ
                </button>
                <span className="v8-badge gold">{openArticle.category} · อ่าน {openArticle.readMin} นาที</span>
              </div>
              <h2>{openArticle.title}</h2>
              <p className="v8-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>{openArticle.summary}</p>
              <div>
                <div className="v8-eyebrow" style={{ marginBottom: 8 }}>สรุปสาระสำคัญ (Key Takeaways)</div>
                <ul className="ac-takeaways">
                  {openArticle.takeaways.map((tk, i) => <li key={i}>{tk}</li>)}
                </ul>
              </div>
              {openArticle.sections.map((sec, i) => (
                <div key={i} className="ac-reader-sec">
                  <h4>{sec.heading}</h4>
                  <p>{sec.body}</p>
                </div>
              ))}
              <hr className="v8-divider" />
              <div className="v8-row between">
                <span className="v8-muted v8-small">นำความรู้ไปลองใช้งานจริงบนเครื่องมือสดของ TLaB OS</span>
                <button type="button" className="v8-btn sm primary" onClick={() => onNavigate(openArticle.toolPage)}>
                  <Sparkles size={13} /> {openArticle.toolLabel}
                </button>
              </div>
            </article>
          ) : (
            <>
              <div className="v8-row between">
                <div className="v8-seg" role="tablist" aria-label="หมวดบทความ">
                  {ARTICLE_CATEGORIES.map((c) => (
                    <button key={c} type="button" className={artCat === c ? 'on' : ''} onClick={() => setArtCat(c)}>{c}</button>
                  ))}
                </div>
                <label className="ec-search">
                  <Search size={14} />
                  <input value={artQ} onChange={(e) => setArtQ(e.target.value)} placeholder="ค้นหาบทความ..." aria-label="ค้นหาบทความ" />
                </label>
              </div>
              <div className="ac-art-grid">
                {filteredArticles.map((a) => (
                  <button key={a.id} type="button" className="ac-art-card" onClick={() => setOpenArticle(a)}>
                    <div className="v8-row between" style={{ width: '100%' }}>
                      <span className="v8-badge gold">{a.category}</span>
                      <span className="v8-muted v8-small v8-num">อ่าน {a.readMin} นาที</span>
                    </div>
                    <h3>{a.title}</h3>
                    <p>{a.summary}</p>
                    <div className="ac-art-foot" style={{ width: '100%' }}>
                      <span>อ่านบทความเต็ม</span>
                      <ArrowRight size={14} />
                    </div>
                  </button>
                ))}
              </div>
              {!filteredArticles.length && <div className="v8-card v8-empty">ไม่พบบทความที่ตรงกับคำค้นหา</div>}
            </>
          )}
        </div>
      )}

      {/* 3. COURSES */}
      {tab === 'courses' && (
        <div className="v8-page v8-fade-in">
          <div className="ac-levels">
            {COURSE_LEVELS.map((lv) => {
              const lvLessons = LESSONS.filter((l) => l.levelId === lv.id);
              return (
                <section key={lv.id} className="v8-card ac-level-card">
                  <div className="v8-row between">
                    <span className="v8-badge gold">{lv.badge}</span>
                    <span className="v8-muted v8-small v8-num">
                      {lvLessons.filter((l) => doneIds.includes(l.id)).length}/{lvLessons.length} จบแล้ว
                    </span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>{lv.title}</h3>
                  <p className="v8-muted v8-small" style={{ margin: 0 }}>{lv.subtitle}</p>
                  <div className="ac-lesson-list">
                    {lvLessons.map((ls) => {
                      const isDone = doneIds.includes(ls.id);
                      const isOn = activeLesson.id === ls.id;
                      return (
                        <button
                          key={ls.id}
                          type="button"
                          className={`ac-lesson-btn ${isOn ? 'on' : ''} ${isDone ? 'done' : ''}`}
                          onClick={() => setActiveLessonId(ls.id)}
                        >
                          <span className="ac-lnum">{isDone ? <Check size={13} /> : ls.order}</span>
                          <span>{ls.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Active Lesson Panel */}
          <section className="v8-card ac-reader">
            <div className="v8-row between">
              <div className="v8-row">
                <span className="v8-badge gold">บทเรียนที่ {activeLesson.order} / {LESSONS.length}</span>
                <span className="v8-muted v8-small v8-num">ใช้เวลาราว {activeLesson.durationMin} นาที</span>
              </div>
              <button
                type="button"
                className={`v8-btn sm ${doneIds.includes(activeLesson.id) ? 'primary' : ''}`}
                onClick={() => toggleDone(activeLesson.id)}
              >
                <Check size={14} /> {doneIds.includes(activeLesson.id) ? 'เรียนจบแล้ว' : 'ทำเครื่องหมายว่าเรียนจบ'}
              </button>
            </div>
            <h2>{activeLesson.title}</h2>
            <p className="ac-keybox" style={{ margin: 0 }}><b>เป้าหมายบทเรียน:</b> {activeLesson.objective}</p>
            <div className="ac-reader-sec" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {activeLesson.content.map((para, idx) => <p key={idx}>{para}</p>)}
            </div>
            <div>
              <div className="v8-eyebrow" style={{ marginBottom: 8 }}>เช็กลิสต์ลงมือทำ</div>
              <ul className="ac-takeaways">
                {activeLesson.checklist.map((c, idx) => <li key={idx}>{c}</li>)}
              </ul>
            </div>

            {/* Interactive Quiz */}
            <div className="ac-quiz">
              <div className="v8-eyebrow">แบบทดสอบทบทวนความเข้าใจ</div>
              <b style={{ fontSize: 14 }}>{activeLesson.quiz.question}</b>
              <div className="ac-quiz-opts">
                {activeLesson.quiz.options.map((opt, idx) => {
                  const picked = quizChoice[activeLesson.id];
                  const answered = picked !== undefined;
                  const cls = !answered
                    ? ''
                    : idx === activeLesson.quiz.answerIndex
                    ? 'ok'
                    : idx === picked
                    ? 'bad'
                    : '';
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`ac-quiz-opt ${cls}`}
                      onClick={() => {
                        setQuizChoice((p) => ({ ...p, [activeLesson.id]: idx }));
                        if (idx === activeLesson.quiz.answerIndex && !doneIds.includes(activeLesson.id)) {
                          setDoneIds((prev) => [...prev, activeLesson.id]);
                        }
                      }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {quizChoice[activeLesson.id] !== undefined && (
                <p className="v8-small" style={{ margin: '4px 0 0', color: quizChoice[activeLesson.id] === activeLesson.quiz.answerIndex ? 'var(--green)' : 'var(--orange)' }}>
                  {quizChoice[activeLesson.id] === activeLesson.quiz.answerIndex ? 'ถูกต้อง! ' : 'ลองทบทวนอีกครั้ง: '}
                  {activeLesson.quiz.explanation}
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 4. E-BOOKS */}
      {tab === 'ebooks' && (
        <div className="v8-page v8-fade-in">
          {openEbook ? (
            <article className="v8-card ac-reader">
              <div className="v8-row between ac-no-print">
                <button type="button" className="v8-btn sm ghost" onClick={() => setOpenEbook(null)}>
                  <ArrowLeft size={14} /> กลับชั้นหนังสือ E-Book
                </button>
                <button type="button" className="v8-btn sm primary" onClick={() => window.print()}>
                  <Printer size={14} /> พิมพ์ / บันทึกเป็น PDF
                </button>
              </div>
              <span className="v8-eyebrow">{openEbook.tag} · Trade Like a Boss Field Guide</span>
              <h2>{openEbook.title}</h2>
              <p className="v8-muted" style={{ margin: 0, fontSize: 14 }}>{openEbook.subtitle}</p>
              <hr className="v8-divider" />
              {openEbook.chapters.map((ch) => (
                <section key={ch.num} className="ac-reader-sec" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <span className="v8-eyebrow">{ch.num}</span>
                    <h4 style={{ marginTop: 4 }}>{ch.title}</h4>
                  </div>
                  {ch.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
                  {ch.keyBox && <div className="ac-keybox">{ch.keyBox}</div>}
                </section>
              ))}
              <hr className="v8-divider" />
              <p className="v8-muted v8-small">
                จัดทำโดยทีม Trade Like a Boss (TLaB OS) · เนื้อหานี้จัดทำขึ้นเพื่อการศึกษาและข้อมูลประกอบการตัดสินใจเท่านั้น ไม่ใช่คำแนะนำการลงทุน
              </p>
            </article>
          ) : (
            <div className="ac-ebook-grid">
              {EBOOKS.map((eb) => (
                <section key={eb.id} className="v8-card ac-ebook-card">
                  <div className="v8-row between">
                    <span className="v8-badge gold">{eb.tag}</span>
                    <span className="v8-muted v8-small">{eb.audience}</span>
                  </div>
                  <h3>{eb.title}</h3>
                  <p>{eb.summary}</p>
                  <span className="v8-muted v8-small">{eb.pagesLabel}</span>
                  <div className="ac-ebook-foot">
                    <button type="button" className="v8-btn sm primary" onClick={() => setOpenEbook(eb)}>
                      <BookOpen size={13} /> เปิดอ่านเต็มเล่ม
                    </button>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. WEBINARS */}
      {tab === 'webinars' && (
        <div className="v8-page v8-fade-in">
          <div className="ac-levels">
            {AUDIENCE_TRACKS.map((tr) => (
              <section key={tr.level} className="v8-card soft ac-level-card">
                <span className="v8-badge gold" style={{ alignSelf: 'flex-start' }}>{tr.level}</span>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{tr.title}</h3>
                <p className="v8-muted v8-small" style={{ margin: 0, lineHeight: 1.6 }}>{tr.desc}</p>
              </section>
            ))}
          </div>

          <div className="ac-ws-grid">
            {WORKSHOPS.map((ws) => (
              <section key={ws.id} className="v8-card ac-ws-card">
                <div className="v8-row between">
                  <span className="v8-badge gold">{ws.tag}</span>
                  <span className="v8-badge">{ws.level}</span>
                </div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, lineHeight: 1.4 }}>{ws.title}</h3>
                <p className="v8-muted v8-small" style={{ margin: 0 }}>{ws.format}</p>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-2)', lineHeight: 1.6 }}>{ws.desc}</p>
                <ul>
                  {ws.syllabus.map((s, idx) => <li key={idx}>{s}</li>)}
                </ul>
                <div style={{ marginTop: 'auto', paddingTop: 8 }}>
                  <a
                    className="v8-btn sm primary"
                    href="https://lin.ee/S8m3XSx"
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{ textDecoration: 'none' }}
                  >
                    ลงทะเบียนรับแจ้งรอบถัดไปผ่าน LINE OA <ExternalLink size={13} />
                  </a>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {/* 6. FAQS */}
      {tab === 'faqs' && (
        <div className="v8-page v8-fade-in">
          <div className="v8-row between">
            <div className="v8-seg" role="tablist" aria-label="หมวดคำถาม">
              {FAQ_CATEGORIES.map((c) => (
                <button key={c} type="button" className={faqCat === c ? 'on' : ''} onClick={() => setFaqCat(c)}>{c}</button>
              ))}
            </div>
            <label className="ec-search">
              <Search size={14} />
              <input value={faqQ} onChange={(e) => setFaqQ(e.target.value)} placeholder="ค้นหาคำถาม..." aria-label="ค้นหาคำถามพบบ่อย" />
            </label>
          </div>
          <section className="v8-card flush ac-faq-list">
            {filteredFaqs.map((f) => {
              const open = openFaqId === f.id;
              return (
                <div key={f.id} className="ac-faq-item">
                  <button type="button" className="ac-faq-q" aria-expanded={open} onClick={() => setOpenFaqId(open ? null : f.id)}>
                    <span>{f.q}</span>
                    <ChevronDown size={16} style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 0.25s var(--ease-out-expo, ease)', color: 'var(--muted)' }} />
                  </button>
                  {open && <div className="ac-faq-a v8-fade-in">{f.a}</div>}
                </div>
              );
            })}
            {!filteredFaqs.length && <div className="v8-empty">ไม่พบคำถามที่ตรงกับคำค้นหา</div>}
          </section>
        </div>
      )}

      {/* 7. GLOSSARY */}
      {tab === 'glossary' && (
        <div className="v8-page v8-fade-in">
          <div className="v8-row between">
            <div className="v8-seg" role="tablist" aria-label="หมวดคำศัพท์">
              {GLOSSARY_CATS.map((c) => (
                <button key={c} type="button" className={glossCat === c ? 'on' : ''} onClick={() => setGlossCat(c)}>{c}</button>
              ))}
            </div>
            <label className="ec-search">
              <Search size={14} />
              <input value={glossQ} onChange={(e) => setGlossQ(e.target.value)} placeholder="ค้นหาศัพท์ เช่น ATR, NFP, Lot, ทองไทย" aria-label="ค้นหาศัพท์การเทรด" />
            </label>
          </div>

          <div className="ac-alpha" aria-label="กรองตามตัวอักษร A-Z">
            <button type="button" className={glossLetter === 'ALL' ? 'on' : ''} onClick={() => setGlossLetter('ALL')}>ALL</button>
            {letters.map((lt) => (
              <button key={lt} type="button" className={glossLetter === lt ? 'on' : ''} onClick={() => setGlossLetter(glossLetter === lt ? 'ALL' : lt)}>
                {lt}
              </button>
            ))}
          </div>

          <div className="ac-gloss-grid">
            {filteredGlossary.map((g) => (
              <article key={g.term} className="ac-gloss-card">
                <div className="ac-gloss-head">
                  <b>{g.term}</b>
                  <span className="v8-badge">{g.category}</span>
                </div>
                <p>{g.def}</p>
                <div className="ac-gloss-ex">ตัวอย่าง: {g.example}</div>
              </article>
            ))}
          </div>
          {!filteredGlossary.length && <div className="v8-card v8-empty">ไม่พบคำศัพท์ที่ตรงกับเงื่อนไข</div>}
        </div>
      )}
    </div>
  );
};
