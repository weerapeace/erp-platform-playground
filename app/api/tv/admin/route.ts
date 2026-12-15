/**
 * /api/tv/admin — ตั้งค่าทีวีโรงงาน (สิทธิ์ tv.manage) · หน้า /admin/tv
 *   GET   → ค่าตั้ง (playlist ฯลฯ) + เครื่องทีวี (รวมที่ลบไว้ในถังขยะ) + สถานะ layout ต่อแผนก + screensaver (ตัวติดตั้งรุ่นล่าสุด · null = อ่านไม่ได้)
 *   PATCH { settings }                                  → บันทึกค่าตั้ง (audit changes)
 *   POST  { action:"create", name }                     → สร้างลิงก์ทีวีใหม่ (คืนโทเคนครั้งเดียว — เก็บแค่แฮช)
 *         { action:"rename"|"revoke"|"restore"|"delete"|"undelete", id, name? }
 *         { action:"rotate", id }                       → ออกลิงก์ใหม่ให้เครื่องเดิม (ลิงก์เก่าใช้ไม่ได้ทันที)
 *         { action:"settings", id, override }           → ค่าตั้งเฉพาะเครื่อง (เฉพาะหัวข้อที่ตั้งเอง · {} = ใช้ค่ากลางทั้งหมด)
 *         announce รับ devices: [id] = ขึ้นเฉพาะเครื่องนั้น
 *         { action:"announce", text, minutes? }        → ประกาศขึ้นทีวีทันที (minutes ว่าง = จนกว่าจะเอาลง)
 *         { action:"announce_clear" }                  → เอาประกาศลง
 *         { action:"announce_style", item }            → หน้าตาแถบประกาศ (ธีม · แอนิเมชันเข้า · ตัววิ่ง · ความเร็ว) ใช้กับประกาศที่ขึ้นอยู่ทันที
 *         { action:"test_sound", kind, dept?, device? } → ให้ทีวีเล่นเสียงทดสอบ (ช่องสด + ทางสำรองในรอบดึงข้อมูล)
 *         { action:"guide", device?, seconds? }       → ทีวีโชว์กรอบเล็งขอบจอ (overscan) seconds วินาที (0 = ปิด · ไม่แตะข้อมูล ไม่ลง audit)
 *   ทุกการแก้ลง audit (entity tv_device / tv_settings / tv_announce)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { writeAudit, auditDiff } from "@/lib/audit";
import { cleanAnnounceStyle, deptCycleSeconds, tvPageCount, cleanTvOverride, cleanTvSettings, cleanTvUrgent, cleanUrgentAnim, parseTvSoundKey, TV_URGENT_MAX, urgentState, type TvUrgent } from "@/lib/tv-dashboard";
import { clearTvFeedCache, loadScreensaverLatest, hashTvToken, loadLayoutRows, loadTvLive, loadTvSettings, newTvToken, saveTvLive, saveTvSettings, sendTvCommand, TV_DEVICE_COLS, type TvDevice } from "@/lib/tv-dashboard-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [settings, devices, layouts, live, screensaver] = await Promise.all([
    loadTvSettings(admin),
    admin.from("erp_tv_devices").select(TV_DEVICE_COLS).order("created_at"),
    loadLayoutRows(admin),
    loadTvLive(admin),
    loadScreensaverLatest(),
  ]);
  return NextResponse.json({
    settings, live, screensaver,
    devices: (devices.data ?? []) as TvDevice[],
    layouts: Object.fromEntries([...layouts.values()].map((r) => [r.dept_key, {
      version: r.version, published_at: r.published_at, published_by: r.published_by, updated_at: r.updated_at,
      widgets: r.published?.widgets.length ?? 0,
      // หลายหน้า: ทีวีใช้เวลารวมทุกหน้าแทนวินาทีในรายการวน
      pages: tvPageCount(r.published), cycleSec: tvPageCount(r.published) > 1 ? deptCycleSeconds(r.published, 0) : null,
      draftChanged: JSON.stringify(r.draft) !== JSON.stringify(r.published ?? { widgets: [] }),
    }])),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const body = await request.json().catch(() => null) as { settings?: unknown } | null;
  if (!body?.settings) return bad("ไม่มีค่าตั้งที่จะบันทึก");
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const before = await loadTvSettings(admin);
  const next = cleanTvSettings(body.settings);
  await saveTvSettings(admin, next, actor.name);
  const { updated_at: _a, updated_by: _b, ...prev } = before; void _a; void _b;
  await writeAudit(admin, {
    action: "update", entityType: "tv_settings", actorId: actor.id, actorName: actor.name,
    metadata: { label: "ค่าตั้งทีวีโรงงาน", changes: auditDiff(prev as Record<string, unknown>, next as unknown as Record<string, unknown>) },
  });
  clearTvFeedCache();
  void sendTvCommand({ type: "refresh" });   // ทีวีที่เปิดอยู่ดึงค่าตั้งใหม่ทันที (ไม่ถึงก็ได้ในรอบ 1 นาที)
  return NextResponse.json({ settings: next });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const body = await request.json().catch(() => null) as { action?: string; id?: string; name?: string; text?: string; minutes?: number | null; kind?: string; dept?: string | null; device?: string | null; devices?: string[] | null; override?: unknown; seconds?: number; item?: unknown; reopen?: boolean } | null;
  if (!body?.action) return bad("คำสั่งไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();

  // ── ค่าเริ่มต้นแอนิเมชันประกาศด่วน (ใช้กับประกาศที่ไม่ได้ตั้งเอง) ──
  if (body.action === "urgent_anim_default") {
    const live = await loadTvLive(admin);
    const anim = cleanUrgentAnim(body.item);
    if (!anim) return bad("ค่าแอนิเมชันไม่ถูกต้อง");
    const before = live.urgentAnim ?? null;
    await saveTvLive(admin, { ...live, urgentAnim: anim });
    await writeAudit(admin, { action: "update", entityType: "tv_urgent", actorId: actor.id, actorName: actor.name, metadata: { label: "ค่าเริ่มต้นแอนิเมชันประกาศด่วน", changes: auditDiff({ anim: before }, { anim }) } });
    void sendTvCommand({ type: "refresh" });
    return NextResponse.json({ urgentAnim: anim, previous: before });
  }

  // ── หน้าตาแถบประกาศขึ้นทีวี (ธีม · แอนิเมชันเข้า · ตัวหนังสือวิ่ง · ความเร็ว) — ใช้กับประกาศที่ขึ้นอยู่ทันที ──
  if (body.action === "announce_style") {
    const live = await loadTvLive(admin);
    const style = cleanAnnounceStyle(body.item);
    if (!style) return bad("ค่าหน้าตาประกาศไม่ถูกต้อง");
    const before = live.announceStyle ?? null;
    await saveTvLive(admin, { ...live, announceStyle: style });
    await writeAudit(admin, { action: "update", entityType: "tv_announce", actorId: actor.id, actorName: actor.name, metadata: { label: "หน้าตาแถบประกาศบนทีวี", changes: auditDiff({ style: before }, { style }) } });
    void sendTvCommand({ type: "refresh" });
    return NextResponse.json({ announceStyle: style, previous: before });
  }

  // ── ประกาศด่วน (ป๊อปค้างกลางจอ) · สร้าง/แก้ · เอาลง · ลง/กู้ถังขยะ · ลบถาวร (จากถังขยะเท่านั้น) ──
  if (body.action === "urgent_save" || body.action === "urgent_end" || body.action === "urgent_delete" || body.action === "urgent_restore" || body.action === "urgent_purge") {
    const live = await loadTvLive(admin);
    const list = [...(live.urgent ?? [])];
    const snap = (u: TvUrgent | null) => u ? { title: u.title, detail: u.detail, items: u.items.map((i) => `${i.code ?? i.name} × ${i.qty ?? "-"}`).join(", "), images: u.images.length, startAt: u.startAt, until: u.until, devices: u.devices ?? null, endedAt: u.endedAt ?? null, deletedAt: u.deletedAt ?? null, anim: u.anim ?? null } : {};
    let before: TvUrgent | null = null, next: TvUrgent | null = null;
    if (body.action === "urgent_save") {
      const raw = (body.item && typeof body.item === "object" ? body.item : {}) as Record<string, unknown>;
      const oldIdx = typeof raw.id === "string" ? list.findIndex((u) => u.id === raw.id) : -1;
      before = oldIdx >= 0 ? list[oldIdx] : null;
      const cleaned = cleanTvUrgent({ ...raw, id: before?.id ?? `u${Date.now()}`, startAt: raw.startAt || now, by: before?.by ?? actor.name, at: before?.at ?? now, updatedAt: before ? now : undefined, endedAt: before?.endedAt ?? null, deletedAt: before?.deletedAt ?? null });
      if (!cleaned) return bad("พิมพ์หัวข้อประกาศก่อน");
      if (cleaned.until && Date.parse(cleaned.until) <= Date.parse(cleaned.startAt)) return bad("เวลาเอาลงต้องหลังเวลาเริ่ม");
      next = cleaned;
      if (oldIdx >= 0) list[oldIdx] = next; else list.unshift(next);
    } else {
      const idx = list.findIndex((u) => u.id === body.id);
      if (idx < 0) return bad("ไม่พบประกาศนี้ (อาจถูกลบไปแล้ว)");
      before = list[idx];
      if (body.action === "urgent_purge") {
        if (!before.deletedAt) return bad("ลบถาวรได้เฉพาะอันที่อยู่ในถังขยะ");
        list.splice(idx, 1);
      } else {
        next = body.action === "urgent_end" ? { ...before, endedAt: now }
          : body.action === "urgent_delete" ? { ...before, deletedAt: now }
          : { ...before, deletedAt: null, ...(body.reopen ? { endedAt: null } : {}) };
        list[idx] = next;
      }
    }
    // เกินเพดาน → ทิ้งอันเก่าสุดที่จบ/อยู่ถังขยะก่อน
    const d = new Date();
    while (list.length > TV_URGENT_MAX) {
      let drop = -1;
      for (let i = list.length - 1; i >= 0; i--) { const st = urgentState(list[i], d); if (st === "ended" || st === "trash") { drop = i; break; } }
      list.splice(drop >= 0 ? drop : list.length - 1, 1);
    }
    await saveTvLive(admin, { ...live, urgent: list });
    const act = body.action === "urgent_save" ? (before ? "update" : "create") : body.action === "urgent_purge" ? "delete" : body.action === "urgent_delete" ? "archive" : body.action === "urgent_restore" ? "restore" : "update";
    await writeAudit(admin, {
      action: act, entityType: "tv_urgent", entityId: (next ?? before)?.id, actorId: actor.id, actorName: actor.name,
      metadata: { label: `ประกาศด่วน: ${(next ?? before)?.title ?? ""}`, urgentId: (next ?? before)?.id, ...(body.action === "urgent_end" ? { note: "เอาลงจากจอ" } : body.action === "urgent_purge" ? { note: "ลบถาวร" } : {}), changes: auditDiff(snap(before), snap(next)) },
    });
    void sendTvCommand({ type: "refresh" });
    return NextResponse.json({ urgent: list, item: next, previous: before });
  }

  // ── ประกาศ / ทดสอบเสียง (สถานะสด · ไม่แตะค่าตั้ง) ──
  if (body.action === "announce" || body.action === "announce_clear" || body.action === "test_sound" || body.action === "guide") {
    const live = await loadTvLive(admin);
    if (body.action === "guide") {
      const seconds = body.seconds === 0 ? 0 : Math.min(300, Math.max(10, Math.round(Number(body.seconds)) || 60));
      const guide = { id: `g${Date.now()}`, device: body.device || null, seconds, at: now };
      await saveTvLive(admin, { ...live, guide });
      const r = await sendTvCommand({ type: "guide", device: guide.device, seconds, id: guide.id });
      return NextResponse.json({ ok: true, live: r.ok });
    }
    if (body.action === "test_sound") {
      const k = parseTvSoundKey(body.dept ? `${body.kind}@${body.dept}` : body.kind);
      if (!k) return bad("เลือกเสียงที่จะทดสอบ");
      const test = { id: `${Date.now()}`, kind: k.kind, dept: k.dept, device: body.device || null, at: now };
      await saveTvLive(admin, { ...live, soundTest: test });
      const r = await sendTvCommand({ type: "sound", kind: k.kind, dept: k.dept, device: test.device, id: test.id });
      return NextResponse.json({ ok: true, live: r.ok });
    }
    const before = live.announce;
    let next = null;
    if (body.action === "announce") {
      const text = (body.text ?? "").trim().slice(0, 300);
      if (!text) return bad("พิมพ์ข้อความประกาศก่อน");
      const mins = body.minutes == null ? null : Math.min(7 * 24 * 60, Math.max(5, Math.round(Number(body.minutes)) || 60));
      const devices = Array.isArray(body.devices) ? body.devices.filter((x): x is string => typeof x === "string" && !!x).slice(0, 50) : [];
      next = { id: `${Date.now()}`, text, until: mins ? new Date(Date.now() + mins * 60_000).toISOString() : null, by: actor.name, at: now, ...(devices.length ? { devices } : {}) };
    }
    await saveTvLive(admin, { ...live, announce: next });
    await writeAudit(admin, {
      action: next ? "update" : "delete", entityType: "tv_announce", actorId: actor.id, actorName: actor.name,
      metadata: { label: "ประกาศบนทีวี", changes: auditDiff({ text: before?.text ?? null, until: before?.until ?? null, devices: before?.devices ?? null }, { text: next?.text ?? null, until: next?.until ?? null, devices: next?.devices ?? null }) },
    });
    void sendTvCommand({ type: "refresh" });
    return NextResponse.json({ announce: next, previous: before });
  }
  const audit = (action: string, id: string, meta: Record<string, unknown>) =>
    writeAudit(admin, { action, entityType: "tv_device", entityId: id, actorId: actor.id, actorName: actor.name, metadata: meta });

  if (body.action === "create") {
    const name = (body.name ?? "").trim().slice(0, 60) || "ทีวีโรงงาน";
    const token = newTvToken();
    const { data, error } = await admin.from("erp_tv_devices")
      .insert({ name, token_hash: hashTvToken(token), token_hint: token.slice(-4), created_by: actor.id })
      .select(TV_DEVICE_COLS).single();
    if (error || !data) return bad("สร้างลิงก์ทีวีไม่สำเร็จ กรุณาลองใหม่", 500);
    await audit("create", (data as TvDevice).id, { name, label: name });
    return NextResponse.json({ device: data, token });
  }

  if (!body.id) return bad("ไม่พบเครื่องทีวี");
  const { data: cur } = await admin.from("erp_tv_devices").select(TV_DEVICE_COLS).eq("id", body.id).maybeSingle();
  const d = cur as TvDevice | null;
  if (!d) return bad("ไม่พบเครื่องทีวี", 404);

  let patch: Record<string, unknown> | null = null;
  let token: string | null = null;
  switch (body.action) {
    case "rename": {
      const name = (body.name ?? "").trim().slice(0, 60);
      if (!name) return bad("กรุณาใส่ชื่อทีวี");
      patch = { name }; break;
    }
    case "revoke": patch = { revoked_at: now }; break;
    case "restore": patch = { revoked_at: null }; break;
    case "delete": patch = { deleted_at: now }; break;     // ลบแบบเก็บไว้ (ถังขยะ) — ลิงก์ใช้ไม่ได้ทันที
    case "undelete": patch = { deleted_at: null }; break;
    case "rotate": token = newTvToken(); patch = { token_hash: hashTvToken(token), token_hint: token.slice(-4), revoked_at: null }; break;
    // ค่าตั้งเฉพาะเครื่อง — เก็บเฉพาะหัวข้อที่ "ตั้งเอง" ({} = กลับไปใช้ค่ากลางทั้งหมด)
    case "settings": patch = { settings_override: cleanTvOverride(body.override) }; break;
    default: return bad("คำสั่งไม่ถูกต้อง");
  }
  const { data, error } = await admin.from("erp_tv_devices").update({ ...patch, updated_at: now }).eq("id", d.id).select(TV_DEVICE_COLS).single();
  if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  const visible = Object.fromEntries(Object.entries(patch).filter(([k]) => k !== "token_hash"));
  await audit(body.action, d.id, {
    label: d.name,
    changes: auditDiff(d as unknown as Record<string, unknown>, visible),
    ...(token ? { note: "ออกลิงก์ใหม่ ลิงก์เก่าใช้ไม่ได้แล้ว" } : {}),
    ...(body.action === "settings" ? { note: "ค่าตั้งเฉพาะเครื่อง" } : {}),
  });
  if (body.action === "settings") { clearTvFeedCache(); void sendTvCommand({ type: "refresh" }); }
  return NextResponse.json({ device: data, token });
}
