import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { authRedirectUrl, isSupabaseConfigured, supabase } from './lib/supabase';

export interface AuthUser {
  id: string;
  display_name: string;
  email: string;
  role: 'admin' | 'member';
  tier: 'boss' | 'pro' | 'free';
}

export type AuthTab = 'login' | 'register' | 'magic' | 'password';
export interface AuthResult {
  ok: boolean;
  error?: string;
  notice?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAdmin: boolean;
  isMember: boolean;
  configured: boolean;
  modalOpen: boolean;
  modalInitialTab: AuthTab;
  openAuthModal: (tab?: AuthTab) => void;
  closeAuthModal: () => void;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (email: string, password: string, displayName: string) => Promise<AuthResult>;
  sendMagicLink: (email: string) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (password: string) => Promise<AuthResult>;
  logout: () => void;
}

const NOT_CONFIGURED: AuthResult = { ok: false, error: 'ระบบสมาชิกยังไม่พร้อมใช้งานบนเว็บที่อยู่นี้' };
const MIN_PASSWORD = 8;

// Keys written by the old browser-only sign-in. They hold no usable session and are removed once.
const LEGACY_KEYS = ['tlab_auth_token_v2', 'tlab_auth_user_v2', 'tlab_local_admin_hash_v2', 'tlab_local_members_v2', 'tlab_backend_url'];

function removeLegacyAuth() {
  try {
    for (const key of LEGACY_KEYS) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
  } catch {
    // storage may be blocked
  }
}

function thaiAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
  if (m.includes('email not confirmed')) return 'ยังไม่ได้ยืนยันอีเมล กรุณากดลิงก์ในอีเมลก่อนเข้าสู่ระบบ';
  if (m.includes('already registered') || m.includes('already been registered')) return 'อีเมลนี้สมัครสมาชิกไว้แล้ว';
  if (m.includes('rate limit') || m.includes('security purposes')) return 'ส่งอีเมลถี่เกินไป กรุณารอสักครู่แล้วลองใหม่';
  if (m.includes('not authorized')) return 'ระบบยังส่งอีเมลไปยังที่อยู่นี้ไม่ได้ กรุณาติดต่อผู้ดูแล';
  if (m.includes('signups not allowed')) return 'ยังไม่พบบัญชีนี้ หรือปิดรับสมัครชั่วคราว';
  if (m.includes('password')) return `รหัสผ่านไม่ผ่านเงื่อนไข (อย่างน้อย ${MIN_PASSWORD} ตัวอักษร และต้องไม่ใช่รหัสเดิม)`;
  if (m.includes('fetch') || m.includes('network')) return 'เชื่อมต่อระบบสมาชิกไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ต';
  return `ทำรายการไม่สำเร็จ: ${message}`;
}

/** Role and tier come only from the profiles table; sign-up metadata is never trusted for permissions. */
async function loadUser(session: Session): Promise<AuthUser | 'disabled'> {
  const email = session.user.email || '';
  const fallbackName = String(session.user.user_metadata?.display_name || email.split('@')[0] || 'สมาชิก');
  const { data } = await supabase!
    .from('profiles')
    .select('display_name, role, tier, is_active')
    .eq('id', session.user.id)
    .maybeSingle();
  if (data && data.is_active === false) return 'disabled';
  return {
    id: session.user.id,
    email,
    display_name: data?.display_name || fallbackName,
    role: data?.role === 'admin' ? 'admin' : 'member',
    tier: data?.tier === 'boss' || data?.tier === 'pro' ? data.tier : 'free',
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<AuthTab>('login');

  useEffect(() => {
    removeLegacyAuth();
    if (!supabase) return;
    // The first event (INITIAL_SESSION) restores a saved session after a reload.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') {
        setModalInitialTab('password');
        setModalOpen(true);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // The profile is read outside the auth callback, where calling the client again would deadlock.
  const userId = session?.user.id;
  useEffect(() => {
    if (!session) {
      setUser(null);
      return;
    }
    let cancelled = false;
    loadUser(session)
      .then((next) => {
        if (cancelled) return;
        if (next === 'disabled') {
          supabase!.auth.signOut().catch(() => {});
          setUser(null);
          return;
        }
        setUser(next);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });
    return () => {
      cancelled = true;
    };
    // A token refresh keeps the same user, so the profile is only re-read when the account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const openAuthModal = (tab: AuthTab = 'login') => {
    setModalInitialTab(tab);
    setModalOpen(true);
  };
  const closeAuthModal = () => setModalOpen(false);

  const login = async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) return NOT_CONFIGURED;
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { ok: false, error: thaiAuthError(error.message) };
    if ((await loadUser(data.session)) === 'disabled') {
      await supabase.auth.signOut();
      return { ok: false, error: 'บัญชีนี้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแล' };
    }
    setModalOpen(false);
    return { ok: true };
  };

  const register = async (email: string, password: string, displayName: string): Promise<AuthResult> => {
    if (!supabase) return NOT_CONFIGURED;
    if (password.length < MIN_PASSWORD) return { ok: false, error: `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD} ตัวอักษร` };
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: displayName.trim() }, emailRedirectTo: authRedirectUrl() },
    });
    if (error) return { ok: false, error: thaiAuthError(error.message) };
    if (data.session) {
      setModalOpen(false);
      return { ok: true };
    }
    return { ok: true, notice: 'ส่งลิงก์ยืนยันไปที่อีเมลแล้ว กดลิงก์นั้นเพื่อเปิดใช้บัญชี (หากเคยสมัครแล้ว ให้ใช้แท็บเข้าสู่ระบบ)' };
  };

  const sendMagicLink = async (email: string): Promise<AuthResult> => {
    if (!supabase) return NOT_CONFIGURED;
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: authRedirectUrl(), shouldCreateUser: false },
    });
    if (error) return { ok: false, error: thaiAuthError(error.message) };
    return { ok: true, notice: 'ส่งลิงก์เข้าสู่ระบบไปที่อีเมลแล้ว' };
  };

  const requestPasswordReset = async (email: string): Promise<AuthResult> => {
    if (!supabase) return NOT_CONFIGURED;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: authRedirectUrl() });
    if (error) return { ok: false, error: thaiAuthError(error.message) };
    return { ok: true, notice: 'ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว' };
  };

  const updatePassword = async (password: string): Promise<AuthResult> => {
    if (!supabase) return NOT_CONFIGURED;
    if (password.length < MIN_PASSWORD) return { ok: false, error: `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD} ตัวอักษร` };
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { ok: false, error: thaiAuthError(error.message) };
    return { ok: true, notice: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' };
  };

  const logout = () => {
    setUser(null);
    // Local scope signs this device out even when the network is down.
    supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin: user?.role === 'admin',
        isMember: Boolean(user),
        configured: isSupabaseConfigured,
        modalOpen,
        modalInitialTab,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        sendMagicLink,
        requestPasswordReset,
        updatePassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
