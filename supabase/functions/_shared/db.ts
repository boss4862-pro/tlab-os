import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { bearer, HttpError } from './http.ts';

function serviceKey(): string {
  const dict = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (dict) {
    try {
      const key = JSON.parse(dict)?.default;
      if (key) return String(key);
    } catch {
      // fall through to the legacy variable
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  throw new HttpError(503, 'ไม่พบคีย์ฝั่งเซิร์ฟเวอร์ของ Supabase');
}

/** Server-side client. Bypasses RLS, so call it only after the caller has been authenticated. */
export function serviceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) throw new HttpError(503, 'ไม่พบ SUPABASE_URL');
  return createClient(url, serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function requireAdmin(req: Request): Promise<{ db: SupabaseClient; userId: string }> {
  const token = bearer(req);
  if (!token) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ');
  const db = serviceClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  const { data: profile } = await db.from('profiles').select('role, is_active').eq('id', data.user.id).maybeSingle();
  if (!profile || profile.role !== 'admin' || !profile.is_active) throw new HttpError(403, 'เฉพาะผู้ดูแลระบบเท่านั้น');
  return { db, userId: data.user.id };
}
