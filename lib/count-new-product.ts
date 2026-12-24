/**
 * ฟอร์มสินค้าใหม่ในหน้านับสต๊อก — ตัวช่วย pure (ใช้ได้ทั้งหน้าจอ เซิร์ฟเวอร์ และเทสต์)
 *   - NpDraft = ค่าที่พิมพ์ในฟอร์ม (สตริง) · NewProductData = ค่าที่เก็บใน erp_stock_count_new_items.data
 *   - composeName = ประกอบชื่อจากรูปแบบ (ค่าเริ่มต้น ประเภท + วงใน + สี · ช่องว่างข้ามโดยไม่ทิ้งช่องว่าง/เครื่องหมาย)
 *   - suggestNextCode = รหัสถัดไปตามรหัสนำหน้าของประเภท (เลขท้ายมากสุด + 1 · คงจำนวนหลัก)
 *   - similarOptions = เสนอตัวเลือกที่คล้ายกัน กันสร้างแท็ก/สี/ประเภทซ้ำ (ของกลางตัวจัดการตัวเลือกใช้ด้วย)
 *   - parseVoiceLocal = แยกคำพูดภาษาไทยลงช่อง แบบไม่ใช้ AI (ตัวเลขพูดหยาบ ๆ "ยี่สิบห้า" "ศูนย์จุดแปดห้า")
 *
 * key ใน data ตกลงกับ session 3 (lib/count-item-edit "ต้องเติม"): buy_price · supplier_id · inner_w/inner_h · size_l/size_h/size_t
 */

export type NamePart = "type" | "inner" | "color" | "size" | "detail" | "weight";
export const NAME_PARTS: { key: NamePart; label: string }[] = [
  { key: "type", label: "ประเภท" },
  { key: "inner", label: "วงใน" },
  { key: "color", label: "สี" },
  { key: "size", label: "ขนาด" },
  { key: "detail", label: "รายละเอียดพิเศษ" },
  { key: "weight", label: "น้ำหนัก" },
];
export const DEFAULT_NAME_PATTERN: NamePart[] = ["type", "inner", "color"];

export type SizeUnit = "mm" | "cm";
export type Currency = "CNY" | "THB";
export type ItemKind = "product" | "material";
export type ItemCondition = "active" | "discontinued" | "defective" | "sample";
export const ITEM_CONDITIONS: { key: ItemCondition; label: string }[] = [
  { key: "active", label: "ใช้งาน" },
  { key: "discontinued", label: "เลิกผลิต" },
  { key: "defective", label: "ของเสีย" },
  { key: "sample", label: "ของตัวอย่าง" },
];
export const unitLabel = (u: SizeUnit | string | null | undefined) => (u === "cm" ? "ซม." : "มม.");

/** ค่าที่พิมพ์ในฟอร์ม (ทุกช่องเป็นสตริง ยกเว้นรายการ) */
export type NpDraft = {
  sku_code: string;
  kind: ItemKind | "";
  type_id: string; type_name: string;
  size_l: string; size_h: string; size_t: string; size_unit: SizeUnit;
  inner_w: string; inner_h: string;
  color: string; uom_id: string; detail: string; weight_g: string; item_condition: ItemCondition | "";
  buy_price: string; buy_currency: Currency;
  supplier_id: string; supplier_name: string; supplier_sku: string; supplier_link: string;
  price: string;
  /** หมายเหตุ (กล่องใหญ่ · skus_v2.note) */
  note: string;
  tag_ids: string[];
  /** true = ชื่อยังตามรูปแบบอัตโนมัติ · false = ผู้ใช้แก้ชื่อเองแล้ว (ไม่ทับ) */
  name_auto: boolean;
  copied_from: string;
};
export const EMPTY_DRAFT: NpDraft = {
  sku_code: "", kind: "", type_id: "", type_name: "",
  size_l: "", size_h: "", size_t: "", size_unit: "mm", inner_w: "", inner_h: "",
  color: "", uom_id: "", detail: "", weight_g: "", item_condition: "",
  buy_price: "", buy_currency: "CNY", supplier_id: "", supplier_name: "", supplier_sku: "", supplier_link: "",
  price: "", note: "", tag_ids: [], name_auto: true, copied_from: "",
};

