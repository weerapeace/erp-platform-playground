/**
 * แก้รายการที่บันทึกแล้วในรอบนับ · สร้าง Parent SKU จากรายการนับ · รายการ "ต้องเติม" (สเปกนับสต๊อก ข้อ 4 · 5 · ภาคผนวก D)
 * กติกา pure ใช้ได้ทั้งหน้าจอ / API / เทสต์ — ไม่มี I/O
 *
 * แบบ A (เจ้าของเลือก 2026-12-07): แก้ในรอบก่อน (ร่าง erp_stock_count_item_drafts) → ติ๊ก "อัปเดต SKU หลัก" → หน้ายืนยัน เก่า → ใหม่
 *   ช่องที่แก้ได้ = EDIT_FIELDS (ฟิลด์เดิมของหน้านับ + ร้าน/ราคาซื้อ) · จำนวน/ช่องเก็บ/โน้ต = ของผลนับ (บันทึกทันที ไม่เข้า SKU หลัก)
 *   ⚠️ ฟิลด์สินค้าใหม่ชุดเต็ม (วงใน/ประเภท/แท็ก) = ของ session ฟอร์มสินค้าใหม่ → เพิ่มที่ EDIT_FIELDS + NEW_ITEM_KEYS จุดเดียว
 */

export type EditFieldKey =
  | "name_th" | "color" | "uom_id" | "list_price"
  | "size_length_cm" | "size_height_cm" | "size_thickness_cm"
  | "inner_w" | "inner_h" | "weight_g" | "item_condition" | "note"
  | "buy_partner_id" | "buy_price" | "buy_currency";

export type EditField = {
  key: EditFieldKey;
  label: string;
  kind: "text" | "number" | "textarea" | "uom" | "partner" | "currency";
  /** ปลายทางตอนอัปเดต SKU หลัก: sku = skus_v2 · parent = parent_skus_v2 (ใช้ร่วมทุกสี) · supplier = ร้านหลัก supplier_items */
  target: "sku" | "parent" | "supplier";
};

export const EDIT_FIELDS: readonly EditField[] = [
  { key: "name_th", label: "ชื่อสินค้า", kind: "text", target: "sku" },
  { key: "color", label: "ตัวเลือก / สี", kind: "text", target: "sku" },
  { key: "uom_id", label: "หน่วย", kind: "uom", target: "sku" },
  { key: "list_price", label: "ราคาขาย (บาท)", kind: "number", target: "sku" },
  { key: "size_length_cm", label: "ยาว (ซม.)", kind: "number", target: "parent" },
  { key: "size_height_cm", label: "สูง (ซม.)", kind: "number", target: "parent" },
  { key: "size_thickness_cm", label: "หนา (ซม.)", kind: "number", target: "parent" },
  { key: "buy_partner_id", label: "ร้านที่ซื้อ", kind: "partner", target: "supplier" },
  { key: "buy_price", label: "ราคาซื้อ", kind: "number", target: "supplier" },
  { key: "buy_currency", label: "สกุลเงิน", kind: "currency", target: "supplier" },
  // ฟอร์มสินค้าชุดเดียว (สเปก C · 2026-12-09): วงใน/น้ำหนัก/สถานะ/หมายเหตุ · เอา สีอะไหล่ + รายละเอียด ออก
  { key: "inner_w", label: "วงในแนวนอน (ซม.)", kind: "number", target: "sku" },
  { key: "inner_h", label: "วงในแนวตั้ง (ซม.)", kind: "number", target: "sku" },
  { key: "weight_g", label: "น้ำหนัก (กรัม)", kind: "number", target: "sku" },
  { key: "item_condition", label: "สถานะสินค้า", kind: "text", target: "sku" },
  { key: "note", label: "หมายเหตุ", kind: "textarea", target: "sku" },
];
export const FIELD_BY_KEY = new Map(EDIT_FIELDS.map((f) => [f.key, f]));
export const CURRENCIES = ["THB", "CNY"] as const;

