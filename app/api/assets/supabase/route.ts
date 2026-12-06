/**
 * /api/assets/supabase — คลังไฟล์กลาง › ที่มา "Supabase" (เฉพาะแอดมิน = assets.manage · เจ้าของเลือก 2026-12-06)
 *   GET              ภาพรวมทุกพื้นที่ (bucket): จำนวนไฟล์ · ขนาด · อัปล่าสุด · ไม่มีใครใช้ · ถังขยะ · โน้ต + กราฟเติบโตรายเดือน + ที่อื่น (R2/Drive)
 *   GET ?bucket=x    รายการไฟล์ในพื้นที่นั้น (รวมถังขยะ) พร้อม "ใช้ที่ไหน"
 *   PATCH            แก้โน้ตของพื้นที่ { bucket, note } → ui_config key supabase_storage_notes + audit
 * อ่านสดทุกครั้ง (ไม่มีดัชนี) · ตัว logic: lib/supabase-storage(-server).ts · ย้ายลงถัง/กู้/ลบถาวร/ลิงก์ชั่วคราว: ./files
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { loadOtherStorageUsage } from "@/lib/storage-usage-server";
import { buildSbFiles, listBucketFiles, loadSbUsageMap } from "@/lib/supabase-storage-server";
import { monthlyGrowth, SB_NOTE_MAX, SB_NOTES_KEY, type SbArea, type SbNote } from "@/lib/supabase-storage";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Notes = Record<string, SbNote>;

async function loadNotes(admin: ReturnType<typeof supabaseAdmin>): Promise<Notes> {
  const { data } = await admin.from("ui_config").select("value").eq("key", SB_NOTES_KEY).maybeSingle();
  return ((data?.value as Notes | undefined) ?? {});
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const only = new URL(request.url).searchParams.get("bucket");

  try {
    const { data: buckets, error: bErr } = await admin.storage.listBuckets();
    if (bErr) throw new Error(bErr.message);
    const list = (buckets ?? []).filter((b) => !only || b.id === only);
    if (only && !list.length) return NextResponse.json({ error: "ไม่พบพื้นที่นี้ใน Supabase" }, { status: 404 });

    const [listed, usage] = await Promise.all([
      Promise.all(list.map(async (b) => ({ b, ...(await listBucketFiles(admin, b.id)) }))),
      loadSbUsageMap(admin),
    ]);

    if (only) {
      const one = listed[0];
      return NextResponse.json({ bucket: one.b.id, files: buildSbFiles(one.b.id, one.files, usage), truncated: one.truncated });
    }

    const [notes, others, r2cfg] = await Promise.all([
      loadNotes(admin),
      loadOtherStorageUsage(admin),
      admin.from("ui_config").select("value").eq("key", "r2_storage_usage").maybeSingle(),
    ]);

    const allLive: { created_at: string | null; size: number }[] = [];
    const areas: SbArea[] = listed.map(({ b, files }) => {
      const built = buildSbFiles(b.id, files, usage);
      const live = built.filter((f) => !f.trashed_at);
      allLive.push(...live);
      const subs = new Map<string, { files: number; bytes: number }>();
      for (const f of live) { const s = subs.get(f.sub) ?? { files: 0, bytes: 0 }; s.files += 1; s.bytes += f.size; subs.set(f.sub, s); }
      const unused = live.filter((f) => f.usages && f.usages.length === 0);
      return {
        bucket: b.id,
        public: !!b.public,
        files: live.length,
        bytes: live.reduce((s, f) => s + f.size, 0),
        last_upload: live.reduce<string | null>((m, f) => (f.created_at && (!m || f.created_at > m) ? f.created_at : m), null),
        unused: unused.length,
        unused_bytes: unused.reduce((s, f) => s + f.size, 0),
        trash: built.length - live.length,
        subs: [...subs.entries()].map(([sub, v]) => ({ sub, ...v })).sort((a, z) => z.bytes - a.bytes),
        note: notes[b.id] ?? null,
      };
    }).sort((a, z) => z.bytes - a.bytes || a.bucket.localeCompare(z.bucket));

    const r2 = r2cfg.data?.value as { total_bytes?: number; total_objects?: number; computed_at?: string } | undefined;
    return NextResponse.json({
      areas,
      growth: monthlyGrowth(allLive),
      total_bytes: areas.reduce((s, a) => s + a.bytes, 0),
      total_files: areas.reduce((s, a) => s + a.files, 0),
      r2: r2 ? { total_bytes: r2.total_bytes ?? 0, total_objects: r2.total_objects ?? 0, computed_at: r2.computed_at ?? null } : null,
      drive: others.drive,
    });
  } catch (e) {
    console.error("[assets/supabase] GET:", (e as Error).message);
    return NextResponse.json({ error: "อ่านรายชื่อไฟล์จาก Supabase ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as { bucket?: unknown; note?: unknown };
  const bucket = typeof body.bucket === "string" ? body.bucket.trim() : "";
  const text = typeof body.note === "string" ? body.note.trim().slice(0, SB_NOTE_MAX) : "";
  if (!bucket) return NextResponse.json({ error: "ไม่ได้ระบุพื้นที่" }, { status: 400 });

  const { data: buckets } = await admin.storage.listBuckets();
  if (!(buckets ?? []).some((b) => b.id === bucket)) return NextResponse.json({ error: "ไม่พบพื้นที่นี้ใน Supabase" }, { status: 404 });

  let by: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); by = (user?.user_metadata?.full_name as string | undefined) ?? user?.email ?? null; } catch { /* ไม่มีตัวตน */ }

  const notes = await loadNotes(admin);
  const before = notes[bucket]?.text ?? "";
  if (text) notes[bucket] = { text, by, at: new Date().toISOString() };
  else delete notes[bucket];
  const { error } = await admin.from("ui_config").upsert({ key: SB_NOTES_KEY, value: notes, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกโน้ตไม่สำเร็จ" }, { status: 500 });

  await writeAuditFor(request, admin, {
    action: "update", entityType: "supabase_storage_area",
    metadata: { bucket, changes: auditDiff({ note: before }, { note: text }) },
  });
  return NextResponse.json({ note: notes[bucket] ?? null });
}
