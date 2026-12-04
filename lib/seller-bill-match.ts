/**
 * ของกลาง (pure) — จับคู่ "รายการในบิลร้านจีน" กับ "บรรทัดใบสั่งซื้อของร้านเดียวกัน"
 *   ใช้ทั้ง server (ตอน AI อ่านเสร็จ) และหน้าเว็บ (โชว์เหตุผล/ป้ายความมั่นใจ) — ไม่มี import ฝั่ง server
 *
 * หลักคิด: จับได้เฉพาะของที่อยู่ในใบสั่งซื้อ (PO) ของร้านนี้เท่านั้น · ระบบเสนอ คนยืนยันทุกแถว
 *   คะแนนมาจาก: เคยจับคู่แล้ว (จำคู่) · AI เลือกให้ · ราคา ¥ ตรง PO · จำนวนตรง · ชื่อแปลไทยคล้าย · รหัส/เบอร์ตรง · ขนาด/สีขัดกัน = หักคะแนน
 * เอกสาร: docs/seller-bill-match.md
 */
import { nameSimilarity } from "@/lib/text-similarity";

export type MatchLevel = "ok" | "mid" | "no" | "fee";
export type LineDecision = "confirmed" | "skip" | "expense" | null;

/** 1 รายการในบิลร้าน (หลัง AI อ่าน + ผลจับคู่ + การตัดสินของคน) — เก็บใน purchase_delivery_bills.lines (kind=seller) */
export type SellerBillLine = {
  name_cn: string | null;
  spec_cn: string | null;
  name_th: string | null;
  spec_th: string | null;
  qty: number | null;
  unit: string | null;
  unit_price: number | null;
  amount: number | null;
  is_fee: boolean;                // ค่าส่งในจีน/ค่ากล่อง/ภาษี — ไม่จับกับ PO
  ai_pick: string | null;         // กลุ่มที่ AI เลือก (key)
  ai_conf: number | null;
  match_key: string | null;       // กลุ่มบรรทัด PO ที่จับคู่ (key) · null = ยังไม่เจอ
  level: MatchLevel;
  score: number;                  // 0..1 ความมั่นใจ (ไว้โชว์ %)
  reasons: string[];
  warns: string[];
  alias_hit: boolean;
  decision: LineDecision;         // confirmed = ใช่ · skip = ข้าม · expense = เพิ่มเป็นค่าใช้จ่าย (เฉพาะบรรทัดค่าใช้จ่าย)
  manual: boolean;                // คนเลือกจับคู่เอง
  voucher_line_ids: string[];     // บรรทัดในใบสำคัญที่สร้าง/อัปเดตจากแถวนี้ (หลังกดใส่ลงใบ)
  /** บิลลงน้อยกว่าที่ค้าง: keep = คงไว้รอส่วนที่เหลือ (ค่าเริ่ม) · reduce = ลดจำนวนในใบสั่งซื้อตามบิล */
  short_action: "keep" | "reduce" | null;
  /** เลือกเองแบบ "นอกใบสั่งซื้อ" = ผูกรหัสสินค้าอย่างเดียว (แท็บ สินค้าทั้งหมด / PO ร้านอื่นแบบใช้แค่รหัส) — match_key = null */
  sku_pick: SkuPick | null;
  /** เลือก PO ของร้านอื่น + ย้าย PO ใบนั้นมาเป็นร้านนี้ (ทำผ่าน API กลาง po-edit ก่อนใส่ลงใบ) — match_key = กลุ่มใน PO นั้น */
  move_po: { po_id: string; po_no: string; from_name: string | null } | null;
  /** ★ 2026-11-14 รหัสแถวคงที่ — ลากย้าย/แบ่งแถวแล้วข้อมูลที่ผูกแถว (voucher_line_ids) ไม่สลับ · แถวเก่าไม่มี = "L<ลำดับที่เก็บ>" */
  rid?: string | null;
  /** เลขบรรทัดบนกระดาษ (โชว์ "#3") — lib/bill-line-order · แถวที่แบ่งรอบได้เลขเดียวกับแถวเดิม */
  no?: number | null;
  /** หน้า/ไฟล์ที่เจอแถวนี้ (บิลหลายหน้า) */
  page?: number | null;
  /** ★ 2026-11-14 แถวเดียวลงหลาย PO (ของที่สั่ง 2 รอบแต่ส่งพร้อมกัน) — [{key, qty}] ≥ 2 รายการ · null = ลง PO เดียว (match_key) */
  alloc?: { key: string; qty: number }[] | null;
  /** ★ 2026-11-14 ส่วนลดของแถว (เจ้าของขอ) — ยอดเงิน ¥ หรือ % (มี % = คิดจาก %) · amount = ก่อนหักส่วนลด */
  discount?: number | null;
  discount_pct?: number | null;
  /** ★ 2026-12-04 ai_pick มาจากไหน: "image" = AI เทียบรูปสินค้า (ป้าย "รูปตรง (AI)") · ไม่มี = AI อ่านข้อความ */
  ai_by?: "image" | null;
};

/** ส่วนลดของแถวบิลเป็นยอดเงิน (% มีค่า = จำนวน × ราคา × % ÷ 100) · ไม่ติดลบ ไม่เกินยอดแถว */
export function billLineDiscount(l: Pick<SellerBillLine, "qty" | "unit_price" | "amount" | "discount" | "discount_pct">): number {
  const gross = l.amount != null ? Number(l.amount) : (Number(l.qty) || 0) * (Number(l.unit_price) || 0);
  const pct = Number(l.discount_pct) || 0;
  const d = pct > 0 ? gross * pct / 100 : Number(l.discount) || 0;
  return Math.round(Math.min(Math.max(0, d), Math.max(0, gross)) * 100) / 100;
}
export type SkuPick = { id: string; code: string; name: string; uom: string | null };

/** บรรทัด PO ย่อย (1 สินค้าในใบ PO อาจแตกหลายบรรทัดตามใบสั่งผลิต) */
export type PoGroupLine = { id: string; qty: number; remaining: number; qty_received?: number; sort_order: number; note: string | null; voucher_line_id: string | null; from_gr: boolean };

/** กลุ่มเป้าหมายการจับคู่ = สินค้า 1 ตัวใน PO 1 ใบ (รวมทุกบรรทัดของสินค้านั้นในใบ) */
export type PoGroup = {
  key: string;
  po_id: string;
  po_no: string;
  order_date: string | null;
  item_sku_id: string | null;
  code: string;
  item_name: string;              // ชื่อไม่มี [รหัส]
  name_cn: string | null;         // ชื่อจีนบนสินค้า (skus_v2.name_cn) — เติมจากบิลที่ยืนยันแล้ว
  uom: string | null;
  unit_price: number | null;      // ราคา/หน่วยใน PO (สกุลของ PO)
  qty_total: number;
  remaining: number;              // ยังไม่ได้ออกใบสำคัญ
  lines: PoGroupLine[];
  in_voucher: boolean;            // มีบรรทัดอยู่ในใบสำคัญนี้แล้ว (มาจากใบรับ/ใส่ไว้แล้ว)
  image_url: string | null;
  /** เฉพาะกลุ่มของ "PO ร้านอื่น" (แท็บ ② ในป๊อปเลือกเอง) */
  partner_id?: string | null;
  partner_name?: string | null;
  /** เหตุผลที่ย้าย PO ใบนี้มาร้านอื่นไม่ได้ (จ่ายเงิน/รับของ/ผูกบิลโอนเงินแล้ว) · null = ย้ายได้ */
  po_locked?: string | null;
};

export type AliasRow = { alias_key: string; item_sku_id: string | null; item_name: string | null };

const s = (v: unknown) => String(v ?? "").trim();
export const stripCode = (name: string) => s(name).replace(/^\s*\[[^\]]*\]\s*/, "").trim() || s(name);

