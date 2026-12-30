"use client";

// ชุด "ประเภทงานของไฟล์" ที่ทุกกระดานใช้ร่วมกัน (lib/file-kinds · /api/flowchart/file-kinds)
// โหลดครั้งเดียวต่อการเปิดเว็บ + โหลดใหม่ทุกครั้งที่เปิดป๊อป (reload) · บันทึกแล้วกล่องบนจอเปลี่ยนตามทันที

import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { FileKind, FileKindSet } from "@/lib/file-kinds";

const API = "/api/flowchart/file-kinds";
type State = { set: FileKindSet | null; canEdit: boolean; error: string | null; loading: boolean };
const EMPTY: State = { set: null, canEdit: false, error: null, loading: false };
let state: State = EMPTY;
const subs = new Set<() => void>();
const put = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

export async function reloadFileKinds(): Promise<void> {
  if (state.loading) return;
  put({ loading: true, error: null });
  try {
    const r = await apiFetch(API);
    const j = await r.json();
    if (!r.ok || !j?.data) throw new Error(j?.error || "");
    put({ set: j.data as FileKindSet, canEdit: j.can_edit === true, loading: false });
  } catch (e) {
    put({ loading: false, error: (e as Error).message || tr("โหลดประเภทไฟล์ไม่สำเร็จ", "Could not load the file kinds") });
  }
}

/** บันทึกทั้งชุด — คืนข้อความผิดพลาด (null = สำเร็จ) · มีคนแก้ก่อน = โหลดชุดล่าสุดให้แล้วแจ้ง */
export async function saveFileKinds(kinds: FileKind[]): Promise<string | null> {
  try {
    const r = await apiFetch(API, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ base_rev: state.set?.rev ?? 0, kinds }) });
    const j = await r.json();
    if (j?.data) put({ set: j.data as FileKindSet });
    return r.ok ? null : j?.error || tr("บันทึกไม่สำเร็จ", "Could not save");
  } catch { return tr("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save, please try again"); }
}

/** enabled = กระดานมีกล่องแบบนี้ หรือกำลังเปิดป๊อป (กระดานอื่นไม่ต้องโหลด) */
export function useFileKinds(enabled: boolean): State {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => EMPTY);
  useEffect(() => { if (enabled && !state.set && !state.error) void reloadFileKinds(); }, [enabled]);
  return s;
}
