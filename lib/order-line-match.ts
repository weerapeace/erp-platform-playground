/**
 * 🔗 จับคู่ "รายการในออเดอร์ที่ยังไม่รู้ SKU" จากหน้ารายงาน (ของกลาง · pure types) — เจ้าของเลือก 2026-12-05 ข้อ 2.1
 *   ใช้คู่กับ components/order-line-match (ปุ่ม/ป๊อป) + API /api/order-line-match + lib/order-line-match-server
 *   หน้าที่ใช้: /master/platform-sales (สินค้าที่ขายได้) · (ต่อไป) /master/platform-profit
 *
 *   ออเดอร์มี 2 แบบ จับคู่คนละที่ — ตัวกลางนี้เลือกทางให้เอง หน้าที่เรียกไม่ต้องรู้:
 *     api   = ออเดอร์ที่ดึงจากร้าน (Shopee/Lazada/TikTok/LINE) → คู่ "ร้าน+รหัสตัวเลือก ↔ SKU" ที่เดียวกับแท็บรหัสบนร้าน (marketplace_sku_mappings)
 *     email = ออเดอร์ที่อ่านจากเมล → กฎจับคู่จากเมล (platform_email_sku_rules · item_key)
 *   ทั้งสองแบบ: จำคู่ไว้ → ออเดอร์เก่าที่ยังว่างได้ SKU ทันที + ออเดอร์ต่อไปจับเอง · ย้อนกลับได้ (undo token)
 */
export type OrderLineRef =
  | { kind: "api"; shop: string; code: string; brand_id: string | null; suggest?: { sku_id: string; code: string } | null }
  | { kind: "email"; platform_code: string; item_key: string; suggest: { sku_id: string; code: string } | null };

export type OrderLineMatchSuggestion = { sku_id: string; code: string; color: string | null; why: string | null };

/** ผลการจับคู่ + ข้อมูลไว้ย้อนกลับ (ส่งกลับ POST { undo } ตัวเดิม) */
export type OrderLineUndo =
  | { kind: "api"; previous: { shop: string; code: string; brand_id: string | null; sku_id: string | null; ignore: boolean }[]; items: string[]; sku_id: string }
  | { kind: "email"; rule_id: string; prev_sku_id: string | null; items: string[]; sku_id: string };

export type OrderLineMatchResult = { ok: true; sku_code: string; updated: number; undo: OrderLineUndo };

const UUID_RE = /^[0-9a-f-]{36}$/i;
/** ตรวจ ref จากหน้าจอ (กันข้อมูลแปลก) — คืน null = ไม่ถูกต้อง */
export function cleanOrderLineRef(v: unknown): OrderLineRef | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.kind === "api") {
    const shop = String(o.shop ?? "").trim(), code = String(o.code ?? "").trim();
    const brand = o.brand_id == null || o.brand_id === "" ? null : String(o.brand_id);
    if (!shop || !code || code.length > 200 || (brand && !UUID_RE.test(brand))) return null;
    return { kind: "api", shop, code, brand_id: brand };
  }
  if (o.kind === "email") {
    const pc = String(o.platform_code ?? "").trim(), key = String(o.item_key ?? "");
    if (!pc || !key || key.length > 500) return null;
    const s = o.suggest as Record<string, unknown> | null | undefined;
    const suggest = s && UUID_RE.test(String(s.sku_id ?? "")) ? { sku_id: String(s.sku_id), code: String(s.code ?? "") } : null;
    return { kind: "email", platform_code: pc, item_key: key, suggest };
  }
  return null;
}
