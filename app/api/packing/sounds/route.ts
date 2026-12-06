/**
 * 🔊 ชุดเสียงสถานีแพ็ค (ใช้ร่วมทุกโต๊ะ) — /api/packing/sounds   (กติกา lib/packing-sound · ตาราง packing_sounds)
 *
 * GET               (packing.pack)   → { sounds: [{ key, volume, audio_name, duration_ms, has_audio, has_prev, prev_audio_name, updated_at, updated_by_name }], can_manage }
 * GET ?key=<เสียง>  (packing.pack)   → { key, audio, updated_at }   (data URL · เครื่องเก็บแคชตาม updated_at)
 * PUT { key, volume?, audio?: dataURL|null, audio_name?, duration_ms?, restore_prev?: true }   (packing.manage)
 *        audio = null → คืนเสียงเดิมของระบบ · ไฟล์ก่อนหน้าเก็บไว้ใน prev_* (ย้อนได้ด้วย restore_prev = สลับกับเสียงปัจจุบัน)
 *        audit "packing.sound_update" (ไม่เก็บตัวไฟล์ในประวัติ เก็บแค่ชื่อไฟล์)
 *   ตัวอ่าน/บันทึกจริง = ของกลาง lib/sound-slot-server (ทีวีโรงงานใช้ตัวเดียวกัน)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { isPackSound, SOUND_MAX_SEC } from "@/lib/packing-sound";
import { getSoundAudio, listSoundSlots, putSoundSlot } from "@/lib/sound-slot-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function whoAmI(request: Request, admin: ReturnType<typeof supabaseAdmin>): Promise<{ id: string | null; name: string | null }> {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return { id: null, name: null };
    const { data } = await admin.from("user_profiles").select("display_name, username, email").eq("id", user.id).maybeSingle();
    const p = data as { display_name?: string; username?: string; email?: string } | null;
    return { id: user.id, name: p?.display_name || p?.username || p?.email || user.email || null };
  } catch { return { id: null, name: null }; }
}

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.pack"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const key = new URL(request.url).searchParams.get("key");
  if (key) {
    if (!isPackSound(key)) return NextResponse.json({ error: t("ไม่รู้จักเสียงนี้", "Unknown sound") }, { status: 400 });
    const r = await getSoundAudio(admin, "packing_sounds", key);
    if (!r) return NextResponse.json({ error: t("โหลดเสียงไม่สำเร็จ", "Couldn't load the sound") }, { status: 500 });
    return NextResponse.json({ key, audio: r.audio, updated_at: r.updated_at, error: null }, { headers: noStore });
  }
  const sounds = await listSoundSlots(admin, "packing_sounds");
  if (!sounds) return NextResponse.json({ sounds: [], error: t("โหลดชุดเสียงไม่สำเร็จ", "Couldn't load the sound set") }, { status: 500 });
  return NextResponse.json({ sounds, can_manage: await apiCan(request, "packing.manage"), error: null }, { headers: noStore });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.manage"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (!isPackSound(body.key)) return NextResponse.json({ error: t("ไม่รู้จักเสียงนี้", "Unknown sound") }, { status: 400 });
  const r = await putSoundSlot(admin, {
    table: "packing_sounds", key: body.key, body, maxSec: SOUND_MAX_SEC, actor: await whoAmI(request, admin), t,
    audit: { action: "packing.sound_update", entityType: "packing_sounds" },
  });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, ...(r.unchanged ? { unchanged: true } : {}), error: null });
}
