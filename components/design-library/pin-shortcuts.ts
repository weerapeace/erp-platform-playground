"use client";

/**
 * 📚 Design Library — คีย์ลัดของจุดบนรูป + ย้อนกลับ (รอบ 7 · เจ้าของเลือก 2026-11-14)
 *   Delete / Backspace = ลบจุดที่เลือก · Ctrl+C / Ctrl+V = คัดลอก-วาง (ผ่านคลิปบอร์ด → วางข้ามสูตร/ข้ามแท็บได้)
 *   Ctrl+D = ทำซ้ำ · ลูกศร = ขยับทีละ 0.5% (Shift = 2%) · Ctrl+Z = ย้อน · Ctrl+Shift+Z / Ctrl+Y = ทำซ้ำที่ย้อน · Esc = ปิดป๊อปจุด
 *   (Alt+ลากจุด = ทำซ้ำ อยู่ใน Stage ของ recipe-editor)
 * ไม่ทำงานตอนพิมพ์ในช่อง หรือมีป๊อปอัป/หน้าต่างเต็มจอเปิดทับ (ปล่อยให้ตัวนั้นใช้ Delete/Esc ของมันเอง)
 * คัดลอก/วางใช้ event copy/paste ของเบราว์เซอร์ (อ่านคลิปบอร์ดได้โดยไม่ต้องขอสิทธิ์) · ตัวอักษรใช้ shortcutKey (คีย์บอร์ดไทยก็ได้)
 * รอบ 8: ทำงานกับ "จุดที่เลือกทั้งหมด" (targets — Shift+คลิก / ลากคลุม เลือกหลายจุด) · คัดลอก/วางได้ทีละหลายจุด
 */
import { useEffect, useRef } from "react";
import { shortcutKey } from "@/lib/shortcut-key";
import { pinsFromClipboard, pinsToClipboard, type Pin, type PinCopy } from "@/lib/design-library";

/** ประวัติไว้ย้อนกลับ — แก้ต่อเนื่องภายใน 0.6 วิ (ลากจุด/พิมพ์โน้ต) นับเป็นครั้งเดียว · เก็บ 60 ครั้ง */
export function useHistory<T>() {
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const lastAt = useRef(0);
  return useRef({
    record(prev: T) {
      const now = Date.now();
      if (!past.current.length || now - lastAt.current > 600) {
        past.current.push(prev);
        if (past.current.length > 60) past.current.shift();
      }
      lastAt.current = now;
      future.current = [];
    },
    undo(cur: T): T | null {
      const p = past.current.pop();
      if (p === undefined) return null;
      future.current.push(cur); lastAt.current = 0;
      return p;
    },
    redo(cur: T): T | null {
      const n = future.current.pop();
      if (n === undefined) return null;
      past.current.push(cur); lastAt.current = 0;
      return n;
    },
    reset() { past.current = []; future.current = []; lastAt.current = 0; },
    /** มีให้ย้อน/ทำซ้ำไหม (ปุ่มย้อนกลับ/ทำซ้ำ — อ่านตอน render หลังแก้ค่าแล้ว) */
    canUndo() { return past.current.length > 0; },
    canRedo() { return future.current.length > 0; },
  }).current;
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
};
/** มีป๊อปอัปกลาง / หน้าต่างเต็มจอ (แผงผ้า z-140) เปิดทับอยู่ไหม */
const overlayOpen = () => typeof document !== "undefined" && !!document.querySelector('[data-erp-modal], [role="dialog"], [class*="z-[140]"]');
const hasTextSelection = () => (typeof window !== "undefined" ? (window.getSelection()?.toString() ?? "").length > 0 : false);

export function usePinShortcuts(o: {
  enabled: boolean;          // มีสิทธิ์แก้ (ดูอย่างเดียว = ใช้แค่ Esc / คัดลอก)
  canEdit: boolean;
  /** จุดที่เลือก (ดัชนีในสูตร) — ว่าง = ไม่มี */
  targets: number[];
  /** มีอะไรให้ Esc ยกเลิกไหม (เลือกจุดอยู่ / กำลังปักส่วนเสริม) */
  escActive: boolean;
  pins: Pin[];               // จุดตามชุดสีที่ดูอยู่ (คัดลอกของที่เห็น)
  onDelete: (idx: number[]) => void;
  onPaste: (p: PinCopy[]) => void;
  onDuplicate: (idx: number[]) => void;
  onNudge: (idx: number[], dx: number, dy: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onEscape: () => void;
  onCopied: (n: number) => void;
}) {
  const ref = useRef(o);
  ref.current = o;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = ref.current;
      if (!c.enabled || e.defaultPrevented || typing(e.target) || overlayOpen()) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = shortcutKey(e);
      if (e.key === "Escape" && c.escActive) { c.onEscape(); return; }
      if (!c.canEdit) return;
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) c.onRedo(); else c.onUndo(); return; }
      if (mod && k === "y") { e.preventDefault(); c.onRedo(); return; }
      const t = c.targets.filter((i) => !!c.pins[i]);
      if (!t.length) return;
      if (mod && k === "d") { e.preventDefault(); c.onDuplicate(t); return; }
      if (!mod && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); c.onDelete(t); return; }
      const step = e.shiftKey ? 2 : 0.5;
      const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
      if (d && !mod && !e.altKey) { e.preventDefault(); c.onNudge(t, d[0], d[1]); }
    };
    const onCopy = (e: ClipboardEvent) => {
      const c = ref.current;
      const t = c.targets.filter((i) => !!c.pins[i]);
      if (!c.enabled || !t.length || typing(e.target) || overlayOpen() || hasTextSelection()) return;
      e.clipboardData?.setData("text/plain", pinsToClipboard(t.map((i) => c.pins[i])));
      e.preventDefault();
      c.onCopied(t.length);
    };
    const onPasteEv = (e: ClipboardEvent) => {
      const c = ref.current;
      if (!c.enabled || !c.canEdit || typing(e.target) || overlayOpen()) return;
      const p = pinsFromClipboard(e.clipboardData?.getData("text/plain"));
      if (!p.length) return;   // ไม่ใช่จุด (เช่น รูป) → ปล่อยให้ตัวอื่นจัดการ
      e.preventDefault();
      c.onPaste(p);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPasteEv);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("copy", onCopy); document.removeEventListener("paste", onPasteEv); };
  }, []);
}
