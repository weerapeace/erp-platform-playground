// ============================================================
// sample-sku-match — กติกาล้วนของ "จับคู่รูปตัวอย่างกับ SKU" (หน้าจับคู่ของทีม + หน้าลูกค้า + หลังบ้าน)
//   ระบบแค่เสนอ · รวมเป็นสินค้าให้ลูกค้าเห็นเมื่อพนักงานยืนยันเท่านั้น
//   เทสต์: lib/__tests__/sample-sku-match.test.ts · คู่มือ docs/sample-customer-gallery.md
// ============================================================
import type { GalleryGroup, GalleryPhoto } from "@/lib/sample-gallery";

/**
 * เกณฑ์ความเหมือน (0-1) ตั้งจากรูปปก SKU ในระบบ 2026-12-24: คนละรุ่นแทบไม่เกิน 0.82 · รุ่นเดียวกันคนละสีได้ถึง 0.98
 * ⚠️ ยังไม่ได้เทียบกับรูปตัวอย่างจริง — ปรับหลังเห็นผลยืนยันของทีม
 */
export const MATCH_SURE = 0.92;
/** ต้องทิ้งห่าง SKU อันดับสองเท่านี้ ไม่งั้นอาจเป็นคนละสีของรุ่นเดียวกัน → ให้คนดู */
export const MATCH_GAP = 0.03;
export const MATCH_SIMILAR = 0.8;
export const MATCH_TOP = 5;
export const MATCH_MAX_ITEMS = 500;

export type MatchStatus = "none" | "suggested" | "confirmed" | "rejected";
export type MatchStrength = "sure" | "similar";
export type MatchCandidate = { sku_id: string; score: number };
export type MatchSku = { id: string; code: string; name: string; image_key: string | null };
export type MatchPhoto = {
  id: string; key: string; album: string; status: MatchStatus; strength: MatchStrength | null;
  sku_id: string | null; candidates: MatchCandidate[]; scanned: boolean; decided_by_name: string | null;
};
export type MatchBoard = { photos: MatchPhoto[]; skus: Record<string, MatchSku>; ready: boolean; todo: { photos: number; covers: number }; no_cover: number };
export type MatchChange = { asset_id: string; status: MatchStatus; sku_id: string | null };
export type ScanResult = { photos: number; covers: number; failed: number; failed_ids: string[]; rate_limited: boolean; todo: { photos: number; covers: number } };

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? dot / Math.sqrt(x * y) : 0;
}

/** SKU ที่คล้ายที่สุดก่อน (SKU เดียวมีหลายรูป = ใช้รูปที่คล้ายสุด) */
export function rankSkus(photo: readonly number[], skus: readonly { sku_id: string; embedding: readonly number[] }[]): MatchCandidate[] {
  const best = new Map<string, number>();
  for (const s of skus) best.set(s.sku_id, Math.max(best.get(s.sku_id) ?? -1, cosine(photo, s.embedding)));
  return [...best].map(([sku_id, v]) => ({ sku_id, score: Math.round(v * 1000) / 1000 })).sort((a, b) => b.score - a.score).slice(0, MATCH_TOP);
}

export function suggest(c: readonly MatchCandidate[]): { status: "none" | "suggested"; sku_id: string | null; strength: MatchStrength | null } {
  const top = c[0];
  if (!top || top.score < MATCH_SIMILAR) return { status: "none", sku_id: null, strength: null };
  const sure = top.score >= MATCH_SURE && top.score - (c[1]?.score ?? 0) >= MATCH_GAP;
  return { status: "suggested", sku_id: top.sku_id, strength: sure ? "sure" : "similar" };
}

const CODE = /^[A-Za-z]{2,}\d[\w./-]*$/;
/** ชื่อที่ลูกค้าเห็น: ตัดรหัสออก (เจ้าของไม่ให้โชว์รหัส) · ชื่อเป็นรหัสล้วน = ใช้ชื่อรุ่น + สี · ไม่มีเลย = null */
export function customerSkuName(s: { code: string; parent_code?: string | null; name: string | null; parent_name?: string | null; color?: string | null }): string | null {
  const clean = (v: string | null | undefined) => (v ?? "").split(/\s+/).filter((w) => w && w !== s.code && w !== s.parent_code && !CODE.test(w)).join(" ").replace(/^[-–·:\s]+|[-–·:\s]+$/g, "") || null;
  const own = clean(s.name);
  if (own) return own;
  const parent = clean(s.parent_name), color = clean(s.color);
  return parent && [parent, color].filter(Boolean).join(" · ");
}

/**
 * การ์ดของลูกค้า: 1 อัลบั้ม = 1 การ์ด เหมือนหน้า SAMPLE (เจ้าของแก้ 2026-12-24 — ห้ามแตกทีละรูป)
 * รูปที่ยืนยัน SKU แล้ว = แยกไปรวมเป็นการ์ดสินค้า (จากทุกอัลบั้ม) · ลำดับตามที่รูปแรกอยู่
 */
export function groupPhotos(albums: readonly { id?: string; created_at: string; name?: string | null; name_en?: string | null; photos: readonly GalleryPhoto[] }[], confirmed: ReadonlyMap<string, { sku_id: string; name: string | null; name_en: string | null }>): GalleryGroup[] {
  const out = new Map<string, GalleryGroup>();
  albums.forEach((a, i) => {
    for (const p of a.photos) {
      const m = confirmed.get(p.id), key = m ? `sku:${m.sku_id}` : `album:${a.id ?? i}`, g = out.get(key);
      if (g) g.photos.push(p); else out.set(key, { ref: key, album_id: a.id ?? "", name: (m ?? a).name ?? null, name_en: (m ?? a).name_en ?? null, date: a.created_at, photos: [p] });
    }
  });
  return [...out.values()];
}

const STATUSES: readonly string[] = ["none", "suggested", "confirmed", "rejected"];
/** รายการที่พนักงานกด (ยืนยัน/เปลี่ยน/ไม่ใช่/ย้อนกลับ) → ค่าที่บันทึกได้ · รูปซ้ำ = ตัวหลังสุด */
export function cleanChanges(raw: unknown, isId: (v: unknown) => v is string): MatchChange[] | { error: string } {
  const out = new Map<string, MatchChange>();
  if (Array.isArray(raw) && raw.length > MATCH_MAX_ITEMS) return { error: `ทำได้ครั้งละไม่เกิน ${MATCH_MAX_ITEMS} รูป` };
  for (const x of Array.isArray(raw) ? raw : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    if (!isId(r.asset_id) || !STATUSES.includes(r.status as string)) return { error: "ข้อมูลไม่ถูกต้อง" };
    const status = r.status as MatchStatus, needs = status === "confirmed" || status === "suggested";
    if (needs && !isId(r.sku_id)) return { error: "เลือก SKU ก่อน" };
    out.set(r.asset_id, { asset_id: r.asset_id, status, sku_id: needs ? (r.sku_id as string) : null });
  }
  return out.size ? [...out.values()] : { error: "ยังไม่ได้เลือกรูป" };
}