/** ข้อมูล SKU หลักที่ป๊อปแก้/ต้องเติม/Parent ใช้ (GET /api/inventory/count/edit) */
export type SkuMaster = {
  id: string; code: string; name_th: string | null; color: string | null; hardware: string | null;
  uom_id: string | null; list_price: number | null; description: string | null;
  standard_price: number | null; rmb_cost: number | null; seller_partner_id: string | null; seller_name: string | null;
  parent_sku_id: string | null; parent_code: string | null; parent_name: string | null;
  size_length_cm: number | null; size_height_cm: number | null; size_thickness_cm: number | null;
  cover_image_r2_key: string | null; image_count: number; families: string[];
  inner_w?: number | null; inner_h?: number | null; weight_g?: number | null; item_condition?: string | null; note?: string | null;
  /** id ของประเภท/แท็ก (product_families) — ฟอร์มสินค้าใช้เทียบแท็กที่แก้ */
  family_ids?: string[];
};

/** ร่างที่แก้ในรอบ (คอลัมน์ data) */
export type DraftData = Partial<Record<EditFieldKey, string | number | null>> & {
  images_add?: { key: string }[];
  images_remove?: string[];
  /** "a:<attachment id>" = รูปที่มีอยู่แล้ว · "k:<r2 key>" = รูปที่เพิ่มในร่าง */
  primary?: string | null;
};
export type CountDraft = {
  id: string; count_id: string; product_id: string; data: DraftData;
  synced_at: string | null; synced_by: string | null; updated_by: string | null; updated_at: string;
};

/** ค่าปัจจุบันของ SKU หลัก ในรูปเดียวกับช่องที่แก้ (ราคาซื้อ = ร้านหลัก: CNY ถ้ามี rmb_cost ไม่งั้น THB) */
export function masterValues(m: SkuMaster): Record<EditFieldKey, string | number | null> {
  const cny = m.rmb_cost != null && Number(m.rmb_cost) > 0;
  return {
    name_th: m.name_th, color: m.color, uom_id: m.uom_id, list_price: m.list_price,
    inner_w: m.inner_w ?? null, inner_h: m.inner_h ?? null, weight_g: m.weight_g ?? null, item_condition: m.item_condition ?? null, note: m.note ?? null,
    size_length_cm: m.size_length_cm, size_height_cm: m.size_height_cm, size_thickness_cm: m.size_thickness_cm,
    buy_partner_id: m.seller_partner_id,
    buy_price: cny ? m.rmb_cost : m.standard_price,
    buy_currency: m.standard_price == null && !cny ? null : cny ? "CNY" : "THB",
  };
}

const norm = (v: unknown) => (v == null ? "" : String(v).trim());
const numLike = (k: EditFieldKey) => FIELD_BY_KEY.get(k)?.kind === "number";
export function sameValue(k: EditFieldKey, a: unknown, b: unknown): boolean {
  if (numLike(k)) {
    const x = norm(a), y = norm(b);
    if (x === "" || y === "") return x === y;
    return Number(x) === Number(y);
  }
  return norm(a) === norm(b);
}

export type FieldChange = { key: EditFieldKey; label: string; target: EditField["target"]; from: string | number | null; to: string | number | null };

/** ช่องในร่างที่ต่างจาก SKU หลัก (เรียงตาม EDIT_FIELDS) */
export function draftChanges(master: SkuMaster, draft: DraftData | null | undefined): FieldChange[] {
  if (!draft) return [];
  const cur = masterValues(master);
  const out: FieldChange[] = [];
  for (const f of EDIT_FIELDS) {
    if (!(f.key in draft)) continue;
    const to = draft[f.key] ?? null;
    if (!sameValue(f.key, cur[f.key], to)) out.push({ key: f.key, label: f.label, target: f.target, from: cur[f.key] ?? null, to });
  }
  return out;
}

export function draftImageChanges(draft: DraftData | null | undefined) {
  return { add: draft?.images_add?.length ?? 0, remove: draft?.images_remove?.length ?? 0, primary: !!draft?.primary };
}

