import assert from 'node:assert/strict';
import {
  matchKeyword,
  verifyMetaSignature,
  processCommentEvent,
  onRequestGet,
  onRequestPost,
} from '../frontend/functions/api/meta-webhook.js';

async function sign(body, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const buf = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return 'sha256=' + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// 1. Keyword matching across all 6 TLAB groups
assert.equal(matchKeyword('ขอ แผน ครับ').primary, 'แผน');
assert.equal(matchKeyword('ราคาทองวันนี้').primary, 'ทอง');
assert.equal(matchKeyword('gamma').primary, 'GAMMA');
assert.equal(matchKeyword('ปฏิทินข่าวสัปดาห์นี้').primary, 'ข่าว');
assert.equal(matchKeyword('ขอเครื่องมือคำนวณ lot').primary, 'เครื่องมือ');
assert.equal(matchKeyword('บอนด์ยีลด์').primary, 'YIELD');
assert.equal(matchKeyword('ขอบคุณครับพี่')?.primary ?? null, null);

// 2. GET webhook verification
const okGet = await onRequestGet({
  request: new Request('https://tlabgold.com/api/meta-webhook?hub.mode=subscribe&hub.verify_token=test_tok&hub.challenge=991122'),
  env: { META_VERIFY_TOKEN: 'test_tok' },
});
assert.equal(okGet.status, 200);
assert.equal(await okGet.text(), '991122');

const badGet = await onRequestGet({
  request: new Request('https://tlabgold.com/api/meta-webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=991122'),
  env: { META_VERIFY_TOKEN: 'test_tok' },
});
assert.equal(badGet.status, 403);

// 3. Signature verification
const body = JSON.stringify({ object: 'page', entry: [] });
const goodSig = await sign(body, 'my_secret');
assert.equal(await verifyMetaSignature(body, goodSig, 'my_secret'), true);
assert.equal(await verifyMetaSignature(body, goodSig, 'wrong_secret'), false);

// 4. Anti-loop: ignore Page's own comments
const selfRes = await processCommentEvent(
  { item: 'comment', verb: 'add', comment_id: 'c_1', from: { id: '999' }, message: 'แผน' },
  { META_PAGE_ID: '999', META_PAGE_ACCESS_TOKEN: 'tok' }
);
assert.equal(selfRes.skipped, true);
assert.equal(selfRes.reason, 'self_comment');

// 5. Instant DM + Public confirmation
const calls = [];
const mockOkFetch = async (url, opts) => {
  calls.push({ url, body: JSON.parse(opts.body) });
  return { ok: true, status: 200, json: async () => ({ id: 'ok' }) };
};
const dmRes = await processCommentEvent(
  { item: 'comment', verb: 'add', comment_id: 'c_123', from: { id: 'user_7' }, message: 'ขอ แผน หน่อยครับ' },
  { META_PAGE_ID: '999', META_PAGE_ACCESS_TOKEN: 'tok' },
  mockOkFetch
);
assert.equal(dmRes.mode, 'private_reply_plus_confirm');
assert.equal(calls.length, 2);
assert.equal(calls[0].body.recipient.comment_id, 'c_123');
assert.ok(calls[1].url.includes('/c_123/comments'));

// 6. Automatic public fallback if DM fails
const fbCalls = [];
let idx = 0;
const mockFallbackFetch = async (url, opts) => {
  fbCalls.push({ url, body: JSON.parse(opts.body) });
  idx++;
  return idx === 1
    ? { ok: false, status: 400, json: async () => ({ error: 'cannot_dm' }) }
    : { ok: true, status: 200, json: async () => ({ id: 'pub_ok' }) };
};
const fbRes = await processCommentEvent(
  { item: 'comment', verb: 'add', comment_id: 'c_456', from: { id: 'user_8' }, message: 'GAMMA' },
  { META_PAGE_ID: '999', META_PAGE_ACCESS_TOKEN: 'tok' },
  mockFallbackFetch
);
assert.equal(fbRes.mode, 'public_fallback');
assert.ok(fbCalls[1].body.message.includes('https://tlabgold.com/?p=gamma'));

// 7. POST rejects bad signature
const badPost = await onRequestPost({
  request: new Request('https://tlabgold.com/api/meta-webhook', {
    method: 'POST',
    headers: { 'x-hub-signature-256': 'sha256=deadbeef' },
    body,
  }),
  env: { META_APP_SECRET: 'my_secret' },
});
assert.equal(badPost.status, 401);

console.log('ALL 7 META WEBHOOK TESTS PASSED!');