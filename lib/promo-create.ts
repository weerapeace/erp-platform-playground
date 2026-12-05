/**
 * สร้างโปรจากหน้า /master/promotions (ปุ่ม "+ สร้างโปร" · สเปก 4.1) — กติกา pure (ใช้ได้ทั้งหน้าเว็บและหลังบ้าน · มีเทสต์)
 * เจ้าของเลือก 2026-12-05: แบบ A + ข้อ 1 (ตรวจสิทธิ์ก่อนส่ง) · 2 (ปิดโปร/แก้วันจบจากหน้านี้) · 3 (เกณฑ์กำไรขั้นต่ำตั้งได้)
 *
 * แบบ A = ส่งขึ้นร้านผ่านระบบเฉพาะ Shopee "ลดราคาสินค้า" + "คูปอง" · ชนิด/ร้านอื่น = เก็บร่างครบ + ปุ่ม "เปิดใน Seller Center" (ทำเองในร้าน)
 * ร้านที่สร้างโปรได้ = มาจากการตั้งค่า (ui_config promo_create_settings) ไม่ฝังในโค้ด · ค่าเริ่มต้น Shopee + Lazada ที่เชื่อมไว้
 * Shopee API (v2): discount/add_discount → add_discount_item · voucher/add_voucher · end_/delete_/update_ (ปิดโปร/แก้วันจบ)
 */
import { PROMO_KIND_META, SELLER_CENTER_PROMO_URL, type PromoPlatform } from "@/lib/promo-center";
import type { PromoKind } from "@/lib/shopee-promos";

export type CreateKind = PromoKind;
export const CREATE_KINDS: CreateKind[] = ["discount", "voucher", "flash_sale", "bundle", "add_on", "shipping"];
/** ป้ายชนิดสำหรับหน้าสร้าง (ภาษาง่าย) */
export const CREATE_KIND_LABEL: Record<CreateKind, string> = {
  discount: "ลดราคาสินค้า", voucher: "คูปอง", flash_sale: "Flash Sale", bundle: "ซื้อคู่ถูกกว่า (Bundle)", add_on: "ของแถม (Add-on)", shipping: "ลดค่าส่ง",
};
export const CREATE_KIND_HINT: Record<CreateKind, string> = {
  discount: "ตั้งราคาโปรให้สินค้าที่เลือก", voucher: "โค้ดลดทั้งตะกร้า/เฉพาะสินค้า", flash_sale: "ลดแรงช่วงสั้น ๆ ตามรอบของร้าน",
  bundle: "ซื้อหลายชิ้นลดเพิ่ม", add_on: "ซื้อครบแล้วได้ของแถม/ซื้อเพิ่มราคาพิเศษ", shipping: "ช่วยค่าส่งเมื่อซื้อครบ",
};
export { PROMO_KIND_META };

/** ร้านที่ระบบรู้จักในหน้าสร้าง (เปิดได้จริงตอนนี้ = shopee/lazada · ที่เหลือ = เร็ว ๆ นี้) */
export const CREATE_PLATFORMS_LIVE: PromoPlatform[] = ["shopee", "lazada"];
export const CREATE_PLATFORMS_SOON = ["tiktok", "line_shopping", "website"] as const;

export type SendMode = "api" | "seller_center";
/** แบบ A: ส่งผ่านระบบได้เฉพาะ Shopee ลดราคาสินค้า/คูปอง */
export function sendModeOf(kind: CreateKind, platform: string): SendMode {
  return platform === "shopee" && (kind === "discount" || kind === "voucher") ? "api" : "seller_center";
}
export const sellerCenterUrl = (platform: string): string | null => SELLER_CENTER_PROMO_URL[platform as PromoPlatform] ?? null;

