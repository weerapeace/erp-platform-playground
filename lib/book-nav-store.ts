"use client";
/**
 * 📚 ที่ฝากลำดับเล่มของชั้นหนังสือ ให้หน้า "ดูรายละเอียดหนังสือ" ใช้
 *   - แถวปกเล่มอื่นในชุด (ใต้ปกใหญ่) · ปัดซ้าย/ขวาที่ปก = เล่มก่อน/ถัดไป · เปิดเล่มอื่น
 *   - ชั้นหนังสือ (app/book-library/shelf-view.tsx) ตั้งค่าตอนเปิดรายละเอียด · หน้าดู (components/book-library/book-detail-view.tsx) อ่าน
 *   - เปิดจากหน้าตาราง (ไม่มีชั้น) = ว่าง → หน้าดูซ่อนแถวปก (ปุ่ม ◀ ▶ ล่าง drawer ยังใช้ navIds ของตาราง)
 * แจ้งชั้นให้โหลดใหม่หลังเปลี่ยน/ลบปกจากหน้าดู: notifyBooksChanged() → ชั้นฟัง onBooksChanged
 */
import { useSyncExternalStore } from "react";

export type NavBook = { id: string; title: string; series: string; volume: string; cover_r2_key: string | null };
type NavState = { books: NavBook[]; order: string[]; open: ((id: string) => void) | null };

let state: NavState = { books: [], order: [], open: null };
const subs = new Set<() => void>();

export function setBookNav(next: Partial<NavState>): void {
  state = { ...state, ...next };
  subs.forEach((f) => f());
}
export function clearBookNav(): void { setBookNav({ books: [], order: [], open: null }); }

export function useBookNav(): NavState {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => { subs.delete(f); }; },
    () => state,
    () => state,
  );
}

/** แก้ปก/ข้อมูลจากหน้าดูแล้ว → ให้ชั้นโหลดใหม่ */
const EVT = "book-library:changed";
export function notifyBooksChanged(): void { if (typeof window !== "undefined") window.dispatchEvent(new Event(EVT)); }
export function onBooksChanged(fn: () => void): () => void {
  window.addEventListener(EVT, fn);
  return () => window.removeEventListener(EVT, fn);
}
