"use client";

/** ↩️ ร่างของตัวแก้เทมเพลต + ย้อนกลับ/ทำซ้ำ (ของเดิม useHistory) · เปลี่ยนขนาดที่ดูหรือขนาดที่จะส่ง ไม่นับเป็นก้าว */
import { useEffect, useRef } from "react";
import { useHistory } from "@/components/design-library/pin-shortcuts";
import { shortcutKey } from "@/lib/shortcut-key";
import type { Draft } from "./detail-parts";

const VIEW: (keyof Draft)[] = ["size_key", "send", "jobId"];
export function useEditorDraft(draft: Draft, onDraft: (d: Draft) => void, /** คำของขนาดที่ดูอยู่ (หัวเรื่องแต่ละขนาดแบ่งบรรทัดไม่เท่ากัน) */ fit: (d: Draft) => Draft = (d) => d) {
  // อัปโหลด/ตัดพื้นใช้เวลา ผู้ใช้อาจแก้อย่างอื่นไปแล้ว → เขียนทับจากค่าล่าสุดเสมอ
  const cur = useRef(draft); cur.current = draft;
  const h = useHistory<Draft>();
  const put = (d: Draft) => { cur.current = d; onDraft(d); };
  const set = (p: Partial<Draft>) => { if (!("size_key" in p) && Object.keys(p).some((k) => !VIEW.includes(k as keyof Draft))) h.record(cur.current); put({ ...cur.current, ...p }); };
  const back = (d: Draft | null) => { if (d) put(fit({ ...d, size_key: cur.current.size_key, send: cur.current.send, jobId: cur.current.jobId })); };
  return { cur, set, hist: { undo: () => back(h.undo(cur.current)), redo: () => back(h.redo(cur.current)), canUndo: h.canUndo(), canRedo: h.canRedo() } };
}

const typing = (x: EventTarget | null) => { const e = x as HTMLElement | null; return !!e?.tagName && (e.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.tagName)); };
/** ปุ่มลัด: Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z · ที่เหลือส่งให้หน้านั้นเอง (คืน true = จัดการแล้ว) · ไม่ทำงานตอนพิมพ์หรือมีป๊อปเปิดทับ */
export function useEditorKeys(hist: { undo: () => void; redo: () => void }, more?: (key: string, e: KeyboardEvent) => boolean, on = true) {
  const ref = useRef({ hist, more }); ref.current = { hist, more };
  useEffect(() => {
    if (!on) return;
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing(e.target) || document.querySelector('[data-erp-modal], [role="dialog"]')) return;
      const k = shortcutKey(e), ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.altKey && k === "z") { e.preventDefault(); if (e.shiftKey) ref.current.hist.redo(); else ref.current.hist.undo(); return; }
      if (ctrl && !e.altKey && k === "y") { e.preventDefault(); ref.current.hist.redo(); return; }
      if (ref.current.more?.(ctrl ? `ctrl+${k}` : e.key, e)) e.preventDefault();
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [on]);
}
