/**
 * product-listing-checks — ตัวเช็กข้อมูลสินค้าก่อนลงขาย (pure · ไม่ยิง DB · ทดสอบได้)
 *
 * เตือนอย่างเดียว ไม่บล็อกการบันทึก/อนุมัติ — คนตรวจเป็นคนตัดสิน (เจ้าของเลือก: เตือนเป็นภาษาคน ไม่เดาค่าให้)
 * เช็ก: บรรทัด Description ซ้ำ · อังกฤษสั้นกว่าไทยมาก/ไม่มี · ตัวเลข ซม. ไทยกับอังกฤษไม่ตรง · ไม่ใส่ขนาด
 *       ชื่อสีว่าง/ผิดภาษา · ไม่มีราคาขาย · ไม่มีราคาขีดฆ่า/ขีดฆ่าไม่สูงกว่าราคาขาย · ไม่มีรูป
 * ห้ามรับต้นทุน (standard_price) เข้ามา — ตัวเช็กนี้ใช้ในจอที่คนทั่วไปเห็น
 *
 * ใช้ที่: components/product-quick-check (แผงตรวจสินค้าเร็ว) · เทสต์ lib/__tests__/product-listing-checks.test.ts
 */
import { tr } from "@/lib/lang";

export type ListingCheckSection = "desc" | "sku" | "img";
export type ListingCheck = { key: string; section: ListingCheckSection; text: string };

export type ListingSku = {
  code: string;
  color_th: string | null;
  color_en: string | null;
  list_price: number | null;   // ราคาขาย
  fake_price: number | null;   // ราคาขีดฆ่า
  images: number;
  /** ไซซ์นี้ไม่มีรูปของตัวเอง แต่ใช้รูปตัวหลักสีเดียวกัน (รหัสตัวหลัก) — มาจาก withSharedImages */
  shared_from?: string | null;
};
export type ListingParent = {
  code: string;
  introduction: string | null;
  description: string | null;          // Description ไทย
  english_description: string | null;  // Description อังกฤษ
  size: { length: number | null; height: number | null; thickness: number | null } | null;
  /** ติ๊ก "ไม่ต้องใส่ไซส์" ไว้ (parent_skus_v2.size_not_needed) → ไม่เตือนขนาด */
  size_not_needed?: boolean;
  /** ขนาดแบบพิมพ์เอง (custom_size) — มีข้อความจริง = นับว่าใส่ขนาดแล้ว ("None" ที่ค้างจากระบบเก่าไม่นับ) */
  custom_size?: string | null;
  /** เลือก "คำอธิบายขนาด" ไว้ (parent_skus_v2.size_description_id) = นับว่ามีขนาดแล้ว — สินค้าอย่างเข็มขัดใช้ตารางไซส์แทน กว้าง×สูง×หนา (เจ้าของสั่ง 2026-12-01) */
  size_description_id?: string | null;
  parent_images: number;
  description_images: number;
  skus: ListingSku[];
};

/** สินค้า 1 รุ่นที่แผงตรวจเร็วแสดง (= ข้อมูลที่ตัวเช็กใช้ + ชื่อ/รหัส) — มาจาก GET /api/creative-tasks/[id]/quick-check */
export type QuickCheckParent = ListingParent & { id: string; name: string; thumbs?: string[] };   // thumbs = r2 key รูป Parent สูงสุด 6 รูป (ไว้โชว์แถวรูปย่อ)

const THAI = /[฀-๿]/;
export const hasThai = (s: string | null | undefined) => THAI.test(s ?? "");

/** แตกบรรทัด Description (ตัดขีดนำหน้า/ช่องว่าง · ทิ้งบรรทัดว่าง) */
export function descLines(text: string | null | undefined): string[] {
  return (text ?? "").split(/\r?\n/).map((s) => s.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
}
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/[.。]+$/, "").trim();

