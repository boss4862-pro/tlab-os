import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Visual = 'editorial' | 'terminal';
export type Theme = 'light' | 'dark';
export type Persona = 'thai' | 'xau';

interface Prefs {
  visual: Visual;
  theme: Theme;
  persona: Persona;
  /** Effective theme: the terminal skin is always dark. */
  effectiveTheme: Theme;
  setVisual: (v: Visual) => void;
  toggleVisual: () => void;
  setTheme: (t: Theme) => void;
  setPersona: (p: Persona) => void;
}

const K_VISUAL = 'tlab_v7_visual';
const K_THEME = 'tlab_v7_theme';
const K_PERSONA = 'tlab_v7_persona';

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    if (v && (allowed as readonly string[]).includes(v)) return v as T;
  } catch {
    // ignore
  }
  return fallback;
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

const Ctx = createContext<Prefs | null>(null);

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  // Defaults: Clean Editorial Finance · light · Thai bar-gold persona
  const [visual, setVisualState] = useState<Visual>(() => read<Visual>(K_VISUAL, ['editorial', 'terminal'], 'editorial'));
  const [theme, setThemeState] = useState<Theme>(() => read<Theme>(K_THEME, ['light', 'dark'], 'light'));
  const [persona, setPersonaState] = useState<Persona>(() => read<Persona>(K_PERSONA, ['thai', 'xau'], 'thai'));

  const effectiveTheme: Theme = visual === 'terminal' ? 'dark' : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-visual', visual);
    root.setAttribute('data-theme', effectiveTheme);
    root.setAttribute('data-persona', persona);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', visual === 'terminal' ? '#050608' : effectiveTheme === 'dark' ? '#0f1012' : '#f7f7f4');
  }, [visual, effectiveTheme, persona]);

  const setVisual = useCallback((v: Visual) => {
    setVisualState(v);
    write(K_VISUAL, v);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    write(K_THEME, t);
  }, []);
  const setPersona = useCallback((p: Persona) => {
    setPersonaState(p);
    write(K_PERSONA, p);
  }, []);

  const value = useMemo<Prefs>(
    () => ({
      visual,
      theme,
      persona,
      effectiveTheme,
      setVisual,
      toggleVisual: () => setVisual(visual === 'editorial' ? 'terminal' : 'editorial'),
      setTheme,
      setPersona,
    }),
    [visual, theme, persona, effectiveTheme, setVisual, setTheme, setPersona]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): Prefs {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePrefs must be used inside PrefsProvider');
  return v;
}
