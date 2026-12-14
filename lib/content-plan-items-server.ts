/**
 * 📌 แผนโปรโมท (รายการแผน) — ตัวโหลด/บันทึกฝั่งเซิร์ฟเวอร์ (ของกลาง · ทางเดียวที่ทุกที่ใช้)
 * --------------------------------------------------------------------------
 * ใช้ที่: /api/content-plan-items* (แผงแผนในหน้าวางแผน) · เครื่องมือ AI lib/mcp/erp-plan-item-tools-server
 * แผน = แถว erp_creative_campaigns kind='plan' · แคมเปญใหญ่เดิม = kind='campaign' (โชว์เป็นแถบเส้นประ + รวมความคืบหน้าแผนย่อย)
 * โพสต์ร่างจากแผน = runContentCreate (ตัวสร้างโพสต์กลาง) + campaign_id · งานจากแผน = createCreativeTask (ตัวสร้างงานกลาง) + campaign_id
 * ทุกการเขียนลง audit (entity creative_campaign) พร้อม changes: auditDiff · ลบ = is_active=false (กู้คืนได้)
 * กติกาบริสุทธิ์ (สถานะ/เป้าหมาย/ตารางโพสต์) = lib/content-plan-items
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit, auditDiff } from "@/lib/audit";
import { userLabelMap } from "@/lib/creative-tasks-server";
import { terminalStatusKeys } from "@/lib/creative-statuses-server";
import { runContentCreate } from "@/app/api/creative-content/run-create";
import { createCreativeTask, type CreateTaskBody } from "@/lib/creative-task-create-server";
import {
  EMPTY_COUNTS, addCounts, cleanUpcoming, countProgress, goalFrom, isDateKey, needsPosts, overdueDays, overlaps, planPostSlots, planPostTitle, statusFrom,
  type PlanCounts, type PlanGoal, type PlanKind, type PlanStatus, type PostSlot, type PostSlotSpec, type UpcomingItem,
} from "@/lib/content-plan-items";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/** คนที่เรียกหน้าเว็บ (ไว้กรองสิทธิ์เห็น + ลงชื่อใน audit) */
export async function planViewer(request: Request): Promise<{ id: string; name: string | null; isManager: boolean } | null> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return null;
  const { data: prof } = await supabaseAdmin().from("user_profiles").select("role, display_name").eq("id", user.id).maybeSingle();
  const p = prof as { role?: string; display_name?: string | null } | null;
  return { id: user.id, name: p?.display_name || user.email || null, isManager: ["admin", "manager"].includes(p?.role ?? "") };
}

export const PLAN_COLS = "id, name, kind, parent_id, brand_id, goal, platforms, parent_sku_ids, upcoming, post_target, status, start_date, end_date, owner_id, note, objective, is_active, created_by, created_at, updated_at, visibility, shared_user_ids";
/** ช่องที่แก้ได้ผ่านทางแผน (ตัวกรองกันช่องแปลก) */
export const PLAN_EDITABLE = ["name", "brand_id", "goal", "platforms", "parent_sku_ids", "upcoming", "post_target", "status", "start_date", "end_date", "owner_id", "note", "parent_id"] as const;
type Editable = (typeof PLAN_EDITABLE)[number];

export type PlanItem = {
  id: string; kind: PlanKind; name: string; parent_id: string | null; parent_name: string | null;
  brand_id: string | null; brand_name: string | null; brand_color: string | null;
  goal: PlanGoal | null; platforms: string[]; parent_sku_ids: string[]; products: { id: string; code: string; name: string | null }[];
  upcoming: UpcomingItem[]; post_target: number | null; status: PlanStatus; start_date: string | null; end_date: string | null;
  owner_id: string | null; owner_name: string | null; note: string | null; objective: string | null; is_active: boolean;
  created_by: string | null; created_at: string; updated_at: string;
  counts: PlanCounts;      // โพสต์/งานที่ผูกกับแผนนี้ตรง ๆ
  rollup: PlanCounts;      // รวมแผนย่อย (แคมเปญใหญ่)
  child_count: number; overdue_days: number; needs_posts: boolean;
};

