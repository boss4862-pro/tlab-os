import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

// Both values are public by design (they ship in the browser bundle); data is protected by Row Level Security.
const URL_ENV = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
const KEY_ENV = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

export const supabase: SupabaseClient | null =
  URL_ENV && KEY_ENV
    ? createClient(URL_ENV, KEY_ENV, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
    : null;

export const isSupabaseConfigured = supabase !== null;

export const functionsBaseUrl = URL_ENV ? `${URL_ENV}/functions/v1` : '';

/** Where confirmation and magic links return to. */
export function authRedirectUrl(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL || '/'}`;
}

export async function currentSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

/** Calls an Edge Function with the signed-in user's session and surfaces the server's Thai message. */
export async function callFunction<T = any>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อระบบสมาชิก');
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const res = (error as any).context as Response | undefined;
    const detail = res && typeof res.json === 'function' ? await res.json().catch(() => null) : null;
    throw new Error(detail?.detail || detail?.message || error.message);
  }
  return data as T;
}
