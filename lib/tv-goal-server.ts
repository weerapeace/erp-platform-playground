/**
 * 🎯 ทีวีโรงงาน — ข้อมูลกล่องเป้าแบบมีรายการ (ฝั่งเซิร์ฟเวอร์ · อ่านอย่างเดียว) → TvFeed.goal
 *   โพสต์วันนี้ = คอนเทนต์ที่นัดลงวันนี้ (erp_creative_content.scheduled_at · 1 รายการ = 1 แพลตฟอร์ม)
 *                 ทำแล้ว = ลงแล้ววันนี้ (social_publish_jobs status=posted · หรือ post_status[แพลตฟอร์ม]=posted)
 *                 + โพสต์ที่ลงวันนี้แต่ไม่ได้นัดวันนี้ (นับเป็นทำแล้ว)
 *   งานวันนี้  = งาน (erp_creative_tasks) ครบกำหนดวันนี้ หรือ ปิดวันนี้ · ทำแล้ว = มี completed_at / สถานะ done·approved
 *   แผนคอนเทนต์ = content_plan_slots (ช่องโพสต์ประจำ) + content_plan_targets (เป้ารายเดือน)
 *   ประวัติ 31 วัน (ทำ "ครบเป้า N วันติด") = โหลดเฉพาะกล่องที่เปิดวันติด · แคช 10 นาที (วันที่ผ่านไปแล้วไม่เปลี่ยน)
 *   ⚠️ วันตัดรอบ = เที่ยงคืนเวลาไทย (lib/tv-goal bkkDayRange) · ไม่ส่งราคา/ต้นทุนใด ๆ ขึ้นทีวี
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { bkkDayRange, bkkYmd, TV_GOAL_HIST_DAYS, ymdShift, type TvGoalFeed, type TvGoalHist, type TvGoalItem, type TvGoalKind } from "@/lib/tv-goal";
import type { TvGoalSource } from "@/lib/tv-dashboard";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;

export type GoalNeed = {
  posts: boolean; tasks: boolean;
  /** โหลดแผนคอนเทนต์ + รายชื่อแบรนด์ (หน้าจัดจอ หรือกล่องโพสต์ที่ใช้เป้าตามแผน/กรองแบรนด์) */
  plan: boolean; brands: boolean;
  /** ประวัติของ: "posts" | "tasks" | ยอดผลิต */
  hist: Set<TvGoalKind | TvGoalSource>;
};

const hhmmBkk = (iso: string | null | undefined) => (iso ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(11, 16) : null);
// timestamptz จาก PostgREST มี +00:00 — เทียบเป็นเวลา ไม่ใช่ข้อความ
const inRange = (iso: unknown, r: { from: string; to: string }) =>
  typeof iso === "string" && Date.parse(iso) >= Date.parse(r.from) && Date.parse(iso) < Date.parse(r.to);
const normP = (p: unknown) => (typeof p === "string" && p.trim() ? p.trim().toLowerCase() : null);
const platsOf = (v: unknown): (string | null)[] => { const a = Array.isArray(v) ? [...new Set(v.map(normP).filter((x): x is string => !!x))] : []; return a.length ? a : [null]; };
const postedIn = (ps: unknown, p: string | null) => !!p && !!ps && typeof ps === "object" && (ps as Row)[p] === "posted";
const TASK_DONE = new Set(["done", "approved"]);