/** ร่างนี้ยังมีอะไรต้องส่งขึ้น SKU หลักไหม */
export function draftPending(master: SkuMaster | undefined, d: CountDraft | undefined): boolean {
  if (!master || !d || d.synced_at) return false;
  const im = draftImageChanges(d.data);
  return draftChanges(master, d.data).length > 0 || im.add > 0 || im.remove > 0 || im.primary;
}

/** เก็บเฉพาะช่องที่ต่างจาก SKU หลัก (ช่องที่แก้กลับเป็นค่าเดิม = เอาออกจากร่าง) */
export function compactDraft(master: SkuMaster, next: DraftData): DraftData {
  const cur = masterValues(master);
  const out: DraftData = {};
  for (const f of EDIT_FIELDS) {
    if (!(f.key in next)) continue;
    const v = next[f.key];
    const val = typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : v ?? null;
    if (!sameValue(f.key, cur[f.key], val)) out[f.key] = numLike(f.key) && val != null ? Number(val) : val;
  }
  // ร้าน/ราคา/สกุลเงิน ต้องไปด้วยกัน — แก้ช่องใดช่องหนึ่ง = ส่งชุดร้านหลักทั้งชุด
  if ("buy_partner_id" in out || "buy_price" in out || "buy_currency" in out) {
    for (const k of ["buy_partner_id", "buy_price", "buy_currency"] as const) {
      if (!(k in out)) out[k] = k in next ? (next[k] == null || next[k] === "" ? null : k === "buy_price" ? Number(next[k]) : next[k]) : cur[k];
    }
    // ช่องสกุลเงินว่าง (ของเดิมไม่เคยตั้ง) = THB ตามที่จอแสดง
    if (!out.buy_currency) out.buy_currency = cur.buy_currency ?? "THB";
  }
  if (next.images_add?.length) out.images_add = next.images_add;
  if (next.images_remove?.length) out.images_remove = next.images_remove;
  if (next.primary) out.primary = next.primary;
  return out;
}

export function isEmptyDraft(d: DraftData): boolean {
  return Object.keys(d).length === 0;
}

/** แสดงค่าแบบภาษาคน (ว่าง = "—") */
export function showValue(v: unknown, opts?: { uoms?: Map<string, string>; partners?: Map<string, string>; key?: EditFieldKey }): string {
  if (v == null || norm(v) === "") return "—";
  if (opts?.key === "uom_id") return opts.uoms?.get(String(v)) ?? String(v);
  if (opts?.key === "buy_partner_id") return opts.partners?.get(String(v)) ?? "ร้าน (ไม่พบชื่อ)";
  if (opts?.key && numLike(opts.key)) return Number(v).toLocaleString("th-TH", { maximumFractionDigits: 2 });
  return String(v);
}

// ─────────── โน้ต/แท็กต่อผลนับ (ข้อเสนอ 3 · ข้อ 6.14) ───────────
// เก็บใน erp_stock_count_lines.note รูปแบบ "[ชำรุด] [รอตรวจ QC] ข้อความอิสระ"
export const NOTE_TAGS = ["ชำรุด", "ตัวอย่าง", "รอตรวจ QC"] as const;

export function parseNote(note: string | null | undefined): { tags: string[]; text: string } {
  let s = String(note ?? "").trim();
  const tags: string[] = [];
  for (;;) {
    const m = /^\[([^\]]{1,40})\]\s*/.exec(s);
    if (!m) break;
    const t = m[1].trim();
    if (t && !tags.includes(t)) tags.push(t);
    s = s.slice(m[0].length);
  }
  return { tags, text: s.trim() };
}

export function formatNote(tags: readonly string[], text: string): string | null {
  const t = [...new Set(tags.map((x) => x.trim()).filter(Boolean))].map((x) => `[${x.replace(/[[\]]/g, "")}]`).join(" ");
  const out = [t, text.trim()].filter(Boolean).join(" ");
  return out || null;
}

