// ============================================================
// งานประจำเดือนของหน้าวางแผน — ฝั่ง server (อ่านรอบ · สร้างงานจากรอบ · ข้าม · ย้อนกลับ)
// ใช้ที่: /api/content-plan/recurring* และเครื่องมือ MCP list_content_plan / create_plan_task
// สร้างงานใช้ของกลาง createTaskFromRule (lib/creative-recurring) — งานย่อย/คนตรวจ/คอนเทนต์พ่วงมาจากเทมเพลตงาน
// "อัตโนมัติ" = สร้างตอนมีคนเปิดหน้าที่อ่านรอบ (lazy เหมือนงานประจำเดิม ไม่ใช้ cron)
// ============================================================
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { createTaskFromRule, type RecurringRule, type Template } from "@/lib/creative-recurring";
import {
  addDaysKey, campaignDatesFor, occurrenceTaskTitle, shouldAutoCreate,
  type PlanOccurrence, type PlanRule,
} from "@/lib/content-plan-recurring-rules";

type Admin = ReturnType<typeof supabaseAdmin>;

export const PLAN_RULE_COLS = "id, name, rule_kind, day_of_month, lead_days, brand_id, assignee_id, task_template_id, auto_create, auto_days, note, sort_order, is_active, weekday, interval_days, start_date, post_type, platforms";
export const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

