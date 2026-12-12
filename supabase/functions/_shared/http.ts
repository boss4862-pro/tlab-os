export const corsHeaders: Record<string, string> = {
  // Auth travels in headers (never cookies), so any origin may call; credentials are checked per function.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-tlab-sync-secret, x-mt5-token, x-mt5-worker-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function serve(handler: (req: Request) => Promise<Response>): void {
  Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ ok: false, detail: e.message }, e.status);
      console.error(e instanceof Error ? e.message : e);
      return json({ ok: false, detail: 'เกิดข้อผิดพลาดภายในระบบ' }, 500);
    }
  });
}

export function requireMethod(req: Request, method: 'GET' | 'POST'): void {
  if (req.method !== method) throw new HttpError(405, `ใช้ได้เฉพาะ ${method}`);
}

export async function readJson(req: Request, maxBytes = 64 * 1024): Promise<Record<string, any>> {
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > maxBytes) throw new HttpError(413, 'ข้อมูลใหญ่เกินกำหนด');
  try {
    const body = JSON.parse(raw || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
    return body;
  } catch {
    throw new HttpError(400, 'รูปแบบ JSON ไม่ถูกต้อง');
  }
}

export function bearer(req: Request): string {
  const h = req.headers.get('authorization') || '';
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : '';
}

/** Constant-time comparison (both sides are hashed first, so length is not revealed). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

export function requireEnv(name: string): string {
  const v = (Deno.env.get(name) || '').trim();
  if (!v) throw new HttpError(503, `ยังไม่ได้ตั้ง secret ${name} ใน Supabase`);
  return v;
}

/** Shared-secret check for machine callers. Short secrets are refused. */
export async function requireSharedSecret(supplied: string, envName: string): Promise<void> {
  const expected = requireEnv(envName);
  if (expected.length < 24) throw new HttpError(503, `secret ${envName} สั้นเกินไป (ต้องอย่างน้อย 24 ตัวอักษร)`);
  if (!supplied || !(await safeEqual(supplied, expected))) throw new HttpError(401, 'รหัสเชื่อมต่อไม่ถูกต้อง');
}