/** ค่าที่ "จำไว้" ข้ามชิ้น (ข้อ C: เพิ่มติดกันหลายชิ้นไม่ต้องกรอกซ้ำ) */
export const STICKY_KEYS = ["kind", "type_id", "type_name", "uom_id", "size_unit", "buy_currency", "supplier_id", "supplier_name", "item_condition", "tag_ids"] as const;
export function stickyFrom(d: NpDraft): Partial<NpDraft> {
  const out: Partial<NpDraft> = {};
  for (const k of STICKY_KEYS) (out as Record<string, unknown>)[k] = d[k];
  return out;
}
/** ปุ่ม "เพิ่มอีกชิ้นแบบเดิมแต่เปลี่ยนสี" — คัดลอกทุกช่อง ยกเว้นรหัส สี (ให้เลือกใหม่) · ชื่อกลับเป็นอัตโนมัติ */
export function cloneForNewColor(d: NpDraft): NpDraft {
  return { ...d, sku_code: "", color: "", name_auto: true, copied_from: "", tag_ids: [...d.tag_ids] };
}

export function normCode(raw: string | null | undefined): string {
  return String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

/** ข้อความที่พิมพ์/สแกนไว้ในหน้านับ → ตั้งต้นสินค้าใหม่: มีอักษรไทย หรือเป็นคำเว้นวรรคไม่มีตัวเลข = ชื่อ · นอกนั้น = รหัส SKU */
export function newItemSeed(raw: string | null | undefined): { code: string; name: string } {
  const s = String(raw ?? "").trim();
  if (/[\u0E00-\u0E7F]/.test(s) || (/\s/.test(s) && !/\d/.test(s))) return { code: "", name: s };
  return { code: normCode(s), name: "" };
}

/** แปลงตัวเลขที่พิมพ์ (ว่าง = null · มีคอมมา = ตัดออก · ไม่ใช่ตัวเลข = NaN) */
export function num(s: string | number | null | undefined): number | null {
  if (s == null) return null;
  const t = String(s).trim().replace(/,/g, "");
  if (t === "") return null;
  return Number(t);
}
const fmtNum = (n: number) => String(Math.round(n * 1000) / 1000);
const nstr = (v: unknown) => (v == null || v === "" ? "" : String(v));

/** ช่องตัวเลขที่ผิด (ข้อความภาษาคน) — ว่าง = ผ่าน */
export function invalidNumbers(d: NpDraft): string[] {
  const bad: string[] = [];
  const check: [keyof NpDraft, string][] = [["size_l", "กว้าง"], ["size_h", "สูง"], ["size_t", "หนา"], ["inner_w", "วงใน แนวนอน"], ["inner_h", "วงใน แนวตั้ง"], ["weight_g", "น้ำหนัก"], ["buy_price", "ราคาซื้อ"], ["price", "ราคาขาย"]];
  for (const [k, label] of check) {
    const n = num(d[k] as string);
    if (n != null && (!Number.isFinite(n) || n < 0)) bad.push(label);
  }
  return bad;
}

export type NameInput = Pick<NpDraft, "type_name" | "inner_w" | "inner_h" | "color" | "size_l" | "size_h" | "size_t" | "size_unit" | "detail" | "weight_g">;

/** ประกอบชื่อตามรูปแบบ — ส่วนที่ว่างข้ามไป ไม่มีช่องว่างซ้อน/เครื่องหมายเกิน */
export function composeName(d: NameInput, pattern: NamePart[] = DEFAULT_NAME_PATTERN): string {
  const u = unitLabel(d.size_unit);
  const nums = (vals: string[]) => vals.map((v) => num(v)).filter((n): n is number => n != null && Number.isFinite(n)).map(fmtNum);
  const part = (p: NamePart): string => {
    switch (p) {
      case "type": return d.type_name.trim();
      case "inner": { const v = nums([d.inner_w, d.inner_h]); return v.length ? `วงใน ${v.join("x")} ${u}` : ""; }
      case "color": return d.color.trim();
      case "size": { const v = nums([d.size_l, d.size_h, d.size_t]); return v.length ? `${v.join("x")} ${u}` : ""; }
      case "detail": return d.detail.trim();
      case "weight": { const v = nums([d.weight_g]); return v.length ? `${v[0]} ก.` : ""; }
    }
  };
  return pattern.map(part).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

/** รหัสถัดไปตามรหัสนำหน้า — นับเฉพาะรหัสที่ "รหัสนำหน้า + ตัวเลขล้วน" (กันรหัสแปลก) · ไม่มีเลย = 001 */
export function suggestNextCode(prefix: string, codes: string[]): string | null {
  const p = normCode(prefix);
  if (!p) return null;
  const esc = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${esc}(\\d+)$`);
  let max = 0, digits = 3;
  for (const c of codes) {
    const m = normCode(c).match(re);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (n > max) max = n;
    if (m[1].length > digits) digits = m[1].length;
  }
  return p + String(max + 1).padStart(digits, "0");
}

// ── เทียบชื่อคล้ายกัน (กันตัวเลือกซ้ำ) ──
export function normName(s: string): string {
  return String(s ?? "").toLowerCase().normalize("NFC").replace(/[\s\-_./,()#]+/g, "");
}
function lev(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}
export type SimilarHit<T> = { item: T; same: boolean };
/** ตัวเลือกที่ชื่อเหมือน/คล้าย (เหมือน = ตรงตัวหลังตัดช่องว่างและเครื่องหมาย) — เหมือนก่อน แล้วคล้าย */
export function similarOptions<T>(input: string, items: T[], nameOf: (t: T) => string[], limit = 5): SimilarHit<T>[] {
  const q = normName(input);
  if (q.length < 2) return [];
  const out: (SimilarHit<T> & { score: number })[] = [];
  for (const it of items) {
    let best = 99, same = false;
    for (const raw of nameOf(it)) {
      const n = normName(raw);
      if (!n) continue;
      if (n === q) { same = true; best = 0; break; }
      if (n.includes(q) || q.includes(n)) best = Math.min(best, 1);
      else {
        const cap = Math.max(q.length, n.length) >= 6 ? 2 : 1;
        const d = lev(q, n, cap);
        if (d <= cap) best = Math.min(best, 1 + d);
      }
    }
    if (best < 99) out.push({ item: it, same, score: best });
  }
  return out.sort((a, b) => a.score - b.score).slice(0, limit).map(({ item, same }) => ({ item, same }));
}

// ── ตัวเลขภาษาไทยที่พูด → ตัวเลข ──
const DIGIT: Record<string, number> = { "ศูนย์": 0, "หนึ่ง": 1, "เอ็ด": 1, "สอง": 2, "ยี่": 2, "สาม": 3, "สี่": 4, "ห้า": 5, "หก": 6, "เจ็ด": 7, "แปด": 8, "เก้า": 9 };
const MULT: Record<string, number> = { "สิบ": 10, "ร้อย": 100, "พัน": 1000, "หมื่น": 10000, "แสน": 100000 };
const NUM_WORD = /(?:ศูนย์|หนึ่ง|เอ็ด|สอง|ยี่|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|ร้อย|พัน|หมื่น|แสน|จุด)+/g;
const TOKEN = /ศูนย์|หนึ่ง|เอ็ด|สอง|ยี่|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|ร้อย|พัน|หมื่น|แสน|จุด/g;

/** "ยี่สิบห้า" → 25 · "ศูนย์จุดแปดห้า" → 0.85 · "สองร้อย" → 200 · อ่านไม่ได้ = null */
export function thaiWordsToNumber(s: string): number | null {
  const toks: string[] = s.match(TOKEN) ?? [];
  if (!toks.length) return null;
  const dot = toks.indexOf("จุด");
  const intToks = dot >= 0 ? toks.slice(0, dot) : toks;
  const decToks = dot >= 0 ? toks.slice(dot + 1) : [];
  // ต้องมีตัวเลขอย่างน้อย 1 ตัว (กัน "เรียบร้อย" → 100) — ยกเว้น "สิบ" เดี่ยว ๆ
  if (!intToks.some((t) => t in DIGIT) && !(intToks.length === 1 && intToks[0] === "สิบ") && !decToks.length) return null;
  let total = 0, cur = 0;
  for (const t of intToks) {
    if (t in DIGIT) cur = DIGIT[t];
    else if (t in MULT) { total += (cur || 1) * MULT[t]; cur = 0; }
  }
  total += cur;
  if (!decToks.length) return total;
  const dec = decToks.filter((t) => t in DIGIT).map((t) => DIGIT[t]).join("");
  return dec ? Number(`${total}.${dec}`) : total;
}
/** แทนคำตัวเลขไทยในประโยคด้วยตัวเลข (ช่วยให้จับ "กว้างยี่สิบห้า" ได้) */
export function replaceThaiNumbers(text: string): string {
  return text.replace(NUM_WORD, (m) => {
    const n = thaiWordsToNumber(m);
    return n == null ? m : ` ${n} `;
  });
}

export type VoiceOptions = {
  types: { id: string; name: string; kind?: ItemKind | null }[];
  colors: string[];
  uoms: { id: string; name: string; aliases?: string[] }[];
  suppliers?: { id: string; name: string }[];
};

const N = "(\\d+(?:\\.\\d+)?)";
const firstMatch = (t: string, re: RegExp) => { const m = t.match(re); return m ? m : null; };
function longestHit<T>(text: string, items: T[], names: (t: T) => string[]): T | null {
  const low = text.toLowerCase();
  let best: T | null = null, len = 0;
  for (const it of items) for (const n of names(it)) {
    const k = n.trim().toLowerCase();
    if (k.length >= 2 && low.includes(k) && k.length > len) { best = it; len = k.length; }
  }
  return best;
}

/** แยกคำพูดลงช่อง (ไม่ใช้ AI · ฟรี) — คืนเฉพาะช่องที่จับได้ ผู้ใช้ตรวจก่อนบันทึก */
export function parseVoiceLocal(raw: string, opts: VoiceOptions): Partial<NpDraft> {
  const text = replaceThaiNumbers(raw).replace(/\s+/g, " ").replace(/(\d)\s*(?:คูณ|x|X|×|\*)\s*(\d)/g, "$1x$2");
  const out: Partial<NpDraft> = {};
  if (/มิล|มม/.test(text)) out.size_unit = "mm";
  else if (/เซน|ซม/.test(text)) out.size_unit = "cm";

  const ty = longestHit(text, opts.types, (t) => [t.name]);
  if (ty) { out.type_id = ty.id; out.type_name = ty.name; if (ty.kind) out.kind = ty.kind; }
  const co = longestHit(text, opts.colors, (c) => [c]);
  if (co) out.color = co;
  const uo = longestHit(text, opts.uoms, (u) => [u.name, ...(u.aliases ?? [])]);
  if (uo) out.uom_id = uo.id;
  if (opts.suppliers?.length) { const sp = longestHit(text, opts.suppliers, (s) => [s.name]); if (sp) { out.supplier_id = sp.id; out.supplier_name = sp.name; } }

  let m = firstMatch(text, new RegExp(`วงใน(?:\\s*แนวนอน)?\\s*${N}(?:\\s*x\\s*${N})?`));
  if (m) { out.inner_w = m[1]; if (m[2]) out.inner_h = m[2]; }
  m = firstMatch(text, new RegExp(`แนวตั้ง\\s*${N}`)); if (m) out.inner_h = m[1];
  m = firstMatch(text, new RegExp(`ขนาด\\s*${N}(?:\\s*x\\s*${N})?(?:\\s*x\\s*${N})?`));
  if (m) { out.size_l = m[1]; if (m[2]) out.size_h = m[2]; if (m[3]) out.size_t = m[3]; }
  m = firstMatch(text, new RegExp(`(?:กว้าง|ยาว)\\s*${N}`)); if (m) out.size_l = m[1];
  m = firstMatch(text, new RegExp(`สูง\\s*${N}`)); if (m) out.size_h = m[1];
  m = firstMatch(text, new RegExp(`หนา\\s*${N}`)); if (m) out.size_t = m[1];
  m = firstMatch(text, new RegExp(`(?:น้ำหนัก|หนัก)\\s*${N}\\s*(กิโล|กก)?`));
  if (m) out.weight_g = m[2] ? String(Math.round(Number(m[1]) * 1000)) : m[1];
  m = firstMatch(text, new RegExp(`ราคา(?:ซื้อ|ทุน)?\\s*${N}\\s*(หยวน|rmb|cny|บาท|thb)?`, "i"));
  if (m) { out.buy_price = m[1]; if (m[2]) out.buy_currency = /บาท|thb/i.test(m[2]) ? "THB" : "CNY"; }
  else { m = firstMatch(text, new RegExp(`${N}\\s*(หยวน|บาท)`)); if (m) { out.buy_price = m[1]; out.buy_currency = m[2] === "บาท" ? "THB" : "CNY"; } }
  m = firstMatch(text, new RegExp(`ราคาขาย\\s*${N}`)); if (m) out.price = m[1];
  m = firstMatch(text, /(?:รุ่น|เลขรุ่น|โค้ดร้าน)\s*([A-Za-z0-9][A-Za-z0-9\-_/.]*)/); if (m) out.supplier_sku = m[1];
  m = firstMatch(text, /(?:รหัส|sku)\s*([A-Za-z][A-Za-z0-9\-_#.]*)/i); if (m) out.sku_code = normCode(m[1]);
  return out;
}

// ── แปลงไป/กลับ data ที่เก็บ ──
export type NewProductData = {
  sku_code: string | null; kind: ItemKind | null; type_id: string | null; type_name: string | null;
  size_l: number | null; size_h: number | null; size_t: number | null; size_unit: SizeUnit;
  inner_w: number | null; inner_h: number | null;
  color: string | null; uom_id: string | null; detail: string | null; weight_g: number | null; item_condition: ItemCondition | null;
  buy_price: number | null; buy_currency: Currency;
  supplier_id: string | null; supplier_name: string | null; supplier_sku: string | null; supplier_link: string | null;
  price: number | null; note?: string | null; tag_ids: string[]; name_auto: boolean; copied_from: string | null;
};
const t = (s: string) => s.trim() || null;
export function draftToData(d: NpDraft): NewProductData {
  return {
    sku_code: normCode(d.sku_code) || null, kind: d.kind || null, type_id: d.type_id || null, type_name: t(d.type_name),
    size_l: num(d.size_l), size_h: num(d.size_h), size_t: num(d.size_t), size_unit: d.size_unit,
    inner_w: num(d.inner_w), inner_h: num(d.inner_h),
    color: t(d.color), uom_id: d.uom_id || null, detail: t(d.detail), weight_g: num(d.weight_g), item_condition: d.item_condition || null,
    buy_price: num(d.buy_price), buy_currency: d.buy_currency,
    supplier_id: d.supplier_id || null, supplier_name: t(d.supplier_name), supplier_sku: t(d.supplier_sku), supplier_link: t(d.supplier_link),
    price: num(d.price), note: t(d.note ?? ""), tag_ids: [...new Set(d.tag_ids.filter(Boolean))], name_auto: d.name_auto, copied_from: d.copied_from || null,
  };
}
/** อ่าน data เดิม (รวมของเก่าที่เคยมี color/hardware/description/size_l) กลับเป็นค่าในฟอร์ม */
export function dataToDraft(raw: Record<string, unknown> | null | undefined): NpDraft {
  const d = raw ?? {};
  const s = (k: string) => nstr(d[k]);
  const kind = d.kind === "product" || d.kind === "material" ? d.kind : "";
  const cond = ITEM_CONDITIONS.some((c) => c.key === d.item_condition) ? (d.item_condition as ItemCondition) : "";
  return {
    ...EMPTY_DRAFT,
    sku_code: s("sku_code"), kind, type_id: s("type_id"), type_name: s("type_name"),
    size_l: s("size_l"), size_h: s("size_h"), size_t: s("size_t"), size_unit: d.size_unit === "cm" ? "cm" : "mm",
    inner_w: s("inner_w"), inner_h: s("inner_h"),
    color: s("color"), uom_id: s("uom_id"), detail: s("detail") || s("description"), weight_g: s("weight_g"), item_condition: cond,
    buy_price: s("buy_price") || s("price_buy"), buy_currency: d.buy_currency === "THB" ? "THB" : "CNY",
    supplier_id: s("supplier_id") || s("partner_id"), supplier_name: s("supplier_name"), supplier_sku: s("supplier_sku"), supplier_link: s("supplier_link"),
    price: s("price"), note: s("note"), tag_ids: Array.isArray(d.tag_ids) ? (d.tag_ids as unknown[]).map(String).filter(Boolean) : [],
    name_auto: d.name_auto !== false, copied_from: s("copied_from"),
  };
}

/** แปลงข้อมูลสินค้าใหม่ → คอลัมน์ skus_v2 ตอนอนุมัติ (ร้าน/ราคาซื้อ ไปทะเบียน supplier_items แยก) */
export function dataToSkuColumns(d: NewProductData, name: string): Record<string, unknown> {
  const code = normCode(d.sku_code);
  const cny = d.buy_currency === "CNY" ? d.buy_price : null;
  const thb = d.buy_currency === "THB" ? d.buy_price : null;
  return {
    code, barcode: code, name_th: name.trim() || code,
    color: d.color, color_th: d.color, uom_id: d.uom_id, purchase_uom_id: d.uom_id,
    size_w: d.size_l, size_h: d.size_h, size_t: d.size_t,
    size_unit: d.size_l != null || d.size_h != null || d.size_t != null || d.inner_w != null || d.inner_h != null ? d.size_unit : null,
    inner_w: d.inner_w, inner_h: d.inner_h, weight_g: d.weight_g,
    item_condition: d.item_condition, purchase_description: d.detail, note: d.note ?? null,
    list_price: d.price, rmb_cost: cny, standard_price: thb, standard_price_is_estimate: false,
    seller_partner_id: d.supplier_id, supplier_sku_code: d.supplier_sku, purchase_link: d.supplier_link,
    product_type: "consu",   // ข้อมูลจริงทั้งตารางเป็น consu (มาจาก Odoo) · แยกสินค้า/วัตถุดิบด้วย sale_ok + แท็กประเภท
    sale_ok: d.kind !== "material", purchase_ok: true, is_active: true,
  };
}

/** ข้อมูลที่ยังขาด (โชว์ในรายการรอตรวจ · ตรงกับ "ต้องเติม" ของ session 3) */
export function newProductMissing(d: NewProductData, hasImage: boolean): string[] {
  const miss: string[] = [];
  if (!d.sku_code) miss.push("รหัส SKU");
  if (!d.type_id) miss.push("ประเภท");
  if (!hasImage) miss.push("รูป");
  if (d.buy_price == null) miss.push("ราคาซื้อ");
  if (!d.supplier_id) miss.push("ร้าน");
  return miss;
}
