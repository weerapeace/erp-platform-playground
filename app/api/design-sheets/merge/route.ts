/**
 * 🔀 รวมใบงานออกแบบซ้ำ — API
 * GET  ?a=<id>&b=<id>                  → ข้อมูลเทียบ 2 ใบ + จำนวนรายการ (ป๊อปรวมใบงาน)
 * GET  ?sheet=<id>                     → การรวมล่าสุดที่ยังไม่ย้อน ของใบนี้ (ป้าย "รวมเข้า …" / ปุ่มย้อน)
 * GET  ?dup=1&name=&brand_id=&codes=A,B&exclude=<id> → ใบที่น่าจะซ้ำ (เตือนตอนสร้างใบใหม่)
 * POST { action:"merge", winner_id, loser_id, fields, lists } → รวม (ใบรองเข้าถังขยะ ไม่ลบจริง)
 * POST { action:"undo", merge_id }     → ย้อนการรวม (ภายใน 30 วัน)
 * สิทธิ์: ดู = products.view · รวม/ย้อน = products.edit · ค่าต้นทุนต้องมี products.cost.view
 * ตัวจริง: lib/design-sheet-merge-server.ts · คู่มือ docs/design-sheet-merge.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { COST_PERM } from "@/lib/cost-access";
import { findDuplicateSheets, type DupCandidate, type FieldPick, type ListPick } from "@/lib/design-sheet-merge";
import { latestMergeFor, loadMergePreview, mergeDesignSheets, undoDesignSheetMerge } from "@/lib/design-sheet-merge-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  try {
    if (sp.get("dup")) {
      const name = (sp.get("name") ?? "").slice(0, 200);
      const codes = (sp.get("codes") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 30);
      if (!name.trim() && codes.length === 0) return NextResponse.json({ data: [] });
      const { data, error } = await admin.from("design_sheets").select("id, code, name, brand_id, parent_sku_code, parent_sku_codes, status, created_at").eq("is_active", true).limit(3000);
      if (error) throw new Error(error.message);
      const hits = findDuplicateSheets({ name, brand_id: sp.get("brand_id") || null, parent_sku_codes: codes, excludeId: sp.get("exclude") || null }, (data ?? []) as DupCandidate[]);
      return NextResponse.json({ data: hits });
    }
    const sheet = sp.get("sheet");
    if (sheet) {
      if (!UUID_RE.test(sheet)) return NextResponse.json({ data: null });
      return NextResponse.json({ data: await latestMergeFor(admin, sheet) });
    }
    const a = sp.get("a") ?? "", b = sp.get("b") ?? "";
    if (!UUID_RE.test(a) || !UUID_RE.test(b) || a === b) return NextResponse.json({ error: "เลือกใบงาน 2 ใบที่ต่างกัน" }, { status: 400 });
    const r = await loadMergePreview(admin, a, b, await apiCan(request, COST_PERM));
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 404 });
    return NextResponse.json({ data: r });
  } catch (e) {
    console.error("[design-sheets/merge] GET", e);
    return NextResponse.json({ error: "โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  try {
    if (body.action === "undo") {
      const id = String(body.merge_id ?? "");
      if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบประวัติการรวม" }, { status: 400 });
      return NextResponse.json({ data: await undoDesignSheetMerge(admin, id, actor) });
    }
    if (body.action === "merge") {
      const winnerId = String(body.winner_id ?? ""), loserId = String(body.loser_id ?? "");
      if (!UUID_RE.test(winnerId) || !UUID_RE.test(loserId)) return NextResponse.json({ error: "เลือกใบงาน 2 ใบ" }, { status: 400 });
      const pickF = (v: unknown): FieldPick | null => (v === "winner" || v === "loser" || v === "both" ? v : null);
      const pickL = (v: unknown): ListPick | null => (v === "all" || v === "main" ? v : null);
      const fields: Record<string, FieldPick> = {}, lists: Record<string, ListPick> = {};
      for (const [k, v] of Object.entries((body.fields ?? {}) as Record<string, unknown>)) { const p = pickF(v); if (p) fields[k] = p; }
      for (const [k, v] of Object.entries((body.lists ?? {}) as Record<string, unknown>)) { const p = pickL(v); if (p) lists[k] = p; }
      const r = await mergeDesignSheets(admin, { winnerId, loserId, fields, lists }, actor, await apiCan(request, COST_PERM));
      return NextResponse.json({ data: r });
    }
    return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[design-sheets/merge] POST", msg);
    // ข้อความที่เราเขียนเอง (ไทย) ส่งให้ผู้ใช้ได้ · error ดิบจากฐานข้อมูล = ข้อความกลาง
    const friendly = /[฀-๿]/.test(msg) ? msg : "รวมใบงานไม่สำเร็จ ลองใหม่อีกครั้ง (ข้อมูลถูกย้อนกลับแล้ว)";
    return NextResponse.json({ error: friendly }, { status: 400 });
  }
}
