"use client";
/**
 * หน้าตาแท็บจากธีมที่ใช้อยู่ (ฝั่งเบราว์เซอร์) — ThemeApplier ตั้งค่า · ScrollTabs (แบบ items) อ่าน
 *   null = ธีมไม่ได้ตั้งหน้าตาแท็บ → ใช้ค่าของหน้า/ค่าเริ่มต้น (lib/tab-kit)
 */
import { useSyncExternalStore } from "react";
import type { TabKit } from "./tab-kit";

let current: TabKit | null = null;
let sig = "";
const subs = new Set<() => void>();

export function setThemeTabKit(k: TabKit | null) {
  const s = k ? JSON.stringify(k) : "";
  if (s === sig) return;
  sig = s;
  current = k;
  subs.forEach((f) => f());
}

function subscribe(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }

export function useThemeTabKit(): TabKit | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