// ───────── ตั้งค่า ─────────
export const PROMO_CREATE_SETTINGS_KEY = "promo_create_settings";
export const DEFAULT_MIN_MARGIN = 10;
export type CreateShopSetting = { platform: string; brand_id: string; enabled: boolean };
export type CreateSettings = { shops: CreateShopSetting[]; min_margin_pct: number };
export function parseCreateSettings(raw: unknown): CreateSettings {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const shops = (Array.isArray(r.shops) ? r.shops : []).map((s) => s && typeof s === "object" ? s as Record<string, unknown> : null)
    .filter((s): s is Record<string, unknown> => !!s && typeof s.platform === "string" && typeof s.brand_id === "string")
    .map((s) => ({ platform: String(s.platform), brand_id: String(s.brand_id), enabled: s.enabled !== false }));
  const m = Number(r.min_margin_pct);
  return { shops, min_margin_pct: Number.isFinite(m) && m >= 0 && m < 100 ? Math.round(m * 10) / 10 : DEFAULT_MIN_MARGIN };
}
/** ร้านนี้เปิดให้สร้างโปรไหม — ไม่เคยตั้ง = เปิดเฉพาะ Shopee/Lazada */
export function shopEnabled(settings: CreateSettings, platform: string, brandId: string): boolean {
  const s = settings.shops.find((x) => x.platform === platform && x.brand_id === brandId);
  return s ? s.enabled : (CREATE_PLATFORMS_LIVE as string[]).includes(platform);
}

// ───────── ร่าง ─────────
export type DiscountMode = "pct" | "baht";
export type DraftConfig = {
  mode: DiscountMode; value: number | null;
  min_spend: number | null; max_cap: number | null; quota: number | null;
  purchase_limit: number | null; voucher_code: string | null; gift_note: string | null; note: string | null;
};
export const emptyConfig = (): DraftConfig => ({ mode: "pct", value: null, min_spend: null, max_cap: null, quota: null, purchase_limit: null, voucher_code: null, gift_note: null, note: null });
export type TargetStatus = "pending" | "sent" | "failed" | "closed";
export type DraftTarget = {
  platform: string; brand_id: string; brand_name?: string | null; mode: SendMode; status: TargetStatus;
  promo_id?: string | null; error?: string | null; sent_at?: string | null; closed_at?: string | null; item_errors?: string[];
};
export type DraftStatus = "draft" | "sent" | "partial" | "failed" | "closed";
export const DRAFT_STATUS_META: Record<DraftStatus, { label: string; tone: "muted" | "ok" | "warn" | "bad" | "off" }> = {
  draft: { label: "ร่าง", tone: "muted" }, sent: { label: "ส่งแล้ว", tone: "ok" }, partial: { label: "ส่งได้บางร้าน", tone: "warn" },
  failed: { label: "ล้มเหลว", tone: "bad" }, closed: { label: "ปิดแล้ว", tone: "off" },
};
export type PromoDraft = {
  id: string; kind: CreateKind; name: string; status: DraftStatus; start_at: string | null; end_at: string | null;
  config: DraftConfig; sku_ids: string[]; targets: DraftTarget[]; acks: string[];
  created_by_name: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};

const numOrNull = (v: unknown): number | null => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const strOrNull = (v: unknown, max = 200): string | null => { const s = v == null ? "" : String(v).trim(); return s ? s.slice(0, max) : null; };
export function cleanConfig(raw: unknown): DraftConfig {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const code = strOrNull(r.voucher_code, 20);
  return {
    mode: r.mode === "baht" ? "baht" : "pct", value: numOrNull(r.value), min_spend: numOrNull(r.min_spend), max_cap: numOrNull(r.max_cap),
    quota: numOrNull(r.quota), purchase_limit: numOrNull(r.purchase_limit), voucher_code: code ? code.toUpperCase() : null,
    gift_note: strOrNull(r.gift_note, 300), note: strOrNull(r.note, 500),
  };
}

/** สถานะรวมจากผลต่อร้าน (ร้านที่ต้องทำเองใน Seller Center ไม่นับ) */
export function draftStatusOf(targets: readonly DraftTarget[]): DraftStatus {
  const api = targets.filter((t) => t.mode === "api");
  if (!api.length || api.every((t) => t.status === "pending")) return "draft";
  if (api.every((t) => t.status === "closed")) return "closed";
  const sent = api.filter((t) => t.status === "sent" || t.status === "closed").length;
  if (sent === api.length) return "sent";
  return sent ? "partial" : api.some((t) => t.status === "failed") ? "failed" : "draft";
}