/** บรรทัดที่ซ้ำกัน (คืนข้อความบรรทัดแรกที่เจอ ตัวละครั้งเดียว) */
export function duplicateLines(text: string | null | undefined): string[] {
  const seen = new Map<string, string>(); const dup: string[] = [];
  for (const l of descLines(text)) {
    const k = norm(l);
    if (seen.has(k)) { if (!dup.includes(seen.get(k)!)) dup.push(seen.get(k)!); }
    else seen.set(k, l);
  }
  return dup;
}
/** บรรทัดนี้ซ้ำกับบรรทัดอื่นไหม (ใช้ระบายสีในจอ) */
export const isDuplicateLine = (line: string, dups: string[]) => dups.some((d) => norm(d) === norm(line));

/** ตัวเลขที่ตามด้วย ซม./cm (เช่น "28 ซม.", "Handle drop: 40 cm") */
export function cmNumbers(text: string | null | undefined): number[] {
  return [...(text ?? "").matchAll(/(\d+(?:\.\d+)?)\s*(?:ซม|cm)/gi)].map((m) => Number(m[1]));
}

/** ชื่อสีที่ไว้แสดง (ตัด "(01)" ท้ายชื่อแบบ platform ออก) */
export const plainColor = (s: string | null | undefined) => (s ?? "").replace(/\s*\([^)]*\)\s*$/, "").trim();

/** จุดที่ควรเช็กของ SKU 1 ตัว (ใช้ระบายช่องในตาราง) */
export function skuFlags(s: ListingSku) {
  const th = plainColor(s.color_th), en = plainColor(s.color_en);
  return {
    colorTh: !th || !hasThai(th),            // ว่าง หรือเขียนเป็นอังกฤษ
    colorEn: !en || hasThai(en),             // ว่าง หรือเขียนเป็นไทย
    listPrice: !(Number(s.list_price) > 0),
    fakePrice: !(Number(s.fake_price) > 0) || Number(s.fake_price) <= Number(s.list_price),
    images: !hasImages(s),
  };
}
/** มีรูปของตัวเอง หรือใช้รูปตัวหลักสีเดียวกัน */
export const hasImages = (s: Pick<ListingSku, "images" | "shared_from">) => s.images > 0 || !!s.shared_from;

/** รหัสตัวสีของตัวขาย: ตัดตัวอักษรท้าย (MGN402-03M → MGN402-03 · WK42-01D → WK42-01) */
export const baseOfCode = (code: string): string | null => { const m = code.match(/^(.*\d)[A-Za-z]+$/); return m ? m[1] : null; };
/** ไซซ์ท้ายรหัส: MGN407-02L · CTL098-01-S · LJRG02-01/53 (ไซซ์แหวน) → รหัสตัวหลัก · ไม่ใช่ไซซ์ = null */
export function sizeBaseCode(code: string | null | undefined): string | null {
  const c = normSkuCode(code);
  return c.match(/^(.*\d)-?(?:XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL)$/)?.[1] ?? c.match(/^(.*-\d+)\/\d{2}$/)?.[1] ?? null;
}
/**
 * รหัสตัวหลักของ "ตัวขาย" ตอนลงร้าน: WK42-01D → WK42-01 · งานพิมพ์/สลักที่มีตำแหน่ง TTM133-01D/1 → TTM133-01 (เจ้าของเลือก 2027-01-02)
 * รับเฉพาะ D/G/N (พิมพ์จม/ทอง/เงิน) หน้า "/เลข" — MPU05-29M/3 = ไซซ์ M หัวทรง 3 ไม่ใช่งานพิมพ์ จึงไม่ตัด
 * ใช้แยกตัวหลัก/ตัวขายในรุ่นเดียวกันเท่านั้น · จับคู่รหัสร้าน ↔ สต๊อก ใช้ engraveBase (lib/online-stock-match)
 */
export const sellBaseCode = (code: string): string | null => baseOfCode(code) ?? code.match(/^(.*\d)[DGN]\/\d+$/i)?.[1] ?? null;
/** รหัสสี (ตัดไซซ์/แบบท้ายรหัส) — 01, 01L, 01M, 01S = สีเดียวกัน */
export const colorCodeOf = (code: string | null | undefined): string => { const c = normSkuCode(code); return sizeBaseCode(c) ?? sellBaseCode(c) ?? c; };
const normSkuCode = (s: string | null | undefined) => String(s ?? "").toUpperCase().replace(/\s+/g, "");
const colorKey = (s: string | null) => plainColor(s).replace(/\s*\/.*$/, "").trim().toLowerCase();

