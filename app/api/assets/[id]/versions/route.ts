/**
 * GET  /api/assets/[id]/versions — ประวัติเวอร์ชันไฟล์ (ต้นฉบับที่ถูกแทนที่/ย่อไซส์)
 * POST /api/assets/[id]/versions — กู้คืน { version_id } → เขียนไฟล์เวอร์ชันนั้นกลับลง key เดิม (ลิงก์เดิมใช้ได้)
 * ของกลาง: lib/asset-file-versions-server · ลง audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { r2ImageUrl } from "@/lib/r2-image";
import { listAssetFileVersions, restoreAssetFileVersion } from "@/lib/asset-file-versions-server";
import { actorId } from "../../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  const { id } = await ctx.params;
  const list = await listAssetFileVersions(supabaseAdmin(), id);
  return NextResponse.json({ data: list.map((v) => ({ ...v, url: v.r2_key ? r2ImageUrl(v.r2_key) : null })), error: null });
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "assets.edit");
  if (denied) return denied;
  const { id } = await ctx.params;
  let b: { version_id?: string; actor?: string };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const versionId = String(b.version_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(versionId)) return NextResponse.json({ error: "ต้องระบุเวอร์ชัน" }, { status: 400 });
  const admin = supabaseAdmin();
  const uid = await actorId(request);
  const r = await restoreAssetFileVersion(admin, id, versionId, { actorId: uid, actorName: b.actor ?? null });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  await writeAudit(admin, { action: "restore_version", entityType: "asset", entityId: id, actorId: uid, actorName: b.actor ?? null, metadata: { version_id: versionId } });
  return NextResponse.json({ ok: true, error: null });
}