// ───────── ราคาโปร + ตรวจกำไร ─────────
const r2 = (n: number) => Math.round(n * 100) / 100;
/**
 * ราคาที่ลูกค้าจ่ายต่อชิ้นเมื่อใช้โปรนี้ (ตัวประมาณสำหรับตรวจกำไร)
 *   ลดราคาสินค้า/Flash Sale: % → ราคาตั้ง × (1−%) ปัดเป็นบาท · ฿ → ราคาตั้ง − ฿
 *   คูปอง: % → ลด % (ไม่เกิน "ลดสูงสุด") · ฿ → กระจายส่วนลดตามสัดส่วนตะกร้าขั้นต่ำ (ซื้อชิ้นเดียวถึงขั้นต่ำ = ลดเต็ม)
 *   ชนิดอื่น (Bundle/ของแถม/ค่าส่ง) = ราคาเดิม (ส่วนลดขึ้นกับตะกร้า — ตรวจด้วยตาในหน้าพรีวิว)
 */
export function promoPayPrice(kind: CreateKind, list: number | null, cfg: Pick<DraftConfig, "mode" | "value" | "min_spend" | "max_cap">): number | null {
  if (list == null || !(list > 0)) return null;
  const v = cfg.value ?? 0;
  if (!(v > 0)) return list;
  if (kind === "discount" || kind === "flash_sale") {
    const p = cfg.mode === "pct" ? Math.round(list * (1 - v / 100)) : list - v;
    return p > 0 ? r2(p) : 0;
  }
  if (kind === "voucher") {
    let off = cfg.mode === "pct" ? list * v / 100 : v * list / Math.max(list, cfg.min_spend ?? 0);
    if (cfg.mode === "pct" && cfg.max_cap != null && cfg.max_cap > 0) off = Math.min(off, cfg.max_cap);
    return r2(Math.max(0, list - off));
  }
  return list;
}

export type ProfitFlag = "ok" | "low" | "loss" | "no_cost" | "no_price";
export const PROFIT_FLAG_META: Record<ProfitFlag, { label: string; tone: "ok" | "warn" | "bad" | "muted" }> = {
  ok: { label: "กำไรปกติ", tone: "ok" }, low: { label: "กำไรต่ำกว่าเกณฑ์", tone: "warn" }, loss: { label: "ขายขาดทุน", tone: "bad" },
  no_cost: { label: "ไม่รู้ทุน", tone: "muted" }, no_price: { label: "ไม่รู้ราคา", tone: "muted" },
};
/** กำไรต่อชิ้น = ราคาที่จ่าย − ค่าธรรมเนียมร้าน (pct% + บาท/ชิ้น) − ทุน · ต่ำกว่าทุน = loss · % กำไร < เกณฑ์ = low */
export function profitCheck(pay: number | null, unitCost: number | null, fee: { pct: number; fixed: number } | null, minMarginPct: number):
  { fee: number | null; profit: number | null; margin: number | null; flag: ProfitFlag } {
  if (pay == null) return { fee: null, profit: null, margin: null, flag: "no_price" };
  const f = fee ? r2(pay * fee.pct / 100 + fee.fixed) : 0;
  if (unitCost == null || !(unitCost > 0)) return { fee: f, profit: null, margin: null, flag: "no_cost" };
  const profit = r2(pay - f - unitCost);
  const margin = pay > 0 ? Math.round((profit / pay) * 1000) / 10 : null;
  return { fee: f, profit, margin, flag: profit < 0 ? "loss" : margin != null && margin < minMarginPct ? "low" : "ok" };
}
/** รายการที่ต้องกดรับทราบก่อนส่ง (ขาดทุน/กำไรต่ำกว่าเกณฑ์) */
export const needsAck = (flag: ProfitFlag) => flag === "loss" || flag === "low";

// ───────── ตรวจก่อนบันทึก/ส่ง ─────────
export const HOUR_MS = 3600_000;
/** Shopee: โปรลดราคาต้องเริ่มหลังตอนนี้อย่างน้อย 1 ชม. · คูปองต้องเริ่มในอนาคต · ยาวไม่เกิน 180 วัน */
export const SHOPEE_DISCOUNT_LEAD_MS = 65 * 60_000;
export const SHOPEE_VOUCHER_LEAD_MS = 5 * 60_000;
export const MAX_PROMO_DAYS = 180;
export type DraftInput = { kind: CreateKind; name: string; start_at: string | null; end_at: string | null; config: DraftConfig; sku_ids: string[]; targets: { platform: string; brand_id: string }[] };

