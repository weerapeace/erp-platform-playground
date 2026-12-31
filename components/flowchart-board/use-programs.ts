"use client";

// รายชื่อโปรแกรมในระบบ (/api/flowchart/programs) ให้กล่อง "โปรแกรม" · โหลดครั้งเดียวต่อการเปิดเว็บ + โหลดใหม่ตอนเปิดแผงเลือก

import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";
import type { FlowProgram } from "@/lib/flow-programs";
import { tr } from "@/lib/lang";

type State = { list: FlowProgram[] | null; error: string | null; loading: boolean };
const EMPTY: State = { list: null, error: null, loading: false };
let state: State = EMPTY;
const subs = new Set<() => void>();
const put = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

export async function reloadPrograms(): Promise<void> {
  if (state.loading) return;
  put({ loading: true, error: null });
  try {
    const r = await apiFetch("/api/flowchart/programs");
    const j = await r.json();
    if (!r.ok || !Array.isArray(j?.data)) throw new Error(j?.error || "");
    put({ list: j.data as FlowProgram[], loading: false });
  } catch (e) {
    put({ loading: false, error: (e as Error).message || tr("โหลดรายชื่อโปรแกรมไม่สำเร็จ", "Could not load the programs") });
  }
}

export function usePrograms(enabled: boolean): State {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => EMPTY);
  useEffect(() => { if (enabled && !state.list && !state.error) void reloadPrograms(); }, [enabled]);
  return s;
}
