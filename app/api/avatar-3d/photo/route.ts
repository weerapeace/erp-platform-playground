/**
 * /api/avatar-3d/photo — ใช้ตัวละคร 3D ของฉันเป็นรูปโปรไฟล์ (user_profiles.avatar_3d + avatar_url)
 *   POST (form)   photo (วงกลม มีพื้นหลัง) · half (ครึ่งตัว พื้นใส ใช้ในผัง) · face (วงเล็ก) + meta { crop, yaw, zoom, bg, sig, follow } · auto=1 = ถ่ายใหม่ตามตัวที่แก้ (เฉพาะตอนใช้รูป 3D อยู่)
 *   PATCH { on }  false = กลับไปใช้รูปเดิม (จิบิ 2D/รูปถ่ายก่อนหน้า) · true = เอารูป 3D กลับ (ปุ่มย้อนกลับ)
 *   ตอนใช้รูป 3D: avatar_config.use_as_photo = false (ชุดเทศกาลไม่เปลี่ยนรูปนี้) และจำของเดิมไว้ใน prev_photo / prev_chibi
 *   รายชื่อ/ผังพนักงานอ่านรูปที่เก็บไว้ ไม่โหลดหน้า 3D · ลงประวัติทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn } from "@/lib/api-auth";
import { reqT } from "@/lib/lang-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { r2MoveToTrash, r2PutObject } from "@/lib/r2";
import { activeAvatar3d, isA3dPicKey, normalizeShot, readAvatar3d, type Avatar3dPhoto } from "@/lib/avatar3d";
import { isMissingDb } from "@/lib/avatar3d-server";
import { photoOff, photoOn, type ProfileForPhoto } from "@/lib/avatar3d-photo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status = 400, code?: string) => NextResponse.json({ data: null, error, ...(code ? { code } : {}) }, { status });
const MAX = 1024 * 1024;
type Admin = ReturnType<typeof supabaseAdmin>;

/** ชนิดรูปจากหัวไฟล์จริง (ไม่เชื่อชื่อ/ชนิดที่ส่งมา) */
function picType(b: Uint8Array): "webp" | "png" | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  const s = String.fromCharCode(...b.subarray(0, 12));
  return s.startsWith("RIFF") && s.endsWith("WEBP") ? "webp" : null;
}

async function load(request: NextRequest): Promise<{ res: NextResponse } | { user: { id: string; email?: string }; admin: Admin; prof: ProfileForPhoto }> {
  const t = reqT(request);
  const gate = requireSignedIn(request); if (gate) return { res: gate };
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return { res: err(t("กรุณาเข้าสู่ระบบ", "Please sign in"), 401) };
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("user_profiles").select("avatar_url,avatar_config,avatar_season_photo,avatar_3d").eq("id", user.id).maybeSingle();
  if (error) return { res: isMissingDb(error) ? err(t("ยังไม่ได้เปิดที่เก็บในฐานข้อมูล", "Account storage isn't open yet"), 503, "off") : err(t("โหลดข้อมูลผู้ใช้ไม่สำเร็จ", "Couldn't load your profile"), 500) };
  if (!data) return { res: err(t("ไม่พบข้อมูลผู้ใช้", "Profile not found"), 404) };
  return { user, admin, prof: data as ProfileForPhoto };
}

async function store(t: ReturnType<typeof reqT>, o: { user: { id: string; email?: string }; admin: Admin; prof: ProfileForPhoto }, patch: Partial<ProfileForPhoto>, quiet = false) {
  const { error } = await o.admin.from("user_profiles").update(patch).eq("id", o.user.id);
  if (error) return err(t("บันทึกไม่สำเร็จ", "Couldn't save"), 500);
  const slim = (p: Partial<ProfileForPhoto>) => {
    const a = readAvatar3d(p.avatar_3d);
    return {
      ...("avatar_url" in patch ? { avatar_url: p.avatar_url ?? null } : {}),
      ...("avatar_config" in patch ? { use_as_photo: p.avatar_config?.use_as_photo === true } : {}),
      ...("avatar_season_photo" in patch ? { avatar_season_photo: p.avatar_season_photo ?? null } : {}),
      ...("avatar_3d" in patch ? { avatar_3d_on: a?.on === true, avatar_3d_crop: a?.crop ?? null, avatar_3d_follow: a?.follow ?? null } : {}),
    };
  };
  if (!quiet) await writeAudit(o.admin, { action: "update", entityType: "user_profiles", entityId: o.user.id, actorId: o.user.id, actorName: o.user.email ?? null, metadata: { what: "avatar_3d", changes: auditDiff(slim(o.prof), slim({ ...o.prof, ...patch })) } });
  const after = { ...o.prof, ...patch };
  return NextResponse.json({ data: { avatar_url: after.avatar_url ?? null, photo: activeAvatar3d(after.avatar_3d, after.avatar_url), use_as_photo: after.avatar_config?.use_as_photo === true }, error: null });
}

