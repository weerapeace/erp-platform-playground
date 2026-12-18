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
 * รหัสชุด (SHB05-04+BSAC007-06 · LM-GS140(A,B)) ไม่เดาเป็นชิ้นเดียว → ไม่มีตัวเดา แล้วหน้าจับคู่ให้สร้างชุดแทน (2026-12-18)
 */
import { baseOfCode } from "@/lib/product-listing-context";
import { parseAnySetCode } from "@/lib/sku-set";

export type MatchSku = { id: string; code: string; color: string | null; parent_id: string | null };
export type MatchConfidence = "high" | "medium" | "low";
/** score = คะแนนความมั่นใจ 0-100 (สเปก 6 ธ.ค. ข้อ 4.1) · ≥ HIGH_SCORE = ชุดมั่นใจสูง ยืนยันทั้งชุดได้ */
/** why = เหตุผลภาษาไทย (หน้าจอเช็ก startsWith("ตัดไซซ์") — ห้ามเปลี่ยนคำ) · why_en = ภาษาอังกฤษ */
export type MatchSuggestion = { sku: MatchSku; confidence: MatchConfidence; why: string; why_en: string; score: number };
export const HIGH_SCORE = 95;

// ───────── รหัสสลักชื่อ (สเปก 6 ธ.ค. ข้อ 5 · เจ้าของเลือกแบบ 1) ─────────
/**
 * รหัสสินค้าสลักชื่อ = รหัสฐาน + [ตัวอักษรแบบสลัก] + "/เลข 1 หลัก" (+ ไซซ์) เช่น TTM131-03D/1 → TTM131-03 · WK45-01N/2 → WK45-01
 *   ถือเป็นสินค้าตัวเดียวกับตัวฐาน (จับคู่ + สต๊อกนับรวมที่ตัวฐาน) · ใช้เฉพาะเมื่อมี SKU ฐานจริงในระบบ (ไม่เดา)
 *   ⚠️ เลข 2 หลักขึ้นไปไม่ใช่สลัก: LJRG27-01/55 = ไซซ์แหวน · BPU03-02/120 = ความยาวเข็มขัด → maxDigits ค่าเริ่ม 1
 *   ตัวอักษรตั้งเองได้ที่แท็บจับคู่รหัสร้าน (ui_config online_stock_engrave_rules) · ไม่มีตัวอักษร ("/1" ล้วน) ก็นับ
 */
