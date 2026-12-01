import React, { createContext, useContext, useEffect, useState } from 'react';
import { getConfiguredBackendUrl, setAuthTokenProvider, setConfiguredBackendUrl } from './api';

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  email?: string;
  role: 'admin' | 'member';
  tier: 'boss' | 'pro' | 'free';
  mode?: 'backend' | 'local';
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAdmin: boolean;
  isMember: boolean;
  backendOnline: boolean;
  needsAdminSetup: boolean;
  hasLocalAdminPassphrase: boolean;
  modalOpen: boolean;
  modalInitialTab: 'login' | 'register' | 'admin';
  openAuthModal: (tab?: 'login' | 'register' | 'admin') => void;
  closeAuthModal: () => void;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (username: string, password: string, displayName: string, email: string) => Promise<{ ok: boolean; error?: string }>;
  setupAdmin: (username: string, password: string, displayName: string) => Promise<{ ok: boolean; error?: string }>;
  unlockLocalAdmin: (passphrase: string, createIfUnset?: boolean) => Promise<{ ok: boolean; error?: string }>;
  updateBackendUrl: (url: string) => Promise<void>;
  logout: () => void;
}

const SS_TOKEN = 'tlab_auth_token_v2';
const SS_USER = 'tlab_auth_user_v2';
const LS_LOCAL_ADMIN_HASH = 'tlab_local_admin_hash_v2';
const LS_LOCAL_MEMBERS = 'tlab_local_members_v2';

