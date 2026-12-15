/**
 * /api/content-calendar/plan-presets — ชุดสำเร็จรูป "ประเภท + ช่องทาง" ของป๊อปเพิ่มแผน (ใช้ร่วมทั้งทีม)
 * GET  → { data: PlanPreset[] }  (รวมที่ลบไว้ — deleted_at ไม่ว่าง · ฝั่งหน้าจอกรองเอง)
 * POST { action: "save", preset }          → เพิ่ม/แก้ 1 ชุด (id ว่าง = เพิ่มใหม่)
 * POST { action: "remove" | "restore", id } → ลบแบบเก็บไว้ก่อน / กู้คืน
 * POST { action: "reorder", ids: string[] } → เรียงใหม่ (ลากจัดลำดับ)
 * ที่เก็บ = ui_config PLAN_PRESETS_KEY (lib/content-plan-presets) · สิทธิ์: ดู tasks.view · แก้ tasks.edit · ทุกการเปลี่ยนเขียน audit (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { PLAN_PRESETS_KEY, cleanPreset, newPresetId, normalizePlanPresets, type PlanPreset } from "@/lib/content-plan-presets";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function load(): Promise<PlanPreset[]> {
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", PLAN_PRESETS_KEY).maybeSingle();
  return normalizePlanPresets((data as { value?: unknown } | null)?.value ?? null);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  return NextResponse.json({ data: await load(), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let body: { action?: string; id?: string; ids?: unknown; preset?: Record<string, unknown> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const before = await load();
  const now = new Date().toISOString();
  let by: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); by = user?.email ?? null; } catch { /* ไม่มีตัวตน */ }
  let next = before.map((p) => ({ ...p }));
  let target: PlanPreset | null = null, old: PlanPreset | null = null;

  if (body.action === "save") {
    const id = String(body.preset?.id ?? "").trim() || newPresetId();
    old = before.find((p) => p.id === id) ?? null;
    const clean = cleanPreset({ ...body.preset, id, sort_order: old?.sort_order ?? (before.length ? Math.max(...before.map((p) => p.sort_order)) + 1 : 0), deleted_at: old?.deleted_at ?? null });
    if (!clean) return NextResponse.json({ error: "ใส่ชื่อชุดก่อน" }, { status: 400 });
    if (!clean.post_types.length && !clean.platforms.length) return NextResponse.json({ error: "เลือกประเภทหรือช่องทางอย่างน้อย 1 อย่าง" }, { status: 400 });
    if (before.some((p) => p.id !== id && !p.deleted_at && p.name.trim().toLowerCase() === clean.name.toLowerCase()))
      return NextResponse.json({ error: `มีชุดชื่อ "${clean.name}" แล้ว` }, { status: 400 });
    target = { ...clean, updated_at: now, updated_by: by };
    next = old ? next.map((p) => (p.id === id ? target! : p)) : [...next, target];
  } else if (body.action === "remove" || body.action === "restore") {
    old = before.find((p) => p.id === body.id) ?? null;
    if (!old) return NextResponse.json({ error: "ไม่พบชุดนี้" }, { status: 404 });
    target = { ...old, deleted_at: body.action === "remove" ? now : null, updated_at: now, updated_by: by };
    next = next.map((p) => (p.id === old!.id ? target! : p));
  } else if (body.action === "reorder") {
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
    if (!ids.length) return NextResponse.json({ error: "ต้องส่งลำดับมา" }, { status: 400 });
    const rank = new Map(ids.map((id, i) => [id, i]));
    next = next.map((p) => ({ ...p, sort_order: rank.has(p.id) ? rank.get(p.id)! : ids.length + p.sort_order })).sort((a, b) => a.sort_order - b.sort_order).map((p, i) => ({ ...p, sort_order: i }));
  } else {
    return NextResponse.json({ error: "action ต้องเป็น save / remove / restore / reorder" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { error } = await admin.from("ui_config").upsert({ key: PLAN_PRESETS_KEY, value: { items: next }, updated_at: now }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกชุดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  const strip = (p: PlanPreset | null) => (p ? { name: p.name, name_en: p.name_en ?? null, post_types: p.post_types.join(","), platforms: p.platforms.join(","), time: p.time ?? null, deleted: !!p.deleted_at } : {});
  await writeAuditFor(request, admin, {
    action: body.action === "remove" ? "delete" : body.action === "restore" ? "restore" : body.action === "reorder" ? "reorder" : old ? "update" : "create",
    entityType: "content_plan_preset", entityId: null,
    metadata: body.action === "reorder"
      ? { op: "reorder", order: next.map((p) => p.name) }
      : { op: body.action, id: target?.id, name: target?.name, changes: auditDiff(strip(old), strip(target)) },
  });
  return NextResponse.json({ data: next, error: null });
}
