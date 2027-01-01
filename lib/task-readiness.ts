/**
 * ความพร้อมของงานสินค้า ("ยังขาดอะไร" ใต้ความคืบหน้าในลิ้นชักงาน) — pure ใช้ได้ทั้งหน้าเว็บ/หลังบ้าน/เทสต์
 * --------------------------------------------------------------------------
 * เจ้าของขอ 2026-11-21: เช็กรายการที่ยังไม่มี (รายละเอียด/รับประกัน/ราคา/SKU/รูป/ขนาด/สี/Platform/หมวดร้าน) · ตั้งต่อประเภทงานได้
 * ⚠️ ไม่ใช่ตัวเช็กตัวที่ 2 — ข้อรายละเอียด/ขนาด/สี/ราคา/รูป มาจากตัวเช็กกลาง lib/product-listing-checks (ตัวเดียวกับปุ่ม "ตรวจเร็ว")
 *    ข้อ Platform มาจากสถานะลงร้านตัวเดียวกับแถบ Platform ในลิ้นชัก (usePlatformListedStatus)
 * ข้อมูลสินค้า: GET /api/creative-tasks/[id]/quick-check (ตัวโหลดเดียวกับ "ดูรูป") · ไม่ใช้ต้นทุน
 * ตั้งค่า: ui_config key `task_readiness_rules` = { default: string[] | null, byType: { [task_type]: string[] } }
 */
import { listingChecks, type QuickCheckParent } from "@/lib/product-listing-checks";

export const READINESS_RULES_KEY = "task_readiness_rules";

export type ReadinessKey = "desc" | "warranty" | "price" | "sku" | "img" | "size" | "color" | "platform" | "category"
  | "upd_parent_img" | "upd_sku_img" | "upd_desc";

/**
 * วิธีเช็กตามประเภทงาน (เจ้าของสั่ง 2026-12-10)
 *  new        = สินค้าใหม่ — เช็กทั้ง Parent + ทุก SKU (เหมือนเดิม)
 *  add_color  = เพิ่มสี — ข้อรูป/ราคา/ชื่อสี เช็กเฉพาะ "SKU สีใหม่" ของงาน · ข้อลงร้าน = สีใหม่ขึ้นหน้าร้านแล้ว
 *  edit_color = แก้ไขสี — เช็กว่าแก้แล้ว (มีเวอร์ชันเก่าเก็บไว้หลังวันเปิดงาน): รูป Parent · รูป SKU ที่แก้ · รายละเอียด · ไม่เช็กราคา
 * SKU ของงาน = SKU ที่ติ๊กในงาน → ถ้าไม่มี อ่านรหัสจากชื่องาน (นับไซส์ย่อยของสีนั้นด้วย เช่น MGN161-10 → -10L/-10M/-10S)
 */
