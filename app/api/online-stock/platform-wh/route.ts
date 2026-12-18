/**
 * คลังของแพลตฟอร์ม (แท็บ "คลัง Shopee" ในหน้าสต๊อกรวม · เจ้าของเลือก 2026-12-17 รอบ 1)
 *   GET ?platform=shopee                     → { overview, shipments } · สิทธิ์ stock.view
 *   GET ?platform=shopee&trash=1             → { shipments } ใบในถังขยะ
 *   GET ?id=<ใบ>                             → { shipment } พร้อมรายการ
 *   POST { action: "create", platform, from_warehouse, lines:[{sku_id,qty,note?}], ref_no?, note? } · stock.adjust
 *   POST { action: "update", id, from_warehouse?, lines?, ref_no?, note? }   (ร่าง = แก้รายการได้ · ส่งแล้ว = แก้เลขอ้างอิง/หมายเหตุ)
 *   POST { action: "ship" | "unreceive" | "delete" | "restore", id }
 *   POST { action: "receive", id, received?: { [lineId]: qty } }   (ไม่กรอก = รับครบ)
 *   POST { action: "cancel", id, reason? }
 *   รอบ 2 — ตัดคลังอัตโนมัติตามออเดอร์ที่แพลตฟอร์มส่งเอง:
 *   GET ?platform=shopee&auto=1              → { from, moves, unmatched }
 *   POST { action: "auto_set", platform, from: ISO | null }   (null = ปิด · เปิด = กวาดออเดอร์ตั้งแต่วันนั้นทันที)
 *   POST { action: "auto_sweep", platform }                    (ตรวจย้อนอีกรอบ)
 *   รอบ 3 — เทียบยอดกับแพลตฟอร์ม:
 *   GET ?platform=shopee&reconcile=1         → { snapshot, skus }
 *   POST { action: "reconcile_fetch", platform }                (ดึงยอดคลังตรงจาก Shopee · อ่านอย่างเดียว ≤45 วิ)
 *   POST { action: "reconcile_file", platform, file_name, rows:[{code,qty}] }   (ไฟล์ Seller Center ที่หน้าจออ่านแล้ว)
 *   ปรับให้ตรง/ยอดตั้งต้น = หน้าจอเรียก /api/online-stock/adjust (ปรับสต๊อกกลาง ย้อนได้)
 *   กติกา lib/platform-warehouse · server lib/platform-warehouse-server · ลง ledger กลาง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import {
  PlatformWhError, loadPlatformWhOverview, listShipments, getShipment, createShipment, updateShipment,
  shipShipment, receiveShipment, unreceiveShipment, cancelShipment, trashShipment,
  loadPlatformWhAuto, setPlatformWhAuto, syncPlatformWhSales,
} from "@/lib/platform-warehouse-server";
import { loadReconcile, refreshFromApi, saveFromFile } from "@/lib/platform-warehouse-reconcile-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function fail(e: unknown, where: string) {
  if (e instanceof PlatformWhError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(`[online-stock/platform-wh ${where}]`, e);
  return NextResponse.json({ error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();
  try {
    const id = sp.get("id");
    if (id) {
      if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบใบส่งของ" }, { status: 404 });
      return NextResponse.json({ shipment: await getShipment(admin, id) });
    }
    const platform = sp.get("platform") ?? "shopee";
    if (sp.get("reconcile") === "1") return NextResponse.json(await loadReconcile(admin, platform));
    if (sp.get("auto") === "1") return NextResponse.json(await loadPlatformWhAuto(admin, platform));
    if (sp.get("trash") === "1") return NextResponse.json({ shipments: await listShipments(admin, platform, { trash: true }) });
    // overview=1 = เอาแค่ยอดคลัง ไม่เอารายการใบส่งของ (หน้าทางเข้าคลังสินค้าออนไลน์ · โหลดไวขึ้น)
    if (sp.get("overview") === "1") return NextResponse.json({ overview: await loadPlatformWhOverview(admin, platform), shipments: [] });
    const [overview, shipments] = await Promise.all([loadPlatformWhOverview(admin, platform), listShipments(admin, platform)]);
    return NextResponse.json({ overview, shipments });
  } catch (e) { return fail(e, "GET"); }
}

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const strOrNull = (v: unknown) => (v === null ? null : typeof v === "string" ? v : undefined);

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  if (!(await apiCan(request, "stock.adjust"))) return NextResponse.json({ error: "ต้องมีสิทธิ์ปรับสต๊อก (stock.adjust)" }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  const action = String(body.action ?? "");
  const id = String(body.id ?? "");
  const noId = ["create", "auto_set", "auto_sweep", "reconcile_fetch", "reconcile_file"].includes(action);
  if (!noId && !UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบใบส่งของ" }, { status: 404 });
  try {
    switch (action) {
      case "create": return NextResponse.json({ shipment: await createShipment(admin, { platform: String(body.platform ?? "shopee"), from_warehouse: str(body.from_warehouse), lines: body.lines, ref_no: strOrNull(body.ref_no), note: strOrNull(body.note) }, actor) });
      case "update": return NextResponse.json({ shipment: await updateShipment(admin, id, { from_warehouse: str(body.from_warehouse), lines: body.lines, ref_no: strOrNull(body.ref_no), note: strOrNull(body.note) }, actor) });
      case "ship": return NextResponse.json(await shipShipment(admin, id, actor));
      case "receive": return NextResponse.json(await receiveShipment(admin, id, (body.received && typeof body.received === "object" ? body.received : null) as Record<string, unknown> | null, actor));
      case "unreceive": return NextResponse.json(await unreceiveShipment(admin, id, actor));
      case "cancel": return NextResponse.json(await cancelShipment(admin, id, str(body.reason)?.trim().slice(0, 300) || null, actor));
      case "delete": return NextResponse.json({ shipment: await trashShipment(admin, id, false, actor) });
      case "restore": return NextResponse.json({ shipment: await trashShipment(admin, id, true, actor) });
      case "auto_set": {
        const from = body.from === null ? null : str(body.from);
        if (from === undefined) return NextResponse.json({ error: "วันเริ่มตัดไม่ถูกต้อง" }, { status: 400 });
        return NextResponse.json(await setPlatformWhAuto(admin, String(body.platform ?? "shopee"), from, actor));
      }
      case "auto_sweep": return NextResponse.json({ result: await syncPlatformWhSales(admin, String(body.platform ?? "shopee"), { sweep: true, actor }) });
      case "reconcile_fetch": return NextResponse.json({ snapshot: await refreshFromApi(admin, String(body.platform ?? "shopee"), actor) });
      case "reconcile_file": return NextResponse.json({ snapshot: await saveFromFile(admin, String(body.platform ?? "shopee"), { file_name: body.file_name, rows: body.rows }, actor) });
      default: return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
    }
  } catch (e) { return fail(e, action); }
}
