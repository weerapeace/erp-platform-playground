/**
 * 🔔 เตือนงานส่งด่วนในแอปแพ็คกิ้ง — /api/packing/urgent   (กติกา lib/packing-urgent · ป๊อป components/packing-station/urgent-alarm)
 *
 * GET                       (packing.pack)   → { config, orders: [งานด่วนที่ "บัญชีนี้" ยังไม่รับทราบ], acked: [มีคนรับทราบใน 12 ชม. ≤10 + ชื่อทุกคน], can_manage }
 * POST { action: "ack" | "unack", ids: string[] }   (packing.pack)
 *        ack = บัญชีนี้รับทราบ (ตาราง platform_order_urgent_acks) → ป๊อปหายเฉพาะบัญชีนี้ · บัญชีอื่นที่ยังไม่กดยังเด้ง (เจ้าของสั่ง 2026-12-08)
 *        unack = ยกเลิกรับทราบของตัวเอง (กดพลาด) → ป๊อปกลับมา · audit platform_order.urgent_ack / urgent_unack
 * PUT { enabled?, repeatSec?, appKeys? }            (packing.manage) → ค่าตั้งใช้ร่วมทุกเครื่อง (ui_config) · audit packing.urgent_config
 */
import { NextRequest, NextResponse } from "next/server";
import { NOT_PLATFORM_WH_OR } from "@/lib/platform-warehouse";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { reqT } from "@/lib/lang-server";
import { orderItemsWithMedia } from "@/lib/platform-order-items-server";
import {
  cleanUrgentConfig, isAlarmCarrier, URGENT_ALERT_CONFIG_KEY, URGENT_LOOKBACK_HOURS, URGENT_OPEN_STATUSES, URGENT_SKIP_PLATFORM_STATUS,
} from "@/lib/packing-urgent";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStore = { "Cache-Control": "no-store" };
type Admin = ReturnType<typeof supabaseAdmin>;
type OrderRow = {
  id: string; order_no: string | null; external_order_id: string | null; carrier: string | null; ship_by_at: string | null; ordered_at: string | null;
  platform_id: string | null; brand_id: string | null;
};
type AckRow = { order_id: string; user_id: string; acked_at: string };

async function whoAmI(request: Request, admin: Admin): Promise<{ id: string | null; name: string | null }> {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return { id: null, name: null };
    const { data } = await admin.from("user_profiles").select("display_name, username, email").eq("id", user.id).maybeSingle();
    const p = data as { display_name?: string; username?: string; email?: string } | null;
    return { id: user.id, name: p?.display_name || p?.username || p?.email || user.email || null };
  } catch { return { id: null, name: null }; }
}

async function loadConfig(admin: Admin) {
  const { data } = await admin.from("ui_config").select("value").eq("key", URGENT_ALERT_CONFIG_KEY).maybeSingle();
  return cleanUrgentConfig((data as { value?: unknown } | null)?.value);
}

const URGENT_OR = "carrier.ilike.*instant*";   // เฉพาะ Instant (isAlarmCarrier)
const SELECT = "id, order_no, external_order_id, carrier, ship_by_at, ordered_at, platform_id, brand_id";

/** ใส่ชื่อแพลตฟอร์ม/แบรนด์/สินค้า/คนรับทราบ ให้ป๊อปอ่านง่าย
 *  withImages = ใส่รูปสินค้าต่อรายการ (ป๊อปเตือน · เจ้าของสั่ง 2026-12-15) ผ่านของกลาง orderItemsWithMedia
 *  (ตัวเดียวกับหน้าออเดอร์จากแพลตฟอร์ม — เดารูปให้รายการที่ยังไม่จับคู่ SKU ด้วย) · ถามเฉพาะตอนมีใบด่วนค้าง · ดึงรูปพลาด = โชว์แบบไม่มีรูป */