/** ปัญหาที่ทำให้ "บันทึกร่าง" ไม่ได้ (ร่างยังไม่ครบได้ — เช็กแค่ที่ผิดชัด ๆ) */
export function draftProblems(d: DraftInput): string[] {
  const out: string[] = [];
  if (!d.name.trim()) out.push("ตั้งชื่อโปรก่อน");
  if (d.name.length > 100) out.push("ชื่อโปรยาวเกิน 100 ตัวอักษร");
  const s = Date.parse(d.start_at ?? ""), e = Date.parse(d.end_at ?? "");
  if (Number.isFinite(s) && Number.isFinite(e) && e <= s) out.push("วันจบต้องหลังวันเริ่ม");
  const v = d.config.value;
  if (v != null && v < 0) out.push("ส่วนลดติดลบไม่ได้");
  if (d.config.mode === "pct" && v != null && v >= 100) out.push("ลดได้ไม่เกิน 99%");
  return out;
}

/** ปัญหาที่ทำให้ "ส่งขึ้นร้าน" ไม่ได้ (ต้องครบ) */
export function sendProblems(d: DraftInput, now = Date.now()): string[] {
  const out = draftProblems(d);
  const s = Date.parse(d.start_at ?? ""), e = Date.parse(d.end_at ?? "");
  if (!Number.isFinite(s) || !Number.isFinite(e)) out.push("ตั้งวันเริ่ม-วันจบก่อน");
  else {
    if (e - s > MAX_PROMO_DAYS * 24 * HOUR_MS) out.push(`โปรยาวได้ไม่เกิน ${MAX_PROMO_DAYS} วัน`);
    const apiShopee = d.targets.some((t) => sendModeOf(d.kind, t.platform) === "api");
    if (apiShopee && d.kind === "discount" && s < now + SHOPEE_DISCOUNT_LEAD_MS) out.push("Shopee: โปรลดราคาต้องเริ่มหลังตอนนี้อย่างน้อย 1 ชั่วโมง");
    if (apiShopee && d.kind === "voucher" && s < now + SHOPEE_VOUCHER_LEAD_MS) out.push("Shopee: คูปองต้องเริ่มหลังตอนนี้อย่างน้อย 5 นาที");
  }
  if (!d.targets.length) out.push("เลือกร้านอย่างน้อย 1 ร้าน");
  const v = d.config.value;
  if (!(v != null && v > 0)) out.push("ตั้งส่วนลดก่อน");
  if (d.kind === "discount" && !d.sku_ids.length) out.push("เลือกสินค้าอย่างน้อย 1 ตัว");
  if (d.kind === "discount" && d.config.mode === "pct" && v != null && v > 90) out.push("Shopee ลดราคาสินค้าได้ไม่เกิน 90%");
  if (d.kind === "voucher") {
    if (!d.config.voucher_code || !/^[A-Z0-9]{1,5}$/.test(d.config.voucher_code)) out.push("โค้ดคูปอง: ตัวอังกฤษ/ตัวเลข 1-5 ตัว (ร้านเติมชื่อร้านข้างหน้าให้เอง)");
    if (!(d.config.quota != null && d.config.quota > 0)) out.push("ตั้งจำนวนสิทธิ์คูปองก่อน");
    if (d.config.mode === "pct" && !(d.config.max_cap != null && d.config.max_cap > 0)) out.push("คูปองลด %: ตั้ง \"ลดสูงสุด\" ก่อน");
  }
  return [...new Set(out)];
}

