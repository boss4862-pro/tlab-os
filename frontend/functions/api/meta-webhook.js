/**
 * Cloudflare Pages Function — Real-Time Meta Comment-to-DM Webhook
 * Live Endpoint: https://tlabgold.com/api/meta-webhook
 *
 * Replaces 5-15 min polling with < 2s instant Private Reply + Public Fallback.
 * Zero hardcoded secrets — configure in Cloudflare Pages Environment Variables:
 *   - META_VERIFY_TOKEN       (random secret string matching Meta App Dashboard)
 *   - META_APP_SECRET         (Meta App Secret for X-Hub-Signature-256 HMAC check)
 *   - META_PAGE_ACCESS_TOKEN  (Page Access Token with pages_messaging + pages_manage_engagement)
 *   - META_PAGE_ID            (Facebook Page ID to prevent self-reply loops)
 *   - META_CUSTOM_KEYWORDS_JSON (optional JSON array to add extra keywords without code deploy)
 */

const GRAPH_VERSION = 'v21.0';
const LINE_OA_URL = 'https://lin.ee/S8m3XSx';

export const DEFAULT_KEYWORDS = [
  {
    primary: 'แผน',
    aliases: ['แผนเทรด', 'แผนทอง', 'plan'],
    dmText:
      'ส่งแผนทองคำสด Trade Like a Boss ให้เรียบร้อยครับ\n\n' +
      'อัปเดตวันละ 3 รอบ (เช้า · ลอนดอน · หลังข่าว) พร้อมโซนสำคัญและราคาทองแท่งไทย 96.5%:\n' +
      'https://tlabgold.com/?p=plan\n\n' +
      'หากมีข้อสงสัยเพิ่มเติม สอบถามผมได้โดยตรงทาง LINE OA: ' + LINE_OA_URL,
    publicConfirm: 'ส่งแผนทองคำสดให้ทางแชท (Inbox) เรียบร้อยแล้วครับ เช็กกล่องข้อความได้เลย',
    publicFallback: 'ดูแผนทองคำสดอัปเดต 3 รอบได้ที่นี่เลยครับ: https://tlabgold.com/?p=plan',
  },
  {
    primary: 'ทอง',
    aliases: ['ราคาทอง', 'โซนทอง', 'ทองไทย'],
    dmText:
      'ส่งหน้าเช็กราคาทองแท่งไทย 96.5% สด + โซน XAU/USD ให้เรียบร้อยครับ:\n' +
      '• เทียบราคาแฟร์ทองแท่งไทย: https://tlabgold.com/?p=thai\n' +
      '• แผนที่โซนราคาสำคัญ: https://tlabgold.com/?p=map\n\n' +
      'หากมีข้อสงสัยเพิ่มเติม สอบถามผมได้โดยตรงทาง LINE OA: ' + LINE_OA_URL,
    publicConfirm: 'ส่งข้อมูลราคาทองแท่งไทยและโซนสำคัญไปทางแชท (Inbox) แล้วครับ',
    publicFallback: 'เช็กราคาทองแท่งไทย 96.5% และโซนสำคัญสดได้ที่: https://tlabgold.com/?p=thai',
  },
  {
    primary: 'GAMMA',
    aliases: ['แกมม่า', 'แกมมา'],
    dmText:
      'ส่งเช็กลิสต์โครงสร้างตลาด + แผนที่สภาพคล่องให้เรียบร้อยครับ:\n' +
      '• เช็กลิสต์ 4 ข้อก่อนเข้าเทรด: https://tlabgold.com/?p=gamma\n' +
      '• แผนที่โซนสำคัญ: https://tlabgold.com/?p=map\n\n' +
      'หากมีข้อสงสัย สอบถามเพิ่มเติมทาง LINE OA: ' + LINE_OA_URL,
    publicConfirm: 'ส่งเช็กลิสต์ให้ทางแชท (Inbox) เรียบร้อยแล้วครับ',
    publicFallback: 'ดูเช็กลิสต์ 4 ข้อก่อนเข้าเทรดได้ที่นี่ครับ: https://tlabgold.com/?p=gamma',
  },
  {
    primary: 'ข่าว',
    aliases: ['ปฏิทิน', 'ข่าวแดง', 'ข่าวทอง', 'news'],
    dmText:
      'ส่งเรดาร์ข่าวเด่นทองคำ + ปฏิทินเศรษฐกิจสำคัญของสัปดาห์นี้ให้ครับ:\n' +
      'https://tlabgold.com/?p=news\n\n' +
      'หากมีข้อสงสัย สอบถามผมโดยตรงทาง LINE OA: ' + LINE_OA_URL,
    publicConfirm: 'ส่งเรดาร์ข่าวและปฏิทินเศรษฐกิจไปทางแชท (Inbox) แล้วครับ',
    publicFallback: 'เช็กปฏิทินข่าวแดงและเรดาร์ข่าวทองคำสดได้ที่: https://tlabgold.com/?p=news',
  },
  {
    primary: 'เครื่องมือ',
    aliases: ['เว็บ', 'คำนวณ', 'lot', 'tools'],
    dmText:
      'ส่งชุดเครื่องมือเทรดทองคำฟรีบน TLaB OS ให้เรียบร้อยครับ (คำนวณ Lot / ATR / Prop Guard / แปลงทองไทย):\n' +
      'https://tlabgold.com/?p=tools&tool=lot\n\n' +
      'หากมีข้อสงสัย สอบถามเพิ่มเติมทาง LINE OA: ' + LINE_OA_URL,
    publicConfirm: 'ส่งลิงก์ชุดเครื่องมือคำนวณฟรีไปทางแชท (Inbox) แล้วครับ',
    publicFallback: 'ใช้งานชุดเครื่องมือคำนวณ Lot และทองไทยฟรีได้ที่: https://tlabgold.com/?p=tools&tool=lot',
  },
  {
    primary: 'YIELD',
    aliases: ['ยีลด์', 'บอนด์ยีลด์'],
    dmText:
      'ส่งหน้าสรุปความสัมพันธ์บอนด์ยีลด์ + โครงสร้างทองคำและแผนสดให้เรียบร้อยครับ:\n' +
      '• ภาพรวมและแผนที่โซน: https://tlabgold.com/?p=map\n' +
      '• แผนเทรดสด 3 รอบ: https://tlabgold.com/?p=plan\n\n' +
      'หากมีข้อสงสัย สอบถามผมโดยตรงทาง LINE OA: ' + LINE_OA_URL,
    publicConfirm: 'ส่งสรุปบอนด์ยีลด์และแผนทองคำไปทางแชท (Inbox) แล้วครับ',
    publicFallback: 'ดูสรุปโครงสร้างตลาดและแผนสดได้ที่: https://tlabgold.com/?p=map',
  },
];