async function decorate(admin: Admin, rows: OrderRow[], acks: AckRow[], meId: string | null, withImages = false) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const pfIds = [...new Set(rows.map((r) => r.platform_id).filter(Boolean))] as string[];
  const brIds = [...new Set(rows.map((r) => r.brand_id).filter(Boolean))] as string[];
  const ackIds = [...new Set(acks.map((a) => a.user_id))];
  const [items, pfs, brs, users, media, prints] = await Promise.all([
    admin.from("platform_order_items").select("order_id, sku_code, name, qty").in("order_id", ids),
    pfIds.length ? admin.from("erp_platforms").select("id, code, name_th").in("id", pfIds) : Promise.resolve({ data: [] }),
    brIds.length ? admin.from("brands").select("id, name").in("id", brIds) : Promise.resolve({ data: [] }),
    ackIds.length ? admin.from("user_profiles").select("id, display_name, username").in("id", ackIds) : Promise.resolve({ data: [] }),
    withImages ? orderItemsWithMedia(admin, ids).catch(() => null) : Promise.resolve(null),
    // ป้าย "พิมพ์แล้ว" ในป๊อป (เจ้าของเลือก 2026-12-17) — ประวัติพิมพ์กลาง print_logs (ใบปะหน้า/ใบแพ็ก/ใบหยิบ ของศูนย์ออเดอร์)
    withImages ? admin.from("print_logs").select("doc_type, doc_id, printed_at").in("doc_type", ["po_label", "po_pack", "po_pick"]).in("doc_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const printedOf = new Map<string, Partial<Record<"label" | "pack" | "pick", string>>>();
  for (const l of ((prints as { data: unknown }).data ?? []) as { doc_type: string; doc_id: string; printed_at: string }[]) {
    const k = l.doc_type.replace("po_", "") as "label" | "pack" | "pick";
    const cur = printedOf.get(l.doc_id) ?? {};
    if (!cur[k] || cur[k]! < l.printed_at) cur[k] = l.printed_at;
    printedOf.set(l.doc_id, cur);
  }
  const pf = new Map(((pfs.data ?? []) as { id: string; code: string; name_th: string | null }[]).map((p) => [p.id, p]));
  const br = new Map(((brs.data ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const us = new Map(((users.data ?? []) as { id: string; display_name: string | null; username: string | null }[]).map((u) => [u.id, u.display_name || u.username || "ไม่ทราบชื่อ"]));
  const byOrder = new Map<string, { sku_code: string | null; name: string | null; qty: number; image_key?: string | null }[]>();
  for (const it of (items.data ?? []) as { order_id: string; sku_code: string | null; name: string | null; qty: number | string | null }[]) {
    const list = byOrder.get(it.order_id) ?? [];
    list.push({ sku_code: it.sku_code, name: it.name, qty: Number(it.qty) || 0 });
    byOrder.set(it.order_id, list);
  }
  if (media) for (const [oid, list] of media) byOrder.set(oid, list.map((m) => ({ sku_code: m.sku_code, name: m.name, qty: m.qty, image_key: m.image_key })));
  const acksOf = new Map<string, AckRow[]>();
  for (const a of [...acks].sort((x, y) => (x.acked_at < y.acked_at ? 1 : -1))) acksOf.set(a.order_id, [...(acksOf.get(a.order_id) ?? []), a]);
  return rows.map((r) => {
    const ra = acksOf.get(r.id) ?? [];
    const names = ra.map((a) => us.get(a.user_id) ?? "ไม่ทราบชื่อ");
    const its = byOrder.get(r.id) ?? [];
    const p = r.platform_id ? pf.get(r.platform_id) : undefined;
    return {
      id: r.id, order_no: r.order_no || r.external_order_id, carrier: r.carrier, ship_by_at: r.ship_by_at, ordered_at: r.ordered_at,
      platform: p?.name_th || p?.code || null, platform_code: p?.code ?? null, brand: r.brand_id ? br.get(r.brand_id) ?? null : null,
      items: its.slice(0, 3), item_count: its.length, qty_total: its.reduce((s, x) => s + x.qty, 0),
      ack_at: ra[0]?.acked_at ?? null, ack_by_name: names.length ? names.join(", ") : null, ack_names: names, ack_count: ra.length,
      me_acked: !!meId && ra.some((a) => a.user_id === meId),
      printed: printedOf.get(r.id) ?? {},
    };
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.pack"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const config = await loadConfig(admin);
  const since = new Date(Date.now() - URGENT_LOOKBACK_HOURS * 3600_000).toISOString();
  const base = () => admin.from("platform_orders").select(SELECT)
    .in("status", URGENT_OPEN_STATUSES).is("packed_at", null).gte("ordered_at", since)
    .or("source.is.null,source.neq.email")
    .or(`platform_status.is.null,platform_status.not.in.(${URGENT_SKIP_PLATFORM_STATUS.join(",")})`)
    .or(URGENT_OR)
    .or(NOT_PLATFORM_WH_OR);   // ส่งจากคลัง Shopee = ไม่ต้องแพ็ค ไม่ต้องปลุก (2026-12-17)
  const [open, me] = await Promise.all([base().order("ordered_at", { ascending: true }).limit(200), whoAmI(request, admin)]);
  const fail = () => NextResponse.json({ orders: [], acked: [], config, error: t("โหลดงานด่วนไม่สำเร็จ", "Couldn't load urgent orders") }, { status: 500, headers: noStore });
  if (open.error) return fail();
  const all = ((open.data ?? []) as OrderRow[]).filter((r) => isAlarmCarrier(r.carrier));
  const ackRes = all.length ? await admin.from("platform_order_urgent_acks").select("order_id, user_id, acked_at").in("order_id", all.map((r) => r.id)) : { data: [], error: null };
  if (ackRes.error) return fail();
  const acks = (ackRes.data ?? []) as AckRow[];
  // รับทราบเฉพาะคน: ป๊อปของบัญชีนี้ = ใบที่บัญชีนี้ยังไม่กด (ใบที่คนอื่นกดแล้วก็ยังเด้ง)
  const mine = new Set(acks.filter((a) => a.user_id === me.id).map((a) => a.order_id));
  const since12 = new Date(Date.now() - 12 * 3600_000).toISOString();
  const lastAck = new Map<string, string>();
  for (const a of acks) if (a.acked_at >= since12 && a.acked_at > (lastAck.get(a.order_id) ?? "")) lastAck.set(a.order_id, a.acked_at);
  const openRows = all.filter((r) => !mine.has(r.id)).slice(0, 50);
  const ackedRows = all.filter((r) => lastAck.has(r.id)).sort((x, y) => (lastAck.get(x.id)! < lastAck.get(y.id)! ? 1 : -1)).slice(0, 10);
  const [orders, ackedList] = await Promise.all([decorate(admin, openRows, acks, me.id, true), decorate(admin, ackedRows, acks, me.id)]);
  return NextResponse.json({ config, orders, acked: ackedList, can_manage: await apiCan(request, "packing.manage"), error: null }, { headers: noStore });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.pack"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as { action?: string; ids?: unknown };
  const action = body.action === "unack" ? "unack" : body.action === "ack" ? "ack" : null;
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 50) : [];
  if (!action || !ids.length) return NextResponse.json({ error: t("ไม่มีออเดอร์ให้บันทึก", "No orders to save") }, { status: 400 });

  const me = await whoAmI(request, admin);
  if (!me.id) return NextResponse.json({ error: t("กรุณาเข้าสู่ระบบใหม่", "Please sign in again") }, { status: 401 });
  const fail = () => NextResponse.json({ error: t("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again") }, { status: 500 });
  const [cur, myAcks] = await Promise.all([
    admin.from("platform_orders").select("id, order_no, external_order_id").in("id", ids),
    admin.from("platform_order_urgent_acks").select("order_id, acked_at").eq("user_id", me.id).in("order_id", ids),
  ]);
  if (cur.error || myAcks.error) return fail();
  const rows = (cur.data ?? []) as { id: string; order_no: string | null; external_order_id: string | null }[];
  const myAt = new Map(((myAcks.data ?? []) as { order_id: string; acked_at: string }[]).map((a) => [a.order_id, a.acked_at]));
  // ack: เฉพาะใบที่บัญชีนี้ยังไม่กด · unack: เฉพาะใบที่บัญชีนี้กดไว้ (ไม่แตะของคนอื่น)
  const target = rows.filter((r) => (action === "ack" ? !myAt.has(r.id) : myAt.has(r.id)));
  if (!target.length) return NextResponse.json({ ok: true, changed: 0, error: null });
  const now = new Date().toISOString();
  const tIds = target.map((r) => r.id);
  const { error } = action === "ack"
    ? await admin.from("platform_order_urgent_acks").upsert(tIds.map((order_id) => ({ order_id, user_id: me.id, acked_at: now })), { onConflict: "order_id,user_id", ignoreDuplicates: true })
    : await admin.from("platform_order_urgent_acks").delete().eq("user_id", me.id).in("order_id", tIds);
  if (error) return fail();
  await Promise.all(target.map((r) => writeAudit(admin, {
    action: action === "ack" ? "platform_order.urgent_ack" : "platform_order.urgent_unack",
    entityType: "platform_orders", entityId: r.id, actorId: me.id, actorName: me.name,
    metadata: {
      order_no: r.order_no || r.external_order_id,
      changes: auditDiff({ my_urgent_ack_at: myAt.get(r.id) ?? null }, { my_urgent_ack_at: action === "ack" ? now : null }),
    },
  })));
  return NextResponse.json({ ok: true, changed: target.length, by: me.name, at: now, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.manage"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const old = await loadConfig(admin);
  const next = cleanUrgentConfig({ ...old, ...body });
  const changes = auditDiff(
    { enabled: old.enabled, repeatSec: old.repeatSec, appKeys: old.appKeys.join(", ") },
    { enabled: next.enabled, repeatSec: next.repeatSec, appKeys: next.appKeys.join(", ") },
  );
  if (!changes.length) return NextResponse.json({ ok: true, config: next, unchanged: true, error: null });
  const { error } = await admin.from("ui_config").upsert({ key: URGENT_ALERT_CONFIG_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: t("บันทึกค่าตั้งไม่สำเร็จ", "Couldn't save settings") }, { status: 500 });
  const me = await whoAmI(request, admin);
  await writeAudit(admin, { action: "packing.urgent_config", entityType: "ui_config", entityId: URGENT_ALERT_CONFIG_KEY, actorId: me.id, actorName: me.name, metadata: { changes } });
  return NextResponse.json({ ok: true, config: next, error: null });
}