export async function POST(request: NextRequest) {
  const t = reqT(request);
  const o = await load(request); if ("res" in o) return o.res;
  const fd = await request.formData().catch(() => null);
  if (!fd) return err(t("ข้อมูลไม่ถูกต้อง", "Invalid data"));
  const auto = fd.get("auto") === "1", cur = activeAvatar3d(o.prof.avatar_3d, o.prof.avatar_url);
  if (auto && !(cur && cur.follow)) return err(t("ตอนนี้ไม่ได้ใช้รูป 3D เป็นรูปโปรไฟล์", "The 3D picture isn't your profile picture right now"), 409, "not_active");
  let meta: Record<string, unknown>; try { meta = JSON.parse(String(fd.get("meta") ?? "{}")); } catch { return err(t("ข้อมูลไม่ถูกต้อง", "Invalid data")); }

  const base = `avatars/3d-${crypto.randomUUID()}`, keys = {} as Record<"photo" | "half" | "face", string>, put: { key: string; buf: Uint8Array; type: string }[] = [];
  for (const k of ["photo", "half", "face"] as const) {
    const f = fd.get(k);
    if (!(f instanceof File) || !f.size || f.size > MAX) return err(t("รูปไม่ถูกต้องหรือใหญ่เกินไป", "The picture is invalid or too large"));
    const buf = new Uint8Array(await f.arrayBuffer()), type = picType(buf);
    if (!type) return err(t("รูปไม่ถูกต้อง", "Invalid picture"));
    keys[k] = `${base}-${k[0]}.${type}`;
    put.push({ key: keys[k], buf, type: `image/${type}` });
  }
  try { await Promise.all(put.map((p) => r2PutObject(p.key, p.buf, p.type))); }
  catch { return err(t("ส่งรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't upload the picture. Try again."), 502); }

  const next: Omit<Avatar3dPhoto, "on" | "prev_photo" | "prev_chibi"> = {
    ...normalizeShot(meta), photo_key: keys.photo, half_key: keys.half, face_key: keys.face,
    sig: typeof meta.sig === "string" ? meta.sig.slice(0, 40) : "", follow: meta.follow !== false,
  };
  const { patch, trash } = photoOn(o.prof, next, Date.now());
  const res = await store(t, o, patch, auto);   // ถ่ายใหม่ตามตัวที่แก้ = ไม่จดประวัติซ้ำ (การแก้ตัวละครจดอยู่แล้ว)
  if (res.ok) for (const k of trash) if (isA3dPicKey(k)) await r2MoveToTrash(k).catch(() => null);
  return res;
}

export async function PATCH(request: NextRequest) {
  const t = reqT(request);
  const o = await load(request); if ("res" in o) return o.res;
  const body = (await request.json().catch(() => null)) as { on?: unknown; follow?: unknown } | null;
  if (typeof body?.on === "boolean") {
    const saved = readAvatar3d(o.prof.avatar_3d);
    if (!saved) return err(t("ยังไม่เคยใช้รูปจากตัวละคร 3D", "You haven't used a 3D character picture yet"));
    if (!body.on) return activeAvatar3d(o.prof.avatar_3d, o.prof.avatar_url) ? store(t, o, photoOff(o.prof, saved)) : err(t("ตอนนี้ไม่ได้ใช้รูป 3D เป็นรูปโปรไฟล์", "The 3D picture isn't your profile picture right now"), 409, "not_active");
    return store(t, o, photoOn(o.prof, saved, Date.now()).patch);
  }
  return err(t("ไม่รู้จักคำสั่งนี้", "Unknown command"));
}
