/**
 * /api/tv/admin — ตั้งค่าทีวีโรงงาน (สิทธิ์ tv.manage) · หน้า /admin/tv
 *   GET   → ค่าตั้ง (playlist ฯลฯ) + เครื่องทีวี (รวมที่ลบไว้ในถังขยะ) + สถานะ layout ต่อแผนก
 *   PATCH { settings }                                  → บันทึกค่าตั้ง (audit changes)
 *   POST  { action:"create", name }                     → สร้างลิงก์ทีวีใหม่ (คืนโทเคนครั้งเดียว — เก็บแค่แฮช)
 *         { action:"rename"|"revoke"|"restore"|"delete"|"undelete", id, name? }
 *         { action:"rotate", id }                       → ออกลิงก์ใหม่ให้เครื่องเดิม (ลิงก์เก่าใช้ไม่ได้ทันที)
 *   ทุกการแก้ลง audit (entity tv_device / tv_settings)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { writeAudit, auditDiff } from "@/lib/audit";
import { cleanTvSettings } from "@/lib/tv-dashboard";
import { hashTvToken, loadLayoutRows, loadTvSettings, newTvToken, saveTvSettings, TV_DEVICE_COLS, type TvDevice } from "@/lib/tv-dashboard-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [settings, devices, layouts] = await Promise.all([
    loadTvSettings(admin),
    admin.from("erp_tv_devices").select(TV_DEVICE_COLS).order("created_at"),
    loadLayoutRows(admin),
  ]);
  return NextResponse.json({
    settings,
    devices: (devices.data ?? []) as TvDevice[],
    layouts: Object.fromEntries([...layouts.values()].map((r) => [r.dept_key, {
      version: r.version, published_at: r.published_at, published_by: r.published_by, updated_at: r.updated_at,
      widgets: r.published?.widgets.length ?? 0, draftChanged: JSON.stringify(r.draft) !== JSON.stringify(r.published ?? { widgets: [] }),
    }])),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const body = await request.json().catch(() => null) as { settings?: unknown } | null;
  if (!body?.settings) return bad("ไม่มีค่าตั้งที่จะบันทึก");
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const before = await loadTvSettings(admin);
  const next = cleanTvSettings(body.settings);
  await saveTvSettings(admin, next, actor.name);
  const { updated_at: _a, updated_by: _b, ...prev } = before; void _a; void _b;
  await writeAudit(admin, {
    action: "update", entityType: "tv_settings", actorId: actor.id, actorName: actor.name,
    metadata: { label: "ค่าตั้งทีวีโรงงาน", changes: auditDiff(prev as Record<string, unknown>, next as unknown as Record<string, unknown>) },
  });
  return NextResponse.json({ settings: next });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const body = await request.json().catch(() => null) as { action?: string; id?: string; name?: string } | null;
  if (!body?.action) return bad("คำสั่งไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  const audit = (action: string, id: string, meta: Record<string, unknown>) =>
    writeAudit(admin, { action, entityType: "tv_device", entityId: id, actorId: actor.id, actorName: actor.name, metadata: meta });

  if (body.action === "create") {
    const name = (body.name ?? "").trim().slice(0, 60) || "ทีวีโรงงาน";
    const token = newTvToken();
    const { data, error } = await admin.from("erp_tv_devices")
      .insert({ name, token_hash: hashTvToken(token), token_hint: token.slice(-4), created_by: actor.id })
      .select(TV_DEVICE_COLS).single();
    if (error || !data) return bad("สร้างลิงก์ทีวีไม่สำเร็จ กรุณาลองใหม่", 500);
    await audit("create", (data as TvDevice).id, { name, label: name });
    return NextResponse.json({ device: data, token });
  }

  if (!body.id) return bad("ไม่พบเครื่องทีวี");
  const { data: cur } = await admin.from("erp_tv_devices").select(TV_DEVICE_COLS).eq("id", body.id).maybeSingle();
  const d = cur as TvDevice | null;
  if (!d) return bad("ไม่พบเครื่องทีวี", 404);

  let patch: Record<string, unknown> | null = null;
  let token: string | null = null;
  switch (body.action) {
    case "rename": {
      const name = (body.name ?? "").trim().slice(0, 60);
      if (!name) return bad("กรุณาใส่ชื่อทีวี");
      patch = { name }; break;
    }
    case "revoke": patch = { revoked_at: now }; break;
    case "restore": patch = { revoked_at: null }; break;
    case "delete": patch = { deleted_at: now }; break;     // ลบแบบเก็บไว้ (ถังขยะ) — ลิงก์ใช้ไม่ได้ทันที
    case "undelete": patch = { deleted_at: null }; break;
    case "rotate": token = newTvToken(); patch = { token_hash: hashTvToken(token), token_hint: token.slice(-4), revoked_at: null }; break;
    default: return bad("คำสั่งไม่ถูกต้อง");
  }
  const { data, error } = await admin.from("erp_tv_devices").update({ ...patch, updated_at: now }).eq("id", d.id).select(TV_DEVICE_COLS).single();
  if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  const visible = Object.fromEntries(Object.entries(patch).filter(([k]) => k !== "token_hash"));
  await audit(body.action, d.id, {
    label: d.name,
    changes: auditDiff(d as unknown as Record<string, unknown>, visible),
    ...(token ? { note: "ออกลิงก์ใหม่ ลิงก์เก่าใช้ไม่ได้แล้ว" } : {}),
  });
  return NextResponse.json({ device: data, token });
}
