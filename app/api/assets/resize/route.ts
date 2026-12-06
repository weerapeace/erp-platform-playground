/**
 * GET  /api/assets/resize — ตัวเลขย่อไซส์: ประหยัดไปแล้วเท่าไร + รูปที่ใหญ่เกิน 1 MB ยังเหลือกี่ไฟล์
 * POST /api/assets/resize — ย้อนกลับทั้งชุด { batch_id } → กู้ต้นฉบับทุกไฟล์ที่ย่อแบบแทนที่ในรอบนั้น
 *   (ตัวย่อทำในเบราว์เซอร์ แล้วส่งผ่าน /api/assets/[id]/replace reason=resize — ไฟล์นี้ไม่ย่อเอง)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { batchVersions, restoreAssetFileVersion, resizeSavings } from "@/lib/asset-file-versions-server";
import { actorId } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const [saved, big] = await Promise.all([
    resizeSavings(admin),
    admin.from("assets").select("id", { count: "exact", head: true }).eq("status", "active").eq("asset_type", "image").gt("size_bytes", 1024 * 1024),
  ]);
  return NextResponse.json({ data: { ...saved, big_files: big.count ?? 0 }, error: null });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.edit");
  if (denied) return denied;
  let b: { batch_id?: string; actor?: string };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const batchId = String(b.batch_id ?? "").trim();
  if (!/^[a-z0-9-]{6,64}$/i.test(batchId)) return NextResponse.json({ error: "ต้องระบุรอบที่จะย้อน" }, { status: 400 });
  const admin = supabaseAdmin();
  const uid = await actorId(request);
  const list = await batchVersions(admin, batchId);
  let ok = 0; const failed: string[] = [];
  for (const it of list) {
    const r = await restoreAssetFileVersion(admin, it.assetId, it.versionId, { actorId: uid, actorName: b.actor ?? null });
    if (r.ok) ok++; else failed.push(it.assetId);
  }
  await writeAudit(admin, { action: "resize_undo_batch", entityType: "asset", actorId: uid, actorName: b.actor ?? null, metadata: { batch_id: batchId, restored: ok, failed: failed.length } });
  return NextResponse.json({ data: { restored: ok, failed }, error: null });
}