export type ReadinessMode = "new" | "add_color" | "edit_color" | "none";
export const READINESS_MODES: { key: ReadinessMode; label: string; label_en: string; hint: string }[] = [
  { key: "new", label: "สินค้าใหม่", label_en: "New product", hint: "เช็กทั้ง Parent และทุก SKU" },
  { key: "add_color", label: "เพิ่มสี", label_en: "Add color", hint: "เช็กเฉพาะ SKU สีใหม่ของงาน (SKU ที่ติ๊กในงาน หรือรหัสในชื่องาน): รูป · ราคา · ชื่อสีไทย/อังกฤษ · ลงร้านแล้ว" },
  { key: "edit_color", label: "แก้ไขสี", label_en: "Edit color", hint: "เช็กว่าแก้แล้วจริง (มีเวอร์ชันเก่าเก็บไว้หลังวันเปิดงาน): รูป Parent · รูป SKU ที่แก้ · รายละเอียด · ไม่เช็กราคา" },
  // งานทั่วไป/จิปาถะ (เจ้าของสั่ง 2026-12-14) — ไม่มีคะแนน/ป้ายความพร้อมตก/ย้ายรอตรวจอัตโนมัติ/แจ้งเตือนความพร้อม
  { key: "none", label: "ไม่เช็กความพร้อม", label_en: "No readiness check", hint: "งานทั่วไปที่ไม่ต้องเป๊ะ — ไม่มีคะแนนความพร้อม ไม่มีป้ายความพร้อมตก ไม่ย้ายไปรอตรวจเอง ไม่เตือนก่อนส่งตรวจ" },
];
/** ค่าเริ่มต้นของวิธีเช็กต่อประเภทงาน (รหัสจริงในตาราง erp_task_types · เปลี่ยนได้ที่หน้าตั้งค่า) */
export const DEFAULT_MODE_BY_TYPE: Record<string, ReadinessMode> = { opt_1: "add_color", opt_2: "edit_color", other: "none" };
/** ข้อเช็กเริ่มต้นของแต่ละวิธี (ประเภทงานที่ยังไม่ได้ติ๊กเอง) */
export const MODE_DEFAULT_KEYS: Record<ReadinessMode, ReadinessKey[] | null> = {
  new: null,   // = ค่ากลาง
  add_color: ["img", "price", "color", "platform"],
  edit_color: ["upd_parent_img", "upd_sku_img", "upd_desc"],
  none: [],
};
/** ประเภทงานนี้ไม่เช็กความพร้อมเลย (งานอื่น ๆ) — ทุกที่ที่ใช้ความพร้อมต้องข้ามงานนี้ */
export function readinessOff(rules: ReadinessRules | null, taskType: string | null | undefined): boolean {
  return readinessModeFor(rules, taskType) === "none";
}
export const READINESS_DEFS: { key: ReadinessKey; label: string; label_en: string; hint: string }[] = [
  { key: "desc", label: "รายละเอียดสินค้า", label_en: "Description", hint: "Description ไทย+อังกฤษ ครบ ไม่ซ้ำ ตัวเลขตรงกัน (กฎเดียวกับปุ่มตรวจเร็ว)" },
  { key: "warranty", label: "ข้อมูลรับประกัน", label_en: "Warranty", hint: "ช่องรับประกันของ Parent (ใส่ \"ไม่มีรับประกัน\" ก็นับว่าตั้งแล้ว)" },
  { key: "price", label: "ราคาขาย / ขีดฆ่า", label_en: "Prices", hint: "ทุก SKU มีราคาขาย และราคาขีดฆ่าสูงกว่าราคาขาย" },
  { key: "sku", label: "ตั้ง SKU", label_en: "SKUs", hint: "Parent มี SKU อย่างน้อย 1 ตัว" },
  { key: "img", label: "รูปสินค้า", label_en: "Images", hint: "Parent มีรูป และทุก SKU มีรูป (ไซซ์ที่ไม่มีรูป นับรูปตัวหลักสีเดียวกันแทน)" },
  { key: "size", label: "ขนาด / น้ำหนัก", label_en: "Size / weight", hint: "ใส่ขนาด (กว้าง×สูง×หนา) หรือเลือกคำอธิบายขนาด (เช่น ตารางไซส์เข็มขัด) และน้ำหนัก" },
  { key: "color", label: "ชื่อสีไทย/อังกฤษ", label_en: "Color names", hint: "ทุก SKU มีชื่อสีไทยและอังกฤษ ถูกภาษา" },
  { key: "platform", label: "ลงครบทุก Platform", label_en: "All platforms listed", hint: "ทุกร้านที่เลือกในงานลงสินค้าแล้ว" },
  // เดิม (11-21) เช็กหมวด Odoo (category_id) เพราะตอนนั้นหมวดกลางยังว่างเกือบหมด · 2026-11-30 หมวดกลางมี 1,269/1,516 แล้ว
  // เจ้าของเลือก (ข้อ 12) เปลี่ยนเป็น "หมวดกลางสำหรับลงขาย" (platform_category_id) = หมวดที่ระบบใช้จับคู่หมวดของแต่ละร้านจริง
  { key: "category", label: "หมวดกลางสำหรับลงขาย", label_en: "Central listing category", hint: "ตั้งหมวดกลางสำหรับลงขายของ Parent แล้ว (ระบบใช้จับคู่หมวดของแต่ละร้าน)" },
  // งานแก้ไขสี (2026-12-10) — "แก้แล้ว" = มีประวัติเวอร์ชัน (entity_field_history) หลังวันเปิดงาน = ของเก่าเก็บไว้ย้อนได้
  // ชื่อ 3 ข้อนี้เปลี่ยน 2026-12-14 (เจ้าของอ่าน "รายละเอียดอัปเดตแล้ว" ไม่เข้าใจ) — ขึ้นต้น "แก้…แล้ว" ให้รู้ว่าต้องไปแก้อะไร
  { key: "upd_parent_img", label: "แก้รูป Parent แล้ว", label_en: "Parent images edited", hint: "รูปหลักหรือรูปรายละเอียดของ Parent ถูกแก้หรือใส่เพิ่มอย่างน้อย 1 ครั้ง หลังเวลาเปิดงาน (รูปชุดเก่าเก็บไว้ในประวัติเวอร์ชัน)" },
  { key: "upd_sku_img", label: "แก้รูป SKU แล้ว", label_en: "SKU images edited", hint: "ทุก SKU ที่แก้ (ติ๊กในงาน หรือรหัสในชื่องาน) มีรูปถูกแก้หรือใส่เพิ่ม หลังเวลาเปิดงาน · ยังไม่ได้เลือก SKU = นับ SKU ไหนก็ได้ที่ถูกแก้รูป" },
  { key: "upd_desc", label: "แก้คำบรรยายแล้ว", label_en: "Description edited", hint: "ช่อง Description ไทย/อังกฤษ หรือ Introduction ไทย/อังกฤษ ของ Parent ถูกแก้อย่างน้อย 1 ช่อง หลังเวลาเปิดงาน (ข้อความเก่าเก็บไว้ในประวัติเวอร์ชัน)" },
];
/**
 * 🎯 กดข้อที่ขาด → ไปช่องไหน (เจ้าของขอ 2026-12-14) — ตารางกลางที่เดียว ห้ามเขียนแยกในหน้า
 *   field = field_key ในลิ้นชักสินค้า (Parent) · rowKey = ข้อนี้ขาดราย SKU → พาไปแถว SKU ที่ขาดในตาราง SKU ลูก
 *   tab = แท็บพิเศษของลิ้นชัก (เช่น แพลตฟอร์ม) · ไม่มี = เปิดลิ้นชักหน้าแรก (เช่น รูป Parent อยู่หัวลิ้นชัก)
 */