/**
 * ★ 2026-11-23 ชื่อในบิล (ไทย) กับสินค้าที่จับคู่ "ไม่เข้ากันเลย" → เตือนก่อนยืนยันแถว
 *   เคสจริง: "ป้ายเข็มกลัดลายน่ารักรูปแมว" ถูกจับกับ "เทปใส 1.8 cm." ของ PO-2026-00075
 *   ภาษาไทยไม่มีเว้นวรรค → เทียบตัวอักษรคู่ติดกัน (bigram) หลังตัดรหัส/ตัวเลข/หน่วย · ใช้คู่ร่วมน้อยกว่า 15% = ไม่เข้ากัน
 *   ระวังเตือนผิด: เทียบเฉพาะเมื่อทั้งสองชื่อมีอักษรไทย และยาวพอ (ชื่อสั้น/ชื่ออังกฤษล้วน = ไม่เตือน)
 */
export function nameMismatch(billName: unknown, productName: unknown): boolean {
  const TH = /[\u0E00-\u0E7F]/;
  const a0 = s(billName), b0 = s(productName);
  if (!TH.test(a0) || !TH.test(b0)) return false;
  const norm = (x: string) => x.toLowerCase().replace(/\[[^\]]*\]/g, " ").replace(/\([^)]*\)/g, " ")
    .replace(/[0-9.,#×*+\-–_/\\:;'"“”‘’!?]+/g, " ").replace(/\b(cm|mm|kg|pcs|m|g)\b/g, " ").replace(/\s+/g, "");
  const grams = (x: string) => { const out = new Set<string>(); for (let i = 0; i < x.length - 1; i++) out.add(x.slice(i, i + 2)); return out; };
  const a = grams(norm(a0)), b = grams(norm(b0));
  if (a.size < 3 || b.size < 3) return false;
  let shared = 0;
  for (const g of b) if (a.has(g)) shared++;
  return shared / Math.min(a.size, b.size) < 0.15;
}
const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

/** กุญแจจำคู่: ชื่อจีน + สเปก ตัดช่องว่าง/เครื่องหมาย/ตัวพิมพ์ + แปลงตัวอักษรเต็มความกว้าง (ｍｍ → mm) */
export function aliasKey(nameCn: unknown, specCn: unknown): string {
  return `${s(nameCn)}|${s(specCn)}`.normalize("NFKC").toLowerCase().replace(/[\s,，。.、:：;；'"“”‘’()（）【】\[\]\-_/\\]+/g, "");
}

/**
 * ★ 2026-12-04 กุญแจจำคู่ตาม "รุ่น" ของร้าน (บรรทัดตัวเลือกใต้ชื่อสินค้า Taobao เช่น XZ7242 / QHXZ3823)
 *   ชื่อสินค้า Taobao ยาวและร้านแก้ชื่อบ่อย แต่รหัสรุ่นคงที่ → ยืนยันครั้งแรกครั้งเดียว ครั้งหน้าจับเอง
 *   ใช้เฉพาะสเปกที่เป็น "รหัสตัวอักษร+ตัวเลข" 1 ตัว ยาว ≥ 4 (สเปกแบบสี/ขนาด เช่น 银色 9mm ใช้ร่วมหลายสินค้า = ไม่ใช้)
 */
export function modelAliasKey(specCn: unknown): string | null {
  const toks = codeTokens(s(specCn)).filter((t) => t.length >= 4 && /[A-Z]/.test(t) && /\d/.test(t));
  return toks.length === 1 ? `m:${toks[0]}` : null;
}
/** กุญแจจำคู่ทั้งหมดของแถว (ชื่อ+สเปก · รุ่น) */
export function aliasKeysOf(l: Pick<SellerBillLine, "name_cn" | "spec_cn">): string[] {
  const out: string[] = [];
  const k = aliasKey(l.name_cn, l.spec_cn); if (k && k !== "|") out.push(k);
  const m = modelAliasKey(l.spec_cn); if (m) out.push(m);
  return out;
}
/** ราคานี้มีสินค้า (ต่างชิ้นกัน · ยังค้าง) ตัวเดียวในชุดที่เทียบ — ใช้ตอนบิลไม่มีรหัส */
export function uniquePrice(price: number, g: PoGroup, groups: PoGroup[]): boolean {
  const same = groups.filter((x) => (x.remaining > 0 || x.key === g.key) && Number(x.unit_price ?? 0) > 0 && priceEq(price, Number(x.unit_price)));
  return same.length > 0 && same.every((x) => x.key === g.key || sameItem(x, g));
}

/** กุญแจกลุ่ม = PO + (รหัสสินค้า หรือชื่อบรรทัด) */
export function groupKey(poId: string, skuId: string | null, itemName: string): string {
  return `${poId}|${skuId ? `s:${skuId}` : `n:${stripCode(itemName).toLowerCase().replace(/\s+/g, "")}`}`;
}

/** ของชิ้นเดียวกันไหม (ข้าม PO) — ใช้ตอนจำคู่ / หา PO อื่นที่มีของเดียวกัน */
export function sameItem(a: { item_sku_id: string | null; item_name: string | null }, b: { item_sku_id: string | null; item_name: string | null }): boolean {
  if (a.item_sku_id && b.item_sku_id) return a.item_sku_id === b.item_sku_id;
  if (a.item_sku_id || b.item_sku_id) return false;
  return stripCode(s(a.item_name)).toLowerCase().replace(/\s+/g, "") === stripCode(s(b.item_name)).toLowerCase().replace(/\s+/g, "") && !!s(a.item_name);
}

// ── สัญญาณจากข้อความ ──
/** ขนาดในชื่อ → มม. (9mm / 0.9 cm / 2ซม. / 9 มิล) */
export function sizesMm(text: string): number[] {
  const t = s(text).normalize("NFKC").toLowerCase();
  const out: number[] = [];
  const re = /(\d+(?:\.\d+)?)\s*(mm|มม\.?|มิล|cm|ซม\.?|ซ\.ม\.?|厘米|毫米|公分|cm\.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const v = Number(m[1]); if (!Number.isFinite(v) || v <= 0) continue;
    const u = m[2];
    out.push(round(/cm|ซม|ซ\.ม|厘米|公分/.test(u) ? v * 10 : v, 2));
  }
  return [...new Set(out)];
}

const COLOR_WORDS: [string, RegExp][] = [
  ["nickel", /นิเกิ้ล|นิกเกิล|镍|白镍/],
  ["gun", /รมดำ|枪|黑镍/],
  ["silver", /สีเงิน|银/],
  ["gold", /สีทอง|ทองอ่อน|金色|浅金|^金|金$/],
  ["black", /สีดำ|黑色|^黑|黑$/],
  ["white", /สีขาว|白色/],
  ["cream", /ครีม|米白|米色/],
  ["red", /สีแดง|红/],
  ["pink", /ชมพู|粉/],
  ["blue", /สีฟ้า|蓝/],
  ["navy", /กรมท่า|สีกรม|藏青|深蓝/],
  ["brown", /น้ำตาล|咖啡|棕/],
  ["green", /สีเขียว|绿/],
  ["yellow", /สีเหลือง|黄/],
  ["purple", /ม่วง|紫/],
  ["gray", /สีเทา|灰/],
];
/** สีหลักในข้อความ (ชุดเล็ก ๆ ไว้จับ "สีขัดกัน") — ไม่ต้องครบ ใช้ประกอบคะแนนเท่านั้น */
export function colorsOf(text: string): string[] {
  const t = s(text);
  const out: string[] = [];
  for (const [k, re] of COLOR_WORDS) if (re.test(t)) out.push(k);
  // "ดำ" ในคำว่า "รมดำ" ไม่นับเป็นดำ
  return out.includes("gun") ? out.filter((c) => c !== "black") : out;
}

/** รหัส/เบอร์ที่มีตัวเลข (G322, #402, NO.5, K-9260) — ตรงกัน = สัญญาณแรง */
export function codeTokens(text: string): string[] {
  const t = s(text).normalize("NFKC").toUpperCase();
  const out = new Set<string>();
  for (const m of t.matchAll(/[A-Z]*-?\d+[A-Z0-9]*/g)) {
    const v = m[0].replace(/-/g, "");
    if (/^\d+(MM|CM|M)$/.test(v)) continue;   // ขนาด (9MM, 2CM) ไม่ใช่รหัส — ดูแยกที่ sizesMm
    if (v.length >= 3 || /[A-Z]/.test(v)) out.add(v);
  }
  return [...out];
}

const priceEq = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, b * 0.02);

type Scored = { score: number; reasons: string[]; warns: string[]; alias: boolean };

/** คะแนนดิบของ 1 รายการในบิล กับ 1 กลุ่ม PO (มากกว่า = ใช่มากกว่า) */
export function scoreCandidate(line: SellerBillLine, g: PoGroup, ctx: { aliases: AliasRow[]; aiGroup: PoGroup | null; groups?: PoGroup[] }): Scored {
  let score = 0;
  const reasons: string[] = [];
  const warns: string[] = [];
  const keys = aliasKeysOf(line);
  const alias = keys.length > 0 && ctx.aliases.some((a) => keys.includes(a.alias_key) && sameItem(a, g));
  if (alias) { score += 4; reasons.push("เคยจับคู่แล้ว"); }

  const conf = Math.max(0.3, Math.min(1, Number(line.ai_conf ?? 0.6)));
  const aiWhy = line.ai_by === "image" ? "รูปตรง (AI)" : "AI ว่าใช่";
  if (line.ai_pick && line.ai_pick === g.key) { score += 3 * conf; reasons.push(aiWhy); }
  else if (ctx.aiGroup && ctx.aiGroup.key !== g.key && sameItem(ctx.aiGroup, g)) { score += 2.6 * conf; reasons.push(aiWhy); }   // ของเดียวกันคนละ PO
  const aiSaid = reasons.includes(aiWhy);

  // ชื่อจีนบนสินค้า (เติมจากบิลที่เคยยืนยัน — ร้านอื่นก็ได้) เทียบกับชื่อจีนในบิลตรง ๆ
  const cn = `${s(line.name_cn)} ${s(line.spec_cn)}`.trim();
  if (cn && g.name_cn) {
    const cnSim = nameSimilarity(cn, g.name_cn);
    if (cnSim >= 0.5) { score += 2.5 * cnSim; reasons.push("ชื่อจีนตรง"); }
  }

  const th = `${s(line.name_th)} ${s(line.spec_th)}`.trim();
  const sim = th ? nameSimilarity(th, g.item_name) : 0;
  if (sim >= 0.35) { score += 1.5 * sim; if (sim >= 0.6 && !aiSaid) reasons.push("ชื่อคล้าย"); }
  // ★ 2026-12-04 ชื่อไทยไม่เข้ากันเลย (เข็มกลัด ↔ เทปใส) = หักคะแนน เว้นแต่เคยจับคู่ / AI ยืนยัน
  if (!alias && !aiSaid && nameMismatch(th, g.item_name)) score -= 0.8;

  // รหัส/เบอร์ (G322, #402) ที่ตรงกัน
  const billCodes = codeTokens(`${s(line.name_cn)} ${s(line.spec_cn)} ${th}`);
  const poCodes = codeTokens(`${g.code} ${g.item_name}`);
  if (billCodes.some((c) => poCodes.includes(c))) { score += 1; reasons.push("เบอร์/รหัสตรง"); }

  // ขนาด/สีขัดกัน = น่าจะคนละตัว
  const bSize = sizesMm(`${s(line.spec_cn)} ${s(line.name_cn)} ${th}`), gSize = sizesMm(g.item_name);
  if (bSize.length && gSize.length) {
    if (bSize.some((x) => gSize.some((y) => Math.abs(x - y) < 0.05))) score += 0.6;
    else { score -= 1.5; warns.push("ขนาดไม่ตรง"); }
  }
  const bCol = colorsOf(`${s(line.spec_cn)} ${s(line.name_cn)} ${th}`), gCol = colorsOf(g.item_name);
  if (bCol.length && gCol.length) {
    if (bCol.some((c) => gCol.includes(c))) score += 0.5;
    else { score -= 1.2; warns.push("สีไม่ตรง"); }
  }

  const bp = Number(line.unit_price ?? 0), gp = Number(g.unit_price ?? 0);
  if (bp > 0 && gp > 0) {
    if (priceEq(bp, gp)) {
      score += 1.2; reasons.push("ราคาตรง");
      // ★ 2026-12-04 บิลไม่มีรหัส (Taobao) — ราคานี้มีสินค้าตัวเดียวในชุดที่เทียบ = สัญญาณแรง
      if (ctx.groups && uniquePrice(bp, g, ctx.groups)) { score += 1; reasons.push("ราคาไม่ซ้ำตัวอื่น"); }
    } else { if (Math.abs(bp - gp) / gp > 0.3) score -= 0.4; warns.push(`บิล ¥${fmt(bp)} · PO ¥${fmt(gp)}`); }
  }
  const q = Number(line.qty ?? 0);
  if (q > 0) {
    if (Math.abs(q - g.remaining) < 0.001 || Math.abs(q - g.qty_total) < 0.001) { score += 0.6; reasons.push("จำนวนตรง"); }
    else if (g.remaining > 0 && q > g.remaining) warns.push(`เกินที่ค้าง (ค้าง ${fmt(g.remaining)})`);
    else if (g.remaining > 0 && q < g.remaining) warns.push(`ส่งมา ${fmt(q)} จากที่ค้าง ${fmt(g.remaining)}`);
    else if (g.remaining <= 0 && !g.in_voucher) warns.push("ออกใบสำคัญครบแล้ว");
  }
  return { score, reasons, warns, alias };
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** คะแนนดิบ → ความมั่นใจ 0..0.99 */
export const confidenceOf = (raw: number) => Math.min(0.99, Math.max(0, 1 - Math.exp(-raw / 1.6)));
export const MATCH_MIN_SCORE = 1.2;     // ต่ำกว่านี้ = ไม่เจอ (ให้เลือกเอง)
export const MATCH_OK_SCORE = 3.2;      // สูงกว่านี้ + (ราคาตรง หรือ เคยจับคู่) = มั่นใจ

/** ใส่ผลของกลุ่มที่เลือกแล้วลงแถว (ใช้ทั้งตอนจับอัตโนมัติและตอนคนเลือกเอง) */
export function applyGroupToLine(line: SellerBillLine, g: PoGroup | null, groups: PoGroup[], aliases: AliasRow[], manual = false): SellerBillLine {
  if (line.is_fee) return { ...line, match_key: null, alloc: null, level: "fee", score: 0, reasons: [], warns: [], alias_hit: false, manual: false };
  if (!g) return { ...line, match_key: null, alloc: null, level: "no", score: 0, reasons: [], warns: [], alias_hit: false, manual: false };
  const aiGroup = line.ai_pick ? groups.find((x) => x.key === line.ai_pick) ?? null : null;
  const sc = scoreCandidate(line, g, { aliases, aiGroup, groups });
  const others = groups.filter((x) => x.key !== g.key && sameItem(x, g) && x.remaining > 0).length;
  const notes = others > 0 ? [`มีใน ${others + 1} PO`] : [];
  const okish = sc.reasons.includes("ราคาตรง") || sc.alias || sc.reasons.includes("ชื่อจีนตรง");
  const level: MatchLevel = manual ? "mid" : sc.score >= MATCH_OK_SCORE && okish && !sc.warns.some((w) => /ขนาด|สี/.test(w)) ? "ok" : "mid";
  // % ต้องสอดคล้องกับป้าย: มั่นใจ ≥ 80% · ให้เช็ก ≤ 79%
  const conf = confidenceOf(sc.score);
  return {
    ...line, match_key: g.key, alloc: null, level, score: manual ? 1 : round(level === "ok" ? Math.max(conf, 0.8) : Math.min(conf, 0.79), 2),
    reasons: manual ? sc.reasons.filter((r) => r === "ราคาตรง" || r === "จำนวนตรง") : sc.reasons,   // ป้าย "เลือกเอง" อยู่ที่ LevelBadge แล้ว
    warns: [...sc.warns, ...notes], alias_hit: sc.alias, manual,
  };
}

/** จับคู่ทุกแถวในบิลกับกลุ่ม PO ของร้านนี้ (ไม่แตะแถวที่คนตัดสินแล้ว) */
export function matchBillLines(lines: SellerBillLine[], groups: PoGroup[], aliases: AliasRow[]): SellerBillLine[] {
  // ★ 2026-12-04 จับคู่ "ทั้งบิลพร้อมกัน" (เดิมทีละแถว → 2 แถวแย่งกลุ่มเดียว / แถวที่เหลือไปจับของผิดชนิด)
  //   1) ให้คะแนนทุกคู่ (แถว × กลุ่ม) → เรียงคะแนนสูงก่อน → แต่ละกลุ่มให้แถวเดียว (คู่ที่ดีที่สุดได้ก่อน)
  //   2) แถวที่คู่ดี ๆ ถูกแถวอื่นเอาไปหมด → ใช้คู่ที่ดีที่สุดของตัวเอง (สินค้าเดียวกันหลายแถว — ส่วนท้ายแจกรอบ/เตือนซ้ำ)
  //   3) ตัดตัวเลือก: แถวที่ยังไม่เจอ ↔ ของที่ยังไม่มีใครจับในใบสั่งซื้อเดียวกับแถวอื่น → ราคาตรงตัวเดียว / เหลือ 1 ต่อ 1
  const pairs: { i: number; g: PoGroup; sc: number }[] = [];
  const open = (l: SellerBillLine) => !l.decision && !l.manual && !l.is_fee;
  lines.forEach((line, i) => {
    if (!open(line)) return;
    const aiGroup = line.ai_pick ? groups.find((x) => x.key === line.ai_pick) ?? null : null;
    for (const g of groups) {
      const { score } = scoreCandidate(line, g, { aliases, aiGroup, groups });
      if (score >= MATCH_MIN_SCORE) pairs.push({ i, g, sc: score });
    }
  });
  // เสมอกัน → PO ที่มีของค้างก่อน แล้วค่อย PO เก่าก่อน · แล้วแถวบนก่อน
  pairs.sort((a, b) => b.sc - a.sc || tieBreak(a.g, b.g) || a.i - b.i);
  const pick = new Map<number, PoGroup>();
  const taken = new Set<string>();
  const takenGroups: PoGroup[] = [];
  const bestOf = new Map<number, number>();
  for (const p of pairs) if (!bestOf.has(p.i)) bestOf.set(p.i, p.sc);
  for (const p of pairs) {
    if (pick.has(p.i) || taken.has(p.g.key)) continue;
    // ตัวเลือกสำรองที่แย่กว่าตัวที่ดีที่สุดของแถวนี้มาก = ไม่ใช่ของชิ้นนี้ (เช่น บิลมีสินค้าเดียวกัน 2 แถว) → ปล่อยให้ใช้ตัวที่ดีที่สุด
    if (p.sc < (bestOf.get(p.i) ?? 0) - 1) continue;
    // สินค้าเดียวกันอีกรอบ (PO อื่น) ที่ถูกจับไปแล้ว = ไม่ใช่ "ตัวเลือกอื่น" — ให้ขั้นแจกรอบท้ายฟังก์ชันจัดการ (เตือน "แยกไปรอบ …")
    if (takenGroups.some((t) => sameItem(t, p.g))) continue;
    pick.set(p.i, p.g); taken.add(p.g.key); takenGroups.push(p.g);
  }
  for (const p of pairs) if (!pick.has(p.i)) pick.set(p.i, p.g);   // pairs เรียงแล้ว = คู่ที่ดีที่สุดของแถวนั้น
  const elim = new Map<number, string>();
  const involvedPo = new Set([...pick.values()].map((g) => g.po_id));
  if (involvedPo.size > 0) {
    const free = groups.filter((g) => involvedPo.has(g.po_id) && g.remaining > 0 && !taken.has(g.key));
    const left = lines.map((l, i) => i).filter((i) => open(lines[i]) && !pick.has(i));
    const freeLeft = () => free.filter((g) => !taken.has(g.key));
    for (const i of left) {
      const bp = Number(lines[i].unit_price ?? 0); if (!(bp > 0)) continue;
      const hit = freeLeft().filter((g) => Number(g.unit_price ?? 0) > 0 && priceEq(bp, Number(g.unit_price)));
      if (hit.length === 1) { pick.set(i, hit[0]); taken.add(hit[0].key); elim.set(i, "ราคาตรงตัวเดียวที่เหลือ"); }
    }
    const rest = left.filter((i) => !pick.has(i));
    const fl = freeLeft();
    if (rest.length === 1 && fl.length === 1) { pick.set(rest[0], fl[0]); taken.add(fl[0].key); elim.set(rest[0], "เหลือตัวเดียวในใบสั่งซื้อ"); }
  }
  const out = lines.map((line, i) => {
    if (line.decision || line.manual) return line;
    if (line.is_fee) return applyGroupToLine(line, null, groups, aliases);
    const r = applyGroupToLine(line, pick.get(i) ?? null, groups, aliases);
    const why = elim.get(i);
    return why ? { ...r, level: "mid" as MatchLevel, reasons: [...r.reasons, why] } : r;
  });
  // แถวที่จับกลุ่มเดียวกันซ้ำ (บิลมีสินค้าเดียวกันหลายแถว) → ★ 2026-11-05 เจ้าของขอ: แจกไปคนละรอบ (PO) เก่าก่อน
  //   ถ้ารอบเดิมยังรับจำนวนของแถวนี้ได้ หรือไม่มีรอบอื่นที่ยังค้าง → คงไว้ + เตือน "ซ้ำกับแถวที่ N" (บิลแยกบรรทัดจริงก็มี)
  const seen = new Map<string, number>();
  const used = new Map<string, number>();   // จำนวนที่แถวก่อนหน้าใช้ไปต่อกลุ่ม
  const byKey = new Map(groups.map((g) => [g.key, g]));
  return out.map((l, i) => {
    if (!l.match_key) return l;
    const g = byKey.get(l.match_key);
    const q = Number(l.qty) || 0;
    const first = seen.get(l.match_key);
    if (first == null || !g) { seen.set(l.match_key, i); used.set(l.match_key, (used.get(l.match_key) ?? 0) + q); return l; }
    const left = g.remaining - (used.get(g.key) ?? 0);
    const next = !l.decision && !l.manual && left < q - 1e-9
      ? roundsOf(g, groups).find((x) => x.key !== g.key && x.remaining - (used.get(x.key) ?? 0) > 1e-9)
      : undefined;
    if (next) {
      seen.set(next.key, seen.get(next.key) ?? i);
      used.set(next.key, (used.get(next.key) ?? 0) + q);
      const moved = applyGroupToLine(l, next, groups, aliases);
      return { ...moved, level: moved.level === "ok" ? "mid" : moved.level, warns: [...moved.warns, `สินค้าซ้ำในบิล → แยกไปรอบ ${next.po_no}`] };
    }
    used.set(g.key, (used.get(g.key) ?? 0) + q);
    return { ...l, level: l.level === "ok" ? "mid" : l.level, warns: [...l.warns, `ซ้ำกับแถวที่ ${first + 1}`] };
  });
}
const tieBreak = (a: PoGroup, b: PoGroup) => (b.remaining > 0 ? 1 : 0) - (a.remaining > 0 ? 1 : 0) || s(a.order_date).localeCompare(s(b.order_date));
const byOldest = (a: PoGroup, b: PoGroup) => s(a.order_date).localeCompare(s(b.order_date)) || s(a.po_no).localeCompare(s(b.po_no));

/**
 * รอบ (ใบสั่งซื้อ) ทั้งหมดของสินค้าเดียวกับกลุ่มนี้ในร้าน — เรียงเก่าก่อน · รวมกลุ่มตัวเอง + รอบอื่นที่ยังค้าง
 * ★ 2026-11-05 เจ้าของถาม "มันจับคู่ใบสั่งรอบไหน ถ้ามีหลายรอบล่ะ" → แผงบิลร้านโชว์ปุ่มรอบให้เลือกในแถว (ข้อมูลจริง: 121/370 สินค้าค้างหลายรอบ มากสุด 6)
 */
export function roundsOf(g: PoGroup, groups: PoGroup[]): PoGroup[] {
  return groups.filter((x) => x.key === g.key || (sameItem(x, g) && x.remaining > 0 && !x.partner_id)).sort(byOldest);
}

/** แบ่งจำนวนในบิลลงหลายรอบ — เก่าก่อน ตามที่ค้าง · เกินที่ค้างรวม = ใส่รอบสุดท้าย · รอบที่ไม่ได้อะไร = ไม่คืน */
export function splitAcrossRounds(qty: number, rounds: PoGroup[]): { key: string; po_no: string; qty: number }[] {
  const out: { key: string; po_no: string; qty: number }[] = [];
  let left = round(qty);
  const open = rounds.filter((r) => r.remaining > 0);
  for (const [i, r] of open.entries()) {
    if (left <= 1e-9) break;
    const take = i === open.length - 1 ? left : Math.min(left, r.remaining);
    if (take > 1e-9) out.push({ key: r.key, po_no: r.po_no, qty: round(take) });
    left = round(left - take);
  }
  return out;
}

/**
 * ★ 2026-11-14 (รอบ 2) เจ้าของ: "PO 2 อัน อยากให้ขึ้นที่แถวเดียวกันเลย ไม่ต้องขึ้นเป็น #2 (ของที่สั่ง 2 PO แต่ส่งพร้อมกัน)"
 * แบ่งแถวบิล 1 แถวลงหลายรอบ (เก่าก่อน) "ในแถวเดิม" → alloc = [{key, qty}…] · match_key = รอบแรก (ไว้โชว์สินค้า/คะแนน)
 *   ได้รอบเดียว: รอบเดิม = ไม่เปลี่ยน · รอบอื่น (รอบเดิมเต็มแล้ว) = ย้ายทั้งแถวไปรอบนั้น
 *   ตอนใส่ลงใบ แถว alloc แตกเป็นแถวย่อยชั่วคราว (expandAllocRows) แล้วรวมกลับ (collapseAllocRows)
 */
export function allocRowAcrossRounds(l: SellerBillLine, rounds: PoGroup[], groups: PoGroup[], aliases: AliasRow[], note = "แบ่งลง"): SellerBillLine {
  const q = Number(l.qty) || 0;
  const parts = splitAcrossRounds(q, rounds);
  if (parts.length === 0 || (parts.length === 1 && parts[0].key === l.match_key)) return l;
  const first = groups.find((x) => x.key === parts[0].key) ?? rounds.find((x) => x.key === parts[0].key)!;
  const fromPo = groups.find((x) => x.key === l.match_key)?.po_no ?? "เดิม";
  const row = applyGroupToLine({ ...l, sku_pick: null, move_po: null }, first, groups, aliases, l.manual);
  if (parts.length === 1) return { ...row, decision: l.decision, warns: [...row.warns, `รอบ ${fromPo} ค้างไม่พอ → ย้ายไปรอบ ${first.po_no}`] };
  return { ...row, decision: l.decision, alloc: parts.map((p) => ({ key: p.key, qty: p.qty })), warns: [...row.warns.filter((w) => !/^เกินที่ค้าง/.test(w)), `${note} ${parts.length} PO (เก่าก่อน)`] };
}

/** สัดส่วนของแถวที่แบ่งหลาย PO: [{key, qty}] — แถวธรรมดา = [{match_key, qty}] · ไม่มีคู่ = [] */
export function allocOf(l: Pick<SellerBillLine, "alloc" | "match_key" | "qty">): { key: string; qty: number }[] {
  if (l.alloc && l.alloc.length >= 2) return l.alloc;
  return l.match_key ? [{ key: l.match_key, qty: Number(l.qty) || 0 }] : [];
}

/**
 * แถวที่แบ่งหลาย PO → แถวย่อยชั่วคราว 1 แถวต่อ PO (ไว้ใส่ลงใบ / คิดแผนแก้ PO / หาของที่ไม่อยู่ในบิล)
 *   ยอด ¥ แบ่งตามจำนวน แถวย่อยสุดท้ายเก็บเศษ ให้รวมเท่าเดิม · parent[i] = ลำดับแถวจริงของแถวย่อย i
 */
export function expandAllocRows(lines: SellerBillLine[]): { parts: SellerBillLine[]; parent: number[] } {
  const parts: SellerBillLine[] = []; const parent: number[] = [];
  lines.forEach((l, i) => {
    if (!l.alloc || l.alloc.length < 2) { parts.push(l); parent.push(i); return; }
    const alloc = l.alloc.filter((a) => a.qty > 0);   // PO ที่ใส่ 0 = ไม่ลง
    if (alloc.length < 2) { parts.push({ ...l, match_key: alloc[0]?.key ?? l.match_key, alloc: null }); parent.push(i); return; }
    const q = Number(l.qty) || 0;
    const total = l.amount ?? q * (l.unit_price ?? 0);
    let acc = 0;
    let discAcc = 0;
    alloc.forEach((a, k) => {
      const last = k === alloc.length - 1;
      const amt = last ? Math.round((total - acc) * 100) / 100 : Math.round(a.qty * (l.unit_price ?? 0) * 100) / 100;
      acc += amt;
      const disc = !(Number(l.discount_pct) > 0) && Number(l.discount) > 0 ? (last ? Math.round((Number(l.discount) - discAcc) * 100) / 100 : Math.round(Number(l.discount) * a.qty / (q || 1) * 100) / 100) : l.discount ?? null;
      if (typeof disc === "number" && !(Number(l.discount_pct) > 0)) discAcc += disc;
      parts.push({ ...l, match_key: a.key, qty: a.qty, amount: amt, discount: disc, alloc: null, voucher_line_ids: k === 0 ? l.voucher_line_ids : [], rid: `${l.rid ?? `L${i}`}#${k + 1}` });
      parent.push(i);
    });
  });
  return { parts, parent };
}

/** รวมแถวย่อยที่ใส่ลงใบแล้วกลับเป็นแถวจริง — รหัสรายการในใบ (voucher_line_ids) รวมกัน */
export function collapseAllocRows(original: SellerBillLine[], partsOut: SellerBillLine[], parent: number[]): SellerBillLine[] {
  return original.map((row, i) => {
    const mine = partsOut.filter((_, k) => parent[k] === i);
    if (!row.alloc || row.alloc.length < 2) return mine[0] ?? row;
    return { ...row, voucher_line_ids: [...new Set(mine.flatMap((p) => p.voucher_line_ids))], move_po: null };
  });
}

/**
 * แก้ PO ในแถว (ป้าย PO ในแถว): set = แก้จำนวนของ PO นั้น · add = เพิ่ม PO (จำนวน 0) · remove = เอา PO ออก
 *   จำนวนรวมทุก PO = จำนวนในบิลเสมอ → PO สุดท้ายปรับให้เอง (แก้ PO สุดท้ายเอง = PO ก่อนหน้าปรับแทน)
 *   เหลือ PO เดียว = กลับเป็นแถวธรรมดา (alloc = null) · คนแก้เองแล้ว = manual (แบ่งอัตโนมัติไม่ทับ)
 */
export function editAlloc(l: SellerBillLine, key: string, op: "set" | "add" | "remove", qty = 0): SellerBillLine {
  const total = round(Number(l.qty) || 0);
  let a = allocOf(l).map((x) => ({ ...x }));
  if (op === "add") { if (!a.some((x) => x.key === key)) a.push({ key, qty: 0 }); }
  else if (op === "remove") a = a.filter((x) => x.key !== key);
  else {
    const i = a.findIndex((x) => x.key === key);
    if (i < 0) return l;
    a[i].qty = round(Math.min(Math.max(0, qty), total));
    if (a.length >= 2) {
      const bal = i === a.length - 1 ? a.length - 2 : a.length - 1;
      a[bal].qty = round(Math.max(0, total - a.filter((_, k) => k !== bal).reduce((s2, x) => s2 + x.qty, 0)));
    }
  }
  if (a.length === 0) return { ...l, alloc: null, manual: true };
  if (a.length === 1) return { ...l, match_key: a[0].key, alloc: null, manual: true };
  return { ...l, match_key: a[0].key, alloc: a, manual: true };
}

/**
 * ปุ่ม "+ PO" ในแถว: เพิ่มรอบ (PO) ของสินค้าเดียวกัน แล้วแบ่งจำนวนในบิลใหม่ เก่าก่อน ตามที่ค้าง
 *   (บิลพอดีรอบแรกแล้ว = รอบที่เพิ่มได้ 0 — แก้จำนวนที่ป้ายเองได้)
 */
export function addAllocRound(l: SellerBillLine, key: string, groups: PoGroup[]): SellerBillLine {
  const g = groups.find((x) => x.key === l.match_key);
  const extra = groups.find((x) => x.key === key);
  if (!g || !extra) return l;
  const keys = new Set([...allocOf(l).map((a) => a.key), key]);
  const chosen = [...groups.filter((x) => keys.has(x.key))].sort(byOldest);
  if (chosen.length < 2) return l;
  const parts = splitAcrossRounds(Number(l.qty) || 0, chosen);
  const alloc = chosen.map((r) => ({ key: r.key, qty: parts.find((p) => p.key === r.key)?.qty ?? 0 }));
  return { ...l, match_key: alloc[0].key, alloc, manual: true };
}

/** จำนวนในบิลเปลี่ยน → PO สุดท้ายในแถวปรับตาม (ให้รวมเท่าจำนวนในบิล) */
export function rebalanceAlloc(l: SellerBillLine): SellerBillLine {
  if (!l.alloc || l.alloc.length < 2) return l;
  const total = round(Number(l.qty) || 0);
  const a = l.alloc.map((x) => ({ ...x }));
  const others = a.slice(0, -1).reduce((s2, x) => s2 + x.qty, 0);
  a[a.length - 1].qty = round(Math.max(0, total - others));
  return { ...l, alloc: a };
}

/**
 * บิลที่เคยแตกเป็นหลายแถว (รอบก่อน: "#12" 2 แถว รหัส b12 / b12.2) → รวมกลับเป็นแถวเดียวที่แบ่งหลาย PO
 *   รวมเฉพาะแถวที่ยังไม่ได้ใส่ลงใบ + ของเดียวกัน (ชื่อ/สเปก/ราคา) · ใส่ลงใบแล้ว = คงไว้แบบเดิม
 */
export function mergeSplitRows(lines: SellerBillLine[]): SellerBillLine[] {
  const out: SellerBillLine[] = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    const m = /^(.+)\.(\d+)$/.exec(l.rid ?? "");
    const base = m ? m[1] : null;
    const same = !!prev && !!base && (prev.rid === base || (prev.rid ?? "").startsWith(base + "."))
      && !(prev.voucher_line_ids?.length) && !(l.voucher_line_ids?.length) && !!prev.match_key && !!l.match_key
      && prev.name_cn === l.name_cn && prev.spec_cn === l.spec_cn && (prev.unit_price ?? null) === (l.unit_price ?? null);
    if (!same) { out.push(l); continue; }
    const alloc = [...allocOf(prev), { key: l.match_key!, qty: Number(l.qty) || 0 }];
    const qty = round(alloc.reduce((a, x) => a + x.qty, 0));
    const amount = prev.amount != null && l.amount != null ? Math.round((prev.amount + l.amount) * 100) / 100 : prev.amount ?? l.amount;
    out[out.length - 1] = { ...prev, rid: base, qty, amount, alloc, warns: prev.warns.filter((w) => !/^แบ่ง/.test(w)) };
  }
  return out;
}

/**
 * ★ 2026-11-14 เจ้าของ: "ตรง PO มันมี 2 ใบอะ แต่ได้แค่อันเดียว" → บิลมากกว่าที่ค้างรอบนั้น = แตกแถวลงรอบถัดไปให้อัตโนมัติ (เก่าก่อน)
 *   เช่น บิล 330 · PO-00246 ค้าง 240 · PO-00302 ค้าง 130 → 240 + 90
 * นับ "ที่ค้าง" หักจำนวนที่แถวก่อนหน้าในบิลเดียวกันจองไปแล้ว · ไม่แตะแถวที่ใส่ลงใบแล้ว / ค่าใช้จ่าย / ข้าม / ย้าย PO ร้านอื่น / ผูกรหัสอย่างเดียว
 * ไม่อยากแบ่ง → กดเลือกรอบเดียวที่ปุ่มรอบในแถว (หน้าเว็บ) ได้เหมือนเดิม — แถวที่คนเลือกเอง (manual) จึงไม่โดนแบ่งซ้ำ
 *   ยกเว้นแถวที่ระบุใน force (รหัสแถว) = เพิ่งเลือกสินค้าเองในป๊อป → แบ่งให้ครั้งเดียวตอนนั้น
 */
export function autoSplitRounds(lines: SellerBillLine[], groups: PoGroup[], aliases: AliasRow[], force?: Set<string>, onlyForce = false): SellerBillLine[] {
  const byKey = new Map(groups.map((g) => [g.key, g]));
  const used = new Map<string, number>();
  const take = (key: string, q: number) => used.set(key, (used.get(key) ?? 0) + q);
  const out: SellerBillLine[] = [];
  for (const l of lines) {
    const g = l.match_key ? byKey.get(l.match_key) : undefined;
    const q = Number(l.qty) || 0;
    const eligible = !!g && !l.is_fee && !l.move_po && !l.sku_pick && !(l.voucher_line_ids?.length) && l.decision !== "skip" && l.decision !== "expense" && q > 0
      && (onlyForce ? !!l.rid && !!force?.has(l.rid) : !l.manual || (!!l.rid && !!force?.has(l.rid)));
    const avail = (x: PoGroup) => Math.max(0, x.remaining - (used.get(x.key) ?? 0));
    if (!eligible || q <= avail(g!) + 1e-9) { if (l.alloc && l.alloc.length >= 2) for (const a of l.alloc) take(a.key, a.qty); else if (g) take(g.key, q); out.push(l); continue; }
    const rounds = roundsOf(g!, groups).map((r) => ({ ...r, remaining: avail(r) }));
    if (!rounds.some((r) => r.key !== g!.key && r.remaining > 1e-9)) { take(g!.key, q); out.push(l); continue; }
    const row = allocRowAcrossRounds(l, rounds, groups, aliases, "แบ่งอัตโนมัติลง");
    for (const a of allocOf(row)) take(a.key, a.qty);
    out.push(row);
  }
  return out;
}

/** จับคู่ + แบ่งรอบอัตโนมัติ (ใช้ทุกที่ที่อ่านบิลเพื่อลงใบสำคัญ) */
export function matchAndSplit(lines: SellerBillLine[], groups: PoGroup[], aliases: AliasRow[]): SellerBillLine[] {
  return autoSplitRounds(matchBillLines(lines, groups, aliases), groups, aliases);
}

/** รหัสแถวต้องไม่ว่าง/ไม่ซ้ำ (ข้อมูลเก่า / แถวที่แบ่ง) — ซ้ำหรือว่าง = ตั้งใหม่ */
export function ensureRowIds(lines: SellerBillLine[]): SellerBillLine[] {
  const seen = new Set<string>();
  return lines.map((l, i) => {
    let rid = l.rid ?? "";
    if (!rid || seen.has(rid)) { rid = `L${i}`; let k = 2; while (seen.has(rid)) rid = `L${i}.${k++}`; }
    seen.add(rid);
    return rid === l.rid ? l : { ...l, rid };
  });
}

/** แบ่งจำนวนในบิลลงบรรทัด PO ย่อยของกลุ่ม — ใบสั่งผลิตเก่าก่อน (ตามลำดับบรรทัด) · เกินที่ค้าง = ใส่บรรทัดสุดท้าย */
export function distributeQty(qty: number, lines: PoGroupLine[]): { id: string; qty: number }[] {
  const sorted = [...lines].sort((a, b) => a.sort_order - b.sort_order);
  if (!(qty > 0) || sorted.length === 0) return [];
  let left = qty;
  const out: { id: string; qty: number }[] = [];
  for (const l of sorted) {
    if (left <= 0) break;
    const take = Math.min(left, Math.max(0, l.remaining));
    if (take > 0) { out.push({ id: l.id, qty: round(take, 4) }); left = round(left - take, 4); }
  }
  if (left > 0) {
    const tail = out.length ? out[out.length - 1] : null;
    if (tail) tail.qty = round(tail.qty + left, 4);
    else out.push({ id: sorted[0].id, qty: round(left, 4) });
  }
  return out;
}

/**
 * ★ 2026-11-15 ชื่อแบบนี้ = "ค่า…" ในบิล (ค่าส่ง/ค่าแพ็ก/ค่ากล่อง/ภาษี/ค่าธรรมเนียม) ไม่ใช่สินค้า
 * เดิมเห็น 包装 / 纸箱 เฉย ๆ ก็ตีเป็นค่าใช้จ่าย → ถุง/กล่องที่ร้านบรรจุภัณฑ์ขาย (pe袋塑料袋包装…) จับคู่ไม่ได้
 */
export const isFeeName = (s: string | null | undefined) => /运费|快递|物流|包装费|打包费|纸箱费|手续费|税/.test(String(s ?? ""));

const round2 = (n: number) => Math.round(n * 100) / 100;
/** ★ 2026-11-15 ยอดแถวที่ใบสำคัญใช้จริง = จำนวน × ราคา − ส่วนลด (ไม่ใช่ยอดที่บิลเขียน) · ไม่มีจำนวน/ราคา = ใช้ยอดที่บิลเขียน */
export function billRowCalc(l: Pick<SellerBillLine, "qty" | "unit_price" | "amount" | "discount" | "discount_pct">): number {
  const q = Number(l.qty ?? 0), p = Number(l.unit_price ?? 0);
  const gross = q > 0 && p > 0 ? q * p : Number(l.amount ?? 0);
  return round2(gross - billLineDiscount({ ...l, amount: gross }));
}
/**
 * ★ 2026-11-15 ยอดที่บิลเขียน (amount ที่ AI อ่าน) ไม่ตรง จำนวน × ราคา เกิน ¥0.05 (เจ้าของ: "บวกเลขไม่ตรง" — 1,240 × 1.6 = 1,984 แต่บิลเขียน 1,990.40)
 * fixQty = จำนวนที่ทำให้ตรง (ยอด ÷ ราคา เป็นเลขเต็ม) · fixPrice = ราคาที่ทำให้ตรง (4 ตำแหน่ง)
 */
export function billRowMismatch(l: Pick<SellerBillLine, "qty" | "unit_price" | "amount">): { printed: number; calc: number; diff: number; fixQty: number | null; fixPrice: number | null } | null {
  const q = Number(l.qty ?? 0), p = Number(l.unit_price ?? 0);
  if (l.amount == null || !(q > 0) || !(p > 0)) return null;
  const a = Number(l.amount), gross = q * p;
  if (Math.abs(gross - a) <= 0.05) return null;
  const q2 = a / p, p2 = Math.round((a / q) * 10000) / 10000;
  return {
    printed: round2(a), calc: round2(gross), diff: round2(a - gross),
    fixQty: Math.abs(q2 - Math.round(q2)) < 1e-6 && Math.round(q2) > 0 ? Math.round(q2) : null,
    fixPrice: Math.abs(p2 * q - a) <= 0.01 ? p2 : null,
  };
}

/** ตรวจตัวเลขในบิล: จำนวน × ราคา = ยอดที่บิลเขียน ทุกแถว (ต่างเกิน ¥0.05) + ผลรวม (แบบที่ใบใช้) = ยอดรวมบิล */
export function checkBillMath(lines: SellerBillLine[], total: number | null): { rowsBad: number[]; sum: number; totalOk: boolean | null } {
  const rowsBad: number[] = [];
  let sum = 0;
  lines.forEach((l, i) => {
    sum += billRowCalc(l);   // ★ 2026-11-15 ผลรวมแบบเดียวกับที่ใบสำคัญคิด (เดิมใช้ยอดที่บิลเขียน → บอกว่าตรงทั้งที่ใบคิดได้น้อยกว่า)
    if (billRowMismatch(l)) rowsBad.push(i);
  });
  sum = round2(sum);
  return { rowsBad, sum, totalOk: total == null || !(total > 0) ? null : Math.abs(sum - total) <= 0.05 };
}

/** ชื่อจีนที่จะเติมให้สินค้า = ชื่อ + สเปกตามบิล (เช่น "狗扣 9mm 银色") · ว่าง = ไม่เติม */
export function cnNameForSku(line: Pick<SellerBillLine, "name_cn" | "spec_cn">): string | null {
  const v = `${s(line.name_cn)} ${s(line.spec_cn)}`.replace(/\s+/g, " ").trim();
  return v && /[一-鿿]/.test(v) ? v.slice(0, 200) : null;
}

/** แถวที่ยังไม่ได้ตัดสิน (ต้องเป็น 0 ก่อนใส่ลงใบ) */
export const undecidedCount = (lines: SellerBillLine[]) =>
  lines.filter((l) => !(l.decision === "skip" || l.decision === "expense" || (l.decision === "confirmed" && (l.match_key || l.is_fee || l.sku_pick)))).length;

/** แถวนอกใบสั่งซื้อ (ผูกรหัสสินค้าอย่างเดียว) ที่ยืนยันแล้ว — ไว้ถาม "เปิดใบสั่งซื้อย้อนหลังให้ร้านนี้ไหม" */
export const outsidePoLines = (lines: SellerBillLine[]) => lines.filter((l) => l.decision === "confirmed" && !l.is_fee && !l.match_key && !!l.sku_pick);

/** ใบ้ให้แถวที่ไม่เจอใน PO ร้านนี้: ของที่น่าจะใช่ใน PO ร้านอื่น (คนต้องกดเลือกเอง — ไม่ผูกให้อัตโนมัติ) */
export function otherShopHint(line: SellerBillLine, others: PoGroup[]): PoGroup | null {
  if (line.is_fee || line.match_key || line.sku_pick || line.decision || others.length === 0) return null;
  const [m] = matchBillLines([{ ...line, ai_pick: null, manual: false }], others, []);
  return m?.match_key ? others.find((g) => g.key === m.match_key) ?? null : null;
}

/** แปลงแถวจาก AI/DB ให้ครบช่อง (กันข้อมูลเก่าหรือ AI ตอบไม่ครบ) */
/** แถวจาก DB/หน้าเว็บ → SellerBillLine · idx = ลำดับที่เก็บ (ส่งมาจาก .map) ใช้ตั้งรหัสแถวให้แถวเก่าที่ยังไม่มี rid */
export function normalizeBillLine(r: Record<string, unknown>, idx?: number): SellerBillLine {
  const n = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(String(v).replace(/[,，\s¥￥]/g, "")); return Number.isFinite(x) ? x : null; };
  const t = (v: unknown) => s(v) || null;
  const dec = r.decision === "confirmed" || r.decision === "skip" || r.decision === "expense" ? r.decision : null;
  return {
    name_cn: t(r.name_cn), spec_cn: t(r.spec_cn), name_th: t(r.name_th), spec_th: t(r.spec_th),
    qty: n(r.qty), unit: t(r.unit), unit_price: n(r.unit_price), amount: n(r.amount),
    is_fee: r.is_fee === true, ai_pick: t(r.ai_pick), ai_conf: n(r.ai_conf), ai_by: r.ai_by === "image" ? "image" : null,
    match_key: t(r.match_key), level: (["ok", "mid", "no", "fee"].includes(String(r.level)) ? r.level : r.is_fee === true ? "fee" : "no") as MatchLevel,
    score: n(r.score) ?? 0, reasons: Array.isArray(r.reasons) ? (r.reasons as unknown[]).map(String) : [], warns: Array.isArray(r.warns) ? (r.warns as unknown[]).map(String) : [],
    alias_hit: r.alias_hit === true, decision: dec, manual: r.manual === true,
    voucher_line_ids: Array.isArray(r.voucher_line_ids) ? (r.voucher_line_ids as unknown[]).map(String).filter(Boolean) : [],
    short_action: r.short_action === "reduce" ? "reduce" : r.short_action === "keep" ? "keep" : null,
    sku_pick: skuPickOf(r.sku_pick),
    move_po: movePoOf(r.move_po),
    rid: s(r.rid) || (typeof idx === "number" ? `L${idx}` : null),
    no: n(r.no), page: n(r.page),
    alloc: allocParse(r.alloc),
    discount: n(r.discount) != null && (n(r.discount) as number) > 0 ? n(r.discount) : null,
    discount_pct: n(r.discount_pct) != null && (n(r.discount_pct) as number) > 0 ? n(r.discount_pct) : null,
  };
}
function allocParse(v: unknown): SellerBillLine["alloc"] {
  if (!Array.isArray(v)) return null;
  const a = (v as Record<string, unknown>[]).map((x) => ({ key: s(x?.key), qty: Number(x?.qty) || 0 })).filter((x) => x.key);
  return a.length >= 2 ? a : null;
}
function skuPickOf(v: unknown): SkuPick | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || !s(o.id)) return null;
  return { id: s(o.id), code: s(o.code), name: s(o.name), uom: s(o.uom) || null };
}
function movePoOf(v: unknown): SellerBillLine["move_po"] {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || !s(o.po_id)) return null;
  return { po_id: s(o.po_id), po_no: s(o.po_no), from_name: s(o.from_name) || null };
}