/**
 * ไซซ์ที่ไม่มีรูป → ใช้รูปตัวหลักสีเดียวกันแทน (เจ้าของเลือก 2027-01-01) — ไม่คัดลอกรูป แค่บอกว่าใช้ของใคร
 * ชื่อสีต่างกัน หรือ ตัวหลักก็ไม่มีรูป = ยังนับว่าไม่มีรูป · ส่ง SKU ทั้งรุ่นเข้ามา (ก่อนกรองเฉพาะสีของงาน)
 */
export function withSharedImages<T extends ListingSku>(skus: T[]): T[] {
  const byCode = new Map(skus.map((s) => [normSkuCode(s.code), s]));
  return skus.map((s) => {
    const base = s.images > 0 ? undefined : byCode.get(sizeBaseCode(s.code) ?? "");
    if (!base || base.images <= 0) return s;
    const a = colorKey(s.color_th), b = colorKey(base.color_th);
    return a && b && a !== b ? s : { ...s, shared_from: base.code };
  });
}

/** ขนาดที่พิมพ์เองที่มีความหมาย (ตัดค่าขยะจากระบบเก่า เช่น "None") */
export function realCustomSize(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  return t && !/^(none|null|undefined|n\/a|-+|0)$/i.test(t) ? t : null;
}
/** ข้อขนาดผ่านไหม: ใส่ กว้าง/สูง/หนา อย่างน้อย 1 ช่อง · หรือมีขนาดพิมพ์เอง · หรือติ๊ก "ไม่ต้องใส่ไซส์" · หรือเลือกคำอธิบายขนาดไว้ */
export function sizeFilled(p: Pick<ListingParent, "size" | "size_not_needed" | "custom_size" | "size_description_id">): boolean {
  if (p.size_not_needed) return true;
  if (p.size_description_id) return true;
  const sz = p.size;
  if (sz && (Number(sz.length) > 0 || Number(sz.height) > 0 || Number(sz.thickness) > 0)) return true;
  return !!realCustomSize(p.custom_size);
}

