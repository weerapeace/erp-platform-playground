/**
 * 🏬 ความพร้อมชุด ② "ลงแพลตฟอร์ม" — ข้อละ 1 ร้าน (ส่วนคิดล้วน · เทสต์ lib/__tests__/task-listing-check.test.ts)
 *   เจ้าของเลือก 2026-12-14 (ข้อเสนอ 2, 3, 5) · ตัวโหลดข้อมูล = lib/task-listing-check-server · ไม่เรียกร้านจริง อ่านข้อมูลที่ระบบมีแล้ว
 *     สินค้าใหม่ → Parent ลงร้านนี้แล้วหรือยัง (ร่างเผยแพร่/ซิงก์สำเร็จ/มีรหัสบนร้าน หรือจับคู่รายการบนร้านได้)
 *     เพิ่มสี   → รหัสสีใหม่ของงานอยู่ใน "ตัวเลือก" ของรายการบนร้านครบไหม (platform_catalog_listings · ตารางจับคู่ SKU เป็นตัวเสริม)
 *                สีที่ขายแยกไซซ์ = ต้องครบทุกไซซ์ ไม่นับรหัสตัวหลัก (เจ้าของเลือก 2027-01-01 · sellableTargets)
 *     แก้ไขสี   → ร้านอัปเดตรูป/รายละเอียดหลังวันที่แก้ในระบบแล้วหรือยัง (ผลเทียบร้านรายคืน platform_listing_drift)
 *                รูปเทียบได้แค่จำนวน ถ้าระบบยังไม่เคยส่งรูปขึ้นร้านนั้น
 *     รายการที่ร้านลบแล้ว/ฉบับร่าง/ถูกแบน = ไม่นับว่าลงแล้ว · ปิดขายชั่วคราวยังนับ (LISTING_RULES = ข้อความกฎที่โชว์ให้คนอ่าน แก้กฎแล้วแก้ข้อความด้วย)
 *     ร้านที่ตั้ง "ไม่ลงร้านนี้" ไว้ (platform_listing_skips · ผูกกับสินค้า มีผลทุกงาน) = ผ่าน
 *     ร้านที่กด "ไม่ต้องอัปเดต" (erp_task_readiness_skips key = shop:<ร้าน> · เฉพาะงานนี้) = ผ่าน (เจ้าของเลือก 2027-01-02 แบบ A1)
 */
import type { ReadinessMode } from "@/lib/task-readiness";
import { sellBaseCode, sizeBaseCode } from "@/lib/product-listing-checks";

/** ร้านที่เช็กได้ (โค้ดร้านในงาน → โค้ดร้านในระบบลงสินค้า) · LINE OA ในงานเก่า = LINE SHOPPING */
export const LISTING_SHOPS = ["shopee", "lazada", "tiktok", "line_shopping"] as const;
export type ListingShop = (typeof LISTING_SHOPS)[number];
const ALIAS: Record<string, ListingShop> = { line_oa: "line_shopping", line: "line_shopping" };
export const SHOP_LABEL: Record<ListingShop, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };

