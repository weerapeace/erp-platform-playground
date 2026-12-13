/**
 * /api/avatar-parts/seasons — ชุดตัวละครตามเทศกาล (ตรรกะ lib/avatar-seasons · ตาราง avatar_tags / avatar_seasons / avatar_season_picks)
 *   GET               tags · seasons · active (เทศกาลที่ใช้อยู่ + รอบ) · picks (การเลือกรายคนของรอบนี้ ใช้วาดผังพนักงาน) · me (person_key + การเลือกของฉัน)
 *                     ?scope=manage = + ถังขยะ + รายชื่อพนักงาน (ตัวอย่างในหน้าตั้งเทศกาล) — สิทธิ์ avatar.parts.manage
 *                     ?photo=1      = เช็กรูปโปรไฟล์ชุดเทศกาลของฉัน { need, restored } (หมดเทศกาลแล้ว = คืนรูปเดิมให้ทันที)
 *   PATCH (json)      { action, ... }
 *     แอดมิน (avatar.parts.manage):
 *       tag_save {id?, name_th, name_en, color} · tag_trash {id} · tag_restore {id}
 *       season_save {id?, name_th, name_en, tag_id, starts_at, ends_at, repeat_yearly, cats, seed?} — ทับกับเทศกาลอื่น = 409 (เจ้าของเลือก "เตือนไม่ให้ซ้อน")
 *       season_trash {id} · season_restore {id} · season_start_now {id} · season_end_now {id} · season_early {id, early_start_at, early_end_at} (ย้อนกลับ)
 *       season_reroll_all {id} (seed + 1 = ทุกคนสุ่มใหม่)
 *     แอดมิน หรือ คนส่งชิ้นที่ยังไม่อนุมัติ: part_tags {part_id, tags, season_only}
 *     ทุกคน (ของตัวเอง ในรอบที่ใช้อยู่): my_reroll · my_pick {cat, part_key|null} · my_set {pick} (ย้อนกลับ) · photo_swap {key, sig} · photo_restore
 *   ทุกการแก้ลง audit (changes: auditDiff) · ลบ = ย้ายไปถังขยะ กู้คืนได้
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { genderFromEmployee, normalizeAvatar, type AvatarGender } from "@/lib/avatar-parts";
import { loadApprovedAvatarParts, restoreSeasonPhoto } from "@/lib/avatar-parts-server";
import {
  AVATAR_SEASON_COLS, AVATAR_TAG_COLS, SEASON_CATS, activeSeason, applySeason, isSeasonCat, normalizePick, normalizeSeasonRow, overlapWith,
  seasonPartsFor, seasonRangeError, seasonSig, seasonWindow, type ActiveSeason, type AvatarSeason, type AvatarTag, type SeasonPhoto, type SeasonPick,
} from "@/lib/avatar-seasons";

export const dynamic = "force-dynamic";

type Admin = ReturnType<typeof supabaseAdmin>;
const UUID = /^[0-9a-f-]{36}$/i;
const err = (msg: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ data: null, error: msg, ...extra }, { status });
const str = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);

async function who(request: NextRequest) {
  const client = supabaseFromRequest(request);
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const admin = supabaseAdmin();
  const [{ data: can }, { data: prof }] = await Promise.all([
    client.rpc("erp_can", { p_permission: "avatar.parts.manage" }),
    admin.from("user_profiles").select("display_name,employee_id,avatar_url,avatar_config,avatar_season_photo").eq("id", user.id).maybeSingle(),
  ]);
  const p = (prof ?? {}) as { display_name?: string | null; employee_id?: string | null; avatar_url?: string | null; avatar_config?: Record<string, unknown> | null; avatar_season_photo?: SeasonPhoto | null };
  return {
    id: user.id, manage: can === true, admin, name: p.display_name || user.email || "",
    /** กุญแจคนเดียวกับผังพนักงาน: รหัสพนักงาน (ผูกบัญชีแล้ว) · ไม่ผูก = รหัสผู้ใช้ */
    personKey: p.employee_id || user.id, employeeId: p.employee_id ?? null, profile: p,
  };
}
type Me = NonNullable<Awaited<ReturnType<typeof who>>>;

