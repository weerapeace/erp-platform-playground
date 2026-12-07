/**
 * 🩺 /api/bom/health — ตรวจสุขภาพ BOM (หน้า /master/bom/health · ป้ายในลิ้นชักรุ่น · ป้ายหน้าแก้สูตร)
 *
 * GET                     → ปัญหาทั้งหมดของสูตรที่ใช้งานอยู่ + ชื่อรุ่น + ยอดรวม
 * GET ?parent_id=<uuid>   → เฉพาะรุ่นนี้ (กรองด้วยรหัสสูตรของ SKU ลูก → view ดันเงื่อนไขลงไปได้ เร็ว)
 * GET ?bom_code=<รหัส>    → เฉพาะสูตรนี้
 *   &summary=1            → ส่งแค่ยอดรวม (ป้าย)
 * POST { action:"ignore", issue_key, reason }  → ยกเว้นปัญหานี้ (ต้องมีเหตุผล)
 * POST { action:"unignore", issue_key }       → เลิกยกเว้น (= ย้อนกลับ)
 *
 * อ่านจาก view bom_health_issues (อ่านอย่างเดียว ไม่แตะสูตร) · ยกเว้นเก็บที่ bom_health_ignores · กติกา/ป้าย lib/bom-health
 * สิทธิ์: ดู = products.view · ยกเว้น/เลิกยกเว้น = products.edit · ทุกการยกเว้นลง audit (changes)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor } from "@/lib/audit";
import { cleanIgnoreReason, healthTotals, validIssueKey } from "@/lib/bom-health";
import { parentBomScope, readHealthRows, toIssues } from "@/lib/bom-health-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const parentId = (sp.get("parent_id") ?? "").trim();
  const bomCode = (sp.get("bom_code") ?? "").trim();
  const summaryOnly = sp.get("summary") === "1";
  const admin = supabaseAdmin();
  try {
    const scope = bomCode ? { bomCodes: [bomCode] } : parentId ? await parentBomScope(admin, parentId) : {};
    const issues = await toIssues(admin, await readHealthRows(admin, scope));
    const totals = healthTotals(issues);
    if (summaryOnly) return NextResponse.json({ totals, error: null }, { headers: { "Cache-Control": "no-store" } });

    // ชื่อรุ่น (จัดกลุ่มในหน้า)
    const parentIds = [...new Set(issues.map((i) => i.parent_id).filter(Boolean) as string[])];
    const parents: Record<string, { code: string | null; name: string | null }> = {};
    for (let i = 0; i < parentIds.length; i += 300) {
      const { data } = await admin.from("parent_skus_v2").select("id, code, name_th").in("id", parentIds.slice(i, i + 300));
      for (const p of ((data ?? []) as Row[])) parents[String(p.id)] = { code: (p.code as string) ?? null, name: (p.name_th as string) ?? null };
    }
    return NextResponse.json({ issues, parents, totals, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "ตรวจสูตรไม่สำเร็จ" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const body = await request.json().catch(() => null) as Row | null;
  const action = String(body?.action ?? "");
  const k = validIssueKey(body?.issue_key);
  if (!k) return NextResponse.json({ error: "รายการไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();

  if (action === "ignore") {
    const reason = cleanIgnoreReason(body?.reason);
    if (!reason) return NextResponse.json({ error: "ต้องใส่เหตุผลที่ยกเว้น" }, { status: 400 });
    let uid: string | null = null, uname: string | null = null;
    try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); uid = user?.id ?? null; uname = user?.email ?? null; } catch { /* ไม่มีตัวตน */ }
    const { error } = await admin.from("bom_health_ignores").upsert({ issue_key: k.key, kind: k.kind, reason, created_by: uid, created_by_name: uname }, { onConflict: "issue_key" });
    if (error) return NextResponse.json({ error: "บันทึกการยกเว้นไม่สำเร็จ" }, { status: 500 });
    await writeAuditFor(request, admin, {
      action: "bom.health_ignore", entityType: "bom_health_ignores", entityId: null,
      metadata: { issue_key: k.key, kind: k.kind, changes: [{ field: "ignored", label: "ยกเว้นปัญหา", old: null, new: reason }] },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "unignore") {
    const { data: before } = await admin.from("bom_health_ignores").select("reason").eq("issue_key", k.key).maybeSingle();
    const { error } = await admin.from("bom_health_ignores").delete().eq("issue_key", k.key);
    if (error) return NextResponse.json({ error: "เลิกยกเว้นไม่สำเร็จ" }, { status: 500 });
    await writeAuditFor(request, admin, {
      action: "bom.health_unignore", entityType: "bom_health_ignores", entityId: null,
      metadata: { issue_key: k.key, kind: k.kind, changes: [{ field: "ignored", label: "ยกเว้นปัญหา", old: (before as Row | null)?.reason ?? null, new: null }] },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
}
