/**
 * จับคู่อัตโนมัติ (หน้าจับคู่รหัส SKU › ปุ่ม "จับคู่อัตโนมัติ" + แท็บ "ผลจับคู่อัตโนมัติ")
 *   GET               → { preview: นับว่าจะทำอะไร (ไม่เขียน), batches } · สิทธิ์ products.platforms.view
 *   GET ?detail=1&batch= → ผลของชุด (ทุกแถว + สถานะปัจจุบัน + รูป) · ไม่ส่ง batch = ชุดล่าสุด
 *   POST { action: "step", batch, map, create, shops?, limit?, scope? } → ทำ 1 ส่วน (เรียกซ้ำจน remaining = 0) · สร้าง SKU ต้องมี products.create
 *   POST { action: "undo", batch } → ย้อนทั้งชุดทีละส่วน
 *   POST { action: "ignore_rows", batch, keys } → ตั้งไม่ต้องจับคู่รายตัว (ย้อน = redo_rows)
 *   POST { action: "repair", batch } → บันทึกคู่ที่ค้าง (SKU ที่สร้างแล้วแต่บันทึกคู่ไม่สำเร็จ)
 *   POST { action: "review", batch, keys, on } · { action: "undo_rows" | "redo_rows", batch, keys } → รายตัว
 *   ทุกคำสั่งเขียนต้องมี products.platforms.edit · กติกา lib/sku-auto-match · ทำงาน lib/sku-auto-match-server · ไม่แตะอะไรบนร้าน
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { previewAuto, applyStep, undoStep, listBatches, loadBatchDetail, setReviewed, undoRows, redoRows, repairBatch, ignoreRows } from "@/lib/sku-auto-match-server";
import { isStockShop, type StockShop } from "@/lib/online-stock";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;
const BATCH_RE = /^[a-z0-9-]{6,40}$/i;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  try {
    const admin = supabaseAdmin();
    if (sp.get("detail") === "1") {
      const batch = sp.get("batch");
      if (batch && !BATCH_RE.test(batch)) return NextResponse.json({ error: "ไม่พบชุด" }, { status: 400 });
      return NextResponse.json(await loadBatchDetail(admin, batch));
    }
    const [preview, batches] = await Promise.all([previewAuto(admin), listBatches(admin)]);
    return NextResponse.json({ preview, batches });
  } catch (e) {
    console.error("[sku-match/auto GET]", e);
    return NextResponse.json({ error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { action?: string; batch?: string; map?: boolean; create?: boolean; ignore?: boolean; shops?: unknown; limit?: unknown; scope?: unknown; keys?: unknown; on?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const batch = String(body.batch ?? "").trim();
  if (!BATCH_RE.test(batch)) return NextResponse.json({ error: "ไม่พบชุด" }, { status: 400 });
  const keys = Array.isArray(body.keys) ? body.keys.map(String).filter((k) => k.includes("|")).slice(0, 5000) : [];
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  try {
    switch (body.action) {
      case "undo": return NextResponse.json(await undoStep(admin, batch, actor));
      case "step": {
        if (body.create && !(await apiCan(request, "products.create"))) return NextResponse.json({ error: "สร้าง SKU ต้องมีสิทธิ์เพิ่มสินค้า" }, { status: 403 });
        const shops = Array.isArray(body.shops) ? body.shops.filter(isStockShop) as StockShop[] : null;
        const limit = Number(body.limit) > 0 ? Math.min(Number(body.limit), 100000) : null;
        return NextResponse.json(await applyStep(admin, { batch, doMap: !!body.map, doCreate: !!body.create, doIgnore: !!body.ignore, actor, shops, limit, scope: typeof body.scope === "string" ? body.scope.slice(0, 80) : null }));
      }
      case "review": if (!keys.length) break; return NextResponse.json(await setReviewed(admin, batch, keys, body.on !== false, actor));
      case "undo_rows": if (!keys.length) break; return NextResponse.json(await undoRows(admin, batch, keys, actor));
      case "redo_rows": if (!keys.length) break; return NextResponse.json(await redoRows(admin, batch, keys, actor));
      case "repair": return NextResponse.json(await repairBatch(admin, batch, actor));
      case "ignore_rows": if (!keys.length) break; return NextResponse.json(await ignoreRows(admin, batch, keys, actor));
    }
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  } catch (e) {
    console.error("[sku-match/auto POST]", e);
    const msg = e instanceof Error && /ชุด/.test(e.message) ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