async function loadSeasons(admin: Admin, withTrash = false): Promise<AvatarSeason[]> {
  let q = admin.from("avatar_seasons").select(AVATAR_SEASON_COLS).order("starts_at");
  if (!withTrash) q = q.eq("status", "active");
  const { data } = await q;
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeSeasonRow);
}
async function loadPicks(admin: Admin, a: ActiveSeason | null, personKey?: string): Promise<Record<string, SeasonPick>> {
  if (!a) return {};
  let q = admin.from("avatar_season_picks").select("person_key,picks,reroll").eq("season_id", a.season.id).eq("occ", a.window.occ);
  if (personKey) q = q.eq("person_key", personKey);
  const { data } = await q;
  const out: Record<string, SeasonPick> = {};
  for (const r of (data ?? []) as { person_key: string; picks: unknown; reroll: number }[]) out[r.person_key] = normalizePick({ picks: r.picks, reroll: r.reroll });
  return out;
}

/** รูปโปรไฟล์ชุดเทศกาล: ต้องทำใหม่ไหม · หมดเทศกาลแล้วคืนรูปเดิม (เฉพาะถ้ารูปตอนนี้ยังเป็นรูปเทศกาล) */
async function photoState(me: Me, a: ActiveSeason | null) {
  const sp = me.profile.avatar_season_photo ?? null;
  const cfgRaw = me.profile.avatar_config;
  const usesChibi = !!cfgRaw && cfgRaw.use_as_photo === true;
  let url = me.profile.avatar_url ?? null;
  let restored = false;
  if (sp && (!a || !usesChibi || sp.sid !== a.season.id || sp.occ !== a.window.occ)) {
    await restoreSeasonPhoto(me.admin, me.id, sp, url);
    if (url === sp.key) url = sp.normal ?? null;
    restored = true;
  }
  const base = { need: false, restored, url, uses_chibi: usesChibi };
  if (!a || !usesChibi) return base;
  const extra = await loadApprovedAvatarParts(me.admin);
  const pick = (await loadPicks(me.admin, a, me.personKey))[me.personKey] ?? null;
  const sig = seasonSig(applySeason(normalizeAvatar(cfgRaw, extra), a, { personKey: me.personKey, extra, pick }));
  const fresh = !restored && sp && sp.sid === a.season.id && sp.occ === a.window.occ && sp.sig === sig && url === sp.key;
  // ต้องทำรูปใหม่ → ส่งของที่ใช้วาดไปด้วย (หน้าเว็บวาดรูปแล้วส่ง photo_swap)
  return fresh ? base : { ...base, need: true, cfg: cfgRaw, person_key: me.personKey, active: a, pick };
}

export async function GET(request: NextRequest) {
  const me = await who(request);
  if (!me) return err("กรุณาเข้าสู่ระบบ", 401);
  const { admin } = me;
  const sp = request.nextUrl.searchParams;
  const manage = sp.get("scope") === "manage";
  if (manage && !me.manage) return err("ไม่มีสิทธิ์ตั้งชุดเทศกาล (avatar.parts.manage)", 403);
  const seasons = await loadSeasons(admin, manage);
  const active = activeSeason(seasons);
  if (sp.get("photo") === "1") return NextResponse.json({ data: await photoState(me, active), error: null });

  let tq = admin.from("avatar_tags").select(AVATAR_TAG_COLS).order("sort_order").order("created_at");
  if (!manage) tq = tq.eq("status", "active");
  const [{ data: tags }, picks] = await Promise.all([tq, loadPicks(admin, active)]);
  const out: Record<string, unknown> = {
    tags: (tags ?? []) as AvatarTag[], seasons, active, picks, can_manage: me.manage,
    me: { person_key: me.personKey, pick: picks[me.personKey] ?? null },
  };
  if (manage) {
    const { data: emps } = await admin.from("employees").select("id,first_name,nickname,department_id,gender,avatar_config").eq("employment_status", "active").order("employee_code");
    out.people = ((emps ?? []) as { id: string; first_name: string | null; nickname: string | null; department_id: string | null; gender: string | null; avatar_config: unknown }[])
      .map((e) => ({ id: e.id, name: e.nickname || e.first_name || "", department_id: e.department_id, gender: e.gender, avatar_config: e.avatar_config ?? null }));
  }
  return NextResponse.json({ data: out, error: null });
}

