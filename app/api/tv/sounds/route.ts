/**
 * 🔊 เสียงทีวีโรงงาน — /api/tv/sounds   (ตาราง erp_tv_sounds · ตัวอ่าน/บันทึก = ของกลาง lib/sound-slot-server)
 *
 * GET                (tv.manage)                 → { sounds: SoundSlotMeta[] }   (ไม่มีตัวไฟล์)
 * GET ?key=<ช่อง>    (tv.manage หรือ โทเคนทีวี)  → { key, audio, updated_at }   (ทีวีเก็บแคชตาม updated_at)
 *        โทเคน = อ่านไฟล์เสียงอย่างเดียว (header x-tv-key หรือ ?k=) — ไม่มีเส้นไหนให้โทเคนเขียนข้อมูล
 * PUT { key, volume?, audio?: dataURL|null, audio_name?, duration_ms?, restore_prev?: true }   (tv.manage)
 *        key = new / done / alert / stale หรือ "<ชนิด>@<แผนก>" · ไฟล์ ≤5 วิ · audit "tv.sound_update"
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { clientIp, hitRateLimit } from "@/lib/rate-limit";
import { reqT } from "@/lib/lang-server";
import { parseTvSoundKey, TV_SOUND_INFO, TV_SOUND_MAX_SEC } from "@/lib/tv-dashboard";
import { deptByKey } from "@/lib/dept-status";
import { deviceByToken, TV_SOUND_TABLE } from "@/lib/tv-dashboard-server";
import { getSoundAudio, listSoundSlots, putSoundSlot } from "@/lib/sound-slot-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const admin = supabaseAdmin();
  const sp = request.nextUrl.searchParams;
  const key = sp.get("key");
  const token = sp.get("k") ?? request.headers.get("x-tv-key") ?? "";

  if (key) {
    if (!parseTvSoundKey(key)) return NextResponse.json({ error: t("ไม่รู้จักเสียงนี้", "Unknown sound") }, { status: 400, headers: NO_STORE });
    if (token) {
      if (!(await hitRateLimit("tv-sound:ip", clientIp(request) || "none", 60, 60))) return NextResponse.json({ error: "เรียกถี่เกินไป รอสักครู่" }, { status: 429, headers: NO_STORE });
      const { device, state } = await deviceByToken(admin, token);
      if (!device) return NextResponse.json({ error: "ลิงก์ทีวีไม่ถูกต้อง", code: state }, { status: state === "revoked" ? 403 : 401, headers: NO_STORE });
    } else {
      const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
    }
    const r = await getSoundAudio(admin, TV_SOUND_TABLE, key);
    if (!r) return NextResponse.json({ error: t("โหลดเสียงไม่สำเร็จ", "Couldn't load the sound") }, { status: 500, headers: NO_STORE });
    return NextResponse.json({ key, audio: r.audio, updated_at: r.updated_at, error: null }, { headers: NO_STORE });
  }

  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const sounds = await listSoundSlots(admin, TV_SOUND_TABLE);
  if (!sounds) return NextResponse.json({ sounds: [], error: t("โหลดชุดเสียงไม่สำเร็จ", "Couldn't load the sound set") }, { status: 500, headers: NO_STORE });
  return NextResponse.json({ sounds, error: null }, { headers: NO_STORE });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parseTvSoundKey(body.key);
  if (!parsed) return NextResponse.json({ error: t("ไม่รู้จักเสียงนี้", "Unknown sound") }, { status: 400 });
  const actor = await requestActor(supabaseFromRequest(request));
  const label = `${TV_SOUND_INFO[parsed.kind].label}${parsed.dept ? ` · ${deptByKey(parsed.dept)?.label ?? parsed.dept}` : " · ทุกแผนก"}`;
  const r = await putSoundSlot(admin, {
    table: TV_SOUND_TABLE, key: String(body.key), body, maxSec: TV_SOUND_MAX_SEC, actor: { id: actor.id, name: actor.name }, t,
    audit: { action: "tv.sound_update", entityType: "tv_sound", label },
  });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, ...(r.unchanged ? { unchanged: true } : {}), error: null });
}
