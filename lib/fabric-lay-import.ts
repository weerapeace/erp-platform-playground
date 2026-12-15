/**
 * 💾 จำการเลือกชิ้นจากไฟล์เวกเตอร์ต่อไฟล์ (เจ้าของขอ 2026-12-15) — เก็บใน fabric_lay_patterns.defaults.imports[รหัสไฟล์ต้นฉบับ]
 *   เปิดไฟล์เดิมจาก "ไฟล์ต้นฉบับ" อีกครั้ง → % ปรับ · เผื่อเย็บ · ชื่อ/ส่วน/จำนวน · ชิ้นที่รวม/ตัด/แก้จุด · ชิ้นที่เพิ่มไปแล้ว กลับมาเหมือนเดิม
 *   ใช้ที่: components/fabric-lay/import-modal (สร้าง/อ่าน) · app/api/fabric-lay/_shared (ตรวจก่อนบันทึก) · components/fabric-lay/pattern-editor (ส่งต่อ)
 */
import { LAY_PARTS, MAX_COUNT, type LayPart } from "@/lib/fabric-lay";
import type { Shape } from "@/lib/pattern-shape";

export type ImportMeta = { name: string; part: LayPart; count: number; k: number | null };
/** รูปที่เกิดใหม่ในหน้าต่างเลือกชิ้น (รวม · ตัด · แบ่งช่อง · แก้จุด) — เก็บรูปไว้ เพราะไฟล์เดิมไม่มีรูปนี้ */
export type ImportSavedItem = { id: string; src: string; page: number; shape: Shape; holes: Shape[] };
export type ImportState = {
  v: 1; pct: string; allow: string; unit: "mm" | "cm" | "inch" | null;
  meta: Record<string, ImportMeta>; asInner: string[];
  /** รูปจากไฟล์ที่ถูกรวม/แทนไปแล้ว */ removed: string[];
  added: ImportSavedItem[];
  /** รูปที่เพิ่มเข้าแบบตัดไปแล้ว (ขึ้น ✓ · ไม่เลือกให้เองรอบหน้า) */ done: string[];
  at?: string;
};
export const IMPORT_STATE_MAX_BYTES = 400_000;
export const MAX_IMPORT_FILES = 30;

const ID = /^[\w+~.-]{1,200}$/;
const strs = (v: unknown, max = 5000) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, max) : []);
/** ปัดทศนิยมทุกตัวเลข (ลดขนาดที่เก็บ) */
export function roundDeep<T>(v: T, dp = 3): T {
  const f = 10 ** dp;
  const go = (x: unknown): unknown => (typeof x === "number" ? Math.round(x * f) / f : Array.isArray(x) ? x.map(go) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, go(y)])) : x);
  return go(v) as T;
}
const isShape = (s: unknown): s is Shape => !!s && typeof s === "object" && typeof (s as { k?: unknown }).k === "string";

export function cleanImportState(raw: unknown): ImportState | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1) return null;
  const meta: Record<string, ImportMeta> = {};
  const m = o.meta && typeof o.meta === "object" ? (o.meta as Record<string, unknown>) : {};
  for (const [id, v] of Object.entries(m).slice(0, 3000)) {
    if (!ID.test(id) || !v || typeof v !== "object") continue;
    const x = v as Record<string, unknown>;
    const part = LAY_PARTS.some((p) => p.key === x.part) ? (x.part as LayPart) : "other";
    const count = Math.max(1, Math.min(MAX_COUNT, Math.round(Number(x.count) || 1)));
    const k = typeof x.k === "number" && Number.isFinite(x.k) && x.k > 0 && x.k < 1000 ? x.k : null;
    meta[id] = { name: typeof x.name === "string" ? x.name.slice(0, 80) : "", part, count, k };
  }
  const added: ImportSavedItem[] = [];
  if (Array.isArray(o.added)) for (const a of o.added.slice(0, 600)) {
    const x = (a ?? {}) as Record<string, unknown>;
    if (typeof x.id !== "string" || !ID.test(x.id) || !isShape(x.shape)) continue;
    added.push({ id: x.id, src: typeof x.src === "string" ? x.src.slice(0, 120) : "", page: Math.max(0, Math.min(50, Math.round(Number(x.page) || 0))), shape: x.shape, holes: Array.isArray(x.holes) ? x.holes.filter(isShape).slice(0, 200) : [] });
  }
  const unit = o.unit === "mm" || o.unit === "cm" || o.unit === "inch" ? o.unit : null;
  const out: ImportState = {
    v: 1, pct: String(o.pct ?? "100").slice(0, 12), allow: String(o.allow ?? "1").slice(0, 12), unit,
    meta, asInner: strs(o.asInner), removed: strs(o.removed), added, done: strs(o.done),
    ...(typeof o.at === "string" ? { at: o.at.slice(0, 40) } : {}),
  };
  return JSON.stringify(out).length <= IMPORT_STATE_MAX_BYTES ? out : null;
}
