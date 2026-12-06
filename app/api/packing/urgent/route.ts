/**
 * 🔔 เตือนงานส่งด่วนในแอปแพ็คกิ้ง — /api/packing/urgent   (กติกา lib/packing-urgent · ป๊อป components/packing-station/urgent-alarm)
 *
 * GET                       (packing.pack)   → { config, orders: [งานด่วนที่ยังไม่มีคนรับทราบ], acked: [รับทราบใน 12 ชม. ล่าสุด ≤10], can_manage }
 * POST { action: "ack" | "unack", ids: string[] }   (packing.pack)
 *        ack = บันทึกว่าใครรับทราบเมื่อไหร่ (platform_orders.urgent_ack_at/by) → ป๊อปหายทุกเครื่อง
 *        unack = ยกเลิกรับทราบ (กดพลาด) → ป๊อปกลับมา · audit platform_order.urgent_ack / urgent_unack
 * PUT { enabled?, repeatSec?, appKeys? }            (packing.manage) → ค่าตั้งใช้ร่วมทุกเครื่อง (ui_config) · audit packing.urgent_config
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { reqT } from "@/lib/lang-server";
import {
  cleanUrgentConfig, isAlarmCarrier, URGENT_ALERT_CONFIG_KEY, URGENT_LOOKBACK_HOURS, URGENT_OPEN_STATUSES, URGENT_SKIP_PLATFORM_STATUS,
} from "@/lib/packing-urgent";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStore = { "Cache-Control": "no-store" };
type Admin = ReturnType<typeof supabaseAdmin>;
type OrderRow = {
  id: string; order_no: string | null; external_order_id: string | null; carrier: string | null; ship_by_at: string | null; ordered_at: string | null;
  platform_id: string | null; brand_id: string | null; urgent_ack_at: string | null; urgent_ack_by: string | null;
};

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
const SELECT = "id, order_no, external_order_id, carrier, ship_by_at, ordered_at, platform_id, brand_id, urgent_ack_at, urgent_ack_by";

/** ใส่ชื่อแพลตฟอร์ม/แบรนด์/สินค้า/คนรับทราบ ให้ป๊อปอ่านง่าย */
async function decorate(admin: Admin, rows: OrderRow[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const pfIds = [...new Set(rows.map((r) => r.platform_id).filter(Boolean))] as string[];
  const brIds = [...new Set(rows.map((r) => r.brand_id).filter(Boolean))] as string[];
  const ackIds = [...new Set(rows.map((r) => r.urgent_ack_by).filter(Boolean))] as string[];
  const [items, pfs, brs, users] = await Promise.all([
    admin.from("platform_order_items").select("order_id, sku_code, name, qty").in("order_id", ids),
    pfIds.length ? admin.from("erp_platforms").select("id, code, name_th").in("id", pfIds) : Promise.resolve({ data: [] }),
    brIds.length ? admin.from("brands").select("id, name").in("id", brIds) : Promise.resolve({ data: [] }),
    ackIds.length ? admin.from("user_profiles").select("id, display_name, username").in("id", ackIds) : Promise.resolve({ data: [] }),
  ]);
  const pf = new Map(((pfs.data ?? []) as { id: string; code: string; name_th: string | null }[]).map((p) => [p.id, p]));
  const br = new Map(((brs.data ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const us = new Map(((users.data ?? []) as { id: string; display_name: string | null; username: string | null }[]).map((u) => [u.id, u.display_name || u.username || "ไม่ทราบชื่อ"]));
  const byOrder = new Map<string, { sku_code: string | null; name: string | null; qty: number }[]>();
  for (const it of (items.data ?? []) as { order_id: string; sku_code: string | null; name: string | null; qty: number | string | null }[]) {
    const list = byOrder.get(it.order_id) ?? [];
    list.push({ sku_code: it.sku_code, name: it.name, qty: Number(it.qty) || 0 });
    byOrder.set(it.order_id, list);
  }
  return rows.map((r) => {
    const its = byOrder.get(r.id) ?? [];
    const p = r.platform_id ? pf.get(r.platform_id) : undefined;
    return {
      id: r.id, order_no: r.order_no || r.external_order_id, carrier: r.carrier, ship_by_at: r.ship_by_at, ordered_at: r.ordered_at,
      platform: p?.name_th || p?.code || null, platform_code: p?.code ?? null, brand: r.brand_id ? br.get(r.brand_id) ?? null : null,
      items: its.slice(0, 3), item_count: its.length, qty_total: its.reduce((s, x) => s + x.qty, 0),
      ack_at: r.urgent_ack_at, ack_by_name: r.urgent_ack_by ? us.get(r.urgent_ack_by) ?? null : null,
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
    .or(URGENT_OR);
  const [open, acked] = await Promise.all([
    base().is("urgent_ack_at", null).order("ordered_at", { ascending: true }).limit(50),
    base().gte("urgent_ack_at", new Date(Date.now() - 12 * 3600_000).toISOString()).order("urgent_ack_at", { ascending: false }).limit(10),
  ]);
  if (open.error) return NextResponse.json({ orders: [], acked: [], config, error: t("โหลดงานด่วนไม่สำเร็จ", "Couldn't load urgent orders") }, { status: 500, headers: noStore });
  const keep = (rows: unknown) => ((rows ?? []) as OrderRow[]).filter((r) => isAlarmCarrier(r.carrier));
  const [orders, ackedList] = await Promise.all([decorate(admin, keep(open.data)), decorate(admin, keep(acked.data))]);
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
  const { data: cur, error: e1 } = await admin.from("platform_orders").select("id, order_no, external_order_id, urgent_ack_at, urgent_ack_by").in("id", ids);
  if (e1) return NextResponse.json({ error: t("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again") }, { status: 500 });
  const rows = (cur ?? []) as { id: string; order_no: string | null; external_order_id: string | null; urgent_ack_at: string | null; urgent_ack_by: string | null }[];
  // ack: ข้ามใบที่มีคนรับไปแล้ว (เครื่องอื่นกดก่อน) · unack: เฉพาะใบที่รับทราบไว้
  const target = rows.filter((r) => (action === "ack" ? !r.urgent_ack_at : !!r.urgent_ack_at));
  if (!target.length) return NextResponse.json({ ok: true, changed: 0, error: null });
  const now = new Date().toISOString();
  const patch = action === "ack" ? { urgent_ack_at: now, urgent_ack_by: me.id } : { urgent_ack_at: null, urgent_ack_by: null };
  const { error } = await admin.from("platform_orders").update(patch).in("id", target.map((r) => r.id));
  if (error) return NextResponse.json({ error: t("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again") }, { status: 500 });
  await Promise.all(target.map((r) => writeAudit(admin, {
    action: action === "ack" ? "platform_order.urgent_ack" : "platform_order.urgent_unack",
    entityType: "platform_orders", entityId: r.id, actorId: me.id, actorName: me.name,
    metadata: {
      order_no: r.order_no || r.external_order_id,
      changes: auditDiff({ urgent_ack_at: r.urgent_ack_at }, { urgent_ack_at: action === "ack" ? now : null }),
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
