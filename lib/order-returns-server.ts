/**
 * ↩️ รับของคืน & ออเดอร์ยกเลิก/คืน — ฝั่งเซิร์ฟเวอร์ (ใช้ที่ app/api/order-ops/returns)
 * อ่าน: platform_orders (ไม่แก้) · platform_order_items · platform_email_inbox (คำขอคืนเงินจากเมล · อ่านอย่างเดียว)
 * เขียน: after_sales_cases (kind "return" / "repair") เท่านั้น — ไม่แตะสต็อก ไม่ส่งอะไรขึ้นร้าน (แบบ A · lib/order-returns)
 * ต้องเรียกด้วย supabaseAdmin หลังตรวจสิทธิ์แล้ว
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanOrderNo } from "@/lib/order-ops";
import { emailRefundScope } from "@/lib/platform-email/server";
import { attachItemImages } from "@/lib/order-ops-server";
import { opsStockInEnabled } from "@/lib/order-ops-legacy-server";
import {
  cancelledBeforeShip, cleanAlertDays, daysSince, isOverdue, isRefundRef, needsPhysicalReturn, returnCause, returnSummary,
  type ReportCase, type ReturnBucket, type ReturnLine,
} from "@/lib/order-returns";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

/** ช่องของออเดอร์ที่หน้านี้ใช้ (raw เฉพาะเหตุยกเลิก + เวลาอัปเดตบนร้าน) */
const ORDER_COLS = "id, order_no, external_order_id, customer_name, status, platform_status, tracking_no, carrier, packed_at, source, ordered_at, platform_id, total, "
  + "sp_reason:raw->shopee->>cancel_reason, sp_upd:raw->shopee->>update_time, tt_reason:raw->tiktok->>cancel_reason, tt_upd:raw->tiktok->>update_time";
export const CASE_COLS = "id, kind, platform_order_id, order_no, platform, customer_name, sku, qty, status, return_type, return_reason, note, detail, return_items, evidence, received_at, received_by_name, checked_at, stock_received_at, stock_received_by_name, deleted_at, refund_ref, tracking_no, platform_status, repair_case_id, created_at, updated_at, created_by_name, is_trial";
const RETURN_PS_OR = ["RETURN", "SHIPPED_BACK", "FAILED_DELIVERY", "REFUND", "LOST_BY", "DAMAGED_BY"].map((k) => `platform_status.ilike.*${k}*`).join(",");

export type ReturnRow = {
  key: string;                         // order:<id> หรือ case:<id>
  order_id: string | null;
  case_id: string | null;
  order_no: string;
  platform: string | null;
  customer_name: string | null;
  tracking_no: string | null;
  carrier: string | null;
  bucket: ReturnBucket;
  cause: string;
  shop_reason: string | null;          // เหตุยกเลิกจากร้าน (Shopee/TikTok)
  since: string | null;                // เริ่มนับวันรอ
  days: number | null;
  overdue: boolean;
  refund_ref: string | null;
  summary: string | null;              // ผลรับคืน "ครบ สภาพดี" / "เสียหาย 1"
  damaged: number;
  received_at: string | null;
  received_by_name: string | null;
  /** รับเข้าสต๊อกจริงแล้ว (ปุ่มแยก ข้อ E1) */
  stock_received_at: string | null;
  ok: number;
  repair_case_id: string | null;
  photos: number;
  clips: number;
  note: string | null;
  return_reason: string | null;
};

export async function loadAlertDays(admin: Admin): Promise<number> {
  const { data } = await admin.from("order_ops_options").select("value").eq("kind", "return_setting").eq("label", "alert_days").maybeSingle();
  return cleanAlertDays((data as Row | null)?.value);
}

async function platformNames(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data } = await admin.from("erp_platforms").select("id, code, name_th").in("id", ids);
  return new Map(((data ?? []) as Row[]).map((p) => [String(p.id), String(p.name_th || p.code || "")]));
}

const unixIso = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 1e9 ? new Date(n * 1000).toISOString() : null; };

