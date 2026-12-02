"use client";
/**
 * useRememberedTab — จำแท็บล่าสุดของหน้า + ลิงก์ ?tab= (ใช้คู่กับ ScrollTabs แบบ items)
 *   เจ้าของเลือก 2026-12-02 (ข้อเสนอ 2): เปิดหน้าเดิมกลับมาอยู่แท็บที่ดูล่าสุด · ส่งลิงก์ให้คนอื่นเปิดแท็บเดียวกันได้
 *   ลำดับ: ?tab= ในลิงก์ (ถ้าเป็นแท็บที่มีจริง) → แท็บล่าสุดที่จำไว้ในเครื่องนี้ → fallback
 *   เก็บใน localStorage ของเบราว์เซอร์ (ไม่ยิงเซิร์ฟเวอร์ทุกครั้งที่กดแท็บ) · เปลี่ยนแท็บ = แก้ ?tab= ในแถบที่อยู่ (ไม่เพิ่มประวัติย้อนกลับ)
 * ใช้: const [tab, setTab] = useRememberedTab("staff-app-builder", ["info", "menus"] as const, "info")
 *   - param: ชื่อพารามิเตอร์ในลิงก์ (ค่าเริ่ม "tab") — หน้าที่ใช้ ?tab= อยู่แล้วให้ตั้งชื่ออื่น
 */
import { useCallback, useEffect, useRef, useState } from "react";

const LS = (id: string) => `erp-tab:${id}`;

/** เลือกแท็บเริ่ม (pure — เทสต์ lib/__tests__/tab-kit.test.ts) */
export function pickRememberedTab<T extends string>(fromUrl: string | null, stored: string | null, keys: readonly T[], fallback: T): T {
  if (fromUrl && keys.includes(fromUrl as T)) return fromUrl as T;
  if (stored && keys.includes(stored as T)) return stored as T;
  return fallback;
}

export function useRememberedTab<T extends string>(id: string, keys: readonly T[], fallback: T, opts?: { param?: string; url?: boolean }): [T, (t: T) => void] {
  const param = opts?.param ?? "tab";
  const useUrl = opts?.url !== false;
  const [tab, setTabState] = useState<T>(fallback);
  const keysRef = useRef(keys);
  keysRef.current = keys;

  // อ่านหลังเปิดหน้า (ฝั่งเซิร์ฟเวอร์ไม่มี localStorage — กันหน้าเพี้ยนตอนโหลด)
  useEffect(() => {
    let stored: string | null = null;
    try { stored = localStorage.getItem(LS(id)); } catch { /* ปิด storage = ข้าม */ }
    const fromUrl = useUrl ? new URLSearchParams(window.location.search).get(param) : null;
    setTabState(pickRememberedTab(fromUrl, stored, keysRef.current, fallback));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, param, useUrl]);

  const setTab = useCallback((t: T) => {
    setTabState(t);
    try { localStorage.setItem(LS(id), t); } catch { /* ปิด storage = ข้าม */ }
    if (useUrl) {
      const u = new URL(window.location.href);
      u.searchParams.set(param, t);
      window.history.replaceState(window.history.state, "", u.toString());
    }
  }, [id, param, useUrl]);

  return [tab, setTab];
}
