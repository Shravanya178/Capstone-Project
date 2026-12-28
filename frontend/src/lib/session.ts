"use client";

import { useEffect, useState } from "react";

export type Role = "oncologist" | "diagnostics";
export interface Session { token: string; user: { name: string; role: Role } }

const KEY = "cdss_session";
const EVENT = "cdss_session_changed";

/** Kept for the browser tab only, so closing it signs the user out. */
export const readSession = (): Session | null => {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(window.sessionStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
};

export function saveSession(session: Session | null) {
  if (session) window.sessionStorage.setItem(KEY, JSON.stringify(session));
  else window.sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

export const homeFor = (role: Role) => (role === "oncologist" ? "/dashboard" : "/upload");

/** undefined while the browser is being read, null when signed out. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setSession(readSession());
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);
  return session;
}