/** คำขอคืนเงินจากเมล Shopee → ผูกกับออเดอร์ได้ (order_id / เลขออเดอร์ตรง) · เลขคำขอ 15 ตัว */
//   ใช้เฉพาะร้านที่ยังไม่ต่อ API (ตอนนี้ = Shopee IG International · สเปก 6 ธ.ค. 3.2) — เมลของร้านอื่นยังอยู่ในกล่องเมล แค่ไม่นับ/ไม่ขึ้นแท็บ
async function emailRefunds(admin: Admin): Promise<{ id: string; ref: string | null; order_id: string | null; external_order_id: string | null; received_at: string | null; shop: string | null }[]> {
  const [{ data }, scope] = await Promise.all([
    admin.from("platform_email_inbox").select("id, ref_no, order_id, external_order_id, received_at, shop_name").eq("kind", "return_requested").order("received_at", { ascending: false }).limit(2000),
    emailRefundScope(admin),
  ]);
  return ((data ?? []) as Row[]).filter((r) => scope.allow(str(r.shop_name))).map((r) => ({ id: String(r.id), ref: str(r.ref_no), order_id: str(r.order_id), external_order_id: str(r.external_order_id), received_at: str(r.received_at), shop: str(r.shop_name) }));
}

/** รายการออเดอร์ยกเลิก/คืน (ทุกร้าน) + งานคืนที่เปิดเอง · ยกเลิกก่อนส่ง = นับอย่างเดียว */
export async function listReturns(admin: Admin): Promise<{ rows: ReturnRow[]; before_ship: number; alert_days: number; email_unlinked: number; email_shops: string[]; stock_in_enabled: boolean }> {
  const [alertDays, casesRes, cancelledShipped, cancelledPacked, platRet, beforeShip, refunds] = await Promise.all([
    loadAlertDays(admin),
    admin.from("after_sales_cases").select(CASE_COLS).eq("kind", "return").is("deleted_at", null).order("created_at", { ascending: false }).limit(2000),
    admin.from("platform_orders").select(ORDER_COLS).eq("status", "cancelled").not("tracking_no", "is", null).neq("tracking_no", "").order("ordered_at", { ascending: false }).limit(1500),
    admin.from("platform_orders").select(ORDER_COLS).eq("status", "cancelled").not("packed_at", "is", null).limit(500),
    admin.from("platform_orders").select(ORDER_COLS).or(RETURN_PS_OR).order("ordered_at", { ascending: false }).limit(1500),
    admin.from("platform_orders").select("id", { count: "exact", head: true }).eq("status", "cancelled").or("tracking_no.is.null,tracking_no.eq.").is("packed_at", null),
    emailRefunds(admin),
  ]);
  const cases = (casesRes.data ?? []) as Row[];
  const orders = new Map<string, Row>();
  for (const r of [...((cancelledShipped.data ?? []) as unknown as Row[]), ...((cancelledPacked.data ?? []) as unknown as Row[]), ...((platRet.data ?? []) as unknown as Row[])]) {
    if (needsPhysicalReturn({ status: str(r.status), platform_status: str(r.platform_status), tracking_no: str(r.tracking_no), packed_at: str(r.packed_at) })) orders.set(String(r.id), r);
  }
  // คำขอคืนเงินจากเมล: ผูกด้วย order_id หรือเลขออเดอร์
  const refundByOrder = new Map<string, string | null>();
  const extNos = [...new Set(refunds.filter((x) => !x.order_id && x.external_order_id).map((x) => String(x.external_order_id)))];
  const extMap = new Map<string, string>();
  if (extNos.length) {
    const { data } = await admin.from("platform_orders").select("id, order_no, external_order_id").or(`order_no.in.(${extNos.map((n) => `"${n.replace(/"/g, "")}"`).join(",")}),external_order_id.in.(${extNos.map((n) => `"${n.replace(/"/g, "")}"`).join(",")})`).limit(500);
    for (const o of (data ?? []) as Row[]) { if (o.order_no) extMap.set(String(o.order_no), String(o.id)); if (o.external_order_id) extMap.set(String(o.external_order_id), String(o.id)); }
  }
  const caseRefs = new Set(cases.map((c) => str(c.refund_ref)).filter(Boolean) as string[]);
  const unlinked = new Set<string>();   // นับแบบเดียวกับแท็บ "คำขอคืนเงินจากเมล" (listUnlinkedRefunds) — 1 คำขอ = 1 แม้มีหลายเมล
  for (const x of refunds) {
    const oid = x.order_id ?? (x.external_order_id ? extMap.get(x.external_order_id) ?? null : null);
    if (oid) { if (!refundByOrder.get(oid)) refundByOrder.set(oid, x.ref); }
    else if (!x.external_order_id && !(x.ref && caseRefs.has(x.ref))) unlinked.add(x.ref ?? x.id);
  }
  const emailUnlinked = unlinked.size;
  // ออเดอร์ที่ต้องโหลดเพิ่ม: มีงานคืนแล้ว / มีคำขอคืนเงิน แต่ไม่อยู่ในชุดข้างบน
  const extra = [...new Set([...cases.map((c) => str(c.platform_order_id)), ...refundByOrder.keys()].filter((x): x is string => !!x && !orders.has(x)))];
  for (let i = 0; i < extra.length; i += 200) {
    const { data } = await admin.from("platform_orders").select(ORDER_COLS).in("id", extra.slice(i, i + 200));
    for (const r of (data ?? []) as unknown as Row[]) orders.set(String(r.id), r);
  }
  const plat = await platformNames(admin, [...new Set([...orders.values()].map((o) => str(o.platform_id)).filter(Boolean) as string[])]);
  const caseByOrder = new Map(cases.filter((c) => c.platform_order_id).map((c) => [String(c.platform_order_id), c]));
  const now = Date.now();
  const rows: ReturnRow[] = [];
  const fromCase = (c: Row | undefined) => {
    const lines = (Array.isArray(c?.return_items) ? c!.return_items : []) as ReturnLine[];
    const sum = lines.length ? returnSummary(lines) : null;
    const ev = (c?.evidence ?? {}) as { photos?: unknown[]; clips?: unknown[] };
    return {
      case_id: c ? String(c.id) : null, summary: sum?.text ?? null, damaged: sum?.damaged ?? 0,
      stock_received_at: str(c?.stock_received_at), ok: lines.reduce((a, l) => a + (Number(l.ok) || 0), 0),
      received_at: str(c?.received_at), received_by_name: str(c?.received_by_name), repair_case_id: str(c?.repair_case_id),
      photos: Array.isArray(ev.photos) ? ev.photos.length : 0, clips: Array.isArray(ev.clips) ? ev.clips.length : 0,
      note: str(c?.note), return_reason: str(c?.return_reason), refund_ref: str(c?.refund_ref),
    };
  };
  for (const [id, o] of orders) {
    const c = caseByOrder.get(id);
    const bucket = (c ? String(c.status) : "waiting") as ReturnBucket;
    const ref = str(c?.refund_ref) ?? refundByOrder.get(id) ?? null;
    // รอของ = นับจากวันที่ร้านอัปเดตเป็นยกเลิก/คืน (ไม่มี = วันสั่ง) · ได้รับแล้ว = นับจากวันรับคืน
    const shopSince = unixIso(o.sp_upd) ?? unixIso(o.tt_upd) ?? str(o.ordered_at);
    const since = bucket === "waiting" || !c ? shopSince : str(c.received_at) ?? str(c.created_at);
    const days = daysSince(since, now);
    const cf = fromCase(c);
    rows.push({
      key: `order:${id}`, order_id: id, order_no: String(o.order_no ?? o.external_order_id ?? ""), platform: o.platform_id ? plat.get(String(o.platform_id)) ?? null : null,
      customer_name: str(o.customer_name), tracking_no: str(o.tracking_no), carrier: str(o.carrier), bucket,
      // มาจากเมลคำขอคืนเงิน (บางฉบับไม่มีเลขคำขอ) → นับเป็น "คำขอคืนเงิน" ไม่ใช่ "เปิดเอง"
      cause: returnCause({ status: str(o.status), platform_status: str(o.platform_status), tracking_no: str(o.tracking_no) }, ref ?? (refundByOrder.has(id) ? "email" : null), str(o.sp_reason) ?? str(o.tt_reason)),
      shop_reason: str(o.sp_reason) ?? str(o.tt_reason), since, days, overdue: isOverdue(bucket, days, alertDays), ...cf, refund_ref: ref,
    });
  }
  // งานคืนที่ไม่ผูกออเดอร์ (เปิดเองจากเลขคำขอ/คีย์เอง)
  for (const c of cases.filter((x) => !x.platform_order_id || !orders.has(String(x.platform_order_id)))) {
    const bucket = String(c.status) as ReturnBucket;
    const since = str(c.received_at) ?? str(c.created_at);
    const days = daysSince(since, now);
    rows.push({
      key: `case:${c.id}`, order_id: str(c.platform_order_id), order_no: String(c.order_no ?? ""), platform: str(c.platform), customer_name: str(c.customer_name),
      tracking_no: str(c.tracking_no), carrier: null, bucket, cause: str(c.refund_ref) ? "คำขอคืนเงิน/คืนสินค้า" : "เปิดเอง", shop_reason: null, since, days,
      overdue: isOverdue(bucket, days, alertDays), ...fromCase(c),
    });
  }
  rows.sort((a, b) => Number(b.overdue) - Number(a.overdue) || (b.since ?? "").localeCompare(a.since ?? ""));
  return { rows, before_ship: beforeShip.count ?? 0, alert_days: alertDays, email_unlinked: emailUnlinked, email_shops: (await emailRefundScope(admin)).brands, stock_in_enabled: await opsStockInEnabled(admin) };
}

