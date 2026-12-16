"use client";
/**
 * 🗜️ ขอยุบเมนูข้างชั่วคราว (ของกลาง · shell-compact) — หน้าที่ต้องการจอกว้าง (สตูดิโอวิดีโอ) เรียก useShellCompactRequest()
 *   เชลล์อ่าน useShellCompact() → พับเมนูเหลือไอคอน (เอาเมาส์วางยังกางได้) · ไม่แตะค่าพับ/กางที่ผู้ใช้ตั้งเอง (localStorage nav_collapsed)
 *   ออกจากหน้า = กลับเป็นแบบเดิมทันที · ต่างจาก FOCUS_ROUTES ในเชลล์ (อันนั้นซ่อนเมนูทั้งหมด)
 */
import { useEffect, useSyncExternalStore } from "react";

let count = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** หน้านี้ขอให้ยุบเมนูข้าง (ตอน on=true) */
export function useShellCompactRequest(on = true) {
  useEffect(() => {
    if (!on) return;
    count++; emit();
    return () => { count--; emit(); };
  }, [on]);
}

/** สำหรับเชลล์: มีหน้าไหนขอยุบอยู่ไหม */
export function useShellCompact(): boolean {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => count > 0, () => false);
}
