"use client";
/**
 * อ่านว่าตอนนี้หน้าเปิดโหมดมืดอะไรอยู่ (attr data-erp-dark ที่ <html> · ตั้งโดย PandoraLayer)
 *   ใช้ในชิ้นส่วนที่วาดสีเอง (canvas/3D) ซึ่ง CSS กลางเปลี่ยนให้ไม่ได้ เช่น DeptZone3D
 *   เบามาก (ไม่ดึงหน้าตาของฉันมาด้วย) — import ได้จากทุกที่
 */
import { useSyncExternalStore } from "react";

function subscribe(fn: () => void) {
  const mo = new MutationObserver(fn);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-erp-dark"] });
  return () => mo.disconnect();
}

/** "pandora" = โหมดแพนดอร่าเปิดอยู่ · null = หน้าตาปกติ */
export function useDarkModeAttr(): string | null {
  return useSyncExternalStore(subscribe, () => document.documentElement.dataset.erpDark ?? null, () => null);
}
