/**
 * ตัวจัดการตัวเลือกกลาง — ชนิดตัวเลือกที่รองรับ + รูปแบบข้อมูลที่หน้าจอ/API ใช้ร่วมกัน (pure)
 *   tag   = แท็กสินค้า (product_families ทุกกลุ่ม · SKU ↔ แท็ก = skus_v2_product_family_m2m)
 *   type  = ประเภทสินค้า = แท็กในกลุ่ม "วัตถุดิบ" / "หมวดหมู่สินค้า" (+ กลุ่มย่อย) · มีรหัสนำหน้า SKU (code_prefix)
 *   color = พจนานุกรมสี (erp_color_dictionary · SKU เก็บชื่อสีเป็นข้อความใน skus_v2.color / color_th)
 *   uom   = หน่วยนับ (uoms · รวมหน่วยใช้ฟังก์ชันฐานข้อมูลเดิม uom_merge — ตัวเดียวกับหน้า /master/uoms)
 *   trend_type / trend_theme = ประเภท / หมวดย่อยของเทรนด์ 2 ชั้น (erp_trend_themes · สิทธิ์ tasks.* · lib/trend-themes-server.ts)
 * API: GET/POST /api/options · หน้าจอ: components/option-manager (OptionPicker · OptionManagerModal)
 */
import type { ItemKind } from "./count-new-product";

export type TrendOptionKind = "trend_type" | "trend_theme";
export type OptionKind = "tag" | "type" | "color" | "uom" | TrendOptionKind;
export const isTrendKind = (k: unknown): k is TrendOptionKind => k === "trend_type" || k === "trend_theme";

export type OptionItem = {
  id: string;
  name: string;
  name_en?: string | null;
  /** สีของตัวเลือก (#hex) — แท็ก/ประเภท · ว่าง = ใช้สีกลุ่ม */
  color?: string | null;
  group_id?: string | null;
  group?: string | null;
  group_en?: string | null;
  /** ประเภท/หมวดย่อยของเทรนด์: ไอคอน · รายละเอียด · วิธีใช้ · โทนสี */
  detail?: { icon: string | null; summary: string | null; how_to_use: string | null; colors: string[]; search_terms: string[] };
  /** ประเภท: วัตถุดิบ / สินค้า (ข้อ 7) */
  kind?: ItemKind | null;
  code_prefix?: string | null;
  default_uom_id?: string | null;
  /** ประเภท: แท็กที่ติดให้อัตโนมัติเมื่อเลือกประเภทนี้ (2026-12-18) */
  default_tag_ids?: string[];
  aliases?: string[];
  /** จำนวนสินค้าที่ใช้อยู่ (null = ยังไม่ได้นับ) */
  usage?: number | null;
  active: boolean;
};

export const OPTION_KIND_LABEL: Record<OptionKind, string> = { tag: "แท็ก", type: "ประเภท", color: "สี", uom: "หน่วยนับ", trend_type: "ประเภทเทรนด์", trend_theme: "หมวดเทรนด์" };
export const OPTION_KIND_LABEL_EN: Record<OptionKind, string> = { tag: "tag", type: "type", color: "colour", uom: "unit", trend_type: "trend type", trend_theme: "trend category" };

/** ทำอะไรได้บ้างต่อชนิด (หน้าจอซ่อนปุ่มที่ทำไม่ได้) */
export const OPTION_CAPS: Record<OptionKind, { color: boolean; prefix: boolean; nameEn: boolean; create: boolean }> = {
  tag: { color: true, prefix: false, nameEn: true, create: true },
  type: { color: true, prefix: true, nameEn: true, create: true },
  color: { color: false, prefix: false, nameEn: true, create: true },
  uom: { color: false, prefix: false, nameEn: true, create: false },   // หน่วยมาจาก Odoo — เพิ่มหน่วยใหม่ที่ /master/uoms
  trend_type: { color: false, prefix: false, nameEn: true, create: true },
  trend_theme: { color: false, prefix: false, nameEn: true, create: false },   // ต้องเลือกประเภทก่อน → เพิ่มที่ OptionTreeManager
};

/** กลุ่มแท็กชั้นบนสุดที่นับเป็น "ประเภท" → ชนิด */
export const TYPE_ROOT_GROUPS: Record<string, ItemKind> = { "วัตถุดิบ": "material", "หมวดหมู่สินค้า": "product" };

export type OptionOp =
  | { op: "create"; kind: OptionKind; name: string; name_en?: string; group_id?: string | null; item_kind?: ItemKind | null; color?: string | null }
  | { op: "rename"; kind: OptionKind; id: string; name: string; name_en?: string | null }
  | { op: "merge"; kind: OptionKind; from_id: string; into_id: string }
  | { op: "archive" | "restore"; kind: OptionKind; id: string }
  | { op: "set_color"; kind: OptionKind; id: string; color: string | null }
  | { op: "set_prefix"; kind: "type"; id: string; code_prefix: string | null }
  | { op: "set_type_defaults"; kind: "type"; id: string; default_tag_ids?: string[]; default_uom_id?: string | null }
  | { op: "type_tag_stats"; kind: "type"; id: string }
  | { op: "bulk_tag"; sku_ids?: string[]; new_item_ids?: string[]; add?: string[]; remove?: string[] }
  | { op: "set_detail"; kind: TrendOptionKind; id: string; name?: string; name_en?: string | null; group_id?: string; icon?: string | null; summary?: string | null; how_to_use?: string | null; colors?: string[]; search_terms?: string[] }
  | { op: "reorder"; kind: TrendOptionKind; ids: string[] }
  | { op: "trend_assign"; kind: "trend_theme"; items: { trend_id: string; key: string; themes: string[] }[] }
  | { op: "undo"; audit_id: string; kind?: OptionKind }
  | { op: "tags_of"; sku_ids: string[] };

/** สีพื้นจาง/ตัวอักษรของชิปจาก #hex (ไม่มีสี = เทา) */
export function chipStyle(hex: string | null | undefined): { background: string; color: string; borderColor: string } {
  const h = /^#([0-9a-f]{6})$/i.exec(String(hex ?? "").trim());
  if (!h) return { background: "#f1f5f9", color: "#334155", borderColor: "#e2e8f0" };
  const n = parseInt(h[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const dark = (k: number) => Math.round(k * 0.45);
  return { background: `rgba(${r},${g},${b},0.14)`, color: `rgb(${dark(r)},${dark(g)},${dark(b)})`, borderColor: `rgba(${r},${g},${b},0.35)` };
}