export const READINESS_FOCUS: Record<ReadinessKey, { field?: string; tab?: string; rowKey?: boolean }> = {
  desc: { field: "description" },
  warranty: { field: "warranty" },
  price: { field: "child_skus_o2m", rowKey: true },
  sku: { field: "child_skus_o2m" },
  img: { field: "child_skus_o2m", rowKey: true },
  size: { field: "size_length_cm" },
  color: { field: "child_skus_o2m", rowKey: true },
  platform: { tab: "platforms" },
  category: { field: "platform_category_id" },
  upd_parent_img: {},
  upd_sku_img: { field: "child_skus_o2m", rowKey: true },
  upd_desc: { field: "description" },
};
/** เป้าหมายของข้อที่ขาด: Parent ไหน + ช่องไหน (+ แถว SKU แรกที่ขาด ถ้าหาเจอในข้อความ) */
export function readinessFocusTarget(item: Pick<ReadinessItem, "key" | "issues" | "parentIds">, parents: Pick<ReadinessParent, "id" | "skus">[]): { parentId: string; tab?: string; field?: string; rowText?: string } | null {
  const parentId = item.parentIds[0];
  if (!parentId) return null;
  const f = READINESS_FOCUS[item.key] ?? {};
  let rowText: string | undefined;
  if (f.rowKey) {
    const codes = (parents.find((p) => p.id === parentId)?.skus ?? []).map((k) => (k.code ?? "").toUpperCase()).filter(Boolean).sort((x, y) => y.length - x.length);
    const text = item.issues.join(" ").toUpperCase();
    rowText = codes.find((c) => text.includes(c));
  }
  // ข้อ "รายละเอียด" ที่ขาดฝั่งอังกฤษ → ช่องอังกฤษ
  const field = f.field === "description" && /อังกฤษ|english|en/i.test(item.issues.join(" ")) && !/ไทย/.test(item.issues.join(" ")) ? "english_description" : f.field;
  return { parentId, tab: f.tab, field, rowText };
}