// ───────── Shopee: ประกอบคำขอ ─────────
const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);
export type ShopeeLine = { item_id: string; model_id: string | null; promo_price: number; purchase_limit?: number | null };
/** discount/add_discount */
export function shopeeAddDiscountBody(name: string, startIso: string, endIso: string) {
  return { discount_name: name.slice(0, 150), start_time: sec(startIso), end_time: sec(endIso) };
}
/** discount/add_discount_item — รวมตัวเลือกของสินค้าเดียวกันไว้ใน item เดียว · ไม่มีตัวเลือก = item_promotion_price */
export function shopeeDiscountItemList(lines: readonly ShopeeLine[]) {
  const byItem = new Map<string, ShopeeLine[]>();
  for (const l of lines) (byItem.get(l.item_id) ?? byItem.set(l.item_id, []).get(l.item_id)!).push(l);
  return [...byItem].map(([itemId, ls]) => {
    const limit = ls.find((l) => l.purchase_limit != null && l.purchase_limit > 0)?.purchase_limit ?? 0;
    const models = ls.filter((l) => l.model_id);
    return models.length
      ? { item_id: Number(itemId), purchase_limit: limit, model_list: models.map((m) => ({ model_id: Number(m.model_id), model_promotion_price: m.promo_price })) }
      : { item_id: Number(itemId), purchase_limit: limit, item_promotion_price: ls[0].promo_price };
  });
}
/** voucher/add_voucher — มีสินค้า = คูปองเฉพาะสินค้า (voucher_type 2) · ไม่มี = ทั้งร้าน (1) · แสดงทุกหน้า (display_channel_list 1) */
export function shopeeAddVoucherBody(name: string, startIso: string, endIso: string, cfg: DraftConfig, itemIds: readonly string[]) {
  const pct = cfg.mode === "pct";
  return {
    voucher_name: name.slice(0, 100), voucher_code: cfg.voucher_code ?? "", start_time: sec(startIso), end_time: sec(endIso),
    voucher_type: itemIds.length ? 2 : 1, reward_type: pct ? 2 : 1, usage_quantity: Math.round(cfg.quota ?? 0),
    min_basket_price: cfg.min_spend ?? 0,
    ...(pct ? { percentage: Math.round(cfg.value ?? 0), max_price: cfg.max_cap ?? 0 } : { discount_amount: cfg.value ?? 0 }),
    display_channel_list: [1],
    ...(itemIds.length ? { item_id_list: [...new Set(itemIds)].map(Number) } : {}),
  };
}

/** ตรวจสิทธิ์ (ข้อ 1): เรียกปิดโปรเลขที่ไม่มีอยู่จริง — ร้านตอบ "ไม่มีสิทธิ์" = แอปเขียนโปรไม่ได้ · ตอบอย่างอื่น (เช่น หาโปรไม่เจอ) = มีสิทธิ์ */
export type ProbeVerdict = { ok: boolean | null; text: string };
export function probeVerdict(errCode: string | null, message: string | null): ProbeVerdict {
  const both = `${errCode ?? ""} ${message ?? ""}`;
  if (!errCode && !message) return { ok: true, text: "เขียนโปรได้" };
  if (/error_permission|no permission|not authori[sz]ed|access denied|permission denied/i.test(both)) return { ok: false, text: "แอปยังไม่มีสิทธิ์เขียนโปร — ต้องเปิดสิทธิ์ Marketing ในแอป Shopee แล้วเชื่อมต่อร้านใหม่" };
  if (/invalid.?access.?token|token.*expire|error_auth|invalid sign|error_sign/i.test(both)) return { ok: null, text: "กุญแจร้านใช้ไม่ได้ — เชื่อมต่อร้านใหม่ก่อน แล้วตรวจอีกครั้ง" };
  if (/error_server|error_inner|error_network|rate|limit/i.test(both)) return { ok: null, text: "ร้านขัดข้องชั่วคราว — ลองตรวจใหม่อีกครั้ง" };
  return { ok: true, text: "เขียนโปรได้ (ทดสอบแบบไม่เปลี่ยนอะไรในร้าน)" };
}

/** ปิดโปร: ยังไม่เริ่ม = ลบทิ้ง · กำลังใช้ = จบทันที · จบแล้ว = ไม่ต้องทำ */
export function closeActionOf(startIso: string | null, endIso: string | null, now = Date.now()): "delete" | "end" | "none" {
  const s = Date.parse(startIso ?? ""), e = Date.parse(endIso ?? "");
  if (Number.isFinite(e) && e <= now) return "none";
  if (Number.isFinite(s) && s > now) return "delete";
  return "end";
}
/** ปุ่ม "ย้อน" เด่นภายใน 1 ชม. หลังส่ง (หลังจากนั้นยังปิดโปรได้ แต่เรียกว่า "ปิดโปร") */
export const UNDO_WINDOW_MS = HOUR_MS;
export const withinUndo = (sentAt: string | null | undefined, now = Date.now()) => { const t = Date.parse(sentAt ?? ""); return Number.isFinite(t) && now - t < UNDO_WINDOW_MS; };
