/**
 * ค่าตั้งต้นที่ "ทุกร้านต้องเหมือนกัน" ตอนลงสินค้า — ของกลาง (pure · ห้าม import "@/...")
 *
 * เจ้าของบอก 2026-11-21 (LY22): "ในระบบก็มี (01) ทำไมหลังส่งตัดออก" · "หลังส่งต้องเหมือนกันสิ ตรงรูป เพราะในระบบเหมือนกัน"
 *   เดิม: Shopee/Lazada ใช้ชื่อสี Color Platform [TH] แต่ TikTok/LINE ใช้สีไทย → "ดำ" แทน "ดำ (01)"
 *         ชุดรูปตั้งต้นแต่ละร้านเรียงต่างกัน (TikTok/Lazada/LINE เอาปกตัวสีขึ้นก่อน → ปกเป็นกระเป๋าสีดำ · Shopee ได้ปกรวมสี)
 *   ตอนนี้: ทุกร้าน (Shopee · Lazada · TikTok · LINE) ใช้ 2 ตัวนี้ — ต่างกันได้แค่จำนวนรูปสูงสุดที่ร้านรับ
 */

/**
 * ตัดไซซ์/ตัวเลือกที่ 2 ออกจากรหัสในวงเล็บท้ายชื่อสี: "ดำ (01L)" + L → "ดำ (01)" · "ขาว (01/49)" + 49 → "ขาว (01)"
 * ทำไม: Color Platform [TH] คำนวณจากท้ายรหัส SKU → ตัวที่แยกไซซ์ได้ชื่อสีไม่ซ้ำกันเลย (2 สี กลายเป็น 6 สี)
 *   LINE ปัดตก "Variant size not possible" (MGN406 · 2027-01-01) · ไซซ์ส่งเป็นชั้นตัวเลือกที่ 2 อยู่แล้ว
 * ตัดเฉพาะเมื่อ SKU มี attribute_values.variant_option และท้ายรหัสตรงกับมันจริง — นอกนั้นคืนค่าเดิม
 */
export function stripOptionSuffix(name: string, attributeValues: unknown): string {
  const vo = attributeValues && typeof attributeValues === "object" ? (attributeValues as Record<string, unknown>).variant_option : null;
  if (!vo || typeof vo !== "object" || !String((vo as Record<string, unknown>).value ?? "").trim()) return name;
  const m = name.match(/^(.*\()([^()]+)\)$/);
  if (!m) return name;
  for (const raw of [(vo as Record<string, unknown>).code, (vo as Record<string, unknown>).value]) {
    const opt = String(raw ?? "").trim();
    if (!opt || !m[2].toLowerCase().endsWith(opt.toLowerCase())) continue;
    const rest = m[2].slice(0, -opt.length);
    const base = rest.replace(/[\/_.\s]+$/, "");
    // มีตัวคั่น (01/49) หรือเลขตามด้วยตัวอักษร (01L) เท่านั้น — "(0149)" แยกไม่ออกว่าเป็นไซซ์ ไม่ตัด
    if (base && (base !== rest || (/\d$/.test(base) && /^\D/.test(opt)))) return `${m[1]}${base})`;
  }
  return name;
}

/** ชื่อสีที่ส่งร้าน: Color Platform [TH] (เช่น "ดำ (01)" · ตัดไซซ์ท้ายรหัสออก) → สีไทย → สี */
export function listingColorName(s: { color_platform_th?: string | null; color_th?: string | null; color?: string | null; attribute_values?: unknown }): string {
  const pf = String(s.color_platform_th ?? "").trim();
  return pf ? stripOptionSuffix(pf, s.attribute_values) : String(s.color_th || s.color || "").trim();
}

/**
 * ชุดรูปตั้งต้น (เมื่อไม่ได้เลือกรูปเองสำหรับร้านนั้น):
 *   รูปในร่าง (ถ้ามี — ตัวเตรียมร่างเติมให้แค่ปก) → รูปของสินค้าในระบบตามลำดับเดียวกับหน้า Parent SKU
 *   pool = it.images ของ lib/product-listing-context (ปก → แกลเลอรี → ปกตัวสี → รูปตัวขาย) · ไม่ซ้ำ · ตัดตามจำนวนที่ร้านรับ
 */
export function listingDefaultImages(pool: readonly string[], draftKeys: readonly string[], max: number): string[] {
  const out: string[] = [];
  for (const k of [...draftKeys, ...pool]) { const v = String(k ?? "").trim(); if (v && !out.includes(v)) out.push(v); }
  return out.slice(0, Math.max(0, max));
}