/** ข้อความ ⓘ "เช็กยังไง" — ตามวิธีเช็กของงาน (เพิ่มสี = เฉพาะ SKU สีใหม่) */
export function readinessHint(key: ReadinessKey, mode: ReadinessMode = "new", since?: string | null): string {
  const base = READINESS_DEFS.find((d) => d.key === key)?.hint ?? "";
  // ข้อ "แก้…แล้ว" บอกเวลาเปิดงานที่ใช้เทียบด้วย (เจ้าของขอ 2026-12-14)
  if (key.startsWith("upd_") && since) {
    const d = new Date(since);
    if (!Number.isNaN(d.getTime())) return `${base} · เปิดงานเมื่อ ${d.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;
  }
  if (mode !== "add_color") return base;
  if (key === "img") return "SKU สีใหม่ของงานทุกตัวมีรูป (SKU สีเดิมไม่นับ · ไม่เช็กรูป Parent)";
  if (key === "price") return "SKU สีใหม่ของงานมีราคาขาย และราคาขีดฆ่าสูงกว่าราคาขาย";
  if (key === "color") return "SKU สีใหม่ของงานมีชื่อสีไทยและอังกฤษ ถูกภาษา";
  if (key === "platform") return "ทุกร้านที่เลือกในงานลงครบทุกรุ่นแล้ว (รวมสีใหม่) — ดูจากสถานะลงร้านเดียวกับแถบ Platform";
  return base;
}
/** ค่าเริ่มต้น (ยังไม่ตั้ง) = ชุดที่เจ้าของเลือก 2026-11-21 · เช็กลิสต์รูปถ่ายไม่นับเข้าความพร้อม (เจ้าของสั่ง 2026-11-30) */
export const DEFAULT_READINESS: ReadinessKey[] = ["desc", "warranty", "price", "sku", "img", "size", "color", "platform", "category"];

/** modeByType = วิธีเช็กต่อประเภทงาน (ไม่ตั้ง = DEFAULT_MODE_BY_TYPE → สินค้าใหม่) */
export type ReadinessRules = { default: ReadinessKey[] | null; byType: Record<string, ReadinessKey[]>; modeByType?: Record<string, ReadinessMode> };
const KEYS = new Set<string>(READINESS_DEFS.map((d) => d.key));
const MODES = new Set<string>(READINESS_MODES.map((m) => m.key));
const cleanKeys = (v: unknown): ReadinessKey[] => (Array.isArray(v) ? v.filter((k): k is ReadinessKey => typeof k === "string" && KEYS.has(k)) : []);
export function cleanReadinessRules(raw: unknown): ReadinessRules {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const byType: Record<string, ReadinessKey[]> = {};
  const bt = (o.byType && typeof o.byType === "object" ? o.byType : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(bt)) if (Array.isArray(v)) byType[k] = cleanKeys(v);
  const modeByType: Record<string, ReadinessMode> = {};
  const mt = (o.modeByType && typeof o.modeByType === "object" ? o.modeByType : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(mt)) if (typeof v === "string" && MODES.has(v)) modeByType[k] = v as ReadinessMode;
  return { default: Array.isArray(o.default) ? cleanKeys(o.default) : null, byType, modeByType };
}
/** วิธีเช็กของประเภทงานนี้ (ตั้งเอง > ค่าเริ่มต้นตามรหัส > สินค้าใหม่) */
export function readinessModeFor(rules: ReadinessRules | null, taskType: string | null | undefined): ReadinessMode {
  if (!taskType) return "new";
  return rules?.modeByType?.[taskType] ?? DEFAULT_MODE_BY_TYPE[taskType] ?? "new";
}
/** รายการเช็กที่ใช้กับประเภทงานนี้ (ตั้งเฉพาะประเภท > ชุดเริ่มต้นของวิธีเช็ก > ค่ากลาง > ค่าเริ่มต้น) */
export function readinessKeysFor(rules: ReadinessRules | null, taskType: string | null | undefined): ReadinessKey[] {
  if (readinessOff(rules, taskType)) return [];   // ไม่เช็ก = ไม่มีข้อ แม้เคยติ๊กข้อไว้
  if (rules && taskType && rules.byType[taskType]) return rules.byType[taskType];
  const modeKeys = MODE_DEFAULT_KEYS[readinessModeFor(rules, taskType)];
  if (modeKeys) return modeKeys;
  return rules?.default ?? DEFAULT_READINESS;
}

/**
 * SKU ของงาน (สีใหม่ / สีที่แก้) จากรหัส — รหัสที่ติ๊กในงาน หรือรหัสที่พิมพ์ในชื่องาน
 *  ชื่องาน: ตัดช่องว่าง + ตัวใหญ่ แล้วหารหัส SKU ที่มีจริง (ตัวถัดไปต้องไม่ใช่ตัวอักษร/ตัวเลข กัน -1 ไปโดน -10)
 *  ไซส์ย่อย: รหัสฐาน MGN161-10 นับ MGN161-10L / -10M / -10S ด้วย (ส่วนต่อท้ายเป็นตัวอักษรล้วน)
 */
export function matchTaskSkuCodes(allCodes: string[], picked: string[], title: string | null | undefined): { codes: string[]; source: "task" | "title" | "none" } {
  const norm = (s: string) => s.toUpperCase().replace(/\s+/g, "");
  const codes = [...new Set(allCodes.filter(Boolean).map(norm))];
  const expand = (bases: string[]) => codes.filter((c) => bases.some((b) => c === b || (c.startsWith(b) && /^[A-Z]+$/.test(c.slice(b.length)))));
  const pickedN = picked.filter(Boolean).map(norm).filter((c) => codes.includes(c));
  if (pickedN.length) return { codes: expand(pickedN), source: "task" };
  const t = norm(title ?? "");
  if (!t) return { codes: [], source: "none" };
  const bases = codes.filter((c) => { let i = t.indexOf(c); while (i >= 0) { const nx = t[i + c.length]; if (!nx || !/[A-Z0-9]/.test(nx)) return true; i = t.indexOf(c, i + 1); } return false; });
  return bases.length ? { codes: expand(bases), source: "title" } : { codes: [], source: "none" };
}

/** ข้อมูล Parent ที่ใช้เช็ก = ข้อมูลตรวจเร็ว + ช่องเพิ่ม (รับประกัน/น้ำหนัก/หมวดสินค้า) */
export type ReadinessParent = QuickCheckParent & { warranty?: string | null; weight_g?: number | null; category_id?: string | null; category_name?: string | null;
  platform_category_id?: string | null;
  /** วิธีเช็ก + SKU ของงาน + ผลประวัติเวอร์ชัน (ตัวโหลด lib/task-readiness-server ใส่ให้ · ไม่มี = สินค้าใหม่แบบเดิม) */
  scope?: ReadinessScope;
  /** ข้อที่ผู้ใช้กดข้ามในงานนี้ (ตาราง erp_task_readiness_skips · ตัวโหลดใส่ให้ทุก Parent เท่ากัน) */
  skips?: ReadinessSkips };
/** ข้อที่ข้าม: key → ใครข้าม เมื่อไหร่ (เจ้าของเลือก 2026-12-14) — ข้าม = นับว่าผ่าน ทุกที่ที่ใช้ความพร้อม */
export type ReadinessSkips = Partial<Record<ReadinessKey, { by: string | null; at: string }>>;
export type ReadinessScope = {
  mode: ReadinessMode;
  /** รหัส SKU ของงาน (สีใหม่/สีที่แก้) ของ Parent นี้ — ตัวใหญ่ ไม่มีช่องว่าง */
  targets: string[];
  /** ได้รหัสมาจากไหน (ทั้งงาน): ติ๊กในงาน / ชื่องาน / ไม่เจอ */
  source: "task" | "title" | "none";
  /** วันเปิดงาน (ISO) — นับการแก้หลังวันนี้ */
  since?: string | null;
  /** โหลดประวัติเวอร์ชันแล้ว (เฉพาะงานที่มีข้อ "อัปเดตแล้ว") */
  history?: { parentImg: boolean; desc: boolean; skuImg: string[] };
};
/** สถานะลงร้าน: code ร้าน → ลงครบทุกรุ่นไหม (ร้านที่ระบบลงสินค้าไม่ได้ = ไม่อยู่ใน map) · null = ยังโหลดไม่เสร็จ */
export type PlatformListed = Record<string, boolean> | null;

export type ReadinessItem = {
  key: ReadinessKey; label: string; label_en: string;
  ok: boolean;
  /** รายละเอียดที่ขาด (ภาษาคน) — ว่างเมื่อผ่าน */
  issues: string[];
  /** Parent ที่ยังไม่ผ่าน (ไว้กดพาไปแก้) */
  parentIds: string[];
  /** ยังรู้ไม่ได้ (เช่น สถานะลงร้านยังโหลดไม่เสร็จ) */
  pending?: boolean;
  /** ผู้ใช้กดข้ามข้อนี้ (นับว่าผ่าน) — ข้อที่ผ่านเองอยู่แล้วไม่ติดป้ายข้าม */
  skipped?: { by: string | null; at: string };
};

const LISTING_KEYS: Partial<Record<ReadinessKey, string[]>> = {
  desc: ["desc_th_empty", "desc_en_empty", "desc_th_dup", "desc_en_dup", "desc_en_short", "desc_cm_mismatch"],
  size: ["size_missing"],
  color: ["color_th_empty", "color_th_english", "color_en_empty", "color_en_thai"],
  price: ["price_missing", "fake_missing", "fake_low"],
  img: ["parent_no_images", "sku_no_images"],
};

export function taskReadiness(parents: ReadinessParent[], keys: ReadinessKey[], opts: { platforms?: string[]; listed?: PlatformListed; platformLabel?: (code: string) => string; skips?: ReadinessSkips } = {}): ReadinessItem[] {
  return applyReadinessSkips(rawReadiness(parents, keys, opts), opts.skips ?? parents.find((p) => p.skips)?.skips);
}
/** ข้อที่ข้าม → ผ่าน (ข้อที่ผ่านเองไม่แตะ) */
export function applyReadinessSkips(items: ReadinessItem[], skips: ReadinessSkips | null | undefined): ReadinessItem[] {
  if (!skips) return items;
  return items.map((it) => {
    const sk = skips[it.key];
    if (!sk || (it.ok && !it.pending)) return it;
    return { ...it, ok: true, pending: false, issues: [], parentIds: [], skipped: sk };
  });
}
function rawReadiness(parents: ReadinessParent[], keys: ReadinessKey[], opts: { platforms?: string[]; listed?: PlatformListed; platformLabel?: (code: string) => string }): ReadinessItem[] {
  const want = new Set(keys);
  const out: ReadinessItem[] = [];
  const mode: ReadinessMode = parents.find((p) => p.scope)?.scope?.mode ?? "new";
  const isTarget = (p: ReadinessParent, code: string | null | undefined) => !!code && (p.scope?.targets ?? []).includes(code.toUpperCase().replace(/\s+/g, ""));
  const anyTarget = parents.some((p) => (p.scope?.targets ?? []).length > 0);
  // เพิ่มสี: ข้อรูป/ราคา/ชื่อสี เช็กเฉพาะ SKU สีใหม่ (Parent ที่ไม่มีสีใหม่ = ไม่มี SKU ให้เช็ก)
  const checks = new Map(parents.map((p) => [p.id, listingChecks(mode === "add_color" ? { ...p, skus: p.skus.filter((s) => isTarget(p, s.code)) } : p)]));
  const SKU_SCOPED: ReadinessKey[] = ["img", "price", "color"];
  const prefix = (p: ReadinessParent, s: string) => (parents.length > 1 ? `${p.code}: ${s}` : s);
  for (const def of READINESS_DEFS) {
    if (!want.has(def.key)) continue;
    const item: ReadinessItem = { key: def.key, label: def.label, label_en: def.label_en, ok: true, issues: [], parentIds: [] };
    const fail = (p: ReadinessParent | null, msg: string) => { item.ok = false; item.issues.push(p ? prefix(p, msg) : msg); if (p && !item.parentIds.includes(p.id)) item.parentIds.push(p.id); };
    if (def.key === "platform") {
      const pf = (opts.platforms ?? []);
      if (pf.length) {
        if (opts.listed == null) item.pending = true;
        else for (const code of pf) if (code in opts.listed && !opts.listed[code]) fail(null, `${opts.platformLabel?.(code) ?? code} ยังไม่ลง`);
      }
      out.push(item); continue;
    }
    if (!parents.length) { fail(null, "ยังไม่ผูก Parent SKU"); out.push(item); continue; }
    if (mode === "add_color" && SKU_SCOPED.includes(def.key) && !anyTarget) {
      fail(null, "ยังไม่ระบุ SKU สีใหม่ — ติ๊ก SKU ในงาน หรือใส่รหัสสีในชื่องาน (เช่น MGN161-10)"); out.push(item); continue;
    }
    if (def.key === "upd_parent_img" || def.key === "upd_desc" || def.key === "upd_sku_img") {
      const h = parents.map((p) => p.scope?.history);
      if (h.some((x) => !x)) { item.pending = true; out.push(item); continue; }   // ยังไม่ได้โหลดประวัติ (ไม่ควรเกิด)
      for (const p of parents) {
        const hist = p.scope!.history!;
        if (def.key === "upd_parent_img" && !hist.parentImg) fail(p, "รูป Parent ยังไม่ถูกแก้หลังเปิดงาน");
        if (def.key === "upd_desc" && !hist.desc) fail(p, "ยังไม่ได้แก้ Description/Introduction หลังเปิดงาน");
      }
      if (def.key === "upd_sku_img") {
        if (!anyTarget) { if (!parents.some((p) => p.scope!.history!.skuImg.length)) fail(parents[0], "ยังไม่มี SKU ไหนถูกแก้รูปหลังเปิดงาน (ไม่ได้ระบุ SKU ที่แก้)"); }
        else for (const p of parents) {
          const done = new Set(p.scope!.history!.skuImg);
          const edited = (c: string | null | undefined) => !!c && done.has(c.toUpperCase().replace(/\s+/g, ""));
          // ไซซ์ที่ใช้รูปตัวหลัก → แก้รูปตัวหลักแล้ว = แก้แล้ว
          const left = p.skus.filter((s) => isTarget(p, s.code) && !edited(s.code) && !edited(s.shared_from)).map((s) => s.code);
          if (left.length) fail(p, `รูปยังไม่ถูกแก้: ${left.slice(0, 6).join(", ")}${left.length > 6 ? ` +${left.length - 6}` : ""}`);
        }
      }
      out.push(item); continue;
    }
    for (const p of parents) {
      const lk = LISTING_KEYS[def.key];
      // เพิ่มสี: ข้อรูปไม่เช็กรูป Parent (Parent มีรูปอยู่แล้ว)
      if (lk) for (const c of checks.get(p.id) ?? []) if (lk.includes(c.key) && !(mode === "add_color" && c.key === "parent_no_images")) fail(p, c.text);
      if (def.key === "size" && !(Number(p.weight_g) > 0)) fail(p, "ยังไม่ใส่น้ำหนัก");
      if (def.key === "warranty" && !String(p.warranty ?? "").trim()) fail(p, "ยังไม่ตั้งข้อมูลรับประกัน");
      if (def.key === "sku" && !p.skus.length) fail(p, "ยังไม่มี SKU");
      if (def.key === "category" && !p.platform_category_id) fail(p, "ยังไม่ตั้งหมวดกลางสำหรับลงขาย");
    }
    out.push(item);
  }
  return out;
}

/** สรุปตัวเลข: ผ่านกี่ข้อจากทั้งหมด (ข้อที่ยังรู้ไม่ได้ไม่นับ) */
export function readinessSummary(items: ReadinessItem[]): { done: number; total: number; missing: number } {
  const known = items.filter((i) => !i.pending);
  const done = known.filter((i) => i.ok).length;
  return { done, total: known.length, missing: known.length - done };
}

/** สถานะปลายทางที่ "เตือนก่อนกด" ถ้ายังขาด (ส่งตรวจ / อนุมัติ / ตั้งเวลา / เผยแพร่ / ปิดงาน) — เตือนอย่างเดียว ไม่บล็อก */
export const READINESS_WARN_TO = new Set(["need_review", "approved", "scheduled", "published", "done"]);
