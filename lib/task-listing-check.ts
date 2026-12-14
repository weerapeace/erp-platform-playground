/**
 * 🏬 ความพร้อมชุด ② "ลงแพลตฟอร์ม" — ข้อละ 1 ร้าน (ส่วนคิดล้วน · เทสต์ lib/__tests__/task-listing-check.test.ts)
 *   เจ้าของเลือก 2026-12-14 (ข้อเสนอ 2, 3, 5) · ตัวโหลดข้อมูล = lib/task-listing-check-server · ไม่เรียกร้านจริง อ่านข้อมูลที่ระบบมีแล้ว
 *     สินค้าใหม่ → Parent ลงร้านนี้แล้วหรือยัง (ร่างเผยแพร่/ซิงก์สำเร็จ/มีรหัสบนร้าน หรือจับคู่รายการบนร้านได้)
 *     เพิ่มสี   → SKU สีใหม่ของงานขึ้นร้านครบไหม (ตารางจับคู่ SKU กับร้าน marketplace_sku_mappings)
 *     แก้ไขสี   → ร้านอัปเดตรูป/รายละเอียดหลังวันที่แก้ในระบบแล้วหรือยัง (ผลเทียบร้านรายคืน platform_listing_drift)
 *                รูปเทียบได้แค่จำนวน ถ้าระบบยังไม่เคยส่งรูปขึ้นร้านนั้น
 *     ร้านที่ตั้ง "ไม่ลงร้านนี้" ไว้ (platform_listing_skips) = ผ่าน (ข้ามร้านนี้)
 */
import type { ReadinessMode } from "@/lib/task-readiness";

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
};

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
  /** มีข้อมูลจับคู่ SKU กับร้านของรุ่นนี้อย่างน้อย 1 แถว (ไม่มีเลย = ยังบอกไม่ได้ ไม่ใช่ "ยังไม่ขึ้น") */
  mapKnown?: boolean;
  /** แก้ไขสี: เวลาที่แก้ในระบบล่าสุด (ISO) + ผลเทียบร้านรายคืน */
  editedAt?: string | null;
  drift?: Partial<Record<ListingShop, { checkedAt: string; issues: string[] } | null>>;
};

const shortSku = (code: string, parentCode: string) => (code.toUpperCase().startsWith(parentCode.toUpperCase() + "-") ? code.slice(parentCode.length + 1) : code);

function onePerShop(mode: ReadinessMode, f: ParentShopFacts, shop: ListingShop): { state: ListingState; detail: string; detail_en: string; missingSkus?: string[] } {
  if (f.skipped[shop]) return { state: "skipped", detail: "ตั้งไม่ลงร้านนี้", detail_en: "Skipped on purpose" };
  const listed = !!f.listed[shop];
  if (mode === "add_color") {
    const targets = f.targets ?? [];
    if (!targets.length) return { state: "missing", detail: "ยังไม่ระบุ SKU สีใหม่", detail_en: "No new-colour SKU set" };
    const miss = targets.filter((c) => !(f.skuShops?.[c] ?? []).includes(shop));
    if (miss.length && f.mapKnown === false) return { state: "pending", detail: "ยังไม่มีข้อมูลจับคู่ SKU กับร้าน — เช็กที่แท็บร้าน", detail_en: "No SKU-to-shop match data yet — check the shops tab" };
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
export function listingShopItems(mode: ReadinessMode, shops: ListingShop[], facts: ParentShopFacts[]): ListingShopItem[] {
  return shops.map((shop) => {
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
    };
  });
}

export const listingDone = (items: ListingShopItem[]) => items.length > 0 && items.every((i) => i.state === "ok" || i.state === "skipped");