// ── ของที่ร้านส่งไม่ครบ ──

/** บิลลงน้อยกว่าที่ค้างในใบสั่งซื้อไหม → จำนวนที่ขาด (0 = ไม่ขาด) */
export function shortfallOf(line: Pick<SellerBillLine, "qty" | "is_fee" | "match_key">, g: PoGroup | null | undefined): number {
  if (!g || line.is_fee || !line.match_key) return 0;
  const q = Number(line.qty ?? 0);
  return q > 0 && g.remaining - q > 0.0001 ? round(g.remaining - q, 4) : 0;
}

/** จำนวนที่ยังค้างรับ (สั่ง − รับแล้ว) ของกลุ่ม */
export const pendingReceiveOf = (g: PoGroup) => round(g.lines.reduce((a, l) => a + Math.max(0, l.qty - Number(l.qty_received ?? 0)), 0), 4);

/**
 * "ไม่อยู่ในบิล" — ของในใบสั่งซื้อของร้านนี้ที่ยังค้างรับ แต่บิลนี้ไม่มี (ร้านยังไม่มีของ)
 *   scope "bill" (ค่าเริ่ม) = รอบสั่งเดียวกับบิล: PO ที่จับคู่ในบิล + PO ของร้านนี้ที่ "สั่งวันเดียวกัน"
 *     (ของจริง PO จีน 68% มีสินค้าตัวเดียว — เปิดแยกใบตามใบสั่งผลิต · สั่งร้านครั้งเดียว = หลาย PO วันเดียวกัน)
 *   scope "shop" = ของค้างรับทั้งร้าน
 */