// ─────────── รายการ "ต้องเติม" (ภาคผนวก D) ───────────
export type MissingKey = "photo" | "buy_price" | "supplier" | "size";
export const MISSING_LABEL: Record<MissingKey, string> = { photo: "รูป", buy_price: "ราคาซื้อ", supplier: "ร้าน", size: "ขนาด/วงใน" };
/** ลำดับความสำคัญ (ช่องที่ขวางงานซื้อซ้ำ/ลงขายมากกว่าขึ้นก่อน) */
export const MISSING_WEIGHT: Record<MissingKey, number> = { buy_price: 4, supplier: 3, photo: 2, size: 1 };

const has = (v: unknown) => v != null && norm(v) !== "" && !(typeof v === "number" && !isFinite(v));
const pos = (v: unknown) => has(v) && Number(v) > 0;

/** SKU เดิม: ดูค่าหลัง "ร่าง" ด้วย (กรอกในรอบแล้วแต่ยังไม่อัปเดต SKU หลัก = นับว่าเติมแล้ว) */
export function skuMissingData(m: SkuMaster, draft?: DraftData | null): MissingKey[] {
  const v = { ...masterValues(m), ...(draft ?? {}) } as Record<string, unknown>;
  const out: MissingKey[] = [];
  const photos = m.image_count + (draft?.images_add?.length ?? 0) - (draft?.images_remove?.length ?? 0);
  if (photos <= 0 && !m.cover_image_r2_key) out.push("photo");
  if (!pos(v.buy_price)) out.push("buy_price");
  if (!has(v.buy_partner_id)) out.push("supplier");
  if (!(pos(v.size_length_cm) || pos(v.size_height_cm) || pos(v.size_thickness_cm))) out.push("size");
  return out;
}

/** สินค้าใหม่ (ยังไม่มี SKU) — key ใน data ที่ฟอร์มสินค้าใหม่ใช้ (รองรับชื่อเก่า/ใหม่) */
export const NEW_ITEM_KEYS = {
  buy_price: ["buy_price", "price_buy", "purchase_price", "cost_price"],
  supplier: ["buy_partner_id", "supplier_id", "partner_id", "supplier_partner_id"],
  size: ["inner_w", "inner_h", "inner_horizontal", "inner_vertical", "size_w", "size_h", "size_t", "size_l"],
} as const;

export function newItemMissingData(n: { data?: Record<string, unknown> | null; images?: { key: string }[] | null }): MissingKey[] {
  const d = (n.data ?? {}) as Record<string, unknown>;
  const any = (keys: readonly string[], test: (v: unknown) => boolean) => keys.some((k) => test(d[k]));
  const out: MissingKey[] = [];
  if (!n.images?.length) out.push("photo");
  if (!any(NEW_ITEM_KEYS.buy_price, pos)) out.push("buy_price");
  if (!any(NEW_ITEM_KEYS.supplier, has)) out.push("supplier");
  if (!any(NEW_ITEM_KEYS.size, pos)) out.push("size");
  return out;
}

export type FillRow = { key: string; missing: MissingKey[]; counted: number; code: string };
/** เรียง: ขาดหนักสุดก่อน (น้ำหนักรวม) → นับได้มากก่อน (ของเยอะ = สำคัญ) → รหัส */
export function sortFillRows<T extends FillRow>(rows: T[], by: "weight" | "qty" | "code" = "weight"): T[] {
  const w = (r: FillRow) => r.missing.reduce((s, k) => s + MISSING_WEIGHT[k], 0);
  return [...rows].sort((a, b) => {
    if (by === "qty") return b.counted - a.counted || w(b) - w(a) || a.code.localeCompare(b.code);
    if (by === "code") return a.code.localeCompare(b.code);
    return w(b) - w(a) || b.missing.length - a.missing.length || b.counted - a.counted || a.code.localeCompare(b.code);
  });
}

// ─────────── สร้าง Parent SKU จากรายการนับ (ข้อ 5) ───────────
export type ParentCandidate = {
  key: string; code: string; kind: "sku" | "new";
  families: string[]; uom_id: string | null; partner_id: string | null;
  parent_sku_id: string | null; parent_code: string | null;
};
export type ParentWarnings = {
  /** ตัวที่มีแม่อยู่แล้ว (แม่คนละตัวกับปลายทาง) → ต้องถามว่าจะย้ายไหม */
  hasParent: ParentCandidate[];
  mixedFamilies: string[] | null;
  mixedUom: boolean;
  mixedPartner: boolean;
};

