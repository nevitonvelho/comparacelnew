"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AuthUser } from "@/lib/auth-user";
import { readSession, loginWithGoogle, updateSessionUser } from "@/lib/session-client";
import { endLaravelSession } from "@/lib/laravel-auth-client";

type Session = { user: AuthUser | null; loading: boolean; login: () => Promise<AuthUser>; logout: () => Promise<void> };
const Context = createContext<Session | null>(null);
export function authError(error: unknown): string {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "O login foi cancelado. Tente novamente quando quiser.";
  if (code === "auth/popup-blocked") return "Permita a janela de login no navegador e tente novamente.";
  if (code === "auth/unauthorized-domain") return "O login ainda não está disponível neste endereço.";
  if (code === "permission-denied") return "Não foi possível acessar seus itens. Tente novamente em instantes.";
  if (code === "auth/network-request-failed") return "Confira sua conexão e tente novamente.";
  return "Não foi possível concluir a operação. Tente novamente.";
}
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const version = useRef(0);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      const requestVersion = ++version.current;
      void readSession().then(current => {
        if (active && version.current === requestVersion) { updateSessionUser(current); setUser(current); }
      }).catch(() => {
        if (active && version.current === requestVersion) { updateSessionUser(null); setUser(null); }
      }).finally(() => { if (active && version.current === requestVersion) setLoading(false); });
    };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    const interval = window.setInterval(visible, 300000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; window.clearInterval(interval); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", visible); };
  }, []);
  async function login() {
    const account = await loginWithGoogle();
    ++version.current;
    updateSessionUser(account);
    setUser(account);
    setLoading(false);
    return account;
  }
  async function logout() {
    await endLaravelSession();
    ++version.current;
    updateSessionUser(null);
    setUser(null);
  }
  return <Context.Provider value={{ user, loading, login, logout }}>{children}</Context.Provider>;
}
export function useAuth() { const context = useContext(Context); if (!context) throw new Error("AuthProvider ausente"); return context; }
