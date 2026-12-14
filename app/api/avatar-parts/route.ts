/**
 * /api/avatar-parts — คลังชิ้นส่วนตัวละครจิบิ (ของกลาง components/avatar-maker)
 *   GET              ชิ้นที่อนุมัติแล้ว + ชิ้นที่ฉันส่ง · ?scope=manage (สิทธิ์ avatar.parts.manage) = ทุกสถานะ
 *   POST (form)      ส่งชิ้นใหม่ (พนักงานทุกคน) → รออนุมัติ · file = ชิ้นที่ตัดแล้ว 362×620 PNG · source = รูปต้นฉบับ (ไม่บังคับ)
 *   PATCH (json|form) action: edit · approve · reject · trash · restore · reorder
 * ไม่มีลบถาวร — ลบ = ย้ายไปถังขยะ กู้คืนได้ · ทุกการกระทำลง audit log
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { r2PutObject } from "@/lib/r2";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { AVATAR_GENDERED, cleanHiddenBuiltins, isLayerCat, normalizePartLayer, partGenderOf, type AvatarCategory } from "@/lib/avatar-parts";

/** ลำดับชั้นจากฟอร์ม (JSON · ว่าง = ตามหมวด) */
const layerOf = (v: unknown) => { if (typeof v !== "string" || !v) return undefined; try { return normalizePartLayer(JSON.parse(v)); } catch { return normalizePartLayer(v); } };
import { clampDark, isColourMode, normalizeZoneInfo } from "@/lib/avatar-zones";
import { AVATAR_PART_COLS, type AvatarPartRow } from "@/lib/avatar-parts-server";

const CATS: AvatarCategory[] = ["hair", "eyes", "brows", "mouth", "hat", "facc", "outfit", "held"];
const MAX_CUT = 3 * 1024 * 1024, MAX_SRC = 10 * 1024 * 1024, MAX_ZONES = 1024 * 1024;

async function who(request: NextRequest) {
  const client = supabaseFromRequest(request);
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const { data: can } = await client.rpc("erp_can", { p_permission: "avatar.parts.manage" });
  const admin = supabaseAdmin();
  const { data: prof } = await admin.from("user_profiles").select("display_name").eq("id", user.id).maybeSingle();
  const name = (prof as { display_name?: string | null } | null)?.display_name || user.email || "";
  return { id: user.id, name, manage: can === true, admin };
}
/** ชิ้นตั้งต้นที่แอดมินซ่อน — china_app_settings sval = ["หมวด:id", …] · อ่านไม่ได้ = ไม่ซ่อนอะไร */
const HIDDEN_KEY = "avatar.hidden_builtin";
type Admin = ReturnType<typeof supabaseAdmin>;
async function readHidden(admin: Admin): Promise<string[]> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", HIDDEN_KEY).maybeSingle();
  return cleanHiddenBuiltins((data as { sval?: unknown } | null)?.sval);
}
const err = (msg: string, status = 400) => NextResponse.json({ data: null, error: msg }, { status });
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** ชื่อโซน + สีตั้งต้น (JSON จากฟอร์ม) → ค่าที่ปลอดภัย · ว่าง/ผิด = undefined */
const zoneInfoOf = (v: unknown) => { if (typeof v !== "string" || !v.trim() || v.length > 2000) return undefined; try { return normalizeZoneInfo(JSON.parse(v)); } catch { return undefined; } };

async function putImage(file: File, folder: string, uid: string, max: number) {
  if (!file.type.startsWith("image/")) throw new Error("ไฟล์ต้องเป็นรูปภาพ");
  if (file.size > max) throw new Error(`รูปใหญ่เกิน ${Math.round(max / 1024 / 1024)}MB`);
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const key = `avatar-parts/${uid}/${Date.now()}-${folder}-${Math.floor(Math.random() * 1e6)}.${ext}`;
  await r2PutObject(key, await file.arrayBuffer(), file.type);
  return key;
}