/** คำขอคืนเงินจากเมลที่ยังไม่รู้ออเดอร์ (เมล Shopee บอกแค่เลขคำขอ 15 ตัว) — ให้คนผูกเอง */
export async function listUnlinkedRefunds(admin: Admin): Promise<{ id: string; ref: string | null; received_at: string | null; shop: string | null }[]> {
  const [refunds, { data: cases }] = await Promise.all([
    emailRefunds(admin),
    admin.from("after_sales_cases").select("refund_ref").eq("kind", "return").is("deleted_at", null).not("refund_ref", "is", null),
  ]);
  const used = new Set(((cases ?? []) as Row[]).map((c) => String(c.refund_ref)));
  const seen = new Set<string>();
  return refunds.filter((x) => !x.order_id && !x.external_order_id && !(x.ref && used.has(x.ref))).filter((x) => {
    const k = x.ref ?? x.id;                        // เมลหลายฉบับของคำขอเดียวกัน (ยื่น/ผลพิจารณา) = แถวเดียว
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).map(({ id, ref, received_at, shop }) => ({ id, ref, received_at, shop }));
}

export type ReturnLookup = {
  order: { id: string; order_no: string; platform: string | null; customer_name: string | null; status: string | null; platform_status: string | null; tracking_no: string | null; source: string | null; ordered_at: string | null; shop_reason: string | null; cause: string; needs_return: boolean; before_ship: boolean } | null;
  lines: ReturnLine[];
  case: Row | null;
  refund_ref: string | null;
};

/** ยิงเลขออเดอร์ / เลขพัสดุ / เลขคำขอคืนเงิน → ออเดอร์ + รายการสินค้า (รูป) + งานคืนเดิม */
export async function lookupReturn(admin: Admin, raw: string): Promise<ReturnLookup | null> {
  const code = cleanOrderNo(raw);
  if (!code || code.length < 4) return null;
  // เลขคำขอคืนเงิน 15 ตัว → งานคืนที่ผูกไว้
  if (isRefundRef(code)) {
    const { data: c } = await admin.from("after_sales_cases").select(CASE_COLS).eq("kind", "return").eq("refund_ref", code).is("deleted_at", null).maybeSingle();
    const cr = c as Row | null;
    if (cr?.platform_order_id) return lookupByOrderId(admin, String(cr.platform_order_id));
    if (cr) return { order: null, lines: (cr.return_items as ReturnLine[]) ?? [], case: cr, refund_ref: code };
  }
  const v = [...new Set([code, code.toUpperCase()])].map((x) => `"${x.replace(/"/g, "")}"`).join(",");
  const { data } = await admin.from("platform_orders").select("id, source").or(`order_no.in.(${v}),external_order_id.in.(${v}),tracking_no.in.(${v})`).order("created_at", { ascending: false }).limit(5);
  const rows = (data ?? []) as Row[];
  if (!rows.length) return null;
  const o = rows.find((r) => r.source !== "email") ?? rows[0];
  return lookupByOrderId(admin, String(o.id));
}

export async function lookupByOrderId(admin: Admin, id: string): Promise<ReturnLookup | null> {
  const { data: o } = await admin.from("platform_orders").select(ORDER_COLS).eq("id", id).maybeSingle();
  const r = o as Row | null;
  if (!r) return null;
  const [{ data: items }, { data: c }, plat, refunds] = await Promise.all([
    admin.from("platform_order_items").select("id, sku_code, name, qty, matched_sku_id").eq("order_id", id).limit(100),
    admin.from("after_sales_cases").select(CASE_COLS).eq("kind", "return").eq("platform_order_id", id).is("deleted_at", null).maybeSingle(),
    platformNames(admin, r.platform_id ? [String(r.platform_id)] : []),
    admin.from("platform_email_inbox").select("ref_no").eq("kind", "return_requested").or(`order_id.eq.${id}${r.order_no ? `,external_order_id.eq."${String(r.order_no).replace(/"/g, "")}"` : ""}`).limit(1),
  ]);
  const its = ((items ?? []) as Row[]).map((i) => ({ key: String(i.id), sku: str(i.sku_code), sku_id: str(i.matched_sku_id), name: str(i.name), qty: Math.max(1, Number(i.qty) || 1), image_key: null as string | null }));
  await attachItemImages(admin, its);
  const cr = c as Row | null;
  const saved = (Array.isArray(cr?.return_items) ? cr!.return_items : []) as ReturnLine[];
  const savedBy = new Map(saved.map((l) => [l.key, l]));
  const lines: ReturnLine[] = its.map((i) => {
    const s = savedBy.get(i.key);
    return { key: i.key, sku_id: i.sku_id, sku_code: i.sku, name: i.name, image_key: i.image_key, qty: i.qty, ok: s?.ok ?? 0, missing: s?.missing ?? 0, damaged: s?.damaged ?? 0 };
  });
  const ofo = { status: str(r.status), platform_status: str(r.platform_status), tracking_no: str(r.tracking_no), packed_at: str(r.packed_at) };
  const ref = str(cr?.refund_ref) ?? str(((refunds.data ?? []) as Row[])[0]?.ref_no);
  return {
    order: {
      id, order_no: String(r.order_no ?? r.external_order_id ?? ""), platform: r.platform_id ? plat.get(String(r.platform_id)) ?? null : null,
      customer_name: str(r.customer_name), status: str(r.status), platform_status: str(r.platform_status), tracking_no: str(r.tracking_no), source: str(r.source),
      ordered_at: str(r.ordered_at), shop_reason: str(r.sp_reason) ?? str(r.tt_reason), cause: returnCause(ofo, ref, str(r.sp_reason) ?? str(r.tt_reason)), needs_return: needsPhysicalReturn(ofo), before_ship: cancelledBeforeShip(ofo),
    },
    lines: lines.length ? lines : saved,
    case: cr,
    refund_ref: ref,
  };
}

/** งานคืนสำหรับรายงาน (ข้อเสนอ 7) — ช่วงวันที่รับคืน/สร้าง */
export async function loadReportCases(admin: Admin, fromIso: string, toIso: string): Promise<ReportCase[]> {
  const { data } = await admin.from("after_sales_cases").select("platform, return_reason, received_at, created_at, status, return_items")
    .eq("kind", "return").is("deleted_at", null).gte("created_at", fromIso).lt("created_at", toIso).limit(5000);
  return ((data ?? []) as Row[]).map((r) => ({
    platform: str(r.platform), return_reason: str(r.return_reason), received_at: str(r.received_at), created_at: String(r.created_at), status: String(r.status),
    return_items: (Array.isArray(r.return_items) ? r.return_items : []) as ReturnLine[],
  }));
}
