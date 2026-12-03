/**
 * พอร์ทัลลูกค้า — ส่วน "สถานะงาน" (หลังบ้าน) · หน้า app/a/portal/status.tsx · คู่มือ docs/customer-portal-status.md
 *
 * list → { ready, today, lines[] } รายการในใบสั่งขายของร้าน (ctx.partnerId เท่านั้น)
 *   ใบสั่งขาย: ไม่ยกเลิก · ไม่ถูกรวมเข้าใบอื่น · ส่งแล้วย้อนหลัง 90 วัน (ชุดเดียวกับหน้าเล็กเดิม customerOrders)
 *   ขั้นงาน   = soLineProgress + loadMoDispatch + soLineStageMulti (ของกลาง — ห้ามคิดขั้นเอง)
 *   รอวัตถุดิบ = lib/customer-portal/status-materials (กติกาเดียวกับหน้าขอซื้อ)
 *   จัดกลุ่ม/เลยนัด = lib/customer-portal/status-rules
 * ส่งออกเฉพาะช่องที่ลูกค้าเห็นได้ — ไม่มีราคา · ชื่อช่าง · เลขใบสั่งผลิต · ร้านที่ซื้อของ
 * (คัดลอกโครงจาก customerOrders ใน lib/line-customer-view-server.ts — ตัวนั้นยังใช้กับหน้าเล็ก /a?me=orders ไม่แตะ)
 */
import { PortalUserError } from "@/lib/customer-portal";
import { CUSTOMER_STAGE_TEXT, lineDueOf, thaiToday } from "@/lib/line-customer-view";
import { loadMoDispatch } from "@/lib/mo-dispatch";
import { soLineProgress } from "@/lib/mo-so-rule";
import { soLineStageMulti, soShipState } from "@/lib/so-order-stage";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { loadMoMaterialWait } from "./status-materials";
import { bucketOf, isLate, stageTextOf, type PortalStatusData, type PortalStatusLine } from "./status-rules";
import type { PortalAdmin, PortalHandler } from "./types";

type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const n = (v: unknown) => Number(v) || 0;
const chunks = <T,>(a: T[], size = 200) => Array.from({ length: Math.ceil(a.length / size) }, (_, i) => a.slice(i * size, i * size + size));
const FAIL = "โหลดสถานะงานไม่สำเร็จ กรุณาลองใหม่";

