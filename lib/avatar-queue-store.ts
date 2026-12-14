"use client";
/**
 * กู้คิวชิ้นส่วนตัวละครที่ค้างไว้ — เก็บรูป + หมวด/เพศ/ชื่อ/ตำแหน่ง/รอยเก็บขอบ ใน IndexedDB ของเบราว์เซอร์เครื่องนี้ (ไม่ส่งขึ้นเซิร์ฟเวอร์)
 *   เผลอปิดหน้า → เปิดใหม่ขึ้น "กู้คิวเดิม" · ล้างคิว = ลบที่เก็บ · พลาดทุกกรณี = เงียบ (หน้ายังใช้ได้ปกติ)
 *   ใช้ที่: components/avatar-maker/part-queue (คิวหลายรูปในหน้า /profile/avatar-parts)
 */
import type { AvatarCategory, AvatarGender } from "@/lib/avatar-parts";

export type SavedQueueItem = {
  id: string;
  fileA: Blob | null; fileB: Blob | null;
  /** (ของเก่า · อ่านอย่างเดียว) รอยเก็บขอบเป็นภาพ 362×620 — ของใหม่ใช้ localA/localB */
  editA: Blob | null; editB: Blob | null;
  /** รูปชิ้นที่แก้แล้วในพิกัดของชิ้นเอง (PNG) · โซนสีในพิกัดเดียวกัน · ตำแหน่ง/กรอบของแบบ A — แก้แบบไม่ทำลาย (ย้าย/ยืด/หมุนแล้วรอยลบไม่หาย) */
  localA?: Blob | null; localB?: Blob | null; lzA?: Uint8Array | null; lzB?: Uint8Array | null;
  placeA?: { cx: number; top: number; w: number; h?: number; rot?: number; flip?: boolean } | null; boxA?: { x: number; y: number; w: number; h: number } | null;
  variant: "a" | "b";
  cat: AvatarCategory; g: AvatarGender;
  /** ใช้ได้ทั้งสองเพศ (คิวเก่าไม่มี = ตามค่าเริ่มของหมวด) */
  uni?: boolean;
  /** ลำดับชั้นของชิ้น (lib/avatar-parts.AvatarPartLayer) */
  layer?: unknown;
  nameTh: string; nameEn: string;
  solid: boolean; clipHair: boolean;
  /** ตำแหน่งวางแบบ B (lib/avatar-place.PartPlace · ของเก่า {cx,top,w} ใช้ได้) */
  place: { cx: number; top: number; w: number; h?: number; rot?: number; flip?: boolean } | null;
  sent: boolean;
  /** (ของเก่า) แผนที่โซนสี 362×620 ของแบบ A/B · ความเข้มสีหลักเข้ม */
  zonesA?: Uint8Array | null; zonesB?: Uint8Array | null; dark?: number;
  /** ชื่อโซน + สีตั้งต้น (lib/avatar-zones.ZoneInfo) · ชุดแทนทั้งตัว */
  zinfo?: unknown; fullBody?: boolean; cmode?: unknown;
  /** แท็กเทศกาล (avatar_tags.id) · so = โผล่เฉพาะช่วงเทศกาล */
  tags?: unknown[]; so?: boolean;
};
export type SavedQueue = { items: SavedQueueItem[]; active: string | null; savedAt: number };

const DB = "erp-avatar-queue";
const STORE = "queue";
const KEY = "current";
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("no indexedDB")); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => { dbPromise = null; throw e; });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result as T);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export async function loadAvatarQueue(): Promise<SavedQueue | null> {
  try {
    const v = await run<SavedQueue | undefined>("readonly", (s) => s.get(KEY));
    return v && Array.isArray(v.items) && v.items.length ? v : null;
  } catch { return null; }
}

export async function saveAvatarQueue(q: SavedQueue): Promise<void> {
  try {
    if (!q.items.length) { await run("readwrite", (s) => s.delete(KEY)); return; }
    await run("readwrite", (s) => s.put(q, KEY));
  } catch { /* เก็บไม่ได้ (เต็ม/โหมดส่วนตัว) — ไม่เป็นไร */ }
}

export async function clearAvatarQueue(): Promise<void> {
  try { await run("readwrite", (s) => s.delete(KEY)); } catch { /* ignore */ }
}
