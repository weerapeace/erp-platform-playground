"use client";

/**
 * Recent Picks (ของกลาง) — "เคยใช้ล่าสุด" + "ปักหมุด (รายการโปรด)" ของทุก Picker/Dropdown
 *
 * ปัญหาเดิม: แต่ละ picker เขียนโค้ดจำ "ของที่เพิ่งเลือก" เองคนละชุด (pickers/index, pickers/master)
 * และ dropdown บางตัว (เช่น ช่องเลือกร้านในหน้าสั่งซื้อ) ไม่มีเลย → ต้องเลื่อนหาร้านเดิมซ้ำ ๆ ทุกครั้ง
 *
 * ที่นี่คือที่เดียวที่เก็บ/อ่านรายการเหล่านี้ (เก็บในเครื่องผู้ใช้ = localStorage)
 *   - loadRecent / pushRecent   → เคยใช้ล่าสุด (เก็บ 6 ล่าสุด)
 *   - loadFav / toggleFav       → ปักหมุดไว้บนสุด (เก็บ 12)
 *   - useRecentPicks(key, open) → hook พร้อมใช้: คืน recent/favs + ฟังก์ชัน remember/toggle
 *
 * CLAUDE.md §21 (Picker ต้องมี recently used / favorite)
 *
 * วิธีใช้ใน picker ใหม่:
 *   const { recent, remember } = useRecentPicks<MyItem>(RECENT_KEYS.suppliers, open);
 *   // ตอนเลือก: remember({ id, name })
 *   // ตอนไม่มีคำค้น: โชว์ recent ไว้บนสุดพร้อมหัวข้อ "⏱ เคยใช้ล่าสุด"
 */

import { useCallback, useEffect, useState } from "react";

export const RECENT_LIMIT = 6;
export const FAV_LIMIT = 12;

/** ทะเบียน key กลาง — ใช้ key เดียวกัน = picker คนละตัวที่เลือก "ของชนิดเดียวกัน" แชร์ประวัติกันได้ */
export const RECENT_KEYS = {
  products:   "erp-recent-products",
  suppliers:  "erp-recent-suppliers",
  skus:       "erp-recent-skus",
  parentSkus: "erp-recent-parent-skus",
  materials:  "erp-recent-materials",
  globalSearch: "erp-recent-global-search",
  uploadAlbums: "erp-recent-upload-albums",   // อัลบั้มที่เพิ่งอัปรูปเข้า (ตัวเลือกรูปกลาง แท็บอัปโหลด)   // Global Search (Ctrl+K) — ผลที่เพิ่งเปิด
  designBrands: "erp-recent-design-brands",   // แบรนด์ที่ใช้สร้างใบงานออกแบบล่าสุด (ปุ่มลัดในฟอร์มสร้างใหม่)
  webProducts: "erp-recent-web-products",     // จัดการ Website › ตัวเลือกสินค้า (รหัสรุ่น) — เรียง "เลือกล่าสุดก่อน"
  webSkus:     "erp-recent-web-skus",         // จัดการ Website › ตัวเลือก SKU ("CODE:sku-xxx")
  seatPeople:  "erp-recent-seat-people",     // ตัวเลือกคนแบบห้องแผนก (components/seat-map) — id = พนักงาน
  mos:         "erp-recent-mos",              // ตัวเลือกใบงาน (components/mo-picker) — id = เลขใบสั่งผลิต
  moGroups:    "erp-recent-mo-groups",        // ตัวเลือกชุด / กลุ่มใบสั่งงาน (components/mo-group-picker)
  designSheets: "erp-recent-design-sheets",   // ตัวเลือกใบงานออกแบบ (components/design-sheet-picker)
  albums:      "erp-recent-albums",           // ตัวเลือกอัลบั้มคลังไฟล์ (components/album-picker) — "ใช้ล่าสุด" บนสุด
  adminPages:  "erp-recent-admin-pages",      // หน้าแรกแอดมิน /admin — หน้าที่เพิ่งเปิด + ปักหมุด (id = href)
  vectorFonts: "erp-recent-vector-fonts",    // ตัวแก้ไข Vector › ฟอนต์ที่ใช้พิมพ์ข้อความล่าสุด (id = ชื่อฟอนต์) — ชุดเทียบฟอนต์เริ่มต้น
  assets:      "erp-recent-assets",           // ตัวเลือกรูปจากคลัง (components/asset-picker) — แท็บ "⏱ ใช้ล่าสุด" (เก็บ 30)
  models3d:    "erp-recent-models3d",         // ตัวเลือกโมเดล 3D กลาง (components/model-library/picker) — "ใช้ล่าสุด" บนสุด
  msgIcons:    "erp-recent-msg-icons",        // ไอคอนในข้อความแจ้งเตือน (components/discord-card-editor › ปุ่มแทรกไอคอน) — id = key ไอคอน
  customerPreviews: "erp-recent-customer-previews", // ทำตัวอย่างให้ลูกค้า (/order-ops/customer-preview) — ตัวอย่างล่าสุด 10 อัน (ทั้งก้อน lib/customer-preview PreviewDraft)
  giftCardTemplates: "erp-recent-gift-card-templates", // ป๊อปเลือกแม่แบบการ์ด (components/card-designer/template-picker) — กลุ่ม "ล่าสุด" (id = แม่แบบ)
  giftCardFonts: "erp-recent-gift-card-fonts", // แถบฟอนต์ข้อความลูกค้า (components/card-designer/font-bar) — ฟอนต์ที่ใช้ล่าสุดขึ้นก่อน (id = family / upload:<id>)
} as const;