export const ENGRAVE_RULES_KEY = "online_stock_engrave_rules";
export type EngraveRules = { enabled: boolean; letters: string[]; maxDigits: number };
export const DEFAULT_ENGRAVE_RULES: EngraveRules = { enabled: true, letters: ["D", "G", "N"], maxDigits: 1 };
export function normalizeEngraveRules(raw: unknown): EngraveRules {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const letters = Array.isArray(o.letters)
    ? [...new Set(o.letters.map((x) => String(x).trim().toUpperCase()).filter((x) => /^[A-Z]{1,3}$/.test(x)))].slice(0, 26)
    : DEFAULT_ENGRAVE_RULES.letters;
  const md = Math.floor(Number(o.maxDigits));
  return { enabled: o.enabled !== false, letters, maxDigits: md >= 1 && md <= 3 ? md : DEFAULT_ENGRAVE_RULES.maxDigits };
}
const ENGRAVE_SIZE = "(XS|S|M|L|XL|XXL|XXXL|2XL|3XL|4XL|5XL|F|FREE)?";
/** รหัสฐานของรหัสสลักชื่อ (คงไซซ์ท้ายไว้: MGN236-01N/1M → MGN236-01M) · ไม่ใช่รูปแบบสลัก = null · ตัวอักษรเป็น A-Z ล้วน (normalize แล้ว) ไม่ต้อง escape */
export function engraveBase(code: string, rules: EngraveRules = DEFAULT_ENGRAVE_RULES): { base: string; suffix: string } | null {
  if (!rules.enabled) return null;
  const c = code.trim().toUpperCase();
  const letters = rules.letters.length ? `(${rules.letters.join("|")})?` : "()";
  // prefix แบบสั้นสุด (lazy) → ตัวอักษรสลักไม่ถูกกลืนเข้ารหัสฐาน (TTM131-03D/1 → TTM131-03 ไม่ใช่ TTM131-03D)
  const m = new RegExp(`^(.*?[A-Z0-9])${letters}/([0-9]{1,${rules.maxDigits}})${ENGRAVE_SIZE}$`).exec(c);
  if (!m || !m[1] || m[1].includes("/")) return null;
  return { base: m[1] + (m[4] ?? ""), suffix: `${m[2] ?? ""}/${m[3]}` };
}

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
  /** กฎรหัสสลักชื่อ (ไม่ส่ง = ไม่ใช้กฎนี้) */
  engrave?: EngraveRules,
): MatchSuggestion | null {
  const code = shopCode ? normalizeShopCode(shopCode) : "";
  if (code) {
    const exact = byCode.get(code) ?? byCode.get(code.toUpperCase());
    if (exact) return { sku: exact, confidence: "high", score: code === shopCode ? 100 : 99, why: code === shopCode ? "รหัสตรง" : "รหัสตรง (ตัดช่องว่าง/ตัวเลขนำหน้า)", why_en: code === shopCode ? "Same code" : "Same code (spaces / leading digits removed)" };
    const lower = code.toLowerCase();
    const ci = parentSkus.find((s) => s.code.toLowerCase() === lower);
    if (ci) return { sku: ci, confidence: "high", score: 98, why: "รหัสตรง (ไม่สนตัวพิมพ์)", why_en: "Same code (ignoring case)" };
    // รหัสชุด (A+B หรือ ชุด(A,B)) = หลายชิ้น ห้ามเดาเป็น SKU ชิ้นเดียว → หน้าจับคู่ให้ "สร้างชุด" แทน (เจ้าของเลือก 2026-12-18 ข้อ 1)
    if (parseAnySetCode(code, { plus: true })) return null;
    const sl = bySlashless?.get(slashlessKey(code));
    if (sl && !/\/\d+/.test(code)) return { sku: sl, confidence: "high", score: 97, why: `รหัสตรง (ในระบบมี /เลข ต่อท้ายสี: ${sl.code})`, why_en: `Same code (system adds /number after the colour: ${sl.code})` };
    const eb = engrave ? engraveBase(code, engrave) : null;
    const e = eb ? byCode.get(eb.base) ?? parentSkus.find((s) => s.code.toUpperCase() === eb.base) : undefined;
    if (eb && e) return { sku: e, confidence: "high", score: 96, why: `รหัสสลักชื่อ (${eb.suffix}) → ตัวฐาน ${e.code}`, why_en: `Engraving code (${eb.suffix}) → base ${e.code}` };
    const base = baseOfCode(code);
    const b = base ? byCode.get(base) ?? parentSkus.find((s) => s.code === base) : undefined;
    if (b) return { sku: b, confidence: "medium", score: 80, why: `ตัดไซซ์ท้ายรหัส (${code} → ${b.code})`, why_en: `Size suffix removed (${code} → ${b.code})` };
    const sb = base && !/\/\d+/.test(base) ? bySlashless?.get(slashlessKey(base)) : undefined;
    if (sb) return { sku: sb, confidence: "medium", score: 78, why: `ตัดไซซ์ท้ายรหัส (${code} → ${sb.code} · ในระบบมี /เลข ต่อท้ายสี)`, why_en: `Size suffix removed (${code} → ${sb.code} · system adds /number after the colour)` };
  }
  const lab = norm(label);
  if (lab && parentSkus.length) {
    const hits = parentSkus.filter((s) => s.color && norm(s.color).length >= 2 && lab.includes(norm(s.color)));
    if (hits.length === 1) return { sku: hits[0], confidence: "medium", score: 70, why: `ชื่อสีตรง (${hits[0].color})`, why_en: `Same colour name (${hits[0].color})` };
  }
  if (parentSkus.length === 1) return { sku: parentSkus[0], confidence: "low", score: 50, why: "รุ่นนี้มี SKU เดียว", why_en: "Only one SKU in this model" };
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
  if (s) return { skuId: s.id, via: "code" };
  // รหัสสลักชื่อ (TTM130-05G/1 → TTM130-05) = ของชิ้นเดียวกับ SKU หลัก · นับเข้า SKU หลักเลย ไม่ต้องจับคู่ทีละตัว
  //   (เจ้าของสั่ง 2026-12-18 "หน้าคลังออนไลน์ต้องมีทุกอย่างที่อยู่ในทุก platform") · ต้องมี SKU หลักตรงตัวเท่านั้น ไม่เดา
  const e = engraveSkuCode(code);
  const b = e ? byCode.get(e) : undefined;
  return b ? { skuId: b.id, via: "code" } : { skuId: null, via: "none" };
}

/** รหัส SKU หลักของรหัสสลักชื่อ (ไม่ใช่รูปแบบสลัก = null) — ใช้เติมรายการรหัสที่ต้องค้น SKU */
export function engraveSkuCode(code: string, rules: EngraveRules = DEFAULT_ENGRAVE_RULES): string | null {
  return engraveBase(code, rules)?.base ?? null;
}

export const CONFIDENCE_LABEL: Record<MatchConfidence, string> = { high: "มั่นใจ", medium: "น่าจะใช่", low: "เดา" };
export const CONFIDENCE_LABEL_EN: Record<MatchConfidence, string> = { high: "Confident", medium: "Likely", low: "Guess" };
