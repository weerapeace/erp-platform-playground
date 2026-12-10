"use client";
/**
 * ถามก่อนกดลิงก์ออกจากหน้า ตอนยังไม่บันทึก (ตัวแก้ไขเวกเตอร์ · 2026-12-10 — เลิกบันทึกอัตโนมัติ)
 *   ปิด/รีโหลดแท็บ ใช้ของกลาง useReportUnsaved (components/save-bar) · hook นี้ดักเฉพาะคลิกลิงก์ในเว็บ (Next เปลี่ยนหน้าไม่ยิง beforeunload)
 *   ลิงก์แท็บใหม่ / ดาวน์โหลด / Ctrl+คลิก / ลิงก์หน้าเดิม = ไม่ถาม
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useEffect } from "react";

export function useLeaveConfirm(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      let u: URL;
      try { u = new URL(a.href, window.location.href); } catch { return; }
      if (u.protocol !== "http:" && u.protocol !== "https:") return;
      if (u.origin === window.location.origin && u.pathname === window.location.pathname && u.search === window.location.search) return;
      if (!window.confirm(message)) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [dirty, message]);
}
