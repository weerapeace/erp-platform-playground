"use client";
/**
 * ↹ กด Tab ใช้ข้อความตัวอย่าง (ของกลาง · เจ้าของเลือก 2026-12-13 — Tab ไม่ใช่ Ctrl+Enter เพราะ Ctrl+Enter = "ส่ง" อยู่ ~18 จุด)
 *   ช่องว่าง + มีตัวอย่างที่ใช้ได้จริง (เปิดเป็นรายช่อง · ไม่ใช่คำใบ้อย่าง "พิมพ์เพื่อค้นหา…") → กด Tab = ใส่ตัวอย่างลงช่อง
 *   ช่องมีข้อความแล้ว = Tab ทำงานปกติ (ไปช่องถัดไป) · ตอนโฟกัสและว่าง โชว์ป้ายเล็ก "Tab ↹ ใช้ข้อความนี้"
 *   มือถือ (จอสัมผัส) = ปุ่มเล็ก "ใช้ตัวอย่าง" แทน · Ctrl+Z ย้อนได้ (ใส่ผ่าน insertText ของเบราว์เซอร์ = อยู่ในประวัติย้อนกลับของช่อง)
 *   ใช้:  <ERPInput example="..." /> · <ERPTextarea example="..." /> (components/form)
 *         ช่องเขียนเอง: const tf = useTabFill({ value, example }) → <input {...tf.bind} /> + <TabFillHint {...tf.hint} />
 *   doc: docs/tab-fill.md
 */
import { useCallback, useEffect, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useT } from "@/components/i18n";

type El = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

/** ใส่ข้อความแทนทั้งช่อง แบบที่ Ctrl+Z ย้อนได้ (insertText) — เบราว์เซอร์ไม่รองรับ = ตั้งค่าแล้วยิง input event */
export function insertUndoable(el: El, text: string): void {
  el.focus();
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    el.select();
    if (document.execCommand?.("insertText", false, text)) return;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  const sel = window.getSelection();
  if (sel) { const r = document.createRange(); r.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(r); }
  if (!document.execCommand?.("insertText", false, text)) { el.textContent = text; el.dispatchEvent(new Event("input", { bubbles: true })); }
}

/** จอสัมผัส (มือถือ/แท็บเล็ต) — ไม่มีปุ่ม Tab ให้กด */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(pointer: coarse)");
    const on = () => setCoarse(mq.matches);
    on(); mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return coarse;
}

export type TabFillOpts = {
  value: string;
  /** ตัวอย่างที่ใส่ได้จริง (ว่าง/ไม่ส่ง = ปิด) */
  example?: string | null;
  /** ใส่เอง (เช่น ช่องที่มีไอคอนจริง) — ไม่ส่ง = insertUndoable */
  fill?: (el: El, example: string) => void;
  onKeyDown?: (e: KeyboardEvent<El>) => void;
  onFocus?: (e: FocusEvent<El>) => void;
  onBlur?: (e: FocusEvent<El>) => void;
};

export function useTabFill({ value, example, fill, onKeyDown, onFocus, onBlur }: TabFillOpts) {
  const [focused, setFocused] = useState(false);
  const [target, setTarget] = useState<El | null>(null);
  const ex = (example ?? "").trim() ? example! : "";
  const empty = !value.trim();
  const doFill = useCallback((el: El | null) => { if (el && ex) (fill ?? insertUndoable)(el, ex); }, [ex, fill]);
  const bind = {
    onKeyDown: (e: KeyboardEvent<El>) => {
      if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && empty && ex && !e.nativeEvent.isComposing) { e.preventDefault(); doFill(e.currentTarget); return; }
      onKeyDown?.(e);
    },
    onFocus: (e: FocusEvent<El>) => { setFocused(true); setTarget(e.currentTarget); onFocus?.(e); },
    onBlur: (e: FocusEvent<El>) => { setFocused(false); onBlur?.(e); },
  };
  return { bind, hint: { show: focused && empty && !!ex, onUse: () => doFill(target) }, fill: doFill, active: !!ex && empty };
}

/** ป้าย "Tab ↹ ใช้ข้อความนี้" (PC) · ปุ่ม "ใช้ตัวอย่าง" (มือถือ) — วางมุมขวาล่างของกล่องที่ position: relative */
export function TabFillHint({ show, onUse, className = "" }: { show: boolean; onUse: () => void; className?: string }) {
  const t = useT();
  const coarse = useCoarsePointer();
  if (!show) return null;
  return coarse ? (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onUse}
      className={`absolute right-1.5 bottom-1.5 z-10 h-7 px-2.5 rounded-full bg-amber-500 text-white text-[11.5px] shadow-sm ${className}`}>
      {t("ใช้ตัวอย่าง", "Use example")}
    </button>
  ) : (
    <span className={`pointer-events-none absolute right-1.5 bottom-1.5 z-10 inline-flex items-center gap-1 h-5 px-1.5 rounded bg-slate-100 text-slate-500 text-[10.5px] ${className}`}>
      <kbd className="font-sans font-semibold text-slate-600">Tab ↹</kbd>{t("ใช้ข้อความนี้", "use this text")}
    </span>
  );
}
