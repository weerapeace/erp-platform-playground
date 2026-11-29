/**
 * /api/voice-assistant/settings — ตั้งค่าผู้ช่วยเสียง (หน้า /admin/voice-assistant · คู่มือ docs/voice-assistant.md)
 *
 * GET              → { data: VoiceSettings, history: [...ประวัติการตั้งค่า 20 ครั้งล่าสุด] } — สิทธิ์ admin.paid_services
 * GET ?view=log    → { data: [...คำสั่งเสียงล่าสุด 100 รายการ (audit voice_command)] } — ใครพูดอะไร ระบบทำอะไร (channel line = จาก LINE)
 * GET ?view=line   → { bot: { name, ready } | null, people: [...บัญชี ERP ที่ผูก LINE แล้ว] } — แท็บ LINE (สั่งงานผ่านแชตบอทบริษัท)
 * PUT { settings } → บันทึกทั้งชุด (ตรวจค่าด้วย normalizeVoiceSettings) · ลงประวัติ (changes: auditDiff ต่อคำสั่ง) · คืนค่าเดิมไว้ทำปุ่มย้อนกลับ
 *
 * ที่เก็บ = ui_config VOICE_SETTINGS_KEY (ไม่มีตารางใหม่) · เปิด-ปิดทั้งระบบ / ใครใช้ได้ / งบ / รุ่น AI ยังอยู่ที่ศูนย์ AI (/admin/paid-services)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { loadVoiceSettings } from "@/lib/voice-assistant-server";
import { normalizeVoiceSettings, VOICE_COMMANDS, VOICE_SETTINGS_KEY, voiceLineOf } from "@/lib/voice-assistant";
import { companyBot, companyBotKeyOf } from "@/lib/line-company-server";
import { loadLineConfig, type LineConfig } from "@/lib/line-send";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ENTITY = "voice_assistant_settings";

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "admin.paid_services");
  if (denied) return denied;
  const admin = supabaseAdmin();
  if (new URL(request.url).searchParams.get("view") === "log") {
    const { data, error } = await admin.from("audit_logs").select("id, created_at, metadata")
      .eq("action", "voice_command").order("created_at", { ascending: false }).limit(100);
    if (error) return NextResponse.json({ data: [], error: "โหลดประวัติคำสั่งไม่สำเร็จ" }, { status: 500 });
    return NextResponse.json({ data: data ?? [], error: null }, { headers: { "Cache-Control": "no-store" } });
  }
  if (new URL(request.url).searchParams.get("view") === "line") return NextResponse.json(await lineOverview(admin), { headers: { "Cache-Control": "no-store" } });
  const [settings, hist] = await Promise.all([
    loadVoiceSettings(),
    admin.from("audit_logs").select("id, created_at, metadata").eq("entity_type", ENTITY).order("created_at", { ascending: false }).limit(20),
  ]);
  return NextResponse.json({ data: settings, history: hist.data ?? [], error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest) {
  const denied = await guardApi(request, "admin.paid_services");
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { settings?: unknown } | null;
  if (!body?.settings) return NextResponse.json({ error: "ไม่มีค่าตั้งที่จะบันทึก" }, { status: 400 });
  const next = normalizeVoiceSettings(body.settings);
  const before = await loadVoiceSettings();
  if (JSON.stringify(next) === JSON.stringify(before)) return NextResponse.json({ data: next, before, error: null });

  const admin = supabaseAdmin();
  const { error } = await admin.from("ui_config").upsert({ key: VOICE_SETTINGS_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกการตั้งค่าไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });

  // ประวัติ: แตกเป็นช่องรายคำสั่ง (เปิด/โหมด/ตัวอย่าง) ให้หน้าดูประวัติอ่านง่าย
  const flat = (s: typeof next) => Object.fromEntries(VOICE_COMMANDS.flatMap((k) => [
    [`${k}.enabled`, s.commands[k].enabled], [`${k}.mode`, s.commands[k].mode], [`${k}.examples`, s.commands[k].examples.join(" | ")],
  ]).concat([["line.enabled", voiceLineOf(s).enabled], ["line.off", voiceLineOf(s).off.join(", ")]]));
  const actor = await requestActor(supabaseFromRequest(request));
  await writeAudit(admin, {
    action: "update", entityType: ENTITY, actorId: actor.id, actorName: actor.name,
    metadata: { changes: auditDiff(flat(before), flat(next)) },
  });
  return NextResponse.json({ data: next, before, error: null });
}

/** แท็บ LINE: บอทบริษัทพร้อมไหม + ใครผูกบัญชี ERP กับ LINE แล้ว (ผูกเอง /account/line · พนักงานที่ HR ยืนยัน + มีบัญชี ERP) */
async function lineOverview(admin: ReturnType<typeof supabaseAdmin>) {
  const cfg = await loadLineConfig(admin).catch((): LineConfig => ({} as LineConfig));
  const bot = companyBotKeyOf(cfg) ? companyBot(cfg) : null;
  const [own, emps, users] = await Promise.all([
    admin.from("user_profiles").select("id, display_name, username, role").not("line_user_id", "is", null).eq("active", true),
    admin.from("line_memberships").select("employee_id, hr_confirmed_at").eq("status", "linked"),
    admin.from("user_profiles").select("id, display_name, username, role, employee_id").not("employee_id", "is", null).eq("active", true),
  ]);
  const people: { user_id: string; name: string; role: string | null; via: "account" | "employee"; hr_confirmed?: boolean }[] = [];
  for (const u of (own.data ?? []) as { id: string; display_name?: string; username?: string; role?: string }[])
    people.push({ user_id: u.id, name: u.display_name || u.username || "—", role: u.role ?? null, via: "account" });
  const byEmp = new Map(((users.data ?? []) as { id: string; display_name?: string; username?: string; role?: string; employee_id: string }[]).map((u) => [u.employee_id, u]));
  for (const m of (emps.data ?? []) as { employee_id: string; hr_confirmed_at: string | null }[]) {
    const u = byEmp.get(m.employee_id);
    if (!u || people.some((p) => p.user_id === u.id)) continue;
    people.push({ user_id: u.id, name: u.display_name || u.username || "—", role: u.role ?? null, via: "employee", hr_confirmed: !!m.hr_confirmed_at });
  }
  const { count } = await admin.from("user_profiles").select("id", { count: "exact", head: true }).eq("active", true);
  return { bot: bot ? { name: bot.bot_name || bot.label || "บอทบริษัท", basic_id: bot.basic_id || null, ready: true } : null, people, active_users: count ?? null, error: null };
}