async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(SS_TOKEN);
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const raw = sessionStorage.getItem(SS_USER);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [backendOnline, setBackendOnline] = useState(false);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<'login' | 'register' | 'admin'>('login');
  const [hasLocalAdminPassphrase, setHasLocalAdminPassphrase] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(LS_LOCAL_ADMIN_HASH));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setAuthTokenProvider(() => token);
  }, [token]);

  const persistSession = (nextToken: string | null, nextUser: AuthUser | null) => {
    setToken(nextToken);
    setUser(nextUser);
    setAuthTokenProvider(() => nextToken);
    try {
      if (nextToken) sessionStorage.setItem(SS_TOKEN, nextToken);
      else sessionStorage.removeItem(SS_TOKEN);
      if (nextUser) sessionStorage.setItem(SS_USER, JSON.stringify(nextUser));
      else sessionStorage.removeItem(SS_USER);
    } catch {
      // ignore storage restrictions
    }
  };

  const probeBackendAuth = async (overrideBase?: string) => {
    const base = overrideBase !== undefined ? overrideBase : getConfiguredBackendUrl();
    const isGhPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
    if (isGhPages && !base) {
      setBackendOnline(false);
      setNeedsAdminSetup(false);
      return false;
    }
    try {
      const headers: Record<string, string> = {};
      if (token && !token.startsWith('local:')) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(`${base}/api/auth/status`, { headers });
      if (!res.ok) throw new Error('offline');
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) throw new Error('non-json');
      const data = await res.json();
      setBackendOnline(Boolean(data.backend_online));
      setNeedsAdminSetup(Boolean(data.needs_admin_setup));
      if (data.authenticated && data.user) {
        persistSession(token, { ...data.user, mode: 'backend' });
      } else if (user?.mode === 'backend') {
        persistSession(null, null);
      }
      return true;
    } catch {
      setBackendOnline(false);
      setNeedsAdminSetup(false);
      return false;
    }
  };

  useEffect(() => {
    probeBackendAuth();
  }, []);

  const openAuthModal = (tab: 'login' | 'register' | 'admin' = 'login') => {
    setModalInitialTab(tab);
    setModalOpen(true);
  };

  const closeAuthModal = () => setModalOpen(false);

  const updateBackendUrl = async (url: string) => {
    setConfiguredBackendUrl(url);
    await probeBackendAuth(url.trim().replace(/\/$/, ''));
  };

  const login = async (username: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    const uname = username.trim().toLowerCase();
    if (!uname || !password) return { ok: false, error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน' };

    if (backendOnline) {
      try {
        const base = getConfiguredBackendUrl();
        const res = await fetch(`${base}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: uname, password }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.detail || 'เข้าสู่ระบบไม่สำเร็จ' };
        persistSession(data.access_token, { ...data.user, mode: 'backend' });
        setModalOpen(false);
        return { ok: true };
      } catch {
        return { ok: false, error: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' };
      }
    }

    // Static GitHub Pages local Member sign-in (never grants admin)
    try {
      const members = JSON.parse(localStorage.getItem(LS_LOCAL_MEMBERS) || '[]') as any[];
      const pwHash = await sha256Hex(`tlab_member:${uname}:${password}`);
      const found = members.find((m) => m.username === uname && m.password_hash === pwHash);
      if (!found) {
        return { ok: false, error: 'ไม่พบบัญชีสมาชิกในเครื่องนี้ (หากยังไม่มีบัญชี กดแท็บ สมัครสมาชิก ได้เลยครับ)' };
      }
      persistSession(`local:member:${uname}`, {
        id: found.id,
        username: found.username,
        display_name: found.display_name,
        email: found.email || '',
        role: 'member',
        tier: 'free',
        mode: 'local',
      });
      setModalOpen(false);
      return { ok: true };
    } catch {
      return { ok: false, error: 'ไม่สามารถตรวจสอบบัญชีได้' };
    }
  };

  const register = async (
    username: string,
    password: string,
    displayName: string,
    email: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const uname = username.trim().toLowerCase();
    if (uname.length < 3 || password.length < 6) {
      return { ok: false, error: 'ชื่อผู้ใช้ต้องอย่างน้อย 3 ตัวอักษร และรหัสผ่านอย่างน้อย 6 ตัวอักษร' };
    }
    if (backendOnline) {
      try {
        const base = getConfiguredBackendUrl();
        const res = await fetch(`${base}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: uname, password, display_name: displayName.trim() || uname, email: email.trim() }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.detail || 'สมัครสมาชิกไม่สำเร็จ' };
        persistSession(data.access_token, { ...data.user, mode: 'backend' });
        setModalOpen(false);
        return { ok: true };
      } catch {
        return { ok: false, error: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' };
      }
    }

    try {
      const members = JSON.parse(localStorage.getItem(LS_LOCAL_MEMBERS) || '[]') as any[];
      if (members.some((m) => m.username === uname)) {
        return { ok: false, error: 'ชื่อผู้ใช้นี้มีอยู่แล้ว' };
      }
      const pwHash = await sha256Hex(`tlab_member:${uname}:${password}`);
      const next = {
        id: Date.now(),
        username: uname,
        display_name: displayName.trim() || uname,
        email: email.trim(),
        password_hash: pwHash,
      };
      members.push(next);
      localStorage.setItem(LS_LOCAL_MEMBERS, JSON.stringify(members));
      persistSession(`local:member:${uname}`, {
        id: next.id,
        username: next.username,
        display_name: next.display_name,
        email: next.email,
        role: 'member',
        tier: 'free',
        mode: 'local',
      });
      setModalOpen(false);
      return { ok: true };
    } catch {
      return { ok: false, error: 'ไม่สามารถบันทึกบัญชีสมาชิกได้' };
    }
  };

  const setupAdmin = async (
    username: string,
    password: string,
    displayName: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!backendOnline) return { ok: false, error: 'ต้องเชื่อมต่อเซิร์ฟเวอร์ Backend ก่อนสร้างบัญชี Admin บนคลาวด์' };
    try {
      const base = getConfiguredBackendUrl();
      const res = await fetch(`${base}/api/auth/setup-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim().toLowerCase(), password, display_name: displayName.trim() || 'Boss Admin' }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.detail || 'ตั้งค่า Admin ไม่สำเร็จ' };
      setNeedsAdminSetup(false);
      persistSession(data.access_token, { ...data.user, mode: 'backend' });
      setModalOpen(false);
      return { ok: true };
    } catch {
      return { ok: false, error: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' };
    }
  };

  const unlockLocalAdmin = async (passphrase: string, createIfUnset = false): Promise<{ ok: boolean; error?: string }> => {
    const clean = passphrase.trim();
    if (clean.length < 8) {
      return { ok: false, error: 'รหัสผ่าน Boss Admin ต้องมีอย่างน้อย 8 ตัวอักษร' };
    }
    try {
      const storedHash = localStorage.getItem(LS_LOCAL_ADMIN_HASH);
      const digest = await sha256Hex(`tlab_boss_vault_v2:${clean}`);
      if (!storedHash) {
        if (!createIfUnset) {
          return { ok: false, error: 'ยังไม่ได้ตั้งรหัสผ่าน Boss Admin บนอุปกรณ์นี้' };
        }
        localStorage.setItem(LS_LOCAL_ADMIN_HASH, digest);
        setHasLocalAdminPassphrase(true);
      } else if (storedHash !== digest) {
        return { ok: false, error: 'รหัสผ่าน Boss Admin ไม่ถูกต้อง' };
      }
      persistSession('local:admin', {
        id: 1,
        username: 'boss',
        display_name: 'Boss Admin (Local Vault)',
        role: 'admin',
        tier: 'boss',
        mode: 'local',
      });
      setModalOpen(false);
      return { ok: true };
    } catch {
      return { ok: false, error: 'เบราว์เซอร์ไม่อนุญาตให้เข้าถึง Local Vault' };
    }
  };

  const logout = () => {
    persistSession(null, null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAdmin: user?.role === 'admin',
        isMember: Boolean(user),
        backendOnline,
        needsAdminSetup,
        hasLocalAdminPassphrase,
        modalOpen,
        modalInitialTab,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        setupAdmin,
        unlockLocalAdmin,
        updateBackendUrl,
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