/** รวมจุดที่ควรเช็กของสินค้า 1 รุ่น */
export function listingChecks(p: ListingParent): ListingCheck[] {
  const out: ListingCheck[] = [];
  const add = (key: string, section: ListingCheckSection, text: string) => out.push({ key, section, text });

  const th = descLines(p.description), en = descLines(p.english_description);
  if (!th.length) add("desc_th_empty", "desc", tr("ยังไม่มี Description ไทย", "Thai description is empty"));
  if (!en.length) add("desc_en_empty", "desc", tr("ยังไม่มี Description อังกฤษ", "English description is empty"));
  const dt = duplicateLines(p.description), de = duplicateLines(p.english_description);
  if (dt.length) add("desc_th_dup", "desc", tr(`Description ไทยมีบรรทัดซ้ำ: ${dt.join(", ")}`, `Thai description repeats: ${dt.join(", ")}`));
  if (de.length) add("desc_en_dup", "desc", tr(`Description อังกฤษมีบรรทัดซ้ำ: ${de.join(", ")}`, `English description repeats: ${de.join(", ")}`));
  if (th.length && en.length && en.length * 2 < th.length) add("desc_en_short", "desc", tr(`Description อังกฤษสั้นกว่าไทยมาก (${en.length} บรรทัด จาก ${th.length})`, `English description is much shorter (${en.length} of ${th.length} lines)`));
  const enCm = cmNumbers(p.english_description), miss = [...new Set(cmNumbers(p.description).filter((v) => !enCm.includes(v)))];
  if (miss.length && enCm.length) add("desc_cm_mismatch", "desc", tr(`ตัวเลขไทยกับอังกฤษไม่ตรง: ${miss.join(", ")} ซม. ไม่มีในฉบับอังกฤษ`, `Numbers differ: ${miss.join(", ")} cm missing in English`));
  if (!sizeFilled(p)) add("size_missing", "desc", tr("ยังไม่ได้ใส่ขนาด (กว้าง × สูง × หนา)", "Size (W × H × D) is missing"));

  const n = (pick: (f: ReturnType<typeof skuFlags>, s: ListingSku) => boolean) => p.skus.filter((s) => pick(skuFlags(s), s)).length;
  const enEmpty = n((_, s) => !plainColor(s.color_en)), enThai = n((_, s) => !!plainColor(s.color_en) && hasThai(plainColor(s.color_en)));
  const thEmpty = n((_, s) => !plainColor(s.color_th)), thEng = n((_, s) => !!plainColor(s.color_th) && !hasThai(plainColor(s.color_th)));
  if (thEmpty) add("color_th_empty", "sku", tr(`ชื่อสีไทยว่าง ${thEmpty} ตัว`, `${thEmpty} SKU(s) missing Thai color name`));
  if (thEng) add("color_th_english", "sku", tr(`ชื่อสีไทยเขียนเป็นภาษาอังกฤษ ${thEng} ตัว`, `${thEng} Thai color name(s) written in English`));
  if (enEmpty) add("color_en_empty", "sku", tr(`ชื่อสีอังกฤษว่าง ${enEmpty} ตัว`, `${enEmpty} SKU(s) missing English color name`));
  if (enThai) add("color_en_thai", "sku", tr(`ชื่อสีอังกฤษเขียนเป็นภาษาไทย ${enThai} ตัว`, `${enThai} English color name(s) written in Thai`));
  const noList = n((f) => f.listPrice);
  if (noList) add("price_missing", "sku", tr(`ยังไม่ใส่ราคาขาย ${noList} ตัว`, `${noList} SKU(s) without a sale price`));
  const noFake = n((_, s) => !(Number(s.fake_price) > 0)), lowFake = n((_, s) => Number(s.fake_price) > 0 && Number(s.fake_price) <= Number(s.list_price));
  if (noFake) add("fake_missing", "sku", tr(`ยังไม่ใส่ราคาขีดฆ่า ${noFake} ตัว`, `${noFake} SKU(s) without a strikethrough price`));
  if (lowFake) add("fake_low", "sku", tr(`ราคาขีดฆ่าไม่สูงกว่าราคาขาย ${lowFake} ตัว`, `${lowFake} strikethrough price(s) not above the sale price`));

  if (p.parent_images <= 0) add("parent_no_images", "img", tr("Parent ยังไม่มีรูป", "Parent has no images"));
  const noImg = n((f) => f.images);
  if (noImg && p.skus.length) add("sku_no_images", "sku", tr(`SKU ยังไม่มีรูป ${noImg} จาก ${p.skus.length} ตัว`, `${noImg} of ${p.skus.length} SKUs have no images`));
  return out;
}

/** สรุปราคา: ทุกสีราคาเท่ากันไหม (ไว้โชว์บรรทัดเดียวแทนการไล่ดูทั้งตาราง) */
export function priceSummary(skus: ListingSku[]): { same: boolean; list: number | null; fake: number | null; discountPct: number | null } {
  const lists = [...new Set(skus.map((s) => Number(s.list_price) || 0))], fakes = [...new Set(skus.map((s) => Number(s.fake_price) || 0))];
  if (!skus.length || lists.length !== 1 || fakes.length !== 1) return { same: false, list: null, fake: null, discountPct: null };
  const list = lists[0] || null, fake = fakes[0] || null;
  const discountPct = list && fake && fake > list ? Math.round((1 - list / fake) * 100) : null;
  return { same: true, list, fake, discountPct };
}

/** จัดกลุ่ม SKU ตามรหัสหลัก (WK46-01D/G/N → WK46-01) สำหรับรุ่นที่มีแบบย่อยเยอะ */
export function groupSkusByBase(skus: ListingSku[]): { base: string; items: ListingSku[] }[] {
  const map = new Map<string, ListingSku[]>();
  for (const s of skus) { const b = s.code.replace(/(-\d+)[A-Za-z]+$/, "$1"); map.set(b, [...(map.get(b) ?? []), s]); }
  return [...map.entries()].map(([base, items]) => ({ base, items }));
}