export async function GET(request: NextRequest) {
  const me = await who(request);
  if (!me) return err("กรุณาเข้าสู่ระบบ", 401);
  const manage = request.nextUrl.searchParams.get("scope") === "manage";
  if (manage && !me.manage) return err("ไม่มีสิทธิ์จัดการคลังชิ้นส่วน (avatar.parts.manage)", 403);
  // จำนวนคนที่ใส่ชิ้นนี้อยู่ (แอดมิน · ?usage=หมวด:id)
  const usage = request.nextUrl.searchParams.get("usage");
  if (usage) {
    if (!me.manage) return err("ไม่มีสิทธิ์", 403);
    const [cat, pid] = usage.split(":");
    if (!CATS.includes(cat as AvatarCategory) || !pid || !/^[\w-]{1,40}$/.test(pid)) return err("ข้อมูลไม่ถูกต้อง");
    const { count, error } = await me.admin.from("user_profiles").select("id", { count: "exact", head: true }).eq(`avatar_config->>${cat}`, pid);
    if (error) return err("นับไม่สำเร็จ", 500);
    return NextResponse.json({ data: { count: count ?? 0 }, error: null });
  }
  let q = me.admin.from("avatar_parts").select(AVATAR_PART_COLS).order("sort_order").order("created_at");
  if (!manage) q = q.or(`status.eq.approved,submitted_by.eq.${me.id}`).neq("status", "trash");
  const [{ data, error }, hidden] = await Promise.all([q, readHidden(me.admin).catch(() => [] as string[])]);
  if (error) return err("โหลดคลังชิ้นส่วนไม่สำเร็จ", 500);
  return NextResponse.json({ data: data ?? [], can_manage: me.manage, hidden_builtin: hidden, error: null });
}

