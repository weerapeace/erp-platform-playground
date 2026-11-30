/**
 * GET /api/dead-stock — รายงานสินค้าจมทุน + ขายดีประจำเดือน (?month=YYYY-MM · ?fresh=1 = อ่านใหม่ทันที)
 *   สิทธิ์ products.platforms.view · อ่านอย่างเดียว ไม่แตะร้าน · กติกา lib/dead-stock · ตัวอ่าน lib/dead-stock-server
 *   ต้นทุน/มูลค่าทุน ส่งเฉพาะคนมีสิทธิ์ products.cost.view (lib/cost-access) — คนอื่นได้แถวเดิมแต่ไม่มีช่องต้นทุนเลย
 *   เก็บผลไว้ 5 นาทีต่อเครื่อง (อ่านออเดอร์ทั้งหมด + ยอดบนร้าน หนัก)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { COST_PERM } from "@/lib/cost-access";
import { isYm } from "@/lib/dead-stock";
import { loadDeadStock, type DeadStockResult } from "@/lib/dead-stock-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; data: DeadStockResult }>();

/** ตัดต้นทุนออกทั้งหมด (คนไม่มีสิทธิ์) */
function stripCost(d: DeadStockResult): DeadStockResult {
  return { ...d, with_cost: false, rows: d.rows.map(({ unit_cost: _u, cost_value: _c, cost_from: _f, ...r }) => r) };
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const month = isYm(sp.get("month")) ? sp.get("month")! : "";
  const fresh = sp.get("fresh") === "1";
  try {
    const costOk = await apiCan(request, COST_PERM);
    let hit = cache.get(month);
    if (fresh || !hit || Date.now() - hit.at > TTL_MS) {
      hit = { at: Date.now(), data: await loadDeadStock(supabaseAdmin(), { withCost: true, month: month || null }) };
      cache.set(month, hit);
    }
    const data = costOk ? hit.data : stripCost(hit.data);
    return NextResponse.json({ ...data, cached: !fresh && Date.now() - hit.at > 1000 });
  } catch (e) {
    console.error("[dead-stock]", e);
    return NextResponse.json({ error: "โหลดรายงานไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