type Raw = Record<string, unknown>;
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** โหลดแผน (+ แคมเปญใหญ่ถ้าขอ) พร้อมชื่อแบรนด์/คน/รุ่น + ความคืบหน้าโพสต์/งาน */
export async function loadPlanItems(admin: Admin, opts: {
  from?: string | null; to?: string | null; ids?: string[]; kinds?: PlanKind[]; includeInactive?: boolean; brandId?: string | null;
  viewer?: { id: string; isManager: boolean } | null;
} = {}): Promise<PlanItem[]> {
  let q = admin.from("erp_creative_campaigns").select(`${PLAN_COLS}, brand:brands!brand_id(name, color)`).order("start_date", { ascending: true, nullsFirst: false }).limit(800);
  if (opts.ids?.length) q = q.in("id", opts.ids.filter((x) => UUID.test(x)));
  else q = q.in("kind", opts.kinds?.length ? opts.kinds : ["plan"]);
  if (!opts.includeInactive) q = q.eq("is_active", true);
  if (opts.brandId) q = q.eq("brand_id", opts.brandId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  let rows = (data ?? []) as Raw[];
  // สิทธิ์เห็นเหมือนหน้าแคมเปญ: แอดมิน/ผู้จัดการเห็นทั้งหมด · คนอื่นเห็น ทั้งทีม / ของตัวเอง / ที่แชร์ให้
  if (opts.viewer && !opts.viewer.isManager) {
    const me = opts.viewer.id;
    rows = rows.filter((r) => (r.visibility ?? "team") === "team" || r.owner_id === me || r.created_by === me || arr(r.shared_user_ids).includes(me));
  }
  if (opts.from && opts.to) rows = rows.filter((r) => overlaps({ start_date: (r.start_date as string) ?? null, end_date: (r.end_date as string) ?? null }, opts.from as string, opts.to as string));
  return decoratePlans(admin, rows);
}

/** ใส่ชื่อ/ความคืบหน้าให้แถวดิบ (ใช้ทั้งตัวโหลดและหลังบันทึก) */
export async function decoratePlans(admin: Admin, rows: Raw[]): Promise<PlanItem[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => String(r.id));
  // แผนย่อยของแคมเปญใหญ่ที่อยู่ในชุดนี้ (ไว้รวมความคืบหน้า) — แผนย่อยที่ไม่อยู่ในช่วงที่ดูก็นับ
  const campIds = rows.filter((r) => r.kind === "campaign").map((r) => String(r.id));
  const { data: kidData } = campIds.length
    ? await admin.from("erp_creative_campaigns").select("id, parent_id").in("parent_id", campIds).eq("is_active", true).eq("kind", "plan")
    : { data: [] as Raw[] };
  const kids = (kidData ?? []) as { id: string; parent_id: string }[];
  const allIds = [...new Set([...ids, ...kids.map((k) => k.id)])];
  const parentIds = [...new Set(rows.map((r) => r.parent_id as string | null).filter((x): x is string => !!x && UUID.test(x)))];
  const skuIds = [...new Set(rows.flatMap((r) => arr(r.parent_sku_ids)).filter((x) => UUID.test(x)))];

  const [postRes, taskRes, prodRes, parentRes, owners, done] = await Promise.all([
    admin.from("erp_creative_content").select("campaign_id, status").in("campaign_id", allIds).eq("is_active", true).or(NOT_PROPOSAL_OR).limit(5000),
    admin.from("erp_creative_tasks").select("campaign_id, status").in("campaign_id", allIds).eq("is_active", true).limit(5000),
    skuIds.length ? admin.from("parent_skus_v2").select("id, code, name_th").in("id", skuIds) : Promise.resolve({ data: [] as Raw[] }),
    parentIds.length ? admin.from("erp_creative_campaigns").select("id, name").in("id", parentIds) : Promise.resolve({ data: [] as Raw[] }),
    userLabelMap(admin, rows.map((r) => r.owner_id as string | null)),
    terminalStatusKeys(admin),
  ]);
  const postsBy = new Map<string, { status: string }[]>(); const tasksBy = new Map<string, { status: string }[]>();
  for (const p of (postRes.data ?? []) as { campaign_id: string; status: string }[]) (postsBy.get(p.campaign_id) ?? postsBy.set(p.campaign_id, []).get(p.campaign_id)!).push(p);
  for (const t of (taskRes.data ?? []) as { campaign_id: string; status: string }[]) (tasksBy.get(t.campaign_id) ?? tasksBy.set(t.campaign_id, []).get(t.campaign_id)!).push(t);
  const doneTask = (s: string) => done.has(s) && s !== "cancelled";
  const countsOf = (id: string) => countProgress(postsBy.get(id) ?? [], tasksBy.get(id) ?? [], doneTask);
  const prodMap = new Map(((prodRes.data ?? []) as { id: string; code: string; name_th: string | null }[]).map((p) => [p.id, { id: p.id, code: p.code, name: p.name_th }]));
  const parentMap = new Map(((parentRes.data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
  const today = bkkToday();

  return rows.map((r) => {
    const id = String(r.id);
    const b = (Array.isArray(r.brand) ? r.brand[0] : r.brand) as { name?: string; color?: string | null } | null;
    const counts = countsOf(id);
    const myKids = kids.filter((k) => k.parent_id === id);
    const rollup = myKids.reduce((acc, k) => addCounts(acc, countsOf(k.id)), counts);
    const status = (statusFrom(r.status) ?? "planning") as PlanStatus;
    const p = { status, end_date: (r.end_date as string) ?? null };
    return {
      id, kind: (r.kind === "plan" ? "plan" : "campaign") as PlanKind, name: String(r.name ?? ""),
      parent_id: (r.parent_id as string) ?? null, parent_name: r.parent_id ? parentMap.get(String(r.parent_id)) ?? null : null,
      brand_id: (r.brand_id as string) ?? null, brand_name: b?.name ?? null, brand_color: b?.color ?? null,
      goal: (goalFrom(r.goal) ?? null) as PlanGoal | null, platforms: arr(r.platforms),
      parent_sku_ids: arr(r.parent_sku_ids), products: arr(r.parent_sku_ids).map((x) => prodMap.get(x)).filter((x): x is { id: string; code: string; name: string | null } => !!x),
      upcoming: cleanUpcoming(r.upcoming), post_target: typeof r.post_target === "number" ? r.post_target : null,
      status, start_date: (r.start_date as string) ?? null, end_date: (r.end_date as string) ?? null,
      owner_id: (r.owner_id as string) ?? null, owner_name: r.owner_id ? owners.get(String(r.owner_id)) ?? null : null,
      note: (r.note as string) ?? null, objective: (r.objective as string) ?? null, is_active: r.is_active !== false,
      created_by: (r.created_by as string) ?? null, created_at: String(r.created_at ?? ""), updated_at: String(r.updated_at ?? ""),
      counts, rollup: myKids.length ? rollup : counts, child_count: myKids.length,
      overdue_days: overdueDays(p, today), needs_posts: r.kind === "plan" && needsPosts(p, counts),
    };
  });
}

/** หาแผนจาก id หรือคำในชื่อ (เฉพาะที่ยังใช้อยู่ · kinds ตั้งต้น = แผน) */
export async function findPlans(admin: Admin, ref: string, kinds: PlanKind[] = ["plan"], includeInactive = false): Promise<Raw[]> {
  const q0 = admin.from("erp_creative_campaigns").select(PLAN_COLS).in("kind", kinds);
  const q = includeInactive ? q0 : q0.eq("is_active", true);
  if (UUID.test(ref)) { const { data } = await q.eq("id", ref).limit(1); return (data ?? []) as Raw[]; }
  const words = ref.replace(/[%_,()]/g, " ").trim();
  if (!words) return [];
  const { data } = await q.ilike("name", `%${words}%`).order("updated_at", { ascending: false }).limit(6);
  const list = (data ?? []) as Raw[];
  const exact = list.filter((r) => String(r.name).trim().toLowerCase() === words.toLowerCase());
  return exact.length ? exact : list;
}

// ── ตรวจ/ล้างค่าก่อนบันทึก ──
export function cleanPlanPatch(body: Record<string, unknown>, partial: boolean): { ok: true; row: Partial<Record<Editable, unknown>> } | { ok: false; error: string } {
  const row: Partial<Record<Editable, unknown>> = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;
  if (has("name") || !partial) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : "";
    if (!name) return { ok: false, error: "ใส่หัวข้อแผนก่อน" };
    row.name = name;
  }
  for (const k of ["brand_id", "owner_id", "parent_id"] as const) if (has(k)) {
    const v = body[k];
    if (v === null || v === "") row[k] = null;
    else if (typeof v === "string" && UUID.test(v)) row[k] = v;
    else return { ok: false, error: `ค่า ${k} ไม่ถูกต้อง` };
  }
  if (has("goal")) {
    if (body.goal === null || body.goal === "") row.goal = null;
    else { const g = goalFrom(body.goal); if (!g) return { ok: false, error: "เป้าหมายต้องเป็น ดันยอด / เปิดตัวรุ่นใหม่ / เคลียร์สต็อก / อื่น ๆ" }; row.goal = g; }
  }
  if (has("status")) { const s = statusFrom(body.status); if (!s) return { ok: false, error: "สถานะต้องเป็น วางแผน / กำลังทำ / เสร็จ / ข้าม" }; row.status = s; }
  for (const k of ["start_date", "end_date"] as const) if (has(k)) {
    const v = body[k];
    if (v === null || v === "") row[k] = null;
    else if (isDateKey(v)) row[k] = v;
    else return { ok: false, error: "วันที่ต้องเป็น YYYY-MM-DD" };
  }
  if (typeof row.start_date === "string" && typeof row.end_date === "string" && row.end_date < row.start_date) return { ok: false, error: "วันจบต้องไม่ก่อนวันเริ่ม" };
  if (has("platforms")) {
    if (!Array.isArray(body.platforms)) return { ok: false, error: "แพลตฟอร์มต้องเป็นรายการ" };
    row.platforms = [...new Set(body.platforms.map((p) => String(p).trim().toLowerCase()).filter((p) => /^[a-z0-9_-]{1,40}$/.test(p)))].slice(0, 15);
  }
  if (has("parent_sku_ids")) {
    if (!Array.isArray(body.parent_sku_ids)) return { ok: false, error: "รุ่นสินค้าต้องเป็นรายการ" };
    row.parent_sku_ids = [...new Set(body.parent_sku_ids.map(String).filter((x) => UUID.test(x)))].slice(0, 30);
  }
  if (has("upcoming")) row.upcoming = cleanUpcoming(body.upcoming);
  if (has("post_target")) {
    const v = body.post_target;
    if (v === null || v === "") row.post_target = null;
    else { const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < 0 || n > 1000) return { ok: false, error: "เป้าจำนวนโพสต์ต้องเป็น 0–1000" }; row.post_target = n; }
  }
  if (has("note")) row.note = typeof body.note === "string" ? body.note.trim().slice(0, 4000) || null : null;
  return { ok: true, row };
}

async function checkParent(admin: Admin, parentId: unknown, selfId: string | null): Promise<string | null> {
  if (!parentId) return null;
  if (parentId === selfId) return "แผนอยู่ใต้ตัวเองไม่ได้";
  const { data } = await admin.from("erp_creative_campaigns").select("id, kind, is_active").eq("id", String(parentId)).maybeSingle();
  const p = data as { kind: string; is_active: boolean } | null;
  if (!p || p.is_active === false) return "ไม่พบแคมเปญที่จะให้แผนนี้อยู่ใต้";
  if (p.kind !== "campaign") return "แผนย่อยต้องอยู่ใต้แคมเปญใหญ่ (ไม่ใช่ใต้แผนอื่น)";
  return null;
}

const pickEditable = (r: Raw | null): Raw => {
  const out: Raw = {};
  if (!r) return out;
  for (const k of PLAN_EDITABLE) out[k] = r[k] ?? null;
  return out;
};

/** สร้างแผนใหม่ (kind=plan) · audit create · auditAction=null = ผู้เรียกลง audit เอง (เครื่องมือ AI ลงแถวเดียวพร้อมโพสต์/งานที่สร้างไว้ย้อน) */
export async function createPlanRow(admin: Admin, row: Partial<Record<Editable, unknown>>, actor: Actor, auditMeta: Record<string, unknown> = {}, auditAction: string | null = "create"): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const pErr = await checkParent(admin, row.parent_id, null);
  if (pErr) return { ok: false, error: pErr };
  const insert = { ...row, kind: "plan", status: row.status ?? "planning", visibility: "team", created_by: actor.id, is_active: true };
  const { data, error } = await admin.from("erp_creative_campaigns").insert(insert).select("id").single();
  if (error) return { ok: false, error: "บันทึกแผนไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const id = String((data as { id: string }).id);
  if (auditAction) await writeAudit(admin, { action: auditAction, entityType: "creative_campaign", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { name: row.name, kind: "plan", ...auditMeta, op: auditMeta.op ?? "create", changes: auditDiff(null, row as Raw) } });
  return { ok: true, id };
}

/** แก้แผน · คืนค่าเดิม (ไว้ย้อน) · audit พร้อม changes */
export async function updatePlanRow(admin: Admin, id: string, patch: Partial<Record<Editable, unknown>>, actor: Actor, auditMeta: Record<string, unknown> = {}, auditAction: string | null = "update"): Promise<{ ok: true; before: Raw; changes: ReturnType<typeof auditDiff> } | { ok: false; error: string }> {
  const { data: cur } = await admin.from("erp_creative_campaigns").select(PLAN_COLS).eq("id", id).maybeSingle();
  if (!cur) return { ok: false, error: "ไม่พบแผนนี้" };
  const c = cur as Raw;
  if ("parent_id" in patch) { const pErr = await checkParent(admin, patch.parent_id, id); if (pErr) return { ok: false, error: pErr }; }
  const s = (patch.start_date !== undefined ? patch.start_date : c.start_date) as string | null;
  const e = (patch.end_date !== undefined ? patch.end_date : c.end_date) as string | null;
  if (s && e && e < s) return { ok: false, error: "วันจบต้องไม่ก่อนวันเริ่ม" };
  const before = pickEditable(c);
  const changes = auditDiff(before, patch as Raw);
  if (!changes.length) return { ok: true, before, changes };
  const { error } = await admin.from("erp_creative_campaigns").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: "บันทึกการแก้ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  if (auditAction) await writeAudit(admin, { action: auditAction, entityType: "creative_campaign", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { name: c.name, kind: c.kind, ...auditMeta, op: auditMeta.op ?? "update", before, changes } });
  return { ok: true, before, changes };
}

/** ลบแบบเก็บไว้ (is_active=false) / กู้คืน · โพสต์/งานที่ผูกไว้ไม่ถูกลบ (ยังโชว์ว่าเคยมาจากแผนนี้) */
export async function setPlanActive(admin: Admin, id: string, active: boolean, actor: Actor, auditMeta: Record<string, unknown> = {}, auditAction?: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const { data: cur } = await admin.from("erp_creative_campaigns").select("id, name, kind, is_active").eq("id", id).maybeSingle();
  const c = cur as { name: string; kind: string; is_active: boolean } | null;
  if (!c) return { ok: false, error: "ไม่พบแผนนี้" };
  if (c.kind !== "plan") return { ok: false, error: "ลบได้เฉพาะแผน (แคมเปญใหญ่ลบที่หน้าแคมเปญ)" };
  if (c.is_active === active) return { ok: true, name: c.name };
  const { error } = await admin.from("erp_creative_campaigns").update({ is_active: active, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };
  await writeAudit(admin, { action: auditAction ?? (active ? "restore" : "delete"), entityType: "creative_campaign", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { name: c.name, kind: "plan", ...auditMeta, op: auditMeta.op ?? (active ? "restore" : "delete"), changes: [{ field: "is_active", old: !active, new: active }] } });
  return { ok: true, name: c.name };
}

// ── โพสต์ร่างจากแผน ──
const CONTENT_GOAL: Record<PlanGoal, string> = { push_sales: "sales", launch: "awareness", clear_stock: "sales", other: "engagement" };
export type PlanForPosts = { id: string; name: string; brand_id: string | null; goal: string | null; parent_sku_ids: string[]; note?: string | null };

/** วันไหนมีโพสต์ของแผนนี้ลงแพลตฟอร์มเดียวกันอยู่แล้ว → ข้าม (กดซ้ำ/สั่งซ้ำไม่สร้างซ้ำ) */
export async function existingPlanPostKeys(admin: Admin, planId: string): Promise<Set<string>> {
  const { data } = await admin.from("erp_creative_content").select("scheduled_at, platforms, status").eq("campaign_id", planId).eq("is_active", true).limit(2000);
  const keys = new Set<string>();
  for (const r of (data ?? []) as { scheduled_at: string | null; platforms: string[] | null; status: string }[]) {
    if (!r.scheduled_at || r.status === "cancelled") continue;
    const d = r.scheduled_at.slice(0, 10);
    for (const p of r.platforms ?? []) keys.add(`${d}|${p}`);
    if (!(r.platforms ?? []).length) keys.add(`${d}|*`);
  }
  return keys;
}
export const slotTaken = (keys: Set<string>, s: PostSlot) => keys.has(`${s.date}|*`) || s.platforms.some((p) => keys.has(`${s.date}|${p}`));

/** คำนวณตารางโพสต์ของแผน (ยังไม่บันทึก) — ตัดวันที่ผ่านมาแล้ว + วัน/แพลตฟอร์มที่มีโพสต์ของแผนนี้อยู่แล้ว · ใช้ทั้งหน้าเว็บและเครื่องมือ AI */
export async function previewPlanPosts(admin: Admin, plan: { id: string | null; name: string; start_date: string | null; end_date: string | null; platforms: string[] }, spec: Partial<PostSlotSpec>): Promise<
  { ok: true; slots: { slot: PostSlot; title: string }[]; skipped: number; capped: boolean } | { ok: false; error: string }
> {
  const from = spec.from ?? plan.start_date, to = spec.to ?? plan.end_date;
  if (!isDateKey(from) || !isDateKey(to)) return { ok: false, error: "แผนยังไม่มีช่วงวันที่ — ใส่วันเริ่ม/วันจบก่อนสร้างโพสต์" };
  if (to < from) return { ok: false, error: "วันจบต้องไม่ก่อนวันเริ่ม" };
  const platforms = (spec.platforms?.length ? spec.platforms : plan.platforms).map((p) => String(p).trim().toLowerCase()).filter(Boolean);
  if (!platforms.length) return { ok: false, error: "เลือกแพลตฟอร์มอย่างน้อย 1 ที่" };
  const perWeek = Number(spec.per_week);
  if (!Number.isFinite(perWeek) || perWeek < 1 || perWeek > 7) return { ok: false, error: "จำนวนโพสต์ต่อสัปดาห์ต้องเป็น 1–7" };
  const today = bkkToday();
  const { slots: all, capped } = planPostSlots({ from, to, per_week: perWeek, platforms, weekdays: spec.weekdays, time: spec.time, share: spec.share, skip_before: today > from ? today : undefined });
  const taken = plan.id ? await existingPlanPostKeys(admin, plan.id) : new Set<string>();
  const free = all.filter((s) => !slotTaken(taken, s));
  return { ok: true, slots: free.map((slot, i) => ({ slot, title: planPostTitle(plan.name, i + 1, free.length, slot.platforms.length === 1 ? slot.platforms[0] : null) })), skipped: all.length - free.length, capped };
}

export async function createPlanPosts(admin: Admin, plan: PlanForPosts, slots: { slot: PostSlot; title: string }[], actor: Actor, opts: { brief?: string | null; auditExtra?: Record<string, unknown> } = {}): Promise<{ created: { id: string; content_no: string; date: string; platforms: string[] }[]; failed: { date: string; error: string }[] }> {
  const created: { id: string; content_no: string; date: string; platforms: string[] }[] = [];
  const failed: { date: string; error: string }[] = [];
  const goal = plan.goal && plan.goal in CONTENT_GOAL ? CONTENT_GOAL[plan.goal as PlanGoal] : null;
  for (const { slot, title } of slots) {
    const r = await runContentCreate(admin, {
      title, campaign_id: plan.id, brand_id: plan.brand_id, platforms: slot.platforms, status: "draft",
      scheduled_at: `${slot.date}T${slot.time}`, goal, brief: opts.brief ?? null,
      products: plan.parent_sku_ids.slice(0, 10).map((id) => ({ parent_sku_id: id, sku_id: null })),
    }, actor, { ...(opts.auditExtra ?? {}), plan_id: plan.id });
    if (r.ok) created.push({ id: r.id, content_no: r.content_no, date: slot.date, platforms: slot.platforms });
    else failed.push({ date: slot.date, error: r.error });
  }
  return { created, failed };
}

/** สร้างงานผูกแผน (ตัวสร้างงานกลาง) — แบรนด์/รุ่นสินค้าตามแผนถ้าไม่ได้ระบุ */
export async function createPlanTask(admin: Admin, plan: { id: string; brand_id: string | null; parent_sku_ids: string[] }, body: CreateTaskBody, actor: Actor): Promise<{ ok: true; id: string; task_no: string } | { ok: false; error: string }> {
  const r = await createCreativeTask(admin, {
    ...body, campaign_id: plan.id, brand_id: body.brand_id ?? plan.brand_id,
    parent_sku_ids: body.parent_sku_ids?.length ? body.parent_sku_ids : plan.parent_sku_ids.slice(0, 20),
  }, actor);
  return r.ok ? { ok: true, id: r.id, task_no: r.task_no } : { ok: false, error: r.error };
}

/** ย้ายโพสต์/งานที่สร้างในชุดเดียวกันไปถัง (ย้อนการสร้างจากแผน) — เฉพาะที่ยังใช้อยู่ */
export async function trashPlanBatch(admin: Admin, batch: { posts?: string[]; tasks?: string[] }, actor: Actor, auditMeta: Record<string, unknown>): Promise<{ posts: number; tasks: number }> {
  const now = new Date().toISOString();
  const posts = (batch.posts ?? []).filter((x) => UUID.test(x));
  const tasks = (batch.tasks ?? []).filter((x) => UUID.test(x));
  let np = 0, nt = 0;
  if (posts.length) {
    const { data } = await admin.from("erp_creative_content").update({ is_active: false, updated_at: now }).in("id", posts).eq("is_active", true).select("id");
    np = (data ?? []).length;
    for (const r of (data ?? []) as { id: string }[]) await writeAudit(admin, { action: "delete", entityType: "creative_content", entityId: r.id, actorId: actor.id, actorName: actor.name, metadata: { ...auditMeta, changes: [{ field: "is_active", old: true, new: false }] } });
  }
  if (tasks.length) {
    const { data } = await admin.from("erp_creative_tasks").update({ is_active: false, updated_at: now }).in("id", tasks).eq("is_active", true).select("id");
    nt = (data ?? []).length;
    for (const r of (data ?? []) as { id: string }[]) await writeAudit(admin, { action: "delete", entityType: "creative_task", entityId: r.id, actorId: actor.id, actorName: actor.name, metadata: { ...auditMeta, changes: [{ field: "is_active", old: true, new: false }] } });
  }
  return { posts: np, tasks: nt };
}

/** รุ่นที่มีแผนเปิดอยู่ (วางแผน/กำลังทำ) ทับช่วงวันที่ → parent id → ชื่อแผน */
export async function plannedParentIds(admin: Admin, from: string, to: string): Promise<Map<string, string[]>> {
  const { data } = await admin.from("erp_creative_campaigns").select("name, parent_sku_ids, start_date, end_date, status").eq("kind", "plan").eq("is_active", true).in("status", ["planning", "active"]).limit(800);
  const out = new Map<string, string[]>();
  for (const r of (data ?? []) as { name: string; parent_sku_ids: string[] | null; start_date: string | null; end_date: string | null }[]) {
    if (!overlaps(r, from, to)) continue;
    for (const id of r.parent_sku_ids ?? []) (out.get(id) ?? out.set(id, []).get(id)!).push(r.name);
  }
  return out;
}

export { EMPTY_COUNTS };
