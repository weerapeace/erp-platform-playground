/**
 * 🛋️ แอปจัดร้าน — ผังเดียว
 * GET    /api/shop-planner/<id>                 → { data: ผังเต็ม + versions (ไม่มี data ของแต่ละเวอร์ชัน) }
 * GET    /api/shop-planner/<id>?version=<vid>   → { data: { version, label, data } } ข้อมูลผังของเวอร์ชันนั้น (ไว้ "เปิดเวอร์ชันนี้")
 * PATCH  /api/shop-planner/<id>                 → { data?, label?, base_version?, name?, branch?, note?, is_active? }
 *          ส่ง data = บันทึกผัง → เวอร์ชันใหม่ (base_version ไม่ตรงของล่าสุด = มีคนบันทึกแทรก → 409 ไม่ทับ)
 *          is_active:true = กู้คืนจากถังขยะ
 * DELETE /api/shop-planner/<id>                 → ย้ายเข้าถังขยะ · ?hard=1 = ลบถาวร (เฉพาะของในถังขยะ · เวอร์ชันหายตาม)
 * สิทธิ์ view / edit · audit ทุกการเขียน (changes: จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { cleanPlanData, cleanPlanMeta, planLabel, SHOP_PLANNER_EDIT, SHOP_PLANNER_VIEW, type PlanData } from "@/lib/shop-planner";
import { bad, UUID } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };

async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from("shop_plans").select("*").eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}

/** สรุปความต่างของผัง 2 ชุดเป็นภาษาคน (ลง audit) */
function planDiffText(a: PlanData | null, b: PlanData): string[] {
  if (!a) return [`วาง ${b.items.length} ชิ้น`];
  const out: string[] = [];
  if (a.room.w !== b.room.w || a.room.d !== b.room.d || a.room.h !== b.room.h) out.push(`ห้อง ${a.room.w}×${a.room.d}×${a.room.h} → ${b.room.w}×${b.room.d}×${b.room.h} ซม.`);
  const ida = new Map(a.items.map((i) => [i.id, i])), idb = new Map(b.items.map((i) => [i.id, i]));
  const added = b.items.filter((i) => !ida.has(i.id)), removed = a.items.filter((i) => !idb.has(i.id));
  const changed = b.items.filter((i) => { const o = ida.get(i.id); return o && JSON.stringify(o) !== JSON.stringify(i); });
  if (added.length) out.push(`เพิ่ม ${added.length} ชิ้น (${added.slice(0, 5).map((i) => i.name).join(", ")}${added.length > 5 ? "…" : ""})`);
  if (removed.length) out.push(`เอาออก ${removed.length} ชิ้น (${removed.slice(0, 5).map((i) => i.name).join(", ")}${removed.length > 5 ? "…" : ""})`);
  if (changed.length) out.push(`ย้าย/แก้ ${changed.length} ชิ้น`);
  if (a.openings.length !== b.openings.length || JSON.stringify(a.openings) !== JSON.stringify(b.openings)) out.push("แก้ประตู/หน้าต่าง");
  return out.length ? out : ["ไม่มีการเปลี่ยนแปลงในผัง"];
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_VIEW); if (denied) return denied;
  const plan = await load(ctx);
  if (!plan) return bad("ไม่พบผังนี้", 404);
  const admin = supabaseAdmin();
  const vid = new URL(request.url).searchParams.get("version");
  if (vid) {
    if (!UUID.test(vid)) return bad("ไม่พบเวอร์ชันนี้", 404);
    const { data: v } = await admin.from("shop_plan_versions").select("id, version, label, data, created_by, created_at").eq("id", vid).eq("plan_id", plan.id as string).maybeSingle();
    if (!v) return bad("ไม่พบเวอร์ชันนี้", 404);
    const c = cleanPlanData(v.data);
    return NextResponse.json({ data: { ...v, data: c.ok ? c.data : null }, error: null });
  }
  const { data: versions } = await admin.from("shop_plan_versions").select("id, version, label, item_count, created_by, created_at")
    .eq("plan_id", plan.id as string).order("version", { ascending: false }).limit(200);
  const c = cleanPlanData(plan.data);
  return NextResponse.json({ data: { ...plan, data: c.ok ? c.data : null, versions: versions ?? [] }, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบผังนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const meta = cleanPlanMeta(body, true);
  if (!meta.ok) return bad(meta.error);
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  const out: Record<string, unknown> = { ...meta.patch, updated_at: now, updated_by: actor.name };
  if (meta.patch.is_active === true) out.deleted_at = null;
  if (meta.patch.is_active === false) out.deleted_at = now;

  let diff: string[] | null = null;
  let newVersion: number | null = null;
  if (body.data !== undefined) {
    const c = cleanPlanData(body.data);
    if (!c.ok) return bad(c.error);
    const cur = Number(before.version ?? 0);
    if (typeof body.base_version === "number" && body.base_version !== cur) {
      return bad(`มีคนบันทึกผังนี้แทรก (เวอร์ชัน ${cur}) — เปิดผังใหม่เพื่อดูของล่าสุดก่อน งานของคุณยังอยู่ในหน้าจอ`, 409);
    }
    const prev = cleanPlanData(before.data);
    diff = planDiffText(prev.ok ? prev.data : null, c.data);
    newVersion = cur + 1;
    out.data = c.data;
    out.version = newVersion;
    out.__label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 120) : null;
  }

  // กันบันทึกชนกัน: อัปเดตเฉพาะถ้าเวอร์ชันยังเป็นของเดิม · แล้วค่อยเก็บเวอร์ชัน
  const verLabel = (out.__label as string | null | undefined) ?? null;
  delete out.__label;
  let q = admin.from("shop_plans").update(out).eq("id", before.id as string);
  if (newVersion !== null) q = q.eq("version", Number(before.version ?? 0));
  const { data, error } = await q.select("*").maybeSingle();
  if (error) return bad(friendlyDbError(error.message));
  if (!data) return bad("มีคนบันทึกผังนี้แทรก — เปิดผังใหม่เพื่อดูของล่าสุดก่อน", 409);
  if (newVersion !== null) {
    const pd = out.data as PlanData;
    await admin.from("shop_plan_versions").insert({ plan_id: before.id, version: newVersion, label: verLabel, data: pd, item_count: pd.items.length, created_by: actor.name });
  }

  const action = meta.patch.is_active === true && before.is_active === false ? "restore"
    : meta.patch.is_active === false && before.is_active ? "archive" : "update";
  await writeAuditFor(request, admin, {
    action, entityType: "shop_plans", entityId: before.id as string,
    metadata: {
      name: planLabel(data), ...auditChangeMeta(before, meta.patch),
      ...(diff ? { version: newVersion, plan_changes: diff } : {}),
    },
  });
  const c = cleanPlanData(data.data);
  return NextResponse.json({ data: { ...data, data: c.ok ? c.data : null }, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบผังนี้", 404);
  const hard = new URL(request.url).searchParams.get("hard") === "1";
  const admin = supabaseAdmin();
  const name = planLabel(before);
  if (hard) {
    if (before.is_active) return bad("ลบถาวรได้เฉพาะผังที่อยู่ในถังขยะ — ย้ายเข้าถังขยะก่อน", 409);
    const { error } = await admin.from("shop_plans").delete().eq("id", before.id as string);
    if (error) return bad(friendlyDbError(error.message));
    await writeAuditFor(request, admin, { action: "delete", entityType: "shop_plans", entityId: before.id as string, metadata: { hard: true, name, snapshot: { name, branch: before.branch, version: before.version, data: before.data } } });
    return NextResponse.json({ id: before.id, error: null });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from("shop_plans").update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", before.id as string);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, { action: "archive", entityType: "shop_plans", entityId: before.id as string, metadata: { hard: false, name } });
  return NextResponse.json({ id: before.id, error: null });
}
