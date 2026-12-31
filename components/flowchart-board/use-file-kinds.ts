"use client";

// ชุดกลางที่ทุกกระดานใช้ร่วมกัน: "file" = ประเภทงานของไฟล์ (lib/file-kinds) · "action" = รายการของกล่องงาน (lib/action-kinds) · "program" = ชื่อโปรแกรมที่พิมพ์เอง (lib/flow-programs)
// อ่าน/บันทึกผ่าน /api/flowchart/file-kinds?set=... · โหลดครั้งเดียวต่อการเปิดเว็บ + โหลดใหม่ทุกครั้งที่เปิดแผง (reload)
// บันทึกแล้วกล่องบนจอเปลี่ยนตามทันที

import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { KindSetName } from "@/lib/action-kinds";
import type { FileKind, FileKindSet } from "@/lib/file-kinds";

const api = (which: KindSetName) => (which === "file" ? "/api/flowchart/file-kinds" : `/api/flowchart/file-kinds?set=${which}`);
type State = { set: FileKindSet | null; canEdit: boolean; error: string | null; loading: boolean };
const EMPTY: State = { set: null, canEdit: false, error: null, loading: false };
const states: Record<KindSetName, State> = { file: EMPTY, action: EMPTY, program: EMPTY };
const subs = new Set<() => void>();
const put = (which: KindSetName, p: Partial<State>) => { states[which] = { ...states[which], ...p }; subs.forEach((f) => f()); };

export async function reloadFileKinds(which: KindSetName = "file"): Promise<void> {
  if (states[which].loading) return;
  put(which, { loading: true, error: null });
  try {
    const r = await apiFetch(api(which));
    const j = await r.json();
    if (!r.ok || !j?.data) throw new Error(j?.error || "");
    put(which, { set: j.data as FileKindSet, canEdit: j.can_edit === true, loading: false });
  } catch (e) {
    put(which, { loading: false, error: (e as Error).message || tr("โหลดรายการไม่สำเร็จ", "Could not load the list") });
  }
}

/** บันทึกทั้งชุด — คืนข้อความผิดพลาด (null = สำเร็จ) · มีคนแก้ก่อน = โหลดชุดล่าสุดให้แล้วแจ้ง */
export async function saveFileKinds(kinds: FileKind[], which: KindSetName = "file"): Promise<string | null> {
  try {
    const r = await apiFetch(api(which), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ base_rev: states[which].set?.rev ?? 0, kinds }) });
    const j = await r.json();
    if (j?.data) put(which, { set: j.data as FileKindSet });
    return r.ok ? null : j?.error || tr("บันทึกไม่สำเร็จ", "Could not save");
  } catch { return tr("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save, please try again"); }
}

/** enabled = กระดานมีกล่องแบบนี้ หรือกำลังเปิดแผง (กระดานอื่นไม่ต้องโหลด) */
export function useFileKinds(enabled: boolean, which: KindSetName = "file"): State {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => states[which], () => EMPTY);
  useEffect(() => { if (enabled && !states[which].set && !states[which].error) void reloadFileKinds(which); }, [enabled, which]);
  return s;
}
