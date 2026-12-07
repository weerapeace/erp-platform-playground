/**
 * 🧹 ล้างถังขยะ Vector Editor ที่ครบ 30 วัน — /api/cron/vector-trash-purge
 *   ทุกวัน (vercel.json) · ไฟล์ใน Drive ย้ายไปถังขยะของ Drive (กู้ได้อีก ~30 วันใน Drive) แล้วลบรายการออกจาก ERP
 *   รอบละไม่เกิน 40 งาน (กันเกินเวลา) · ประวัติ vector.purge by=cron ทุกงาน
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) หรือคนที่มีสิทธิ์ vector.manage (กดเอง/ทดสอบ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { writeAudit } from "@/lib/audit";
import { VECTOR_TRASH_DAYS } from "@/lib/vector-editor/shared";
import { purgeVectorFile } from "@/lib/vector-editor/server";
import { recordWorkerRun } from "@/lib/ai-office-runs";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isTrustedCron(request)) {
    const denied = await guardApi(request, "vector.manage");
    if (denied) return denied;
  }
  const admin = supabaseAdmin();
  const cutoff = new Date(Date.now() - VECTOR_TRASH_DAYS * 86_400_000).toISOString();
  const { data, error } = await admin.from("erp_vector_files").select("id").not("deleted_at", "is", null).lt("deleted_at", cutoff).order("deleted_at").limit(40);
  if (error) {
    await recordWorkerRun(admin, "vector-trash-purge", { ok: false, error: error.message });
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  let purged = 0, driveFailed = 0;
  for (const r of (data ?? []) as { id: string }[]) {
    const res = await purgeVectorFile(admin, r.id);
    if (!res.ok) continue;
    purged++; driveFailed += res.driveFailed;
    await writeAudit(admin, { action: "vector.purge", entityType: "erp_vector_files", entityId: r.id, actorName: "ระบบ (ล้างถังขยะ 30 วัน)",
      metadata: { name: res.name, by: "cron", drive_failed: res.driveFailed } });
  }
  await recordWorkerRun(admin, "vector-trash-purge", { ok: true, warn: driveFailed > 0, summary: `ล้างถังขยะ ${purged} งาน${driveFailed ? ` · ย้ายไฟล์ Drive ไม่สำเร็จ ${driveFailed} ไฟล์` : ""}` });
  return NextResponse.json({ ok: true, purged, drive_failed: driveFailed });
}