export function taskShops(platforms: string[] | null | undefined): ListingShop[] {
  const out: ListingShop[] = [];
  for (const raw of platforms ?? []) {
    const c = (ALIAS[raw] ?? raw) as ListingShop;
    if ((LISTING_SHOPS as readonly string[]).includes(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

export type ListingState = "ok" | "missing" | "pending" | "skipped";
export type ListingShopItem = {
  shop: ListingShop; label: string; state: ListingState;
  /** ภาษาคน เช่น "สีใหม่ยังไม่ขึ้น (10L 10M)" */
  detail: string; detail_en: string;
  /** Parent ที่ต้องแก้ (กดแล้วพาไป) */
  parentIds: string[];
  /** เพิ่มสี: SKU ที่ยังไม่ขึ้นร้านนี้ */
  missingSkus?: string[];
  /** เพิ่มสี: SKU ของงานที่เจอบนร้านนี้ (หลักฐาน) */
  foundSkus?: string[];
  /** รหัสรายการบนร้านที่ใช้ดู */
  listingIds?: string[];
  /** เช็กกับร้านนี้ครบรอบล่าสุดเมื่อไร (ISO) */
  freshAt?: string | null;
  /** state "skipped" เพราะอะไร: waived = ไม่ต้องอัปเดต (งานนี้) · not_sold = ไม่ลงร้านนี้ (ทุกงานของสินค้า) + ใคร/เมื่อไร */
  mark?: { kind: "waived" | "not_sold"; by: string | null; at: string | null };
  /** ผลเช็กจริงก่อนกด "ไม่ต้องอัปเดต" เช่น "ยังไม่อัปเดตรูป" */
  was?: string; was_en?: string;
};
export type ShopMark = { by: string | null; at: string | null };

/** key ของ "ไม่ต้องอัปเดต" ในตารางข้ามข้อของงาน */
export const shopWaiveKey = (shop: ListingShop) => `shop:${shop}`;
export const SHOP_WAIVE_KEYS: string[] = LISTING_SHOPS.map(shopWaiveKey);
/** ชื่อที่โชว์: งานแก้ของเดิม = ไม่ต้องอัปเดต · งานสินค้าใหม่/เพิ่มสี ของอาจยังไม่ขึ้นร้าน = ผ่านเฉพาะงานนี้ */
export const waiveLabel = (mode: string) => mode === "edit_color" ? { th: "ไม่ต้องอัปเดต", en: "No update needed" } : { th: "ผ่านเฉพาะงานนี้", en: "Passed for this task" };
/** ร้านที่กด "ไม่ต้องอัปเดต" → ข้อความบอกคนอนุมัติ · ไม่มี = null */
export function waivedNote(mode: string, items: ListingShopItem[]): { th: string; en: string } | null {
  const w = items.filter((i) => i.mark?.kind === "waived");
  if (!w.length) return null;
  const l = waiveLabel(mode), names = [...new Set(w.map((i) => i.mark?.by).filter(Boolean))].join(", ");
  const shops = w.map((i) => i.label).join(", "), by = names ? { th: ` (กดโดย ${names})`, en: ` (by ${names})` } : { th: "", en: "" };
  return { th: `${l.th}: ${shops}${by.th}`, en: `${l.en}: ${shops}${by.en}` };
}

/** ข้อมูลต่อ Parent ต่อร้าน (ตัวโหลดเตรียมให้) */
export type ParentShopFacts = {
  parentId: string; parentCode: string;
  /** ลงร้านนี้แล้ว (ระดับ Parent) */
  listed: Partial<Record<ListingShop, boolean>>;
  /** ตั้ง "ไม่ลงร้านนี้" ไว้ */
  skipped: Partial<Record<ListingShop, boolean>>;
  /** เพิ่มสี: SKU ของงาน + ร้านที่ SKU นั้นขึ้นแล้ว */
  targets?: string[];
  skuShops?: Record<string, ListingShop[]>;
  /** ร้านที่ลงแล้วแต่อ่านรหัสตัวเลือกไม่ได้เลย (false) = ยังบอกไม่ได้ ไม่ใช่ "ยังไม่ขึ้น" */
  codesKnown?: Partial<Record<ListingShop, boolean>>;
  /** รหัสรายการบนร้าน */
  listingIds?: Partial<Record<ListingShop, string[]>>;
  /** แก้ไขสี: เวลาที่แก้ในระบบล่าสุด (ISO) + ผลเทียบร้านรายคืน */
  editedAt?: string | null;
  drift?: Partial<Record<ListingShop, { checkedAt: string; issues: string[] } | null>>;
};

const shortSku = (code: string, parentCode: string) => (code.toUpperCase().startsWith(parentCode.toUpperCase() + "-") ? code.slice(parentCode.length + 1) : code);

const norm = (c: string | null | undefined) => String(c ?? "").toUpperCase().replace(/\s+/g, "");
/**
 * SKU ที่ต้องเจอบนร้านจริง: รหัสตัวหลักที่มีไซซ์/แบบย่อย (MGN407-02 → 02S 02M 02L) ใช้ตัวย่อยแทน เพราะตัวลงร้านไม่ส่งตัวหลัก
 * @param all รหัส SKU ที่ใช้งานอยู่ทั้งรุ่น
 */
export function sellableTargets(targets: string[], all: string[]): string[] {
  const codes = [...new Set(all.map(norm).filter(Boolean))];
  return [...new Set(targets.map(norm).flatMap((t) => {
    const kids = codes.filter((c) => c !== t && (sizeBaseCode(c) === t || sellBaseCode(c) === t));
    return kids.length ? kids : [t];
  }))];
}
/** รหัสบนร้าน 1 ตัว → รหัสในระบบที่นับได้ (ชุดแถม "A+B" = นับทั้ง A และ B) */
export const shopCodeParts = (sku: string | null | undefined): string[] => { const c = norm(sku); return c ? [...new Set([c, ...c.split("+").filter(Boolean)])] : []; };

/** กฎที่โชว์ให้คนอ่าน (ป๊อป "ดูกฎ" ในงาน + หน้าตั้งค่า ความพร้อมสินค้า) — ต้องตรงกับ onePerShop ด้านล่าง */
export const LISTING_RULES: Record<Exclude<ReadinessMode, "none">, { th: string; en: string }[]> = {
  new: [
    { th: "รุ่นนี้มีรายการอยู่บนร้านแล้ว", en: "The product has a listing on the shop" },
  ],
  add_color: [
    { th: "เช็กเฉพาะสีของงาน ที่เลือก SKU ไว้ในงาน หรือพิมพ์รหัสสีในชื่องาน", en: "Only the task's colours are checked: SKUs picked in the task, or the colour code in its title" },
    { th: "รหัสสีนั้นต้องอยู่ในตัวเลือกของสินค้าบนร้าน", en: "That colour code must be one of the product's options on the shop" },
    { th: "สีที่ขายแยกไซซ์ ต้องขึ้นครบทุกไซซ์ ไม่นับรหัสตัวหลัก", en: "A colour sold by size needs every size on the shop; the base code isn't counted" },
  ],
  edit_color: [
    { th: "รูปและรายละเอียดบนร้านต้องตรงกับในระบบ หลังแก้ในงานนี้", en: "Images and description on the shop must match the ERP after this task's edits" },
    { th: "ระบบเทียบกับร้านทุกคืน ถ้าเพิ่งแก้ ต้องรอรอบคืนนี้", en: "Shops are compared every night; recent edits wait for tonight's check" },
  ],
};
export const LISTING_RULES_COMMON: { th: string; en: string }[] = [
  { th: "ร้านที่กด \"ไม่ต้องอัปเดต\" หรือ \"ผ่านเฉพาะงานนี้\" นับว่าผ่าน มีผลแค่งานนั้น", en: "Shops marked \"no update needed\" or \"passed for this task\" count as done, for that task only" },
  { th: "ร้านที่ตั้ง \"ไม่ลงร้านนี้\" นับว่าผ่าน มีผลกับทุกงานของสินค้านั้น", en: "Shops marked \"not listed here\" count as done, for every task of that product" },
  { th: "รายการที่ร้านลบแล้ว ฉบับร่าง หรือถูกแบน ไม่นับว่าลงแล้ว แต่ปิดขายชั่วคราวยังนับ", en: "Deleted, draft or banned listings don't count; temporarily hidden ones still do" },
];

function onePerShop(mode: ReadinessMode, f: ParentShopFacts, shop: ListingShop): { state: ListingState; detail: string; detail_en: string; missingSkus?: string[] } {
  if (f.skipped[shop]) return { state: "skipped", detail: "ไม่ลงร้านนี้", detail_en: "Not listed here" };
  const listed = !!f.listed[shop];
  if (mode === "add_color") {
    const targets = f.targets ?? [];
    if (!targets.length) return { state: "missing", detail: "ยังไม่ระบุ SKU สีใหม่", detail_en: "No new-colour SKU set" };
    const miss = targets.filter((c) => !(f.skuShops?.[c] ?? []).includes(shop));
    if (miss.length && listed && f.codesKnown?.[shop] === false) return { state: "pending", detail: "ลงร้านแล้ว แต่ยังอ่านรหัสสีบนร้านไม่ได้ — กดดูกฎแล้วดึงข้อมูลใหม่", detail_en: "Listed, but its colour codes can't be read yet — open the rules and refresh" };
    if (!miss.length) return { state: "ok", detail: "สีใหม่ขึ้นร้านครบ", detail_en: "New colours live" };
    if (!listed && miss.length === targets.length) return { state: "missing", detail: "ยังไม่ได้ลงร้านนี้", detail_en: "Not listed on this shop", missingSkus: miss };
    const s = miss.map((c) => shortSku(c, f.parentCode));
    return { state: "missing", detail: `สีใหม่ยังไม่ขึ้น (${s.slice(0, 4).join(" ")}${s.length > 4 ? ` +${s.length - 4}` : ""})`, detail_en: `New colours not live (${s.slice(0, 4).join(" ")}${s.length > 4 ? ` +${s.length - 4}` : ""})`, missingSkus: miss };
  }
  if (mode === "edit_color") {
    const d = f.drift?.[shop];
    if (!d) return listed ? { state: "pending", detail: "ยังไม่มีผลเทียบร้าน (รอตรวจรอบคืนนี้)", detail_en: "Not compared yet (nightly check)" } : { state: "missing", detail: "ยังไม่ได้ลงร้านนี้", detail_en: "Not listed on this shop" };
    if (f.editedAt && d.checkedAt < f.editedAt) return { state: "pending", detail: "แก้หลังรอบตรวจล่าสุด — รอตรวจรอบคืนนี้", detail_en: "Edited after the last check — wait for tonight" };
    const img = d.issues.includes("images"), desc = d.issues.includes("description");
    if (img && desc) return { state: "missing", detail: "ยังไม่อัปเดตรูป + รายละเอียด", detail_en: "Images and description not updated" };
    if (img) return { state: "missing", detail: "ยังไม่อัปเดตรูป", detail_en: "Images not updated" };
    if (desc) return { state: "missing", detail: "ยังไม่อัปเดตรายละเอียด", detail_en: "Description not updated" };
    return { state: "ok", detail: "อัปเดตแล้ว", detail_en: "Updated" };
  }
  return listed ? { state: "ok", detail: "ลงแล้ว", detail_en: "Listed" } : { state: "missing", detail: "ยังไม่ได้ลงร้านนี้", detail_en: "Not listed on this shop" };
}

const RANK: Record<ListingState, number> = { missing: 3, pending: 2, ok: 1, skipped: 0 };

/** รวมทุก Parent ของงาน → ข้อละ 1 ร้าน (ร้านไหนมี Parent ที่ขาด = ขาด) */
export function listingShopItems(mode: ReadinessMode, shops: ListingShop[], facts: ParentShopFacts[], marks: { waived?: Partial<Record<ListingShop, ShopMark>>; notSold?: Partial<Record<ListingShop, ShopMark>> } = {}): ListingShopItem[] {
  return shops.map((shop) => withMarks(mode, rawItem(shop), marks));
  function rawItem(shop: ListingShop): ListingShopItem {
    const per = facts.map((f) => ({ f, r: onePerShop(mode, f, shop) }));
    const worst = per.reduce<ListingState>((w, x) => (RANK[x.r.state] > RANK[w] ? x.r.state : w), "skipped");
    const bad = per.filter((x) => x.r.state === worst);
    const multi = facts.length > 1;
    return {
      shop, label: SHOP_LABEL[shop], state: per.length ? (per.every((x) => x.r.state === "skipped") ? "skipped" : worst === "skipped" ? "ok" : worst) : "pending",
      detail: bad.map((x) => (multi ? `${x.f.parentCode}: ${x.r.detail}` : x.r.detail)).join(" · "),
      detail_en: bad.map((x) => (multi ? `${x.f.parentCode}: ${x.r.detail_en}` : x.r.detail_en)).join(" · "),
      parentIds: bad.map((x) => x.f.parentId),
      missingSkus: per.flatMap((x) => x.r.missingSkus ?? []),
      ...(mode === "add_color" ? { foundSkus: facts.flatMap((f) => (f.targets ?? []).filter((c) => (f.skuShops?.[c] ?? []).includes(shop))) } : {}),
      listingIds: [...new Set(facts.flatMap((f) => f.listingIds?.[shop] ?? []))],
    };
  }
}
/** ใส่ "ไม่ต้องอัปเดต" (เฉพาะร้านที่ยังไม่ผ่านเอง) + ใคร/เมื่อไร */
function withMarks(mode: ReadinessMode, it: ListingShopItem, marks: { waived?: Partial<Record<ListingShop, ShopMark>>; notSold?: Partial<Record<ListingShop, ShopMark>> }): ListingShopItem {
  if (it.state === "ok") return it;
  if (it.state === "skipped") return { ...it, mark: { kind: "not_sold", by: null, at: null, ...marks.notSold?.[it.shop] } };
  const w = marks.waived?.[it.shop];
  if (!w) return it;
  const l = waiveLabel(mode);
  return { ...it, state: "skipped", detail: l.th, detail_en: l.en, was: it.detail, was_en: it.detail_en, mark: { kind: "waived", ...w } };
}

export const listingDone = (items: ListingShopItem[]) => items.length > 0 && items.every((i) => i.state === "ok" || i.state === "skipped");