type WithId = { id: string };

// ---- เคยใช้ล่าสุด ----

export function loadRecent<V>(key: string): V[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(raw) ? (raw as V[]) : [];
  } catch { return []; }
}

/** จำของที่เพิ่งเลือก (ตัวล่าสุดอยู่บนสุด · ไม่ซ้ำ · เก็บได้ RECENT_LIMIT) — คืน list ใหม่ */
export function pushRecent<V extends WithId>(key: string, v: V, limit = RECENT_LIMIT): V[] {
  if (!v?.id) return loadRecent<V>(key);
  try {
    const next = [v, ...loadRecent<V>(key).filter((x) => x?.id !== v.id)].slice(0, limit);
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch { return loadRecent<V>(key); }
}

/** จำหลายตัวพร้อมกัน (ตัวแรกของ vs = ล่าสุด อยู่บนสุด) — เช่น ป๊อปเลือกหลายรายการตอนกด "ใช้รายการนี้" */
export function pushRecentMany<V extends WithId>(key: string, vs: V[], limit = RECENT_LIMIT): V[] {
  const ids = new Set(vs.filter((v) => v?.id).map((v) => v.id));
  if (!ids.size) return loadRecent<V>(key);
  try {
    const fresh = vs.filter((v, i) => v?.id && vs.findIndex((x) => x?.id === v.id) === i);
    const next = [...fresh, ...loadRecent<V>(key).filter((x) => !ids.has(x?.id))].slice(0, limit);
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch { return loadRecent<V>(key); }
}

/** เอาออกจากประวัติ (เช่น ของถูกลบไปแล้ว) */
export function removeRecent<V extends WithId>(key: string, id: string): V[] {
  try {
    const next = loadRecent<V>(key).filter((x) => x?.id !== id);
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch { return loadRecent<V>(key); }
}

export function clearRecent(key: string) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

// ---- ปักหมุด (รายการโปรด) ----

export const favKey = (key: string) => `${key}-fav`;

export function loadFav<V>(key: string): V[] {
  try {
    const raw = JSON.parse(localStorage.getItem(favKey(key)) ?? "[]");
    return Array.isArray(raw) ? (raw as V[]) : [];
  } catch { return []; }
}

export function isFav(key: string, id: string): boolean {
  return loadFav<WithId>(key).some((x) => x?.id === id);
}

/** ปักหมุด/เอาหมุดออก — คืน list ใหม่ */
export function toggleFav<V extends WithId>(key: string, v: V, limit = FAV_LIMIT): V[] {
  try {
    const list = loadFav<V>(key);
    const next = list.some((x) => x?.id === v.id)
      ? list.filter((x) => x?.id !== v.id)
      : [v, ...list].slice(0, limit);
    localStorage.setItem(favKey(key), JSON.stringify(next));
    return next;
  } catch { return loadFav<V>(key); }
}

/**
 * เก็บไว้เฉพาะตัวที่ยังใช้ได้ ทั้ง "เคยใช้ล่าสุด" และ "ปักหมุด" (เช่น ตัดคนที่ลาออก/ปิดบัญชีแล้ว)
 * fresh = รายการที่เซิร์ฟเวอร์ยืนยันว่ายังใช้ได้ (ข้อมูลล่าสุด → ชื่อที่เปลี่ยนก็อัปเดตตาม) · เขียนกลับลงเครื่องด้วย
 */
export function keepOnlyPicks<V extends WithId>(key: string, fresh: V[]): { recent: V[]; favs: V[] } {
  const byId = new Map(fresh.filter((v) => v?.id).map((v) => [v.id, v]));
  const fix = (list: V[]) => list.filter((x) => x?.id && byId.has(x.id)).map((x) => ({ ...x, ...byId.get(x.id)! }));
  const recent = fix(loadRecent<V>(key));
  const favs = fix(loadFav<V>(key));
  try {
    localStorage.setItem(key, JSON.stringify(recent));
    localStorage.setItem(favKey(key), JSON.stringify(favs));
  } catch { /* ignore */ }
  return { recent, favs };
}

// ---- hook พร้อมใช้ ----

/**
 * @param key  key จาก RECENT_KEYS (หรือ key ของ picker นั้น ๆ)
 * @param open dropdown เปิดอยู่ไหม — เปิดทีไรอ่านค่าล่าสุดใหม่ (กันค้างค่าเก่าเมื่อเลือกจาก picker อื่น)
 */
export function useRecentPicks<V extends WithId>(key: string, open = true) {
  const [recent, setRecent] = useState<V[]>([]);
  const [favs, setFavs] = useState<V[]>([]);

  useEffect(() => {
    if (!open) return;
    setRecent(loadRecent<V>(key));
    setFavs(loadFav<V>(key));
  }, [key, open]);

  const remember = useCallback((v: V) => { setRecent(pushRecent(key, v)); }, [key]);
  const toggle = useCallback((v: V) => { setFavs(toggleFav(key, v)); }, [key]);
  const forget = useCallback((id: string) => { setRecent(removeRecent<V>(key, id)); }, [key]);

  return { recent, favs, remember, toggle, forget };
}
