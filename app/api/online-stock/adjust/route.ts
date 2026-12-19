/**
 * สต๊อกรวม: ปรับ / นำเข้า / โอนคลัง / เทียบโปรแกรมเดิม (เจ้าของเลือก 2026-12-03 ข้อ 2, 3, 4, 6)
 *   GET → { batches: ชุดปรับล่าสุด, compare: สรุปเทียบล่าสุดต่อโปรแกรม } · สิทธิ์ stock.view
 *   POST { action: "preview", lines } → ยอดเดิม/ใหม่/ส่วนต่าง/ข้อผิดพลาด (ยังไม่บันทึก) · stock.view
 *   POST { action: "apply", lines, reason, note?, source } → บันทึกทั้งชุด · stock.adjust
 *   POST { action: "undo", batch } → ย้อนทั้งชุด · stock.adjust
 *   POST { action: "transfer", lines:[{sku_id,qty,note?}], from, to, undo_of? } → โอนคลัง · stock.adjust (note = เลขใบสั่งงาน)
 *   POST { action: "compare", tool: zort|bigseller, rows:[{code,qty,name?}], file? } → เทียบยอด (อ่านอย่างเดียว) · stock.view
 *   POST { action: "decide", tool, items:[{code, decision: use|stop|non|later|null, sku_id?, name?}], undo? } → คำตัดสินรหัสที่ไม่พบ SKU (ย้อนได้ด้วยค่า previous) · stock.adjust · audit
 *   ลง ledger กลาง (erp_stock_post_internal) · ไม่ส่งอะไรขึ้นร้าน
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { previewAdjust, applyAdjust, undoAdjust, transferStock, listAdjustBatches, type AdjustInput } from "@/lib/stock-adjust-server";
import { compareExternal, loadCompareSummaries, saveDecisions, COMPARE_TOOLS, type CompareTool } from "@/lib/stock-compare-server";
import { isDecision, type Decision } from "@/lib/stock-compare-decision";
import { writeAuditFor } from "@/lib/audit";
import { ADJUST_MODES, isReason, type AdjustMode } from "@/lib/stock-adjust";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  try {
    const admin = supabaseAdmin();
    const [batches, compare] = await Promise.all([listAdjustBatches(admin), loadCompareSummaries(admin)]);
    return NextResponse.json({ batches, compare });
  } catch (e) {
    console.error("[online-stock/adjust GET]", e);
    return NextResponse.json({ error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

function linesOf(raw: unknown): AdjustInput[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 5000).map((l) => {
    const o = (l ?? {}) as Record<string, unknown>;
    const mode = (ADJUST_MODES as readonly string[]).includes(String(o.mode)) ? (o.mode as AdjustMode) : "set";
    return { sku_id: o.sku_id ? String(o.sku_id) : null, code: o.code ? String(o.code) : null, warehouse: o.warehouse ? String(o.warehouse) : null, mode, qty: Number(o.qty) };
  });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const action = String(body.action ?? "");
  const writing = action === "apply" || action === "undo" || action === "transfer" || action === "decide";
  if (writing && !(await apiCan(request, "stock.adjust"))) return NextResponse.json({ error: "ต้องมีสิทธิ์ปรับสต๊อก" }, { status: 403 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  try {
    switch (action) {
      case "preview": return NextResponse.json({ lines: await previewAdjust(admin, linesOf(body.lines)) });
      case "apply": {
        if (!isReason(body.reason)) return NextResponse.json({ error: "เลือกเหตุผลก่อน" }, { status: 400 });
        const lines = linesOf(body.lines);
        if (!lines.length) return NextResponse.json({ error: "ยังไม่มีรายการ" }, { status: 400 });
        return NextResponse.json(await applyAdjust(admin, { lines, reason: body.reason, note: body.note ? String(body.note).slice(0, 200) : null, source: String(body.source ?? "manual").slice(0, 40), actor }));
      }
      case "undo": {
        // ยอดตั้งต้นจากหน้าย้ายระบบ ต้องย้อนที่หน้านั้น (มีด่านกันย้อนหลังตัดริบบิ้น + เคลียร์สถานะขั้น 2) · แก้ 2026-12-16
        const b = (await listAdjustBatches(admin)).find((x) => x.id === String(body.batch ?? ""));
        if (b?.source === "migration_opening") return NextResponse.json({ error: "ชุดนี้ตั้งจากหน้า ตั้งค่า › ย้ายระบบสต๊อก — ย้อนที่หน้านั้น (ขั้น 2)" }, { status: 400 });
        return NextResponse.json(await undoAdjust(admin, String(body.batch ?? ""), actor));
      }
      case "transfer": {
        const lines = Array.isArray(body.lines) ? (body.lines as { sku_id?: unknown; qty?: unknown; note?: unknown }[]).map((l) => ({ sku_id: String(l.sku_id ?? ""), qty: Number(l.qty), note: l.note ? String(l.note) : null })).filter((l) => l.sku_id).slice(0, 2000) : [];
        if (!lines.length) return NextResponse.json({ error: "ยังไม่มีรายการ" }, { status: 400 });
        return NextResponse.json(await transferStock(admin, { lines, from: String(body.from ?? ""), to: String(body.to ?? ""), actor, undoOf: body.undo_of ? String(body.undo_of) : null }));
      }
      case "compare": {
        const tool = String(body.tool) as CompareTool;
        if (!(COMPARE_TOOLS as readonly string[]).includes(tool)) return NextResponse.json({ error: "เลือกโปรแกรมก่อน" }, { status: 400 });
        const rows = Array.isArray(body.rows) ? (body.rows as { code?: unknown; qty?: unknown }[]).map((r) => ({ code: String(r.code ?? ""), qty: Number(r.qty) || 0, name: (r as { name?: unknown }).name ? String((r as { name?: unknown }).name) : null })).slice(0, 30000) : [];
        if (!rows.length) return NextResponse.json({ error: "ไฟล์ไม่มีรายการ" }, { status: 400 });
        return NextResponse.json(await compareExternal(admin, { tool, rows, file: body.file ? String(body.file).slice(0, 120) : null, actor }));
      }
      case "decide": {
        const tool = String(body.tool) as CompareTool;
        if (!(COMPARE_TOOLS as readonly string[]).includes(tool)) return NextResponse.json({ error: "เลือกโปรแกรมก่อน" }, { status: 400 });
        const items: { code: string; decision: Decision | null; sku_id: string | null; name: string | null }[] = [];
        for (const x of (Array.isArray(body.items) ? body.items : []).slice(0, 5000) as Record<string, unknown>[]) {
          const code = String(x?.code ?? "").trim();
          if (!code || !(x.decision == null || isDecision(x.decision))) continue;
          items.push({ code, decision: x.decision == null ? null : (x.decision as Decision), sku_id: x.sku_id ? String(x.sku_id) : null, name: x.name ? String(x.name) : null });
        }
        if (!items.length) return NextResponse.json({ error: "ไม่ได้เลือกรายการ" }, { status: 400 });
        const r = await saveDecisions(admin, tool, items, actor);
        if (r.saved) await writeAuditFor(request, admin, { action: "update", entityType: "stock_compare_decisions", entityId: null, metadata: { what: body.undo ? "stock_compare.decide.undo" : "stock_compare.decide", tool, count: r.saved, changes: r.changes.slice(0, 200) } });
        return NextResponse.json(r);
      }
    }
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  } catch (e) {
    console.error("[online-stock/adjust POST]", e);
    const msg = e instanceof Error && /คลัง|ชุด/.test(e.message) ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
