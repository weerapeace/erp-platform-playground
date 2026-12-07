/**
 * 📌 แผนโปรโมท (รายการแผน) — กติกาบริสุทธิ์ (ไม่แตะฐานข้อมูล · ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์/เทสต์)
 * --------------------------------------------------------------------------
 * แผน = แถวในตารางแคมเปญเดิม erp_creative_campaigns ที่ kind='plan' (ไม่มีตารางแผนตัวที่ 2)
 *   โพสต์/งานผูกแผนผ่าน campaign_id เดิม · แผนย่อยอยู่ใต้แคมเปญใหญ่ด้วย parent_id
 * ใช้ที่: lib/content-plan-items-server (ตัวโหลด/บันทึก) · /api/content-plan-items · แผงแผนในหน้าวางแผน · เครื่องมือ AI (lib/mcp/erp-plan-item-tools-server)
 * สถานะใช้ชุดเดิมของแคมเปญ (app/tasks/campaigns/campaign-status): planning=วางแผน · active=กำลังทำ · done=จบแล้ว · cancelled=ข้าม
 */

export type PlanGoal = "push_sales" | "launch" | "clear_stock" | "other";
export type PlanStatus = "planning" | "active" | "done" | "cancelled";
export type PlanKind = "campaign" | "plan";

export const PLAN_GOALS: { value: PlanGoal; th: string; en: string; tone: "violet" | "emerald" | "orange" | "slate" }[] = [
  { value: "push_sales", th: "ดันยอด", en: "Push sales", tone: "violet" },
  { value: "launch", th: "เปิดตัวรุ่นใหม่", en: "Launch new model", tone: "emerald" },
  { value: "clear_stock", th: "เคลียร์สต็อก", en: "Clear stock", tone: "orange" },
  { value: "other", th: "อื่น ๆ", en: "Other", tone: "slate" },
];

