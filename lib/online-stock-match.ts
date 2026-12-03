/**
 * จับคู่ "รหัสตัวเลือกบนร้าน" ↔ SKU ในระบบ (ข้อเสนอ 1 รอบซิงก์ · เจ้าของเลือก 2026-11-30) — กติกาล้วน (เทสต์ lib/__tests__/online-stock-match.test.ts)
 *
 * ทำไมต้องมี: รหัสบนร้านตรงกับ SKU แค่ ~1/3 (ข้อมูลจริง 30 พ.ย.) — ร้านใช้รหัสตัวเอง (SEA-011-1000 ใต้รุ่น TTN-1000),
 *   มีตัวเลขนำหน้า ("6   THREAD-60#929"), มีไซซ์ต่อท้าย (MGN150-03M), หรือเป็นสินค้าที่ยังไม่มีในระบบ (IG-P001-S09)
 * คู่ที่ยืนยันแล้วเก็บในตารางกลางเดิม marketplace_sku_mappings (platform = รหัสร้าน · marketplace_sku = รหัสบนร้าน · channel_id = ร้าน×แบรนด์)
 *   ไม่สร้างตารางใหม่ · หน้าซิงก์สต๊อก (BigSeller) ใช้ตารางเดียวกันด้วย platform='bigseller'
 * ลำดับการหา SKU ของตัวเลือก (resolveSku): คู่ที่ยืนยันแล้ว → รหัสตรงตัว → ไม่เจอ (ต้องจับคู่)
 * ตัวเดาคู่ (suggestSku) ให้คนกดยืนยันเสมอ — ไม่บันทึกเอง
 * รหัสในระบบบางรุ่นมี "/เลข" ต่อท้ายสี (MGN236-02/1L) แต่ร้านไม่มี (MGN236-02L) → bySlashless = SKU คีย์ด้วยรหัสที่ตัด "/เลข" ออก (2026-12-03)
 */
import { baseOfCode } from "@/lib/product-listing-context";

export type MatchSku = { id: string; code: string; color: string | null; parent_id: string | null };
export type MatchConfidence = "high" | "medium" | "low";
export type MatchSuggestion = { sku: MatchSku; confidence: MatchConfidence; why: string };

/** ตัดช่องว่างหัวท้าย + จำนวนที่ร้านใส่นำหน้า ("6   THREAD-60#929" → "THREAD-60#929") */
/** รหัสตัด "/เลข" ออก (ตัวแรก) + ตัวพิมพ์ใหญ่ — คีย์ของ bySlashless */
export const slashlessKey = (code: string) => code.trim().toUpperCase().replace(/\/\d+/, "");

export function normalizeShopCode(code: string): string {
  return code.trim().replace(/^\d+\s{2,}/, "").replace(/\s+/g, " ").trim();
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[\s._\-()/]+/g, "");

/**
 * เดา SKU ของตัวเลือก 1 ตัว
 * @param skus     SKU ทั้งหมดที่ค้นได้ด้วยรหัส (byCode) + SKU ของรุ่นที่รายการบนร้านจับคู่ไว้ (parentSkus)
 * high   = รหัสตรงหลังตัดช่องว่าง/ตัวเลขนำหน้า/ตัวพิมพ์
 * medium = ตัดตัวอักษรไซซ์ท้ายแล้วตรง (ไซซ์รวมยอดเดียวกับสี) · หรือชื่อสีในตัวเลือกตรงกับสีของ SKU เดียวในรุ่น
 * low    = รุ่นมี SKU เดียว
 */
export function suggestSku(
  shopCode: string | null, label: string | null,
  byCode: Map<string, MatchSku>, parentSkus: MatchSku[],
  /** SKU ที่รหัสมี "/เลข" คีย์ด้วย slashlessKey (MGN236-02L → MGN236-02/1L) */
  bySlashless?: Map<string, MatchSku>,
): MatchSuggestion | null {
  const code = shopCode ? normalizeShopCode(shopCode) : "";
  if (code) {
    const exact = byCode.get(code) ?? byCode.get(code.toUpperCase());
    if (exact) return { sku: exact, confidence: "high", why: code === shopCode ? "รหัสตรง" : "รหัสตรง (ตัดช่องว่าง/ตัวเลขนำหน้า)" };
    const lower = code.toLowerCase();
    const ci = parentSkus.find((s) => s.code.toLowerCase() === lower);
    if (ci) return { sku: ci, confidence: "high", why: "รหัสตรง (ไม่สนตัวพิมพ์)" };
    const sl = bySlashless?.get(slashlessKey(code));
    if (sl && !/\/\d+/.test(code)) return { sku: sl, confidence: "high", why: `รหัสตรง (ในระบบมี /เลข ต่อท้ายสี: ${sl.code})` };
    const base = baseOfCode(code);
    const b = base ? byCode.get(base) ?? parentSkus.find((s) => s.code === base) : undefined;
    if (b) return { sku: b, confidence: "medium", why: `ตัดไซซ์ท้ายรหัส (${code} → ${b.code})` };
    const sb = base && !/\/\d+/.test(base) ? bySlashless?.get(slashlessKey(base)) : undefined;
    if (sb) return { sku: sb, confidence: "medium", why: `ตัดไซซ์ท้ายรหัส (${code} → ${sb.code} · ในระบบมี /เลข ต่อท้ายสี)` };
  }
  const lab = norm(label);
  if (lab && parentSkus.length) {
    const hits = parentSkus.filter((s) => s.color && norm(s.color).length >= 2 && lab.includes(norm(s.color)));
    if (hits.length === 1) return { sku: hits[0], confidence: "medium", why: `ชื่อสีตรง (${hits[0].color})` };
  }
  if (parentSkus.length === 1) return { sku: parentSkus[0], confidence: "low", why: "รุ่นนี้มี SKU เดียว" };
  return null;
}

/** คู่ที่เก็บไว้ 1 แถว */
export type StoredMapping = { platform: string; marketplace_sku: string; sku_id: string | null; is_active: boolean | null; match_method?: string | null; updated_at?: string | null };
export const mapKey = (platform: string, code: string) => `${platform}|${code}`;

/**
 * SKU ของตัวเลือก: คู่ที่ยืนยันแล้ว (is_active + sku_id) → รหัสตรงตัว · "ไม่ต้องจับคู่" (is_active=false) = ignored
 */
export function resolveSku(
  platform: string, code: string, maps: Map<string, StoredMapping>, byCode: Map<string, { id: string }>,
): { skuId: string | null; via: "mapping" | "code" | "ignored" | "none" } {
  const m = maps.get(mapKey(platform, code));
  if (m && m.is_active === false) return { skuId: null, via: "ignored" };
  if (m?.sku_id) return { skuId: m.sku_id, via: "mapping" };
  const s = byCode.get(code);
  return s ? { skuId: s.id, via: "code" } : { skuId: null, via: "none" };
}

export const CONFIDENCE_LABEL: Record<MatchConfidence, string> = { high: "มั่นใจ", medium: "น่าจะใช่", low: "เดา" };
