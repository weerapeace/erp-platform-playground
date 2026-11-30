/**
 * 🚚 พร้อมส่ง (นัดส่ง) จากศูนย์ออเดอร์ — /api/platform-orders/arrange  (platform_orders.manage · 2026-11-30)
 *   GET  ?ids=a,b,c  → { groups, blocked } ตัวเลือกวิธีส่งต่อร้าน (นัดรับ: ที่อยู่ + วันรับ · ไปส่งเอง: จุดรับ) — อ่านอย่างเดียว
 *   POST { ids (≤ ARRANGE_BATCH), choices: { [groupKey]: ArrangeChoice }, confirm: true } → { results: ArrangeResult[] }
 *     ⚠️ นัดส่งจริงบนร้าน = ย้อนจากระบบไม่ได้ (ยกเลิกได้ที่ Seller Centre) → ต้องส่ง confirm:true (ป๊อปยืนยันในหน้าจอ)
 *     - ตรวจซ้ำทุกใบก่อนนัด (arrangeBlockReason): ออเดอร์จากเมล/ยกเลิก/นัดแล้ว/ร้านที่ยังไม่เปิด = ข้ามพร้อมเหตุผล
 *     - สำเร็จ → อัปเดตสถานะบนร้านในระบบทันที (ระบบดึงออเดอร์รอบถัดไปยืนยันเอง) + เลขพัสดุถ้าออกแล้ว · ไม่ตัดสต๊อก
 *     - ลง audit ทุกใบที่สำเร็จ (changes: auditDiff) + สรุปรอบ (ใบไหนพลาด เพราะอะไร)
 *   ออเดอร์ตัวอย่าง (demo-*) = ผลจำลอง ไม่ส่งอะไรขึ้นร้าน
 *   กติกา = lib/ship-arrange · ตัวนัดต่อร้าน = ./adapters.ts · คู่มือ docs/ship-arrange.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { demoOrders, isDemoId } from "@/lib/platform-order-demo";
import {
  ARRANGE_BATCH, ARRANGE_SOURCES, arrangeBlockReason, arrangeDateLabel, arrangeSourceOf, groupKeyOf, ARRANGE_METHOD_LABEL,
  type ArrangeBlocked, type ArrangeChoice, type ArrangeGroup, type ArrangeResult,
} from "@/lib/ship-arrange";
import { ARRANGE_ADAPTERS, type ArrangeOrderRow } from "./adapters";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const COLS = "id, order_no, external_order_id, package_no, tracking_no, brand_id, platform_id, status, platform_status, source";
const PERM = "platform_orders.manage";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noStore = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });
const idsOf = (raw: unknown, max: number): string[] =>
  [...new Set((Array.isArray(raw) ? raw : String(raw ?? "").split(",")).map((x) => String(x).trim()).filter((x) => UUID_RE.test(x) || isDemoId(x)))].slice(0, max);

type Admin = ReturnType<typeof supabaseAdmin>;
async function loadRows(admin: Admin, ids: string[]): Promise<ArrangeOrderRow[] | null> {
  const demo = ids.filter(isDemoId);
  const real = ids.filter((id) => !isDemoId(id));
  const out: ArrangeOrderRow[] = [];
  if (demo.length) {
    for (const d of demoOrders().filter((o) => demo.includes(o.id))) {
      out.push({ id: d.id, order_no: d.order_no, external_order_id: d.external_order_id, package_no: null, tracking_no: d.tracking_no, brand_id: null, platform_id: null, status: d.status, platform_status: d.platform_status ?? null, source: "demo" });
    }
  }
  if (real.length) {
    const { data, error } = await admin.from("platform_orders").select(COLS).in("id", real);
    if (error) return null;
    out.push(...((data ?? []) as ArrangeOrderRow[]));
  }
  return out.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

/** ตัวเลือกจำลองของโหมดทดลอง (หน้าตาเหมือน Shopee) */
function demoOptions(): Pick<ArrangeGroup, "methods" | "error" | "shop"> {
  const now = Date.now();
  const day = (n: number) => new Date(now + 7 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
  return {
    shop: "ร้านตัวอย่าง", error: null,
    methods: {
      pickup: { addresses: [{ id: "1", text: "โกดังหลัก 99/9 ถ.ตัวอย่าง บางพลี สมุทรปราการ 10540", flags: ["pickup_address", "default_address"] }, { id: "2", text: "หน้าร้าน 12 ถ.สุขุมวิท คลองเตย กรุงเทพฯ 10110", flags: [] }],
        dates: [0, 1, 2].map((n) => ({ date: day(n), label: arrangeDateLabel(day(n), now), recommended: n === 0 })) },
      dropoff: { branches: [] },
    },
  };
}

function groupRows(rows: ArrangeOrderRow[]): { blocked: ArrangeBlocked[]; groups: Map<string, ArrangeOrderRow[]> } {
  const blocked: ArrangeBlocked[] = [];
  const groups = new Map<string, ArrangeOrderRow[]>();
  for (const r of rows) {
    const why = arrangeBlockReason(r) ?? (r.source !== "demo" && !ARRANGE_ADAPTERS[r.source ?? ""] ? "ช่องทางนี้ยังกดพร้อมส่งจากระบบไม่ได้" : null);
    if (why) { blocked.push({ id: r.id, order_no: r.order_no ?? r.external_order_id, reason: why }); continue; }
    const k = groupKeyOf(r);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  return { blocked, groups };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const ids = idsOf(new URL(request.url).searchParams.get("ids"), 200);
  if (!ids.length) return bad("ไม่ได้เลือกออเดอร์");
  const admin = supabaseAdmin();
  const rows = await loadRows(admin, ids);
  if (!rows) return bad("โหลดออเดอร์ไม่สำเร็จ กรุณาลองใหม่", 500);
  const { blocked, groups } = groupRows(rows);
  const out: ArrangeGroup[] = await Promise.all([...groups.entries()].map(async ([key, list]) => {
    const src = arrangeSourceOf(list[0]) ?? "";
    const base = { key, source: src, name: ARRANGE_SOURCES[src]?.name ?? src, order_ids: list.map((r) => r.id) };
    if (list[0].source === "demo") return { ...base, ...demoOptions(), demo: true };
    try { return { ...base, ...(await ARRANGE_ADAPTERS[list[0].source ?? ""].options(admin, list, user?.id ?? null)) }; }
    catch (e) { return { ...base, shop: null, methods: { pickup: null, dropoff: null }, error: `ถามตัวเลือกการส่งไม่สำเร็จ: ${(e as Error).message}` }; }
  }));
  for (const id of ids) if (!rows.some((r) => r.id === id)) blocked.push({ id, order_no: null, reason: "ไม่พบออเดอร์นี้" });
  return NextResponse.json({ groups: out, blocked, error: null }, { headers: noStore });
}

const isChoice = (c: unknown): c is ArrangeChoice => !!c && typeof c === "object" && ["pickup", "dropoff"].includes(String((c as ArrangeChoice).method));

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const body = await request.json().catch(() => null) as { ids?: unknown; choices?: Record<string, unknown>; confirm?: unknown; via?: unknown } | null;
  if (body?.confirm !== true) return bad("ต้องยืนยันก่อนนัดส่ง");
  const ids = idsOf(body?.ids, ARRANGE_BATCH);
  if (!ids.length) return bad("ไม่ได้เลือกออเดอร์");
  const via = body?.via === "packing" ? "packing" : "order_center";
  const admin = supabaseAdmin();
  const rows = await loadRows(admin, ids);
  if (!rows) return bad("โหลดออเดอร์ไม่สำเร็จ กรุณาลองใหม่", 500);
  const { blocked, groups } = groupRows(rows);
  const results: ArrangeResult[] = blocked.map((b) => ({ id: b.id, order_no: b.order_no, ok: false, code: "blocked", reason: b.reason }));

  for (const [key, list] of groups) {
    const choice = body?.choices?.[key];
    if (!isChoice(choice)) { list.forEach((r) => results.push({ id: r.id, order_no: r.order_no, ok: false, code: "no_choice", reason: "ยังไม่ได้เลือกวิธีส่งของร้านนี้" })); continue; }
    if (list[0].source === "demo") { list.forEach((r) => results.push({ id: r.id, order_no: r.order_no, ok: true, demo: true, method: choice.method, tracking_no: `DEMO${r.id.replace(/\D/g, "").padStart(8, "0")}` })); continue; }
    const ad = ARRANGE_ADAPTERS[list[0].source ?? ""];
    let res: ArrangeResult[];
    try { res = await ad.ship(admin, list, choice, user?.id ?? null); }
    catch (e) { res = list.map((r) => ({ id: r.id, order_no: r.order_no, ok: false, code: "error", reason: `นัดส่งไม่สำเร็จ: ${(e as Error).message}` })); }
    results.push(...res);

    // สำเร็จ → สถานะบนร้าน/เลขพัสดุในระบบ (เฉพาะใบที่ยังเป็นสถานะเดิม — กันทับข้อมูลที่ตัวดึงออเดอร์เพิ่งเขียน) + ประวัติทีละใบ
    for (const r of res.filter((x) => x.ok)) {
      const before = list.find((x) => x.id === r.id)!;
      const after: Record<string, unknown> = { platform_status: ad.arrangedStatus, status: ad.toInternal(ad.arrangedStatus) ?? before.status };
      if (r.tracking_no && !before.tracking_no) after.tracking_no = r.tracking_no;
      if (r.package_no && !before.package_no) after.package_no = r.package_no;   // Lazada: เลขกล่องเกิดตอนแพ็ก (ใช้ดึงใบปะหน้าต่อทันที)
      if (r.carrier) after.carrier = r.carrier;
      const { error } = await admin.from("platform_orders").update({ ...after, updated_at: new Date().toISOString() }).eq("id", r.id).eq("platform_status", before.platform_status ?? "");
      await writeAudit(admin, {
        action: "update", entityType: "platform_orders", entityId: r.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
        metadata: {
          source: "ship_arrange", via, order_no: r.order_no, platform: ARRANGE_SOURCES[before.source ?? ""]?.name ?? before.source,
          method: r.method, method_label: r.method ? ARRANGE_METHOD_LABEL[r.method] : null, pickup_date: choice.method === "pickup" ? choice.date || "แนะนำ" : null, slot: r.slot ?? null,
          changes: auditDiff(before as unknown as Record<string, unknown>, after), ...(error ? { db_error: error.message } : {}),
        },
      });
    }
  }
  for (const id of ids) if (!results.some((r) => r.id === id)) results.push({ id, order_no: null, ok: false, code: "not_found", reason: "ไม่พบออเดอร์นี้" });
  results.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));

  const real = results.filter((r) => !r.demo);
  if (real.length) {
    const okN = real.filter((r) => r.ok).length;
    await writeAudit(admin, {
      action: "update", entityType: "platform_orders", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { source: "ship_arrange_batch", via, ok: okN, failed: real.length - okN, orders: real.map((r) => ({ id: r.id, order_no: r.order_no, ok: r.ok, ...(r.ok ? {} : { code: r.code, reason: r.reason }) })) },
    });
  }
  return NextResponse.json({ results, error: null }, { headers: noStore });
}