export function parentWarnings(items: ParentCandidate[], targetParentId?: string | null): ParentWarnings {
  const hasParent = items.filter((i) => i.parent_sku_id && i.parent_sku_id !== targetParentId);
  const famSets = items.filter((i) => i.families.length).map((i) => [...i.families].sort().join("|"));
  const mixedFamilies = new Set(famSets).size > 1 ? [...new Set(items.flatMap((i) => i.families))].sort() : null;
  const distinct = (vals: (string | null)[]) => new Set(vals.filter(Boolean)).size > 1;
  return { hasParent, mixedFamilies, mixedUom: distinct(items.map((i) => i.uom_id)), mixedPartner: distinct(items.map((i) => i.partner_id)) };
}

export function hasAnyWarning(w: ParentWarnings): boolean {
  return w.hasParent.length > 0 || !!w.mixedFamilies || w.mixedUom || w.mixedPartner;
}

/** เดารหัสแม่จากรหัสลูกที่เลือก: ตัดส่วนท้ายหลังขีดสุดท้าย (BK-0412 → BK) แล้วใช้ส่วนที่เหมือนกันทุกตัว */
export function guessParentPrefix(codes: string[]): string {
  const heads = codes.map((c) => c.toUpperCase().replace(/[-_ ]?[0-9]+[A-Z]?$/, "").replace(/[-_ ]+$/, "")).filter(Boolean);
  if (!heads.length) return "";
  let p = heads[0];
  for (const h of heads.slice(1)) { while (p && !h.startsWith(p)) p = p.slice(0, -1); }
  return p.replace(/[-_ ]+$/, "");
}

// ─────────── มีข้อมูลแล้วไหม ตามช่องตั้งค่า "ต้องมี / ควรมี" (lib/stock-count-fill-rules · รอบ 9 ธ.ค.) ───────────
// คืนรูปเดียวกับ FillPresence (photo/supplier/buy_price/uom/parent) · ช่องที่ไม่รู้ = ไม่ใส่ (ไม่นับว่าขาด)
export type ItemPresence = Partial<Record<"name" | "sku_code" | "type" | "tag" | "photo" | "supplier" | "buy_price" | "uom" | "parent" | "note", boolean>>;

/** SKU เดิม: ค่าหลังร่างในรอบ (กรอกในรอบแล้วแต่ยังไม่อัปเดต SKU หลัก = นับว่ามีแล้ว) */
export function skuPresenceOf(m: SkuMaster, draft?: DraftData | null): ItemPresence {
  const v = { ...masterValues(m), ...(draft ?? {}) } as Record<string, unknown>;
  const photos = m.image_count + (draft?.images_add?.length ?? 0) - (draft?.images_remove?.length ?? 0);
  return { name: has(v.name_th), sku_code: !!m.code, photo: photos > 0 || !!m.cover_image_r2_key, supplier: has(v.buy_partner_id), buy_price: pos(v.buy_price), uom: has(v.uom_id), parent: !!m.parent_sku_id };
}

/** สินค้าใหม่ (data ของ erp_stock_count_new_items) · parent = จำ Parent ไว้แล้ว */
export function newItemPresenceOf(n: { data?: Record<string, unknown> | null; images?: { key: string }[] | null }, hasParent?: boolean): ItemPresence {
  const d = (n.data ?? {}) as Record<string, unknown>;
  const any = (keys: readonly string[], test: (v: unknown) => boolean) => keys.some((k) => test(d[k]));
  const tags = Array.isArray(d.tag_ids) ? d.tag_ids : [];
  return { name: has(d.name) || has((n as { name?: unknown }).name), sku_code: has(d.sku_code), type: has(d.type_id), tag: tags.length > 0, photo: !!n.images?.length, supplier: any(NEW_ITEM_KEYS.supplier, has), buy_price: any(NEW_ITEM_KEYS.buy_price, pos), uom: has(d.uom_id), ...(hasParent !== undefined ? { parent: hasParent } : {}) };
}