export async function loadPlanRules(admin: Admin, opts: { includeInactive?: boolean } = {}): Promise<PlanRule[]> {
  let q = admin.from("content_plan_recurring").select(PLAN_RULE_COLS).is("deleted_at", null)
    .order("sort_order", { ascending: true }).order("created_at", { ascending: true });
  if (!opts.includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rules = (data ?? []) as PlanRule[];
  // ชื่อคนทำ / เทมเพลต / แบรนด์ ไว้โชว์ (ไม่ต้องโหลดซ้ำฝั่งหน้า)
  const uIds = [...new Set(rules.map((r) => r.assignee_id).filter((x): x is string => !!x))];
  const tIds = [...new Set(rules.map((r) => r.task_template_id).filter((x): x is string => !!x))];
  const bIds = [...new Set(rules.map((r) => r.brand_id).filter((x): x is string => !!x))];
  const [{ data: us }, { data: ts }, { data: bs }] = await Promise.all([
    uIds.length ? admin.from("user_profiles").select("id, display_name, username").in("id", uIds) : Promise.resolve({ data: [] as unknown[] }),
    tIds.length ? admin.from("erp_creative_task_templates").select("id, name").in("id", tIds) : Promise.resolve({ data: [] as unknown[] }),
    bIds.length ? admin.from("brands").select("id, name").in("id", bIds) : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const uName = new Map(((us ?? []) as { id: string; display_name: string | null; username: string | null }[]).map((u) => [u.id, u.display_name || u.username || null]));
  const tName = new Map(((ts ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
  const bName = new Map(((bs ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
  return rules.map((r) => ({
    ...r,
    assignee_name: r.assignee_id ? uName.get(r.assignee_id) ?? null : null,
    template_name: r.task_template_id ? tName.get(r.task_template_id) ?? null : null,
    brand_name: r.brand_id ? bName.get(r.brand_id) ?? null : null,
  }));
}

type OccRow = { recurring_id: string; campaign_date: string; status: string; task_id: string | null; created_by: string | null; content_id: string | null };
type TaskRow = { id: string; task_no: string | null; status: string; is_active: boolean | null };

/**
 * รอบทั้งหมดที่ "วันแคมเปญ หรือ วันต้องส่ง" อยู่ในช่วง [from, to] · เรียงตามวันแคมเปญ
 * autoCreate = สร้างงานให้รอบที่ตั้งอัตโนมัติและถึงเวลา (ใช้ตอนหน้าเว็บเปิด — MCP อ่านอย่างเดียวไม่สร้าง)
 */
export async function loadPlanOccurrences(admin: Admin, from: string, to: string, opts: { autoCreate?: boolean; ruleIds?: string[] } = {}): Promise<{ rules: PlanRule[]; occurrences: PlanOccurrence[]; autoCreated: number }> {
  let rules = await loadPlanRules(admin);
  if (opts.ruleIds?.length) rules = rules.filter((r) => opts.ruleIds!.includes(r.id));
  if (!rules.length) return { rules, occurrences: [], autoCreated: 0 };
  const maxLead = Math.max(0, ...rules.map((r) => r.lead_days));
  const campTo = addDaysKey(to, maxLead);
  const base: { rule: PlanRule; date: string; due: string }[] = [];
  for (const r of rules) {
    for (const d of campaignDatesFor(r, from, campTo)) {
      const due = addDaysKey(d, -r.lead_days);
      if ((d >= from && d <= to) || (due >= from && due <= to)) base.push({ rule: r, date: d, due });
    }
  }
  if (!base.length) return { rules, occurrences: [], autoCreated: 0 };

  const { data: occData } = await admin.from("content_plan_occurrences").select("recurring_id, campaign_date, status, task_id, created_by, content_id")
    .in("recurring_id", rules.map((r) => r.id)).gte("campaign_date", from).lte("campaign_date", campTo);
  const occMap = new Map(((occData ?? []) as OccRow[]).map((o) => [`${o.recurring_id}|${o.campaign_date}`, o]));
  const taskIds = [...new Set([...occMap.values()].map((o) => o.task_id).filter((x): x is string => !!x))];
  const contentIds = [...new Set([...occMap.values()].filter((o) => o.status === "content_created").map((o) => o.content_id).filter((x): x is string => !!x))];
  const [{ data: tData }, { data: stData }, { data: goneData }] = await Promise.all([
    taskIds.length ? admin.from("erp_creative_tasks").select("id, task_no, status, is_active").in("id", taskIds) : Promise.resolve({ data: [] as unknown[] }),
    admin.from("erp_creative_statuses").select("key, is_terminal").eq("is_terminal", true),
    // โพสต์ที่มาแทนรอบถูกลบ (เช่น ยกเลิกทั้งชุดของแผน Mass) → รอบกลับมาเป็น "วางแผน" ให้ลงใหม่ได้
    contentIds.length ? admin.from("erp_creative_content").select("id").in("id", contentIds).eq("is_active", false) : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const gone = new Set(((goneData ?? []) as { id: string }[]).map((r) => r.id));
  const taskMap = new Map(((tData ?? []) as TaskRow[]).map((t) => [t.id, t]));
  const terminal = new Set(((stData ?? []) as { key: string }[]).map((s) => s.key));

  const occurrences: PlanOccurrence[] = base.map(({ rule, date, due }) => {
    const row = occMap.get(`${rule.id}|${date}`);
    const task = row?.task_id ? taskMap.get(row.task_id) : undefined;
    let status: PlanOccurrence["status"] = "planned";
    if (row?.status === "skipped") status = "skipped";
    else if (row?.status === "content_created" && !gone.has(row.content_id ?? "")) status = "content_created";
    else if (row?.status === "task_created" && task && task.is_active !== false && task.status !== "cancelled") status = terminal.has(task.status) ? "done" : "task_created";
    return {
      key: `${rule.id}|${date}`, recurring_id: rule.id, name: rule.name, campaign_date: date, due_date: due, status,
      task_id: status === "task_created" || status === "done" ? task?.id ?? null : null,
      task_no: status === "task_created" || status === "done" ? task?.task_no ?? null : null,
      task_status: task?.status ?? null, brand_id: rule.brand_id, auto_create: rule.auto_create,
      content_id: status === "content_created" ? row?.content_id ?? null : null,
    };
  }).sort((a, b) => (a.campaign_date === b.campaign_date ? a.name.localeCompare(b.name, "th") : a.campaign_date.localeCompare(b.campaign_date)));

  let autoCreated = 0;
  if (opts.autoCreate) {
    const today = bkkToday();
    const ruleById = new Map(rules.map((r) => [r.id, r]));
    for (const o of occurrences) {
      const r = ruleById.get(o.recurring_id)!;
      if (!shouldAutoCreate(r, o, today)) continue;
      const res = await createTaskForOccurrence(admin, r, o.campaign_date, null, { auto: true });
      if (res.ok) { o.status = "task_created"; o.task_id = res.task_id; o.task_no = res.task_no; autoCreated++; }
    }
  }
  return { rules, occurrences, autoCreated };
}

/** สร้างงาน WIP จากรอบ 1 รอบ (กันกดซ้ำด้วย unique recurring_id+campaign_date) */
export async function createTaskForOccurrence(admin: Admin, rule: PlanRule, campaignDate: string, actorId: string | null, opts: { auto?: boolean; via?: string } = {}): Promise<{ ok: true; task_id: string; task_no: string | null; title: string; due_date: string } | { ok: false; error: string }> {
  if (!campaignDatesFor(rule, campaignDate, campaignDate).length) return { ok: false, error: "วันที่นี้ไม่ใช่รอบของงานประจำนี้" };
  const { data: exist } = await admin.from("content_plan_occurrences").select("status, task_id").eq("recurring_id", rule.id).eq("campaign_date", campaignDate).maybeSingle();
  if (exist) {
    const ex = exist as { status: string; task_id: string | null };
    if (ex.status === "task_created" && ex.task_id) {
      const { data: tk } = await admin.from("erp_creative_tasks").select("is_active, status").eq("id", ex.task_id).maybeSingle();
      const t = tk as { is_active: boolean | null; status: string } | null;
      if (t && t.is_active !== false && t.status !== "cancelled") return { ok: false, error: "รอบนี้สร้างงานไปแล้ว" };
    }
    // แถวเก่า (ข้าม / งานถูกลบหรือยกเลิก) → ล้างก่อน แล้วสร้างใหม่
    await admin.from("content_plan_occurrences").delete().eq("recurring_id", rule.id).eq("campaign_date", campaignDate);
  }
  const { error: insErr } = await admin.from("content_plan_occurrences").insert({ recurring_id: rule.id, campaign_date: campaignDate, status: "task_created", created_by: actorId });
  if (insErr) return { ok: false, error: /duplicate|unique/i.test(insErr.message) ? "รอบนี้กำลังสร้างงานอยู่ ลองรีเฟรช" : "บันทึกรอบไม่สำเร็จ ลองใหม่" };

  let tpl: Template | null = null;
  if (rule.task_template_id) {
    const { data } = await admin.from("erp_creative_task_templates").select("id, task_type, default_priority, brand_id, default_reviewer_id, platforms, steps, content_items").eq("id", rule.task_template_id).maybeSingle();
    tpl = (data as Template | null) ?? null;
  }
  const due = addDaysKey(campaignDate, -rule.lead_days);
  const title = occurrenceTaskTitle(rule, campaignDate);
  const synth: RecurringRule = {
    id: rule.id, name: rule.name, template_id: rule.task_template_id, frequency: "monthly", interval_n: 1,
    assignee_id: rule.assignee_id, brand_id: rule.brand_id, campaign_id: null,
    start_date: due, end_date: null, next_run: null, last_run: null, created_by: actorId,
    description: `งานประจำจากหน้าวางแผน — วันแคมเปญ ${campaignDate}${rule.note ? `\n${rule.note}` : ""}`,
  };
  const taskId = await createTaskFromRule(admin, synth, tpl, due, {
    title, dueDate: due,
    audit: { source: "content_plan_recurring", campaign_date: campaignDate, auto: !!opts.auto, via: opts.via ?? null },
  });
  if (!taskId) {
    await admin.from("content_plan_occurrences").delete().eq("recurring_id", rule.id).eq("campaign_date", campaignDate);
    return { ok: false, error: "สร้างงานไม่สำเร็จ ลองใหม่" };
  }
  await admin.from("content_plan_occurrences").update({ task_id: taskId, updated_at: new Date().toISOString() }).eq("recurring_id", rule.id).eq("campaign_date", campaignDate);
  const { data: tk } = await admin.from("erp_creative_tasks").select("task_no").eq("id", taskId).maybeSingle();
  return { ok: true, task_id: taskId, task_no: (tk as { task_no: string | null } | null)?.task_no ?? null, title, due_date: due };
}

/**
 * เปลี่ยนรอบเป็นโพสต์จริงในปฏิทินคอนเทนต์ (ปฏิทินรวมแผน 2026-12-14) — สร้างแถวคอนเทนต์ (ชื่อ/แบรนด์/วัน/ประเภท/ช่องทาง จากเทมเพลต)
 * แล้วจดรอบเป็น content_created · ย้อนกลับ = resetOccurrence (ลบโพสต์แบบเก็บไว้)
 */
export type OccContentBody = { title: string; brand_id: string | null; scheduled_at: string; post_type: string | null; platforms: string[]; status: "draft"; assignee_id: string | null; brief: string | null };
export async function makeOccurrenceReal(admin: Admin, rule: PlanRule, campaignDate: string, actor: { id: string | null; name: string | null },
  /** ตัวสร้างโพสต์กลาง (runContentCreate) — ส่งมาจาก API กันไฟล์ lib พึ่งโฟลเดอร์ app */
  createContent: (body: OccContentBody) => Promise<{ ok: true; id: string } | { ok: false; error: string }>): Promise<{ ok: true; content_id: string } | { ok: false; error: string }> {
  if (!campaignDatesFor(rule, campaignDate, campaignDate).length) return { ok: false, error: "วันที่นี้ไม่ใช่รอบของงานประจำนี้" };
  const { data: exist } = await admin.from("content_plan_occurrences").select("status, content_id").eq("recurring_id", rule.id).eq("campaign_date", campaignDate).maybeSingle();
  const ex = exist as { status: string; content_id: string | null } | null;
  if (ex?.status === "content_created" && ex.content_id) {
    const { data: c } = await admin.from("erp_creative_content").select("is_active").eq("id", ex.content_id).maybeSingle();
    if (c && (c as { is_active: boolean | null }).is_active !== false) return { ok: false, error: "รอบนี้เป็นโพสต์จริงแล้ว" };
  }
  if (ex?.status === "task_created") return { ok: false, error: "รอบนี้สร้างงานไปแล้ว — ย้อนกลับก่อนถ้าจะเปลี่ยนเป็นโพสต์" };
  const now = new Date().toISOString();
  const made = await createContent({
    title: occurrenceTaskTitle(rule, campaignDate), brand_id: rule.brand_id, scheduled_at: `${campaignDate}T10:00`,
    post_type: rule.post_type || null, platforms: rule.platforms ?? [], status: "draft", assignee_id: rule.assignee_id, brief: rule.note || null,
  });
  if (!made.ok) return { ok: false, error: made.error || "สร้างโพสต์ไม่สำเร็จ ลองใหม่" };
  const contentId = made.id;
  const { error: oErr } = await admin.from("content_plan_occurrences").upsert({ recurring_id: rule.id, campaign_date: campaignDate, status: "content_created", task_id: null, content_id: contentId, created_by: actor.id, updated_at: now }, { onConflict: "recurring_id,campaign_date" });
  if (oErr) { await admin.from("erp_creative_content").update({ is_active: false }).eq("id", contentId); return { ok: false, error: "บันทึกรอบไม่สำเร็จ ลองใหม่" }; }
  return { ok: true, content_id: contentId };
}

/** ข้ามรอบ (ไม่ต้องทำเดือนนี้) — รอบที่มีงานอยู่ต้องย้อนกลับก่อน */
export async function skipOccurrence(admin: Admin, rule: PlanRule, campaignDate: string, actor: { id: string | null; name: string | null }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!campaignDatesFor(rule, campaignDate, campaignDate).length) return { ok: false, error: "วันที่นี้ไม่ใช่รอบของงานประจำนี้" };
  const { data: exist } = await admin.from("content_plan_occurrences").select("status, task_id").eq("recurring_id", rule.id).eq("campaign_date", campaignDate).maybeSingle();
  if (exist && (exist as { status: string }).status === "task_created") {
    const tid = (exist as { task_id: string | null }).task_id;
    const { data: tk } = tid ? await admin.from("erp_creative_tasks").select("is_active, status").eq("id", tid).maybeSingle() : { data: null };
    const t = tk as { is_active: boolean | null; status: string } | null;
    if (t && t.is_active !== false && t.status !== "cancelled") return { ok: false, error: "รอบนี้มีงานแล้ว — กดย้อนกลับก่อนถ้าจะข้าม" };
  }
  const { error } = await admin.from("content_plan_occurrences").upsert({ recurring_id: rule.id, campaign_date: campaignDate, status: "skipped", task_id: null, created_by: actor.id, updated_at: new Date().toISOString() }, { onConflict: "recurring_id,campaign_date" });
  if (error) return { ok: false, error: "บันทึกไม่สำเร็จ ลองใหม่" };
  await writeAudit(admin, { action: "skip", entityType: "content_plan_occurrence", entityId: rule.id, actorId: actor.id, actorName: actor.name, metadata: { name: rule.name, campaign_date: campaignDate, changes: { status: { old: exist ? (exist as { status: string }).status : "planned", new: "skipped" } } } });
  return { ok: true };
}

/**
 * ย้อนรอบกลับเป็น "วางแผน": ข้าม → ยกเลิกการข้าม · สร้างงานแล้ว → ลบงานแบบเก็บไว้ (soft delete งาน + คอนเทนต์พ่วง)
 * ลบงานได้เมื่อ: คนสร้างเองภายใน 24 ชม. หรือมีสิทธิ์ลบงาน (canDeleteTask)
 */
export async function resetOccurrence(admin: Admin, rule: PlanRule, campaignDate: string, actor: { id: string | null; name: string | null }, canDeleteTask: boolean): Promise<{ ok: true; removed_task: string | null } | { ok: false; error: string }> {
  const { data: exist } = await admin.from("content_plan_occurrences").select("status, task_id, created_by, content_id").eq("recurring_id", rule.id).eq("campaign_date", campaignDate).maybeSingle();
  if (!exist) return { ok: true, removed_task: null };
  const ex = exist as { status: string; task_id: string | null; created_by: string | null; content_id: string | null };
  let removed: string | null = null;
  if (ex.status === "content_created" && ex.content_id) {
    // โพสต์ที่เปลี่ยนจากรอบ → ลบแบบเก็บไว้ (กู้ได้จากถังขยะคอนเทนต์)
    await admin.from("erp_creative_content").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", ex.content_id).eq("is_active", true);
    await writeAudit(admin, { action: "delete", entityType: "creative_content", entityId: ex.content_id, actorId: actor.id, actorName: actor.name, metadata: { undo_plan_occurrence: true, campaign_date: campaignDate, changes: { is_active: { old: true, new: false } } } });
  }
  if (ex.status === "task_created" && ex.task_id) {
    const { data: tk } = await admin.from("erp_creative_tasks").select("id, task_no, created_by, created_at, is_active").eq("id", ex.task_id).maybeSingle();
    const t = tk as { id: string; task_no: string | null; created_by: string | null; created_at: string; is_active: boolean | null } | null;
    if (t && t.is_active !== false) {
      const mineRecent = !!actor.id && (t.created_by === actor.id || ex.created_by === actor.id) && Date.now() - Date.parse(t.created_at) <= 24 * 3600_000;
      if (!mineRecent && !canDeleteTask) return { ok: false, error: "ย้อนกลับได้เฉพาะงานที่คุณสร้างภายใน 24 ชม. — งานอื่นให้ลบที่หน้างาน" };
      const now = new Date().toISOString();
      await admin.from("erp_creative_tasks").update({ is_active: false, updated_at: now }).eq("id", t.id);
      await admin.from("erp_creative_content").update({ is_active: false, updated_at: now }).eq("task_id", t.id).eq("is_active", true);
      await writeAudit(admin, { action: "delete", entityType: "creative_task", entityId: t.id, actorId: actor.id, actorName: actor.name, metadata: { task_no: t.task_no, undo_plan_occurrence: true, campaign_date: campaignDate, changes: { is_active: { old: true, new: false } } } });
      removed = t.task_no ?? t.id;
    }
  }
  await admin.from("content_plan_occurrences").delete().eq("recurring_id", rule.id).eq("campaign_date", campaignDate);
  await writeAudit(admin, { action: "reset", entityType: "content_plan_occurrence", entityId: rule.id, actorId: actor.id, actorName: actor.name, metadata: { name: rule.name, campaign_date: campaignDate, changes: { status: { old: ex.status, new: "planned" } } } });
  return { ok: true, removed_task: removed };
}
