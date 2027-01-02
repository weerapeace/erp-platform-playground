/**
 * 📐 คำขอขนาดเพิ่มของเทมเพลต Photoshop
 * GET    /api/studio/size-requests        → { data: SizeRequest[], ready }  ready=false = ยังไม่มีตาราง (หน้าเว็บเก็บในเครื่องแทน)
 * POST   /api/studio/size-requests        → { template_code, size_key } ขอ (ขอซ้ำ = คืนคำขอเดิม)
 * PATCH  /api/studio/size-requests        → { id } เอาคำขอที่ยกเลิกกลับมา (ปุ่มย้อนกลับ)
 * DELETE /api/studio/size-requests?id=x   → ยกเลิก (เก็บแถวไว้) · ของคนอื่นต้องมีสิทธิ์ studio.manage
 * สิทธิ์ studio.view (ดู) · studio.edit (ขอ/ยกเลิกของตัวเอง) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { PSD_TEMPLATES_TABLE, cleanCode } from "@/lib/studio-psd-templates";
import { requestUserId } from "@/lib/studio-psd-templates-server";
import { isMissingTable } from "@/lib/sticker-server";
import { SIZE_REQ_TABLE, isAskSize } from "@/lib/studio-size-requests";
import { loadSizeRequests } from "@/lib/studio-size-requests-server";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const fail = (e: { message: string }) => (isMissingTable(e) ? bad("ระบบขอขนาดยังไม่เปิดใช้", 503) : bad(friendlyDbError(e.message), 500));

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  try {
    const r = await loadSizeRequests(supabaseAdmin(), await requestUserId(request));
    return NextResponse.json({ data: r.rows, ready: r.ready, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const code = cleanCode(b.template_code), size = b.size_key, admin = supabaseAdmin(), uid = await requestUserId(request);
  if (!code || !isAskSize(size)) return bad("ขอขนาดนี้ไม่ได้");
  if (!uid) return bad("กรุณาเข้าสู่ระบบใหม่", 401);
  const { data: tpls } = await admin.from(PSD_TEMPLATES_TABLE).select("status, sizes").eq("code", code).eq("is_active", true);
  if (!tpls?.length) return bad("ไม่พบเทมเพลตนี้", 404);
  if ((tpls as { status: string; sizes: { key?: string }[] | null }[]).some((t) => t.status === "live" && t.sizes?.some((s) => s.key === size))) return bad("เทมเพลตนี้มีขนาดนี้แล้ว ลองรีเฟรชหน้า", 409);
  const { data, error } = await admin.from(SIZE_REQ_TABLE).insert({ template_code: code, size_key: size, requested_by: uid }).select("id").single();
  if (error?.code === "23505") {
    const { data: old } = await admin.from(SIZE_REQ_TABLE).select("id").eq("template_code", code).eq("size_key", size).eq("requested_by", uid).eq("status", "open").maybeSingle();
    return NextResponse.json({ data: old, error: null });
  }
  if (error) return fail(error);
  await writeAuditFor(request, admin, { action: "create", entityType: SIZE_REQ_TABLE, entityId: (data as { id: string }).id, metadata: { template_code: code, size_key: size } });
  return NextResponse.json({ data, error: null });
}

async function setStatus(request: NextRequest, id: unknown, from: "open" | "cancelled", to: "open" | "cancelled"): Promise<NextResponse> {
  if (!isUuid(id)) return bad("ไม่พบคำขอนี้", 404);
  const admin = supabaseAdmin(), { data: row, error: e0 } = await admin.from(SIZE_REQ_TABLE).select("id, requested_by, status, template_code, size_key").eq("id", id).maybeSingle();
  if (e0) return fail(e0);
  const r = row as { requested_by: string | null; status: string; template_code: string; size_key: string } | null;
  if (!r || r.status !== from) return bad("คำขอนี้เปลี่ยนไปแล้ว ลองรีเฟรชหน้า", 409);
  if (r.requested_by !== (await requestUserId(request)) && !(await apiCan(request, STUDIO_MANAGE))) return bad("ยกเลิกคำขอของคนอื่นได้เฉพาะหัวหน้า", 403);
  const { error } = await admin.from(SIZE_REQ_TABLE).update({ status: to }).eq("id", id).eq("status", from);
  if (error && error.code !== "23505") return fail(error);   // ขอใหม่ไปแล้ว = ไม่ต้องกู้
  await writeAuditFor(request, admin, { action: to === "open" ? "restore" : "archive", entityType: SIZE_REQ_TABLE, entityId: id, metadata: { template_code: r.template_code, size_key: r.size_key } });
  return NextResponse.json({ data: { id }, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const b = await request.json().catch(() => ({})) as { id?: unknown };
  return setStatus(request, b.id, "cancelled", "open");
}
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  return setStatus(request, new URL(request.url).searchParams.get("id"), "open", "cancelled");
}
