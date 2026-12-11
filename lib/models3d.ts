/**
 * คลังโมเดล 3D กลาง — กติกากลาง (รอบ 1 · 2026-12-11 · เจ้าของเลือกข้อเสนอ 1-7)
 *   ตารางเดียว = shop_planner_models (คลังโมเดลที่อัปเองเดิมของแอปจัดร้าน) — ห้ามมีคลังโมเดล 2 ที่
 *   หน้าคลัง = คลังไฟล์กลาง /master/assets → "โมเดล 3D" (components/model-library) · API /api/models3d
 *   สิทธิ์: models3d.view ดู · models3d.upload อัป + แก้ของตัวเอง · models3d.manage แก้/ลบของทุกคน · ราคา = shop_planner.view เท่านั้น
 *   คู่มือ docs/models3d-library.md
 */
export const M3D_VIEW = "models3d.view";
export const M3D_UPLOAD = "models3d.upload";
export const M3D_MANAGE = "models3d.manage";
export const M3D_STORAGE = "models3d";       // หมวดในกฎที่เก็บไฟล์กลาง (/master/storage-rules)
export const M3D_TABLE = "shop_planner_models";
/** ไฟล์ที่ช่องอัปโหลดรับ: โมเดล .glb/.gltf/.obj + ไฟล์ประกอบ (.bin .mtl รูป) ลากมาพร้อมกัน */
export const M3D_ACCEPT = ".glb,.gltf,.obj,.fbx,.bin,.mtl,.png,.jpg,.jpeg,.webp,.tga,model/gltf-binary,model/gltf+json";
export const M3D_MAX_MB = 50;                 // ต่อโมเดล (หลังแยกชิ้น + ย่อรูปพื้นผิว)
export const M3D_SOURCE_MAX_MB = 400;         // ไฟล์ต้นฉบับ (อ่านในเบราว์เซอร์ ไม่ได้อัปขึ้น)
export const M3D_TEX_MAX = 1024;              // ย่อรูปพื้นผิวสูงสุดด้านยาว 1k (ข้อเสนอ 2)

export type M3dCategory = "plant" | "landscape" | "furniture" | "shop" | "equipment" | "character";
export const M3D_CATEGORIES: { key: M3dCategory; th: string; en: string; icon: string }[] = [
  { key: "plant", th: "ต้นไม้ · พืช", en: "Trees · plants", icon: "plant-2" },
  { key: "landscape", th: "หิน · ภูมิทัศน์", en: "Rocks · landscape", icon: "mountain" },
  { key: "furniture", th: "เฟอร์นิเจอร์", en: "Furniture", icon: "armchair" },
  { key: "shop", th: "ร้าน · ป๊อปอัป", en: "Shop · pop-up", icon: "building-store" },
  { key: "equipment", th: "อุปกรณ์", en: "Equipment", icon: "tool" },
  { key: "character", th: "ตัวละคร", en: "Characters", icon: "user" },
];
export const M3D_CAT_KEYS = M3D_CATEGORIES.map((c) => c.key);
export const isM3dCategory = (v: unknown): v is M3dCategory => typeof v === "string" && (M3D_CAT_KEYS as string[]).includes(v);

/** เดาหมวดจากชื่อชิ้น (ชื่อในไฟล์มักเป็นอังกฤษ เช่น Tree_01 / Rock_Big / Bush) */
export function guessCategory(name: string): M3dCategory {
  const s = name.toLowerCase();
  if (/tree|palm|pine|oak|birch|bush|shrub|plant|grass|flower|leaf|leaves|fern|hedge|cactus|bamboo|ivy|ต้นไม้|พุ่ม|ดอกไม้|หญ้า|ใบไม้|กระถาง/.test(s)) return "plant";
  if (/rock|stone|boulder|cliff|pebble|terrain|ground|mountain|hill|log|stump|fence|path|หิน|ก้อน|ภูเขา|ขอนไม้|รั้ว/.test(s)) return "landscape";
  if (/rack|display|kiosk|booth|counter|gondola|popup|pop-up|mannequin|shelf.?display|signage|cashier|ชั้นโชว์|ราว|บูธ|เคาน์เตอร์|หุ่นโชว์|ป้าย/.test(s)) return "shop";
  if (/char|person|people|human|man\b|woman|girl|boy|avatar|figure|ตัวละคร|คน|หุ่น/.test(s)) return "character";
  if (/machine|forklift|cart|trolley|tool|printer|computer|monitor|lamp|light|fan|pump|ladder|camera|เครื่อง|รถเข็น|โคม|พัดลม/.test(s)) return "equipment";
  return "furniture";
}

/** ชื่อชิ้นจากชื่อในไฟล์ → อ่านง่าย: Tree_Big_01 → "Tree Big 01" */
export function prettyName(raw: string, fallback: string): string {
  const s = raw.replace(/\.(glb|gltf|obj|fbx)$/i, "").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  return (s || fallback).slice(0, 120);
}