export function missingGroups(lines: SellerBillLine[], groups: PoGroup[], scope: "bill" | "shop" = "bill"): PoGroup[] {
  const used = new Set(lines.filter((l) => l.match_key && l.decision !== "skip").map((l) => l.match_key as string));
  const hit = groups.filter((g) => used.has(g.key));
  const pos = new Set(hit.map((g) => g.po_id));
  const dates = new Set(hit.map((g) => s(g.order_date)).filter(Boolean));
  const sameRound = (g: PoGroup) => pos.has(g.po_id) || (!!g.order_date && dates.has(s(g.order_date)));
  return groups.filter((g) => !used.has(g.key) && (scope === "shop" || sameRound(g)) && pendingReceiveOf(g) > 0 && g.lines.some((l) => !l.from_gr));
}

/**
 * แผน "ลดจำนวนในใบสั่งซื้อตามบิล" ของ 1 กลุ่ม — แบ่งจำนวนบิลลงบรรทัดเหมือนตอนใส่ลงใบ (ใบสั่งผลิตเก่าก่อน)
 *   จำนวนใหม่ต่อบรรทัด = ที่ออกใบสำคัญใบอื่นไปแล้ว + ที่ได้จากบิลนี้ (ไม่ต่ำกว่าที่รับแล้ว)
 *   ได้ 0 = ปิดยอดบรรทัดนั้น (ใบสั่งซื้อตั้งจำนวน 0 ไม่ได้) · เท่าเดิม = ไม่แตะ
 */
export function reducePlan(billQty: number, g: PoGroup): { line_qty: { id: string; from: number; qty: number }[]; close: string[] } {
  const alloc = new Map(distributeQty(billQty, g.lines).map((a) => [a.id, a.qty]));
  const out = { line_qty: [] as { id: string; from: number; qty: number }[], close: [] as string[] };
  for (const l of g.lines) {
    const billedElsewhere = Math.max(0, l.qty - l.remaining);
    const next = round(Math.max(billedElsewhere + (alloc.get(l.id) ?? 0), Number(l.qty_received ?? 0)), 4);
    if (next >= l.qty - 0.0001) continue;
    if (next <= 0) out.close.push(l.id);
    else out.line_qty.push({ id: l.id, from: l.qty, qty: next });
  }
  return out;
}