/** โพสต์วันนี้ (รายการต่อแพลตฟอร์ม) */
async function loadPostsToday(admin: Admin, day: string): Promise<TvGoalItem[]> {
  const r = bkkDayRange(day);
  const [cs, js] = await Promise.all([
    admin.from("erp_creative_content").select("id, title, content_no, brand_id, platforms, status, post_status, scheduled_at, published_at, is_template")
      .eq("is_active", true).or(`and(scheduled_at.gte.${r.from},scheduled_at.lt.${r.to}),and(published_at.gte.${r.from},published_at.lt.${r.to})`).limit(500),
    admin.from("social_publish_jobs").select("content_id, platform, posted_at").eq("status", "posted").gte("posted_at", r.from).lt("posted_at", r.to).limit(500),
  ]);
  const contents = ((cs.data ?? []) as Row[]).filter((c) => c.status !== "cancelled" && c.is_template !== true);
  const jobs = (js.data ?? []) as Row[];
  const jobDone = new Set(jobs.map((j) => `${j.content_id}:${normP(j.platform)}`));
  const out: TvGoalItem[] = [];
  const seen = new Set<string>();
  for (const c of contents) {
    const sched = inRange(c.scheduled_at, r), pub = inRange(c.published_at, r);
    for (const p of platsOf(c.platforms)) {
      const key = `${c.id}:${p}`;
      const done = jobDone.has(key) || (postedIn(c.post_status, p) && (sched || pub)) || (pub && p == null);
      if (!sched && !done) continue;
      seen.add(key);
      out.push({ id: key, t: String(c.title || c.content_no || "โพสต์"), p, b: (c.brand_id as string) ?? null, done, at: hhmmBkk((c.scheduled_at as string) ?? (c.published_at as string)) });
    }
  }
  // ลงวันนี้ผ่านคิวโพสต์ แต่ไม่ได้นัดวันนี้ → นับเป็นทำแล้ว
  const extra = jobs.filter((j) => !seen.has(`${j.content_id}:${normP(j.platform)}`));
  if (extra.length) {
    const ids = [...new Set(extra.map((j) => j.content_id).filter(Boolean))] as string[];
    const { data } = ids.length ? await admin.from("erp_creative_content").select("id, title, content_no, brand_id").in("id", ids) : { data: [] };
    const byId = new Map(((data ?? []) as Row[]).map((c) => [c.id as string, c]));
    for (const j of extra) {
      const key = `${j.content_id}:${normP(j.platform)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const c = byId.get(j.content_id as string);
      out.push({ id: key, t: String(c?.title || c?.content_no || "โพสต์"), p: normP(j.platform), b: (c?.brand_id as string) ?? null, done: true, at: hhmmBkk(j.posted_at as string) });
    }
  }
  return out.sort((a, b) => (a.at ?? "99").localeCompare(b.at ?? "99") || a.t.localeCompare(b.t));
}

/** งานวันนี้: ครบกำหนดวันนี้ หรือ ปิดวันนี้ */
async function loadTasksToday(admin: Admin, day: string): Promise<TvGoalItem[]> {
  const r = bkkDayRange(day);
  const { data } = await admin.from("erp_creative_tasks").select("id, task_no, title, brand_id, status, due_date, completed_at")
    .eq("is_active", true).or(`due_date.eq.${day},and(completed_at.gte.${r.from},completed_at.lt.${r.to})`).limit(500);
  return ((data ?? []) as Row[]).filter((t) => t.status !== "cancelled").map((t) => ({
    id: String(t.id), t: [t.task_no, t.title].filter(Boolean).join(" ") || "งาน", p: null, b: (t.brand_id as string) ?? null,
    done: !!t.completed_at || TASK_DONE.has(String(t.status)), at: t.completed_at ? hhmmBkk(t.completed_at as string) : null,
  })).sort((a, b) => Number(a.done) - Number(b.done) || a.t.localeCompare(b.t));
}

// ── ประวัติรายวัน (แคช 10 นาที) ──
const histCache = new Map<string, { at: number; v: TvGoalHist[] }>();
const HIST_TTL = 10 * 60_000;
async function cachedHist(key: string, day: string, load: () => Promise<TvGoalHist[]>): Promise<TvGoalHist[]> {
  const k = `${key}|${day}`;
  const hit = histCache.get(k);
  if (hit && Date.now() - hit.at < HIST_TTL) return hit.v;
  const v = await load();
  if (histCache.size > 40) histCache.clear();
  histCache.set(k, { at: Date.now(), v });
  return v;
}
/** รวมตาม วัน+แบรนด์+แพลตฟอร์ม */
function bucket(rows: { d: string; b?: string | null; p?: string | null; n?: number; q?: number; t?: number }[]): TvGoalHist[] {
  const m = new Map<string, TvGoalHist>();
  for (const r of rows) {
    const k = `${r.d}|${r.b ?? ""}|${r.p ?? ""}`;
    const h = m.get(k) ?? { d: r.d, n: 0, ...(r.b !== undefined ? { b: r.b } : {}), ...(r.p !== undefined ? { p: r.p } : {}) };
    h.n += r.n ?? 0;
    if (r.q != null) h.q = (h.q ?? 0) + r.q;
    if (r.t != null) h.t = (h.t ?? 0) + r.t;
    m.set(k, h);
  }
  return [...m.values()];
}

async function histPosts(admin: Admin, day: string): Promise<TvGoalHist[]> {
  const from = bkkDayRange(ymdShift(day, -TV_GOAL_HIST_DAYS)).from, to = bkkDayRange(day).from;
  const [cs, js] = await Promise.all([
    admin.from("erp_creative_content").select("id, brand_id, platforms, status, post_status, scheduled_at, published_at, is_template").eq("is_active", true)
      .or(`and(scheduled_at.gte.${from},scheduled_at.lt.${to}),and(published_at.gte.${from},published_at.lt.${to})`).limit(3000),
    admin.from("social_publish_jobs").select("content_id, platform, posted_at").eq("status", "posted").gte("posted_at", from).lt("posted_at", to).limit(3000),
  ]);
  const contents = ((cs.data ?? []) as Row[]).filter((c) => c.status !== "cancelled" && c.is_template !== true);
  const brandOf = new Map(contents.map((c) => [c.id as string, (c.brand_id as string) ?? null]));
  const rows: { d: string; b: string | null; p: string | null; n?: number; t?: number }[] = [];
  const doneKeys = new Set<string>();
  const markDone = (cid: string, p: string | null, d: string, b: string | null) => {
    const k = `${cid}:${p}`; if (doneKeys.has(k)) return; doneKeys.add(k); rows.push({ d, b, p, n: 1 });
  };
  for (const j of (js.data ?? []) as Row[]) markDone(String(j.content_id), normP(j.platform), bkkYmd(new Date(j.posted_at as string)), brandOf.get(j.content_id as string) ?? null);
  for (const c of contents) {
    const b = (c.brand_id as string) ?? null;
    for (const p of platsOf(c.platforms)) {
      if (c.scheduled_at && Date.parse(c.scheduled_at as string) < Date.parse(to)) rows.push({ d: bkkYmd(new Date(c.scheduled_at as string)), b, p, t: 1 });
      const at = (c.published_at as string) ?? (c.scheduled_at as string);
      if (at && (postedIn(c.post_status, p) || (p == null && c.published_at)) && Date.parse(at) < Date.parse(to)) markDone(String(c.id), p, bkkYmd(new Date(at)), b);
    }
  }
  return bucket(rows);
}

async function histTasks(admin: Admin, day: string): Promise<TvGoalHist[]> {
  const startDay = ymdShift(day, -TV_GOAL_HIST_DAYS);
  const from = bkkDayRange(startDay).from, to = bkkDayRange(day).from;
  const { data } = await admin.from("erp_creative_tasks").select("brand_id, status, due_date, completed_at").eq("is_active", true)
    .or(`and(due_date.gte.${startDay},due_date.lt.${day}),and(completed_at.gte.${from},completed_at.lt.${to})`).limit(3000);
  const rows: { d: string; b: string | null; n?: number; t?: number }[] = [];
  for (const t of (data ?? []) as Row[]) {
    if (t.status === "cancelled") continue;
    const b = (t.brand_id as string) ?? null;
    if (typeof t.due_date === "string" && t.due_date >= startDay && t.due_date < day) rows.push({ d: t.due_date, b, t: 1 });
    if (typeof t.completed_at === "string" && Date.parse(t.completed_at) >= Date.parse(from) && Date.parse(t.completed_at) < Date.parse(to)) rows.push({ d: bkkYmd(new Date(t.completed_at)), b, n: 1 });
  }
  return bucket(rows);
}

/** ประวัติยอดผลิต (ตัวกรองเดียวกับ loadTodayCounts) — n = ใบ · q = ชิ้น */
async function histCounts(admin: Admin, src: TvGoalSource, day: string): Promise<TvGoalHist[]> {
  const from = bkkDayRange(ymdShift(day, -TV_GOAL_HIST_DAYS)).from, to = bkkDayRange(day).from;
  const spec: Record<TvGoalSource, { table: string; at: string; cols: string; qty: (r: Row) => unknown; active?: boolean }> = {
    mo_finished: { table: "manufacturing_orders", at: "finished_received_at", cols: "finished_received_at, good_qty, qty", qty: (r) => r.good_qty ?? r.qty },
    mo_cut: { table: "manufacturing_orders", at: "cut_done_at", cols: "cut_done_at, cut_qty", qty: (r) => r.cut_qty },
    mo_new: { table: "manufacturing_orders", at: "created_at", cols: "created_at, qty", qty: (r) => r.qty, active: true },
    qc_in: { table: "qc_warehouse_items", at: "created_at", cols: "created_at, qty", qty: (r) => r.qty },
  };
  const s = spec[src];
  let q = admin.from(s.table).select(s.cols).gte(s.at, from).lt(s.at, to);
  if (s.active) q = q.eq("is_active", true);
  const { data } = await q.limit(10000);
  return bucket(((data ?? []) as unknown as Row[]).map((r) => ({ d: bkkYmd(new Date(r[s.at] as string)), n: 1, q: Number(s.qty(r)) || 0 })));
}

/** ข้อมูลกล่องเป้าแบบมีรายการ — โหลดเฉพาะที่ต้องใช้ · ส่วนไหนพังคืนว่าง (จอไม่ดับ) */
export async function loadGoalFeed(admin: Admin, need: GoalNeed, now: Date = new Date()): Promise<TvGoalFeed> {
  const day = bkkYmd(now);
  const safe = <T,>(p: Promise<T>, d: T, tag: string) => p.catch((e) => { console.error("[tv] goal", tag, e); return d; });
  const histJobs = [...need.hist].map(async (k) => [k, await safe(cachedHist(k, day, () =>
    k === "posts" ? histPosts(admin, day) : k === "tasks" ? histTasks(admin, day) : histCounts(admin, k, day)), [], `hist ${k}`)] as const);
  const [posts, tasks, plan, brands, hist] = await Promise.all([
    need.posts ? safe(loadPostsToday(admin, day), [], "posts") : Promise.resolve(undefined),
    need.tasks ? safe(loadTasksToday(admin, day), [], "tasks") : Promise.resolve(undefined),
    need.plan ? safe((async () => {
      const [sl, tg] = await Promise.all([
        admin.from("content_plan_slots").select("weekday, platform, brand_id").eq("is_active", true).limit(1000),
        admin.from("content_plan_targets").select("brand_id, platform, monthly_count").limit(1000),
      ]);
      return {
        slots: ((sl.data ?? []) as Row[]).map((s) => ({ wd: Number(s.weekday), p: normP(s.platform), b: (s.brand_id as string) ?? null })),
        targets: ((tg.data ?? []) as Row[]).map((t) => ({ b: (t.brand_id as string) ?? null, p: normP(t.platform), m: Number(t.monthly_count) || 0 })),
      };
    })(), undefined, "plan") : Promise.resolve(undefined),
    need.brands ? safe((async () => {
      const { data } = await admin.from("brands").select("id, name, is_active, sort_order").limit(300);
      return ((data ?? []) as Row[]).filter((b) => b.is_active !== false).sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.name).localeCompare(String(b.name)))
        .map((b) => ({ id: String(b.id), name: String(b.name ?? "") }));
    })(), undefined, "brands") : Promise.resolve(undefined),
    Promise.all(histJobs),
  ]);
  const out: TvGoalFeed = { day };
  if (posts) out.posts = posts;
  if (tasks) out.tasks = tasks;
  if (plan) out.plan = plan;
  if (brands) out.brands = brands;
  if (hist.length) out.hist = Object.fromEntries(hist);
  return out;
}
