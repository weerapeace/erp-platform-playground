/**
 * /api/creative-tasks/line-ref-bot — บอทไลน์ Ref (แท็บ "บอทไลน์ (Ref)" + "กล่องจากไลน์" ในป๊อปตั้งค่า Workflow หน้า /tasks)
 *   GET  ?view=settings (ค่าเริ่ม) → ค่าตั้ง + กลุ่มไลน์ที่ระบบรู้จัก + บอททั้งหมด + canEdit · สิทธิ์ tasks.view
 *   GET  ?view=inbox&tab=open|done|dismissed → ชุดรูปจากไลน์ · สิทธิ์ tasks.view
 *   PUT  { settings } → บันทึกค่าตั้ง (คืนค่าเดิมไว้ให้ปุ่ม "ย้อนกลับ") · สิทธิ์ admin.users (เหมือนศูนย์ LINE) · audit changes: auditDiff
 *   POST { action: convert|dismiss|restore|edit, id, ... } → ทำต่อจากกล่องจากไลน์ · สิทธิ์ tasks.create · audit ใน lib/line-ref-bot-server
 * กติกา lib/line-ref-bot.ts · server lib/line-ref-bot-server.ts · คู่มือ docs/line-ref-bot.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { loadLineGroupSetup } from "@/lib/line-intake";
import { lineBotKeyFor, lineBots, loadLineConfig } from "@/lib/line-send";
import { REF_BOT_KEY, REF_CHOICE_KEYS, isIsoDate, normalizeRefBotSettings, type RefChoiceKey } from "@/lib/line-ref-bot";
import {
  clearRefBotCache, convertRefBatch, dismissRefBatch, editRefBatchBrief, listRefInbox, loadRefBotSettings, restoreRefBatch,
} from "@/lib/line-ref-bot-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ระบบที่รับรูปทุกรูปในกลุ่ม — ถ้ากลุ่มบอท Ref ซ้ำกับกลุ่มพวกนี้ รูปจะเข้า 2 ที่ (หน้าจอขึ้นเตือน) */
const IMAGE_SLOTS = ["purchase_capture", "design_intake", "design_idea", "problem_intake"];

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  try {
    if (sp.get("view") === "inbox") {
      const tab = sp.get("tab") === "done" ? "done" : sp.get("tab") === "dismissed" ? "dismissed" : "open";
      const [rows, cfg] = await Promise.all([listRefInbox(admin, tab), loadRefBotSettings(admin, true)]);
      const names = Object.fromEntries(cfg.groups.map((g) => [g.id, g.name]));
      return NextResponse.json({ data: rows.map((r) => ({ ...r, group_name: names[r.group_id] ?? null })), canAct: await apiCan(request, "tasks.create") });
    }
    const [settings, line, setup, canEdit] = await Promise.all([
      loadRefBotSettings(admin, true), loadLineConfig(admin),
      loadLineGroupSetup(admin, "creative", IMAGE_SLOTS).catch(() => null), apiCan(request, "admin.users"),
    ]);
    const imageGroups = new Set(IMAGE_SLOTS.map((k) => String((line.groups as Record<string, unknown> | undefined)?.[k] ?? "")).filter(Boolean));
    return NextResponse.json({
      settings, canEdit,
      bots: lineBots(line).map((b) => ({ key: b.key, label: b.label, has_token: !!b.token })),
      default_bot: lineBotKeyFor(line, "creative"),
      groups: (setup?.groups ?? []).map((g) => ({ id: g.id, name: g.name, members: g.members, reachable: g.reachable, uses: g.uses, image_conflict: imageGroups.has(g.id) })),
      image_groups: [...imageGroups],
    });
  } catch (e) {
    return NextResponse.json({ error: "โหลดข้อมูลบอทไลน์ไม่สำเร็จ ลองใหม่อีกครั้ง", detail: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { settings?: unknown };
  const next = normalizeRefBotSettings(body.settings);
  if (next.enabled && !next.groups.length) return NextResponse.json({ error: "เลือกกลุ่มไลน์อย่างน้อย 1 กลุ่มก่อนเปิดใช้" }, { status: 400 });
  if (next.callers === "listed" && !next.caller_ids.length) return NextResponse.json({ error: "เลือกคนที่เรียกบอทได้อย่างน้อย 1 คน" }, { status: 400 });
  if (!next.choices.some((c) => c.on && c.key !== "none")) return NextResponse.json({ error: "ต้องเปิดอย่างน้อย 1 ปุ่มที่สร้างของได้" }, { status: 400 });
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const { data: row, error } = await admin.from("china_app_settings").select("id, sval").eq("skey", REF_BOT_KEY).maybeSingle();
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const prev = normalizeRefBotSettings((row as { sval?: unknown } | null)?.sval);
  const w = row?.id
    ? await admin.from("china_app_settings").update({ sval: next }).eq("id", row.id)
    : await admin.from("china_app_settings").insert({ skey: REF_BOT_KEY, sval: next });
  if (w.error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  clearRefBotCache();
  const flat = (x: typeof next) => ({
    enabled: x.enabled, bot_key: x.bot_key, groups: x.groups.map((g) => g.name || g.id).join(", "), callers: x.callers,
    caller_ids: x.caller_ids.length, only_tagger: x.only_tagger, window_min: x.window_min, recent_tasks: x.recent_tasks,
    choices: x.choices.map((c) => `${c.on ? "✓" : "✗"}${c.label}(${c.date})`).join(" · "),
    ...Object.fromEntries(Object.entries(x.texts).map(([k, v]) => [`text_${k}`, v])),
  });
  await writeAudit(admin, { action: "update", entityType: "china_app_settings", actorId: actor.id, actorName: actor.name, metadata: { skey: REF_BOT_KEY, label: "บอทไลน์ Ref", changes: auditDiff(flat(prev), flat(next)) } });
  return NextResponse.json({ ok: true, settings: next, previous: prev });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id ?? "");
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบชุดรูปนี้" }, { status: 400 });
  const admin = supabaseAdmin();
  const a = await requestActor(supabaseFromRequest(request));
  const actor = { id: a.id, name: a.name };
  const action = String(body.action ?? "");

  if (action === "dismiss") return (await dismissRefBatch(admin, id, actor)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "ชุดนี้ถูกทำไปแล้ว" }, { status: 409 });
  if (action === "restore") return (await restoreRefBatch(admin, id, actor)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "กู้คืนไม่ได้ (ไม่ได้อยู่ในถังทิ้ง)" }, { status: 409 });
  if (action === "edit") return (await editRefBatchBrief(admin, id, String(body.brief ?? ""), actor)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "แก้ได้เฉพาะชุดที่รอทำ" }, { status: 409 });
  if (action !== "convert") return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });

  const choice = String(body.choice ?? "") as RefChoiceKey;
  if (!REF_CHOICE_KEYS.includes(choice) || choice === "none") return NextResponse.json({ error: "เลือกว่าจะทำอะไรกับรูปชุดนี้ก่อน" }, { status: 400 });
  const due = body.due_date == null || body.due_date === "" ? null : String(body.due_date);
  if (due && !isIsoDate(due)) return NextResponse.json({ error: "วันที่ไม่ถูกต้อง" }, { status: 400 });
  const taskId = body.task_id ? String(body.task_id) : null;
  if (choice === "existing_task" && (!taskId || !UUID.test(taskId))) return NextResponse.json({ error: "เลือกงานที่จะแนบก่อน" }, { status: 400 });
  const r = await convertRefBatch(admin, id, {
    choice, task_id: taskId, due_date: due,
    title: body.title == null ? null : String(body.title).slice(0, 200), brief: body.brief == null ? null : String(body.brief).slice(0, 4000),
  }, actor, null, "web");
  return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: r.status });
}