/** ขนาดในไฟล์ → ซม. (โมเดลส่วนใหญ่เป็นเมตร: ด้านยาวสุด < 20 = ถือเป็นเมตร ×100) · กฎเดียวกับ measureGlb ของแอปจัดร้าน */
export function sizeToCm(s: { x: number; y: number; z: number }): { w: number; d: number; h: number } {
  const k = Math.max(s.x, s.y, s.z) < 20 ? 100 : 1;
  const r = (v: number) => Math.min(100_000, Math.max(1, Math.round(v * k)));
  return { w: r(s.x), d: r(s.z), h: r(s.y) };
}

export type Model3dUse = { kind: "shop_plan" | "warehouse"; id: string; label: string; href: string };
export type Model3d = {
  id: string; name: string; name_en: string | null; category: M3dCategory; model_ref: string; model_name: string | null; thumb_ref: string | null;
  w: number; d: number; h: number; size_bytes: number | null; tris: number | null; wind: boolean; set_id: string | null; set_label: string | null; source_file: string | null;
  price?: number;   // เฉพาะคนมีสิทธิ์ shop_planner.view
  created_by: string | null; updated_by: string | null; created_at: string; updated_at: string; deleted_at: string | null;
  uses?: Model3dUse[];
};
export const M3D_COLS = "id, name, name_en, category, model_ref, model_name, thumb_ref, w, d, h, size_bytes, tris, wind, set_id, set_label, source_file, price, created_by, updated_by, created_at, updated_at, deleted_at";

const REF_RE = /^(sb|r2):[A-Za-z0-9._\-/]{3,300}$/;
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const num = (v: unknown, lo: number, hi: number, dflt: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ตรวจ/ล้างข้อมูลโมเดลก่อนบันทึก · partial = แก้บางช่อง · canPrice = มีสิทธิ์แก้ราคา (shop_planner.edit) */
export function cleanModel3d(raw: Record<string, unknown>, partial: boolean, canPrice = false): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const p: Record<string, unknown> = {};
  if (!partial || "name" in raw) { const n = str(raw.name, 120); if (!n) return { ok: false, error: "ตั้งชื่อโมเดลก่อน" }; p.name = n; }
  if ("name_en" in raw) p.name_en = str(raw.name_en, 120) || null;
  if (!partial || "category" in raw) p.category = isM3dCategory(raw.category) ? raw.category : "furniture";
  if (!partial || "model_ref" in raw) { const r = str(raw.model_ref, 320); if (!REF_RE.test(r) || r.includes("..")) return { ok: false, error: "ยังไม่มีไฟล์โมเดล" }; p.model_ref = r; }
  if ("thumb_ref" in raw) { const r = str(raw.thumb_ref, 320); p.thumb_ref = REF_RE.test(r) && !r.includes("..") ? r : null; }
  if ("model_name" in raw) p.model_name = str(raw.model_name, 160) || null;
  for (const k of ["w", "d", "h"] as const) if (!partial || k in raw) p[k] = num(raw[k], 1, 100_000, 100);
  if ("size_bytes" in raw) p.size_bytes = raw.size_bytes == null ? null : num(raw.size_bytes, 0, 2_000_000_000, 0);
  if ("tris" in raw) p.tris = raw.tris == null ? null : num(raw.tris, 0, 50_000_000, 0);
  if ("wind" in raw) p.wind = raw.wind === true;
  if ("set_id" in raw) p.set_id = typeof raw.set_id === "string" && UUID.test(raw.set_id) ? raw.set_id : null;
  if ("set_label" in raw) p.set_label = str(raw.set_label, 120) || null;
  if ("source_file" in raw) p.source_file = str(raw.source_file, 200) || null;
  if (canPrice && "price" in raw) p.price = num(raw.price, 0, 10_000_000, 0);
  return { ok: true, patch: p };
}

/** หาโมเดลถูกใช้ที่ไหน — จากแผนร้าน (data.items[].model.ref) + ของในคลัง 3D (kind model · ref) */
export function usesFromPlans(plans: { id: string; name: string; data: unknown }[], refs: Set<string>): Map<string, Model3dUse[]> {
  const out = new Map<string, Model3dUse[]>();
  for (const p of plans) {
    const items = (p.data as { items?: { model?: { ref?: unknown } }[] } | null)?.items;
    if (!Array.isArray(items)) continue;
    const seen = new Set<string>();
    for (const it of items) {
      const r = typeof it?.model?.ref === "string" ? it.model.ref : "";
      if (!r || !refs.has(r) || seen.has(r)) continue;
      seen.add(r);
      const list = out.get(r) ?? []; list.push({ kind: "shop_plan", id: p.id, label: p.name, href: `/misc/shop-planner?plan=${p.id}` }); out.set(r, list);
    }
  }
  return out;
}

export const fmtBytes = (n: number | null | undefined) => (n == null ? "" : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