/** ai = คำที่เครื่องมือ AI ใช้ (planned / doing / done / skipped) — ตรงกับคำในสเปก */
export const PLAN_STATUS: { value: PlanStatus; ai: "planned" | "doing" | "done" | "skipped"; th: string; en: string; cls: string }[] = [
  { value: "planning", ai: "planned", th: "วางแผน", en: "Planned", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  { value: "active", ai: "doing", th: "กำลังทำ", en: "Doing", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { value: "done", ai: "done", th: "เสร็จ", en: "Done", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { value: "cancelled", ai: "skipped", th: "ข้าม", en: "Skipped", cls: "bg-slate-100 text-slate-500 border-slate-200" },
];
export const OPEN_STATUSES: PlanStatus[] = ["planning", "active"];

export const goalMeta = (g: string | null | undefined) => PLAN_GOALS.find((x) => x.value === g) ?? null;
export const statusMeta = (s: string | null | undefined) => PLAN_STATUS.find((x) => x.value === s) ?? PLAN_STATUS[0];

const norm = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase().replace(/[\s_-]+/g, " ") : "");

/** รับคำจาก AI/ผู้ใช้ → สถานะ (planned/doing/done/skipped · คีย์เดิม · คำไทย) · null = ไม่รู้จัก */
export function statusFrom(v: unknown): PlanStatus | null {
  const s = norm(v);
  if (!s) return null;
  for (const m of PLAN_STATUS) if ([m.value, m.ai, m.th, m.en.toLowerCase()].includes(s)) return m.value;
  if (["plan", "planning", "วางแผนไว้", "ยังไม่เริ่ม", "todo", "to do"].includes(s)) return "planning";
  if (["in progress", "active", "ทำอยู่", "กำลังดำเนินการ", "ongoing"].includes(s)) return "active";
  if (["finished", "complete", "completed", "จบ", "จบแล้ว", "เสร็จแล้ว"].includes(s)) return "done";
  if (["skip", "cancel", "cancelled", "canceled", "ยกเลิก", "ไม่ทำ"].includes(s)) return "cancelled";
  return null;
}

/** รับคำเป้าหมาย → คีย์ (push sales / ดันยอด / launch / เปิดตัว / clear stock / เคลียร์ …) */
export function goalFrom(v: unknown): PlanGoal | null {
  const s = norm(v);
  if (!s) return null;
  for (const g of PLAN_GOALS) if ([g.value.replace(/_/g, " "), g.th, g.en.toLowerCase()].includes(s)) return g.value;
  if (/ดัน|ยอด|push|sale|boost|promot/.test(s)) return "push_sales";
  if (/เปิดตัว|ใหม่|launch|new/.test(s)) return "launch";
  if (/เคลียร์|ระบาย|ล้าง|clear|clearance|stock|dead/.test(s)) return "clear_stock";
  if (/อื่น|other/.test(s)) return "other";
  return null;
}

// ── วันที่ (คีย์ YYYY-MM-DD · คิดแบบ UTC กันเวลาเครื่องร่นวัน) ──
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isDateKey(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** 0 = จันทร์ … 6 = อาทิตย์ (เหมือน content_plan_slots.weekday) */
export function weekdayMon0(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`), b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400_000);
}
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  return { from: `${ym}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}
/** ช่วงแผนทับช่วงที่ดูไหม (ไม่มีวันเริ่ม/จบ = เปิดยาว) */
export function overlaps(p: { start_date: string | null; end_date: string | null }, from: string, to: string): boolean {
  return (!p.start_date || p.start_date <= to) && (!p.end_date || p.end_date >= from);
}

/** เลยกำหนด = ยังเปิดอยู่ (วางแผน/กำลังทำ) แต่วันจบผ่านไปแล้ว */
export function isOverdue(p: { status: string; end_date: string | null }, today: string): boolean {
  return OPEN_STATUSES.includes(p.status as PlanStatus) && !!p.end_date && p.end_date < today;
}
export function overdueDays(p: { status: string; end_date: string | null }, today: string): number {
  return isOverdue(p, today) ? daysBetween(p.end_date as string, today) : 0;
}

// ── ความคืบหน้า ──
export type PlanCounts = { posts: number; posts_ready: number; posts_published: number; tasks: number; tasks_done: number };
export const EMPTY_COUNTS: PlanCounts = { posts: 0, posts_ready: 0, posts_published: 0, tasks: 0, tasks_done: 0 };
const READY_POST = new Set(["ready", "scheduled", "published"]);

/** นับโพสต์/งานของแผน (โพสต์/งานที่ยกเลิกไม่นับ) · doneTask = สถานะจบงาน (ไม่รวมยกเลิก) */
export function countProgress(posts: { status: string }[], tasks: { status: string }[], doneTask: (s: string) => boolean): PlanCounts {
  const ps = posts.filter((p) => p.status !== "cancelled");
  const ts = tasks.filter((t) => t.status !== "cancelled");
  return {
    posts: ps.length, posts_ready: ps.filter((p) => READY_POST.has(p.status)).length, posts_published: ps.filter((p) => p.status === "published").length,
    tasks: ts.length, tasks_done: ts.filter((t) => doneTask(t.status)).length,
  };
}
export function addCounts(a: PlanCounts, b: PlanCounts): PlanCounts {
  return { posts: a.posts + b.posts, posts_ready: a.posts_ready + b.posts_ready, posts_published: a.posts_published + b.posts_published, tasks: a.tasks + b.tasks, tasks_done: a.tasks_done + b.tasks_done };
}
/** ตัวหารของโพสต์ x/y = เป้าที่ตั้ง (ถ้ามี) ไม่งั้น = จำนวนโพสต์ที่ผูกอยู่ */
export const postGoal = (c: PlanCounts, target: number | null | undefined) => Math.max(target ?? 0, c.posts);
export const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);

// ── รุ่นกำลังมา ──
export type UpcomingItem = { name: string; design_sheet_id: string | null; design_sheet_code?: string | null; expected_date: string | null };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function cleanUpcoming(v: unknown): UpcomingItem[] {
  if (!Array.isArray(v)) return [];
  const out: UpcomingItem[] = [];
  for (const raw of v.slice(0, 10)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 120) : "";
    const ds = typeof r.design_sheet_id === "string" && UUID_RE.test(r.design_sheet_id) ? r.design_sheet_id : null;
    const code = typeof r.design_sheet_code === "string" ? r.design_sheet_code.trim().slice(0, 40) || null : null;
    const date = isDateKey(r.expected_date) ? r.expected_date : null;
    if (!name && !ds) continue;
    out.push({ name: name || code || "", design_sheet_id: ds, design_sheet_code: code, expected_date: date });
  }
  return out;
}

// ── ตารางโพสต์จากแผน ("สัปดาห์ละ N โพสต์" ในช่วงวันที่) ──
/** วันในสัปดาห์ตั้งต้นตามจำนวนต่อสัปดาห์ (0=จันทร์) — กระจายให้ห่างกัน */
export function defaultWeekdays(perWeek: number): number[] {
  const n = Math.max(1, Math.min(7, Math.round(perWeek)));
  const table: Record<number, number[]> = { 1: [2], 2: [1, 4], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };
  return table[n];
}
export type PostSlotSpec = {
  from: string; to: string; per_week: number; platforms: string[];
  weekdays?: number[] | null;   // 0=จันทร์ … 6=อาทิตย์ · ไม่ใส่ = defaultWeekdays
  time?: string | null;         // HH:MM เวลาไทย (ไม่ใส่ = 19:00)
  share?: boolean;              // true = 1 โพสต์ลงทุกแพลตฟอร์ม · false = แยก 1 โพสต์ต่อแพลตฟอร์ม
  skip_before?: string | null;  // ไม่สร้างวันก่อนวันนี้ (ส่ง today)
};
export type PostSlot = { date: string; time: string; platforms: string[] };
export const MAX_PLAN_POSTS = 60;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function planPostSlots(spec: PostSlotSpec): { slots: PostSlot[]; capped: boolean } {
  if (!isDateKey(spec.from) || !isDateKey(spec.to) || spec.to < spec.from) return { slots: [], capped: false };
  const perWeek = Math.max(1, Math.min(7, Math.round(spec.per_week || 0)));
  const days = (spec.weekdays && spec.weekdays.length ? [...new Set(spec.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : defaultWeekdays(perWeek)).slice(0, perWeek);
  const time = spec.time && TIME_RE.test(spec.time) ? spec.time : "19:00";
  const platforms = [...new Set(spec.platforms.filter(Boolean))];
  const start = spec.skip_before && spec.skip_before > spec.from ? spec.skip_before : spec.from;
  const slots: PostSlot[] = [];
  let capped = false;
  for (let d = start; d <= spec.to; d = addDays(d, 1)) {
    if (!days.includes(weekdayMon0(d))) continue;
    if (spec.share === false && platforms.length > 1) for (const p of platforms) slots.push({ date: d, time, platforms: [p] });
    else slots.push({ date: d, time, platforms });
    if (slots.length >= MAX_PLAN_POSTS) { capped = true; break; }
  }
  return { slots: slots.slice(0, MAX_PLAN_POSTS), capped };
}

/** ชื่อโพสต์ร่างจากแผน: "<หัวข้อแผน> #3/8" (+ แพลตฟอร์มเมื่อแยกต่อแพลตฟอร์ม) */
export function planPostTitle(planTitle: string, i: number, n: number, platform?: string | null): string {
  return `${planTitle.trim()} #${i + 1}/${n}${platform ? ` · ${platform}` : ""}`.slice(0, 200);
}

/** แผนนี้ "ยังไม่มีโพสต์" ไหม (ไม่นับแผนที่ข้าม/เสร็จแล้ว) */
export const needsPosts = (p: { status: string }, c: PlanCounts) => OPEN_STATUSES.includes(p.status as PlanStatus) && c.posts === 0;