// ── PATCH ────────────────────────────────────────────────────────────────
const seasonOut = (r: unknown) => normalizeSeasonRow((r ?? {}) as Record<string, unknown>);
const overlapError = (o: AvatarSeason) => err(`ช่วงเวลาทับกับ "${o.name_th}" — เลื่อนวันหรือปิดอีกอันก่อน`, 409, { error_en: `Overlaps with "${o.name_en || o.name_th}". Move the dates or end the other one first.`, overlap_id: o.id });

export async function PATCH(request: NextRequest) {
  const me = await who(request);
  if (!me) return err("กรุณาเข้าสู่ระบบ", 401);
  const { admin } = me;
  const b = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = str(b.action, 40);
  const id = str(b.id, 40);
  const now = new Date().toISOString();
  const needManage = action.startsWith("tag_") || action.startsWith("season_");
  if (needManage && !me.manage) return err("ไม่มีสิทธิ์ตั้งชุดเทศกาล (avatar.parts.manage)", 403);

  // ── แท็ก ──
  if (action === "tag_save") {
    const name_th = str(b.name_th, 40);
    if (!name_th) return err("กรุณาตั้งชื่อแท็ก");
    const row = { name_th, name_en: str(b.name_en, 40) || null, color: hex(b.color), updated_at: now };
    if (id) {
      if (!UUID.test(id)) return err("แท็กไม่ถูกต้อง");
      const { data: before } = await admin.from("avatar_tags").select(AVATAR_TAG_COLS).eq("id", id).maybeSingle();
      if (!before) return err("ไม่พบแท็กนี้", 404);
      const { data, error } = await admin.from("avatar_tags").update(row).eq("id", id).select(AVATAR_TAG_COLS).single();
      if (error) return err("บันทึกไม่สำเร็จ", 500);
      await writeAuditFor(request, admin, { action: "update", entityType: "avatar_tags", entityId: id, metadata: { name: name_th, changes: auditDiff(before, data) } });
      return NextResponse.json({ data: { tag: data, before }, error: null });
    }
    const { count } = await admin.from("avatar_tags").select("id", { count: "exact", head: true });
    const { data, error } = await admin.from("avatar_tags").insert({ ...row, sort_order: count ?? 0, created_by: me.id, created_by_name: me.name }).select(AVATAR_TAG_COLS).single();
    if (error) return err("บันทึกไม่สำเร็จ", 500);
    await writeAuditFor(request, admin, { action: "create", entityType: "avatar_tags", entityId: (data as AvatarTag).id, metadata: { name: name_th } });
    return NextResponse.json({ data: { tag: data }, error: null });
  }
  if (action === "tag_trash" || action === "tag_restore") {
    if (!UUID.test(id)) return err("แท็กไม่ถูกต้อง");
    const { data: tag } = await admin.from("avatar_tags").select(AVATAR_TAG_COLS).eq("id", id).maybeSingle();
    if (!tag) return err("ไม่พบแท็กนี้", 404);
    if (action === "tag_trash") {
      const used = (await loadSeasons(admin)).find((s) => s.tag_id === id && seasonWindow(s));
      if (used) return err(`แท็กนี้ใช้กับเทศกาล "${used.name_th}" อยู่ — ลบเทศกาลก่อน`, 409, { error_en: `This tag is used by "${used.name_en || used.name_th}". Delete that season first.` });
    }
    const status = action === "tag_trash" ? "trash" : "active";
    await admin.from("avatar_tags").update({ status, updated_at: now }).eq("id", id);
    await writeAuditFor(request, admin, { action: action === "tag_trash" ? "delete" : "restore", entityType: "avatar_tags", entityId: id, metadata: { name: (tag as AvatarTag).name_th, changes: auditDiff({ status: (tag as AvatarTag).status }, { status }) } });
    return NextResponse.json({ data: { ok: true }, error: null });
  }

  // ── เทศกาล ──
  if (action === "season_save") {
    const name_th = str(b.name_th, 60);
    if (!name_th) return err("กรุณาตั้งชื่อเทศกาล");
    const tag_id = str(b.tag_id, 40);
    if (!UUID.test(tag_id)) return err("กรุณาเลือกแท็ก");
    const { data: tag } = await admin.from("avatar_tags").select("id,status").eq("id", tag_id).maybeSingle();
    if (!tag || (tag as { status: string }).status !== "active") return err("แท็กนี้ถูกลบแล้ว เลือกแท็กอื่น");
    const starts_at = str(b.starts_at, 40), ends_at = str(b.ends_at, 40);
    const repeat_yearly = b.repeat_yearly === true;
    const re = seasonRangeError({ starts_at, ends_at, repeat_yearly });
    if (re) return err(re.th, 400, { error_en: re.en });
    const cats = Array.isArray(b.cats) ? SEASON_CATS.filter((c) => (b.cats as unknown[]).includes(c)) : [...SEASON_CATS];
    if (!cats.length) return err("เลือกอย่างน้อย 1 หมวดที่จะเปลี่ยน");
    let before: AvatarSeason | null = null;
    if (id) {
      if (!UUID.test(id)) return err("เทศกาลไม่ถูกต้อง");
      const { data } = await admin.from("avatar_seasons").select(AVATAR_SEASON_COLS).eq("id", id).maybeSingle();
      if (!data) return err("ไม่พบเทศกาลนี้", 404);
      before = seasonOut(data);
    }
    const ms = (v: string) => new Date(v).getTime();
    const datesChanged = !before || ms(before.starts_at) !== ms(starts_at) || ms(before.ends_at) !== ms(ends_at) || before.repeat_yearly !== repeat_yearly;
    const row = {
      name_th, name_en: str(b.name_en, 60) || null, tag_id, starts_at: new Date(starts_at).toISOString(), ends_at: new Date(ends_at).toISOString(), repeat_yearly, cats,
      seed: Number.isFinite(Number(b.seed)) ? Math.floor(Number(b.seed)) : before?.seed ?? 0,
      // แก้วัน = เริ่มก่อน/จบก่อนเดิมไม่ใช้แล้ว (ส่งมาเองตอนย้อนกลับได้)
      early_start_at: b.early_start_at !== undefined ? (str(b.early_start_at, 40) || null) : datesChanged ? null : before?.early_start_at ?? null,
      early_end_at: b.early_end_at !== undefined ? (str(b.early_end_at, 40) || null) : datesChanged ? null : before?.early_end_at ?? null,
      updated_by: me.id, updated_by_name: me.name, updated_at: now,
    };
    const probe: AvatarSeason = { ...(before ?? normalizeSeasonRow({})), ...row, id: id || "", status: "active" };
    const o = overlapWith(probe, await loadSeasons(admin));
    if (o) return overlapError(o);
    const q = id ? admin.from("avatar_seasons").update(row).eq("id", id) : admin.from("avatar_seasons").insert(row);
    const { data, error } = await q.select(AVATAR_SEASON_COLS).single();
    if (error) return err("บันทึกไม่สำเร็จ", 500);
    const after = seasonOut(data);
    await writeAuditFor(request, admin, { action: id ? "update" : "create", entityType: "avatar_seasons", entityId: after.id, metadata: { name: name_th, changes: auditDiff(before ?? {}, after) } });
    return NextResponse.json({ data: { season: after, before }, error: null });
  }
  if (action.startsWith("season_")) {
    if (!UUID.test(id)) return err("เทศกาลไม่ถูกต้อง");
    const { data: row } = await admin.from("avatar_seasons").select(AVATAR_SEASON_COLS).eq("id", id).maybeSingle();
    if (!row) return err("ไม่พบเทศกาลนี้", 404);
    const before = seasonOut(row);
    let patch: Partial<AvatarSeason> = {};
    let auditAction = "update";
    const nowMs = Date.now();
    if (action === "season_trash") { patch = { status: "trash" }; auditAction = "delete"; }
    else if (action === "season_restore") {
      const o = overlapWith({ ...before, status: "active" }, await loadSeasons(admin));
      if (o) return overlapError(o);
      patch = { status: "active" }; auditAction = "restore";
    } else if (action === "season_start_now") {
      const w = seasonWindow(before, nowMs);
      if (!w) return err("เทศกาลนี้จบไปแล้ว — แก้วันก่อน");
      if (w.start <= nowMs) return err("เทศกาลนี้เริ่มอยู่แล้ว");
      const probe = { ...before, early_start_at: now };
      const o = overlapWith(probe, await loadSeasons(admin));
      if (o) return overlapError(o);
      patch = { early_start_at: now };
    } else if (action === "season_end_now") {
      const w = seasonWindow(before, nowMs);
      if (!w || w.start > nowMs) return err("เทศกาลนี้ยังไม่ได้ใช้อยู่");
      patch = { early_end_at: now };
    } else if (action === "season_early") {
      patch = { early_start_at: str(b.early_start_at, 40) || null, early_end_at: str(b.early_end_at, 40) || null };
      const o = overlapWith({ ...before, ...patch }, await loadSeasons(admin));
      if (o) return overlapError(o);
    } else if (action === "season_reroll_all") patch = { seed: before.seed + 1 };
    else return err("ไม่รู้จักคำสั่งนี้");
    const { data, error } = await admin.from("avatar_seasons").update({ ...patch, updated_by: me.id, updated_by_name: me.name, updated_at: now }).eq("id", id).select(AVATAR_SEASON_COLS).single();
    if (error) return err("บันทึกไม่สำเร็จ", 500);
    const after = seasonOut(data);
    await writeAuditFor(request, admin, { action: auditAction, entityType: "avatar_seasons", entityId: id, metadata: { name: before.name_th, what: action, changes: auditDiff(before, after) } });
    return NextResponse.json({ data: { season: after, before }, error: null });
  }

  // ── แท็กของชิ้นส่วน ──
  if (action === "part_tags") {
    const partId = str(b.part_id, 40);
    if (!UUID.test(partId)) return err("ชิ้นส่วนไม่ถูกต้อง");
    const { data: part } = await admin.from("avatar_parts").select("id,name_th,meta,status,submitted_by").eq("id", partId).maybeSingle();
    const p = part as { id: string; name_th: string; meta: Record<string, unknown> | null; status: string; submitted_by: string | null } | null;
    if (!p) return err("ไม่พบชิ้นส่วนนี้", 404);
    if (!me.manage && !(p.submitted_by === me.id && p.status !== "approved" && p.status !== "trash")) return err("ไม่มีสิทธิ์แก้แท็กชิ้นนี้", 403);
    const want = Array.isArray(b.tags) ? [...new Set((b.tags as unknown[]).filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 12) : [];
    const { data: okTags } = want.length ? await admin.from("avatar_tags").select("id").in("id", want) : { data: [] };
    const tags = want.filter((x) => ((okTags ?? []) as { id: string }[]).some((r) => r.id === x));
    const meta = { ...(p.meta ?? {}) };
    const before = { tags: (meta.tags as string[] | undefined) ?? [], season_only: meta.season_only === true };
    if (tags.length) meta.tags = tags; else delete meta.tags;
    if (tags.length && b.season_only === true) meta.season_only = true; else delete meta.season_only;
    const { error } = await admin.from("avatar_parts").update({ meta, updated_at: now }).eq("id", partId);
    if (error) return err("บันทึกไม่สำเร็จ", 500);
    const after = { tags, season_only: meta.season_only === true };
    await writeAuditFor(request, admin, { action: "update", entityType: "avatar_parts", entityId: partId, metadata: { name: p.name_th, what: "tags", changes: auditDiff(before, after) } });
    return NextResponse.json({ data: { ...after, before }, error: null });
  }

  // ── ของตัวเอง (รอบที่ใช้อยู่) ──
  const active = activeSeason(await loadSeasons(admin));
  if (action === "photo_restore") {
    const sp = me.profile.avatar_season_photo;
    if (sp) await restoreSeasonPhoto(admin, me.id, sp, me.profile.avatar_url ?? null);
    return NextResponse.json({ data: { ok: true }, error: null });
  }
  if (!active) return err("ตอนนี้ไม่มีเทศกาล", 409, { error_en: "No season is running right now" });
  const key = { season_id: active.season.id, person_key: me.personKey, occ: active.window.occ };
  const current = (await loadPicks(admin, active, me.personKey))[me.personKey] ?? { picks: {}, reroll: 0 };
  const save = async (next: SeasonPick) => {
    const { error } = await admin.from("avatar_season_picks").upsert({ ...key, picks: next.picks, reroll: next.reroll, updated_at: now });
    return error ? err("บันทึกไม่สำเร็จ", 500) : NextResponse.json({ data: { pick: next, before: current }, error: null });
  };
  if (action === "my_reroll") return save({ picks: {}, reroll: current.reroll + 1 });
  if (action === "my_set") return save(normalizePick(b.pick));
  if (action === "my_pick") {
    const cat = b.cat;
    if (!isSeasonCat(cat) || !active.season.cats.includes(cat)) return err("หมวดนี้ไม่ได้เปลี่ยนในเทศกาลนี้");
    const partKey = str(b.part_key, 60);
    const picks = { ...current.picks };
    if (partKey) {
      const extra = await loadApprovedAvatarParts(admin);
      let g: AvatarGender = "f";
      if (me.profile.avatar_config) g = normalizeAvatar(me.profile.avatar_config, extra).g;
      else if (me.employeeId) {
        const { data: emp } = await admin.from("employees").select("gender,avatar_config").eq("id", me.employeeId).maybeSingle();
        const e = emp as { gender?: string | null; avatar_config?: unknown } | null;
        g = e?.avatar_config ? normalizeAvatar(e.avatar_config, extra).g : genderFromEmployee(e?.gender) ?? "f";
      }
      if (!seasonPartsFor(extra, active.season.tag_id, cat, g).some((e) => e.id === partKey)) return err("ชิ้นนี้ไม่อยู่ในแท็กของเทศกาล");
      picks[cat] = partKey;
    } else delete picks[cat];
    return save({ picks, reroll: current.reroll });
  }
  if (action === "photo_swap") {
    const k = str(b.key, 300), sig = str(b.sig, 400);
    if (!k || !sig) return err("ข้อมูลรูปไม่ครบ");
    const sp = me.profile.avatar_season_photo ?? null;
    const url = me.profile.avatar_url ?? null;
    // รูปปกติ = รูปที่ใช้อยู่ (ถ้ายังเป็นรูปเทศกาลรอบก่อน = รูปปกติที่จำไว้)
    const normal = sp && url === sp.key ? sp.normal : url;
    const next: SeasonPhoto = { sid: active.season.id, occ: active.window.occ, key: k, normal, sig };
    const { error } = await admin.from("user_profiles").update({ avatar_url: k, avatar_season_photo: next }).eq("id", me.id);
    if (error) return err("บันทึกไม่สำเร็จ", 500);
    return NextResponse.json({ data: { ok: true }, error: null });
  }
  return err("ไม่รู้จักคำสั่งนี้");
}