export async function loadPortalStatus(admin: PortalAdmin, partnerId: string): Promise<PortalStatusData> {
  const today = thaiToday();
  const since = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const { data: os, error } = await admin.from("so_orders")
    .select("id,order_no,customer_po_no,order_date,due_date,status")
    .eq("customer_id", partnerId).neq("status", "cancelled").is("merged_into_id", null)
    .or(`status.neq.shipped,shipped_at.gte.${since}`)
    .order("order_date", { ascending: false }).limit(80);
  if (error) throw new Error(FAIL);
  const orders = (os ?? []) as Row[];
  if (!orders.length) return { ready: true, today, lines: [] };
  const ids = orders.map((o) => t(o.id));

  const lines: Row[] = []; const mos: Row[] = [];
  for (const c of chunks(ids)) {
    const [l, m] = await Promise.all([
      admin.from("so_order_lines").select("id,order_id,line_no,sku,product_name,qty,unit,due_date,mo_id").in("order_id", c).order("line_no"),
      admin.from("manufacturing_orders").select("id,mo_no,product_sku,qty,status,skipped_stages,due_date,so_order_id").in("so_order_id", c).eq("is_active", true),
    ]);
    if (l.error || m.error) throw new Error(FAIL);
    lines.push(...((l.data ?? []) as Row[])); mos.push(...((m.data ?? []) as Row[]));
  }

  const shippedByMo = new Map<string, number>();
  const imgOf = new Map<string, string>();
  const codes = [...new Set(lines.map((l) => t(l.sku)).filter(Boolean))];
  const [disp] = await Promise.all([
    loadMoDispatch(admin, mos),
    (async () => {
      for (const c of chunks(mos.map((m) => t(m.id)))) {
        const { data, error: e } = await admin.from("mo_sales_links").select("mo_id,qty").in("mo_id", c).not("is_active", "is", false);
        if (e) throw new Error(FAIL);
        for (const r of (data ?? []) as Row[]) shippedByMo.set(t(r.mo_id), (shippedByMo.get(t(r.mo_id)) ?? 0) + n(r.qty));
      }
    })(),
    (async () => {
      for (const c of chunks(codes)) {
        const { data } = await admin.from("skus_v2").select(`code, is_active, ${SKU_COVER_SELECT}`).in("code", c);
        for (const s of ((data ?? []) as Row[]).sort((a, b) => Number(!!a.is_active) - Number(!!b.is_active))) {
          const url = coverUrl(resolveSkuCover(s).key);
          if (url) imgOf.set(t(s.code), `${url}&w=160`);
        }
      }
    })(),
  ]);
  const wait = await loadMoMaterialWait(admin, mos, new Set(disp.keys()));
  const moDue = new Map(mos.map((m) => [t(m.mo_no), t(m.due_date) || null]));

  const out: PortalStatusLine[] = [];
  for (const o of orders) {
    const oid = t(o.id);
    const ls = lines.filter((l) => t(l.order_id) === oid);
    const prog = soLineProgress(
      ls.map((l) => ({ id: t(l.id), sku: t(l.sku) || null, qty: n(l.qty), mo_id: t(l.mo_id) || null })),
      mos.filter((m) => t(m.so_order_id) === oid).map((m) => ({ id: t(m.id), mo_no: t(m.mo_no), product_sku: t(m.product_sku) || null, qty: n(m.qty), status: t(m.status) || null, shipped: shippedByMo.get(t(m.id)) ?? 0 })),
    );
    const orderShipped = t(o.status) === "shipped";
    for (const l of ls) {
      const p = prog.byLine[t(l.id)];
      const qty = n(l.qty);
      const sent = p?.shipped ?? 0;
      const lineMos = p?.mos ?? [];
      const stage = soLineStageMulti({
        orderShipped, ordered: qty, shipped: sent,
        mos: lineMos.map((m) => ({ status: m.status, dispatched: !!disp.get(m.mo_no)?.dispatched, submitted: !!disp.get(m.mo_no)?.submitted })),
      });
      const waits = lineMos.filter((m) => m.status !== "cancelled").map((m) => wait.get(m.mo_no)).filter((w) => w?.waiting);
      const bucket = bucketOf(stage, waits.length > 0);
      const etas = waits.map((w) => w!.eta);
      const due = lineDueOf(t(l.due_date) || null, t(o.due_date) || null, lineMos.map((m) => moDue.get(m.mo_no) ?? null));
      out.push({
        id: t(l.id), order_id: oid, order_no: t(o.order_no), customer_po_no: t(o.customer_po_no) || null, order_date: t(o.order_date) || null,
        product: t(l.product_name) || t(l.sku), sku: t(l.sku) || null, qty, unit: t(l.unit) || "ชิ้น",
        image_url: imgOf.get(t(l.sku)) ?? null,
        stage, stage_text: stageTextOf(CUSTOMER_STAGE_TEXT[stage], bucket), bucket,
        shipped_qty: Math.min(sent, qty), ship: orderShipped ? "full" : soShipState(qty, sent),
        ...due, late: isLate(due.due_date, bucket, today),
        material_eta: bucket === "waiting_mat" && etas.length && etas.every(Boolean) ? (etas as string[]).sort().pop()! : null,
      });
    }
  }
  return { ready: true, today, lines: out };
}

export const statusHandler: PortalHandler = async (admin, ctx, op) => {
  if (op === "list") return loadPortalStatus(admin, ctx.partnerId);
  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