export function matchKeyword(rawMessage, customRules = []) {
  const text = String(rawMessage || '').trim().toLowerCase();
  if (!text) return null;
  const rules = [...customRules, ...DEFAULT_KEYWORDS];
  for (const rule of rules) {
    const terms = [rule.primary, ...(rule.aliases || [])]
      .filter(Boolean)
      .map((t) => String(t).trim().toLowerCase());
    for (const term of terms) {
      if (!term) continue;
      // Exact word match for short ASCII words (lot, plan, news), substring match for Thai & >=4 chars
      if (/^[a-z0-9]+$/.test(term) && term.length <= 4) {
        const re = new RegExp(`(^|[^a-z0-9])${term}($|[^a-z0-9])`, 'i');
        if (re.test(text)) return rule;
      } else if (text.includes(term)) {
        return rule;
      }
    }
  }
  return null;
}

export async function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expectedHex = signatureHeader.slice(7).toLowerCase();
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const actualHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

async function graphPost(path, payload, accessToken, fetchImpl = fetch) {
  const res = await fetchImpl(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, access_token: accessToken }),
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { ok: res.ok, status: res.status, data };
}

export async function processCommentEvent(value, env, fetchImpl = fetch) {
  if (!value || value.item !== 'comment' || value.verb !== 'add') {
    return { skipped: true, reason: 'not_new_comment' };
  }
  const commentId = value.comment_id;
  const senderId = value.from?.id ? String(value.from.id) : '';
  const pageId = env.META_PAGE_ID ? String(env.META_PAGE_ID) : '';

  if (!commentId) return { skipped: true, reason: 'missing_comment_id' };
  if (pageId && senderId === pageId) return { skipped: true, reason: 'self_comment' };

  let customRules = [];
  if (env.META_CUSTOM_KEYWORDS_JSON) {
    try { customRules = JSON.parse(env.META_CUSTOM_KEYWORDS_JSON); } catch { customRules = []; }
  }

  const rule = matchKeyword(value.message, customRules);
  if (!rule) return { skipped: true, reason: 'no_keyword_match' };

  const token = env.META_PAGE_ACCESS_TOKEN;
  if (!token || !pageId) return { skipped: true, reason: 'missing_meta_credentials' };

  // 1. Instant Private Reply (DM into Messenger Inbox linked directly to the comment)
  const dmRes = await graphPost(
    `${pageId}/messages`,
    {
      recipient: { comment_id: commentId },
      message: { text: rule.dmText },
    },
    token,
    fetchImpl
  );

  // 2. Public confirmation if DM succeeded, else graceful Public Fallback with link
  const publicMsg = dmRes.ok ? rule.publicConfirm : rule.publicFallback;
  const pubRes = await graphPost(
    `${commentId}/comments`,
    { message: publicMsg },
    token,
    fetchImpl
  );

  return {
    matched: rule.primary,
    commentId,
    dmSent: dmRes.ok,
    publicReplied: pubRes.ok,
    mode: dmRes.ok ? 'private_reply_plus_confirm' : 'public_fallback',
  };
}

// GET /api/meta-webhook — Meta Webhook Verification Challenge
export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  if (mode === 'subscribe' && env.META_VERIFY_TOKEN && token === env.META_VERIFY_TOKEN) {
    return new Response(challenge || '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

// POST /api/meta-webhook — Real-Time Page Feed Comment Events
export async function onRequestPost(context) {
  const { request, env } = context;
  const rawBody = await request.text();
  const sig = request.headers.get('x-hub-signature-256') || '';

  const valid = await verifyMetaSignature(rawBody, sig, env.META_APP_SECRET || '');
  if (!valid) {
    return new Response('Invalid signature', { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }

  if (payload.object !== 'page' || !Array.isArray(payload.entry)) {
    return new Response('EVENT_IGNORED', { status: 200 });
  }

  const work = (async () => {
    for (const entry of payload.entry) {
      for (const change of entry.changes || []) {
        if (change.field === 'feed') {
          await processCommentEvent(change.value, env);
        }
      }
    }
  })();

  if (typeof context.waitUntil === 'function') {
    context.waitUntil(work);
  } else {
    await work;
  }

  return new Response('EVENT_RECEIVED', { status: 200 });
}