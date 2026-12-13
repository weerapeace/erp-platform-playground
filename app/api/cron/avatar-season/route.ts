/**
 * 🎄 คืนรูปโปรไฟล์ปกติหลังหมดเทศกาล — /api/cron/avatar-season (ทุกชั่วโมง · vercel.json)
 *
 * ช่วงเทศกาล คนที่ใช้ตัวละครเป็นรูปโปรไฟล์ได้รูปชุดเทศกาลแทนชั่วคราว (user_profiles.avatar_season_photo · lib/avatar-seasons)
 * รอบนี้ไล่ทุกคนที่ยังมีรูปเทศกาลค้าง: เทศกาลจบ/ถูกลบ/จบก่อนเวลา หรือเลิกใช้ตัวละครเป็นรูป → คืนรูปเดิม
 *   คืนเฉพาะถ้ารูปตอนนี้ยังเป็นรูปเทศกาล (เปลี่ยนรูปเองระหว่างนั้น = ไม่ทับ) · ตัวละครในผัง/หน้าอื่นกลับชุดเดิมเองอยู่แล้ว (ใส่ทับตอนแสดงผล)
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) หรือคนที่มีสิทธิ์ avatar.parts.manage (กดทดสอบเอง)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { loadActiveSeason, restoreSeasonPhoto } from "@/lib/avatar-parts-server";
import type { SeasonPhoto } from "@/lib/avatar-seasons";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isTrustedCron(request)) {
    const client = supabaseFromRequest(request);
    const { data: { user } } = await client.auth.getUser();
    if (!user) return NextResponse.json({ data: null, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
    const { data: can } = await client.rpc("erp_can", { p_permission: "avatar.parts.manage" });
    if (can !== true) return NextResponse.json({ data: null, error: "ไม่มีสิทธิ์ (avatar.parts.manage)" }, { status: 403 });
  }
  const admin = supabaseAdmin();
  try {
    const [{ season }, { data, error }] = await Promise.all([
      loadActiveSeason(admin),
      admin.from("user_profiles").select("id,avatar_url,avatar_config,avatar_season_photo").not("avatar_season_photo", "is", null),
    ]);
    if (error) throw new Error(error.message);
    let restored = 0;
    for (const r of (data ?? []) as { id: string; avatar_url: string | null; avatar_config: { use_as_photo?: boolean } | null; avatar_season_photo: SeasonPhoto }[]) {
      const sp = r.avatar_season_photo;
      const still = season && sp.sid === season.season.id && sp.occ === season.window.occ && r.avatar_config?.use_as_photo === true;
      if (still) continue;
      await restoreSeasonPhoto(admin, r.id, sp, r.avatar_url);
      restored++;
    }
    const summary = `${season ? `เทศกาล ${season.season.name_th}` : "ไม่มีเทศกาล"} · คืนรูปเดิม ${restored} คน`;
    await recordWorkerRun(admin, "avatar-season", { ok: true, summary });
    return NextResponse.json({ data: { restored, active: season?.season.id ?? null }, error: null });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await recordWorkerRun(admin, "avatar-season", { ok: false, error: msg });
    return NextResponse.json({ data: null, error: msg }, { status: 500 });
  }
}