export async function POST(request: NextRequest) {
  const me = await who(request);
  if (!me) return err("กรุณาเข้าสู่ระบบ", 401);
  const fd = await request.formData().catch(() => null);
  if (!fd) return err("ข้อมูลไม่ถูกต้อง");
  const category = str(fd.get("category")) as AvatarCategory;
  if (!CATS.includes(category)) return err("หมวดไม่ถูกต้อง");
  // ทุกหมวดเลือกได้ ผู้หญิง / ผู้ชาย / ทั้งสองเพศ (null) · หน้าเก่าที่ยังเปิดค้าง (ไม่มี gender_set) = กติกาเดิม
  const gender = fd.get("gender_set") === "1" ? partGenderOf(fd.get("gender")) : AVATAR_GENDERED[category] ? (fd.get("gender") === "m" ? "m" : "f") : null;
  const name_th = str(fd.get("name_th")), name_en = str(fd.get("name_en"));
  if (!name_th) return err("กรุณาตั้งชื่อชิ้นส่วน");
  const file = fd.get("file");
  if (!(file instanceof File)) return err("ไม่มีรูปชิ้นส่วน");
  const source = fd.get("source");
  const zones = fd.get("zones");
  try {
    // แผนที่โซนสี (ไม่บังคับ · PNG เทา lib/avatar-zones) → meta.zone_key · ความเข้ม meta.dark · มีสีที่ 2 meta.zone2
    const zone_key = zones instanceof File && zones.size ? await putImage(zones, "zones", me.id, MAX_ZONES) : null;
    const zi = zone_key ? zoneInfoOf(fd.get("zone_info")) : undefined;
    const zmeta = zone_key ? { zone_key, dark: clampDark(fd.get("dark")), zone2: fd.get("zone2") === "1", zone3: fd.get("zone3") === "1", ...(zi ? { zone_info: zi } : {}) } : {};
    const image_key = await putImage(file, "cut", me.id, MAX_CUT);
    const source_key = source instanceof File && source.size ? await putImage(source, "src", me.id, MAX_SRC) : null;
    const row = {
      part_key: `u-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`, category, gender, name_th, name_en: name_en || null,
      image_key, source_key, meta: { clip_hair: category === "hat" && fd.get("clip_hair") === "1", ...(category === "outfit" && fd.get("full_body") === "1" ? { full_body: true } : {}), ...(isColourMode(fd.get("colour_mode")) ? { colour_mode: fd.get("colour_mode") as string } : {}), ...(isLayerCat(category) && layerOf(fd.get("layer")) ? { layer: layerOf(fd.get("layer")) } : {}), ...zmeta },
      status: "pending", submitted_by: me.id, submitted_by_name: me.name, sort_order: Math.floor(Date.now() / 1000),
    };
    const { data, error } = await me.admin.from("avatar_parts").insert(row).select(AVATAR_PART_COLS).single();
    if (error) return err(error.code === "23514" && category === "held" ? "ฐานข้อมูลยังไม่รองรับหมวด ของในมือ — แจ้งแอดมินให้รัน migration 202702140100_avatar_parts_held.sql (Database needs the held-item migration)" : "บันทึกไม่สำเร็จ", 500);
    await writeAuditFor(request, me.admin, { action: "create", entityType: "avatar_parts", entityId: (data as AvatarPartRow).id, metadata: { name: name_th, category, gender, zones: !!zone_key, full_body: category === "outfit" && fd.get("full_body") === "1", colour_mode: isColourMode(fd.get("colour_mode")) ? fd.get("colour_mode") : null, ...(zi ? { zone_info: zi } : {}) } });
    return NextResponse.json({ data, error: null });
  } catch (e) { return err(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ", 400); }
}

export async function PATCH(request: NextRequest) {
  const me = await who(request);
  if (!me) return err("กรุณาเข้าสู่ระบบ", 401);
  const isForm = (request.headers.get("content-type") || "").includes("multipart/form-data");
  const fd = isForm ? await request.formData().catch(() => null) : null;
  const body: Record<string, unknown> = isForm ? Object.fromEntries(fd ? [...fd.entries()].filter(([, v]) => typeof v === "string") : []) : await request.json().catch(() => ({}));
  const action = str(body.action, 20);

  if (action === "reorder") {
    if (!me.manage) return err("ไม่มีสิทธิ์เรียงลำดับ", 403);
    const ids = Array.isArray(body.ids) ? (body.ids as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 500) : [];
    for (let i = 0; i < ids.length; i++) await me.admin.from("avatar_parts").update({ sort_order: i + 1, updated_at: new Date().toISOString() }).eq("id", ids[i]);
    await writeAuditFor(request, me.admin, { action: "update", entityType: "avatar_parts", entityId: ids[0] ?? null, metadata: { what: "reorder", ids } });
    return NextResponse.json({ data: { ok: true }, error: null });
  }

  // ซ่อน / แสดง ชิ้นตั้งต้น (ไม่มีลบ) · คนที่ใส่อยู่ยังวาดได้
  if (action === "builtin_hide") {
    if (!me.manage) return err("ไม่มีสิทธิ์จัดการคลังชิ้นส่วน", 403);
    const key = str(body.key, 60), hide = body.hidden === true || body.hidden === "1";
    if (!cleanHiddenBuiltins([key]).length) return err("ข้อมูลไม่ถูกต้อง");
    const before = await readHidden(me.admin);
    const next = hide ? [...new Set([...before, key])] : before.filter((k) => k !== key);
    const { error } = await me.admin.from("china_app_settings").upsert({ skey: HIDDEN_KEY, sval: next, updated_at: new Date().toISOString() }, { onConflict: "skey" });
    if (error) return err("บันทึกไม่สำเร็จ", 500);
    await writeAuditFor(request, me.admin, { action: "update", entityType: "avatar_parts", entityId: null, metadata: { what: hide ? "hide_builtin" : "show_builtin", key } });
    return NextResponse.json({ data: { hidden: next }, error: null });
  }

  const id = str(body.id, 60);
  const { data: cur } = await me.admin.from("avatar_parts").select(AVATAR_PART_COLS).eq("id", id).maybeSingle();
  const row = cur as AvatarPartRow | null;
  if (!row) return err("ไม่พบชิ้นส่วนนี้", 404);
  const mine = row.submitted_by === me.id;
  const now = new Date().toISOString();
  let patch: Record<string, unknown> = {};

  if (action === "edit") {
    // แก้ได้: แอดมิน · หรือคนส่งเอง (ตอนยังไม่อนุมัติ) — คนส่งแก้แล้วกลับไปรออนุมัติ
    if (!me.manage && !(mine && (row.status === "pending" || row.status === "rejected"))) return err("ไม่มีสิทธิ์แก้ชิ้นส่วนนี้", 403);
    if (body.name_th !== undefined) { const v = str(body.name_th); if (!v) return err("กรุณาตั้งชื่อชิ้นส่วน"); patch.name_th = v; }
    if (body.name_en !== undefined) patch.name_en = str(body.name_en) || null;
    if (body.gender !== undefined) patch.gender = partGenderOf(body.gender);   // "both" / null = ทั้งสองเพศ
    if (body.clip_hair !== undefined && row.category === "hat") patch.meta = { ...(row.meta ?? {}), clip_hair: body.clip_hair === true || body.clip_hair === "1" };
    const file = fd?.get("file");
    if (file instanceof File && file.size) {
      try { patch.image_key = await putImage(file, "cut", me.id, MAX_CUT); } catch (e) { return err(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    }
    // รูปเดิม (source) ที่ขยับตามการปรับตำแหน่ง/ขนาด
    const sf = fd?.get("source");
    if (sf instanceof File && sf.size) {
      try { patch.source_key = await putImage(sf, "src", me.id, MAX_SRC); } catch (e) { return err(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    }
    // โซนสี: ไฟล์ใหม่ = แทนที่ · zones_clear = กลับไประบายอัตโนมัติ · dark/zone2 = ตั้งค่าของโซน
    const zf = fd?.get("zones");
    const meta: Record<string, unknown> = { ...(row.meta ?? {}), ...((patch.meta as Record<string, unknown> | undefined) ?? {}) };
    let metaDirty = false;
    if (zf instanceof File && zf.size) {
      try { meta.zone_key = await putImage(zf, "zones", me.id, MAX_ZONES); metaDirty = true; } catch (e) { return err(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    } else if (body.zones_clear === "1" || body.zones_clear === true) { delete meta.zone_key; delete meta.dark; delete meta.zone2; delete meta.zone3; metaDirty = true; }
    if (meta.zone_key && body.dark !== undefined) { meta.dark = clampDark(body.dark); metaDirty = true; }
    if (meta.zone_key && body.zone2 !== undefined) { meta.zone2 = body.zone2 === "1" || body.zone2 === true; metaDirty = true; }
    if (row.category === "outfit" && body.full_body !== undefined) { const v = body.full_body === "1" || body.full_body === true; if (v) meta.full_body = true; else delete meta.full_body; metaDirty = true; }
    // โหมดสี: key / finished · ว่าง = แบบเดิม
    if (body.colour_mode !== undefined) { if (isColourMode(body.colour_mode)) meta.colour_mode = body.colour_mode; else delete meta.colour_mode; metaDirty = true; }
    if (meta.zone_key && body.zone3 !== undefined) { meta.zone3 = body.zone3 === "1" || body.zone3 === true; metaDirty = true; }
    // ลำดับชั้น: JSON (ว่าง = ตามหมวด) · ลง audit log ผ่าน auditDiff
    if (body.layer !== undefined && isLayerCat(row.category)) { const ly = layerOf(body.layer); if (ly) meta.layer = ly; else delete meta.layer; metaDirty = true; }
    // ชื่อโซน + สีตั้งต้น: JSON (ว่าง = ล้าง)
    if (body.zone_info !== undefined) { const zi = zoneInfoOf(body.zone_info); if (zi) meta.zone_info = zi; else delete meta.zone_info; metaDirty = true; }
    if (metaDirty) patch.meta = meta;
    if (!me.manage && row.status === "rejected") { patch.status = "pending"; patch.reject_reason = null; }
  } else if (action === "approve" || action === "reject") {
    if (!me.manage) return err("ไม่มีสิทธิ์อนุมัติ", 403);
    patch = { status: action === "approve" ? "approved" : "rejected", reject_reason: action === "reject" ? str(body.reason, 300) || null : null, reviewed_by: me.id, reviewed_by_name: me.name, reviewed_at: now };
  } else if (action === "trash") {
    if (!me.manage && !(mine && row.status !== "approved")) return err("ไม่มีสิทธิ์ลบชิ้นส่วนนี้", 403);
    if (row.status === "trash") return err("อยู่ในถังขยะแล้ว");
    patch = { status: "trash", status_before_trash: row.status };
  } else if (action === "restore") {
    if (!me.manage) return err("ไม่มีสิทธิ์กู้คืน", 403);
    if (row.status !== "trash") return err("ชิ้นนี้ไม่ได้อยู่ในถังขยะ");
    patch = { status: row.status_before_trash || "pending", status_before_trash: null };
  } else return err("ไม่รู้จักคำสั่งนี้");

  patch.updated_at = now;
  const { data, error } = await me.admin.from("avatar_parts").update(patch).eq("id", id).select(AVATAR_PART_COLS).single();
  if (error) return err("บันทึกไม่สำเร็จ", 500);
  const before = Object.fromEntries(Object.keys(patch).filter((k) => k !== "updated_at").map((k) => [k, (row as unknown as Record<string, unknown>)[k]]));
  const after = Object.fromEntries(Object.keys(before).map((k) => [k, patch[k]]));
  await writeAuditFor(request, me.admin, { action: action === "edit" ? "update" : action, entityType: "avatar_parts", entityId: id, metadata: { name: row.name_th, changes: auditDiff(before, after) } });
  return NextResponse.json({ data, error: null });
}
