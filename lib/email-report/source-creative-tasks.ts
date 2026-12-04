/**
 * 🗂 แหล่งข้อมูลรายงาน "งานใน Tasks ที่ค้าง" — ฝั่งเซิร์ฟเวอร์เท่านั้น · [CH-63b5fa]
 * งานในแอปจัดการงาน (erp_creative_tasks) ที่ยังไม่ถึงสถานะปิดงาน · ใกล้กำหนดก่อน · คนรับผิดชอบ · ลิงก์เปิดงาน
 * เหมาะตั้งส่งทุกเช้าเข้า Discord (เจ้าของเลือก 2026-12-04: 08:30 จ–ส · #workinmeow · ไม่แท็ก · แบ่งตามสถานะ)
 * ลงทะเบียนใน SOURCES (lib/email-report/sources) + ประกาศตัวเลือกใน EMAIL_REPORT_SOURCES (lib/email-report/shared)
 *
 * จัดกลุ่ม "status" = ตามสถานะงาน + งานที่ยังไม่มีคนรับผิดชอบแยกไว้กลุ่มท้าย (ไม่ซ้ำกับกลุ่มสถานะ)
 * เรียง "urgent_compact" = ด่วนก่อน + งานที่เกินกำหนดนานกว่า 30 วัน ย่อเหลือบรรทัดเดียวต่อกลุ่ม (ข้อความไม่ยาวเป็นแดงทั้งก้อน)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { absoluteUrl } from "@/lib/app-url";
import { r2ImageUrl } from "@/lib/r2-image";
import type { EmailReportFilters, ResolvedReportOptions } from "@/lib/email-report/shared";
import type { BuiltReport, ReportPart, ReportRow, ReportSection, ReportStat, ReportTone } from "@/lib/email-report/render";

type Admin = ReturnType<typeof supabaseAdmin>;
const DAY = 86400e3;
/** เกินกำหนดนานกว่านี้ = ย่อรวมเป็นบรรทัดเดียว (เรียงแบบ urgent_compact) */
export const OLD_OVERDUE_DAYS = 30;

export type CtTask = {
  id: string; task_no: string | null; title: string | null; status: string; due_date: string | null; updated_at: string; created_at: string;
  priority: string | null; brand_id: string | null; assignee_id: string | null; cover_image_r2_key: string | null;
};
export type CtStatus = { key: string; label: string; color: string | null; sort_order: number | null };
export type CtEntry = { t: CtTask; who: string[]; brand: string | null; overdueDays: number; dueSoon: boolean; stale: boolean };

/** วันที่เวลาไทย YYYY-MM-DD */
const thDate = (d: Date) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY);
const thShort = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });

/** ป้ายกำหนดส่ง เช่น "เกิน 3 วัน" / "ส่งวันนี้" / "ส่งพรุ่งนี้" / "ส่ง 8 ธ.ค." */
export function ctDueLabel(due: string | null, today: string): string | null {
  if (!due) return null;
  const d = dayDiff(due, today);
  if (d < 0) return `เกิน ${-d} วัน`;
  if (d === 0) return "ส่งวันนี้";
  if (d === 1) return "ส่งพรุ่งนี้";
  return `ส่ง ${thShort(due)}`;
}

/** แปลงงาน → ข้อมูลที่ใช้เรียง/จัดกลุ่ม (pure · เทสต์ได้) */
export function ctEntries(tasks: CtTask[], people: Map<string, string[]>, brands: Map<string, string>, now: Date, dueSoonDays: number, staleDays: number): CtEntry[] {
  const today = thDate(now);
  return tasks.map((t) => {
    const d = t.due_date ? dayDiff(t.due_date, today) : null;
    return {
      t, who: people.get(t.id) ?? [], brand: t.brand_id ? brands.get(t.brand_id) ?? null : null,
      overdueDays: d !== null && d < 0 ? -d : 0,
      dueSoon: d !== null && d >= 0 && d <= dueSoonDays,
      stale: now.getTime() - Date.parse(t.updated_at) > staleDays * DAY,
    };
  });
}

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, normal: 2, low: 3 };
const pRank = (e: CtEntry) => PRIORITY_RANK[e.t.priority ?? ""] ?? 2;
const dueOf = (e: CtEntry) => (e.t.due_date ? Date.parse(`${e.t.due_date}T00:00:00Z`) : Number.MAX_SAFE_INTEGER);
/** ด่วนก่อน: ใกล้กำหนด → เกินกำหนด (เกินน้อยก่อน = ยังตามทัน) → ไม่มีกำหนด */
export const ctUrgentSort = (a: CtEntry, b: CtEntry) => {
  const g = (e: CtEntry) => (e.dueSoon ? 0 : e.overdueDays > 0 ? 1 : 2);
  return g(a) - g(b) || (g(a) === 1 ? a.overdueDays - b.overdueDays : dueOf(a) - dueOf(b)) || pRank(a) - pRank(b);
};

type Group = { key: string; label: string; color: string | null; list: CtEntry[] };

/** จัดกลุ่ม (pure) — status = ตามสถานะ + "ยังไม่มีคนรับผิดชอบ" ท้ายสุด · status_all = ตามสถานะล้วน */
export function ctGroups(list: CtEntry[], groupBy: string, statuses: CtStatus[]): Group[] {
  const byStatus = (rows: CtEntry[]): Group[] => {
    const known = statuses.slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const out = known.map((s) => ({ key: s.key, label: s.label, color: s.color, list: rows.filter((e) => e.t.status === s.key) }));
    const other = rows.filter((e) => !known.some((s) => s.key === e.t.status));
    if (other.length) out.push({ key: "other", label: "สถานะอื่น", color: null, list: other });
    return out;
  };
  let groups: Group[];
  if (groupBy === "status") {
    groups = [...byStatus(list.filter((e) => e.who.length > 0)), { key: "no_owner", label: "ยังไม่มีคนรับผิดชอบ", color: "#64748b", list: list.filter((e) => e.who.length === 0) }];
  } else if (groupBy === "status_all") {
    groups = byStatus(list);
  } else if (groupBy === "urgency") {
    groups = [
      { key: "due_soon", label: "ใกล้กำหนด", color: "#d97706", list: list.filter((e) => e.dueSoon) },
      { key: "overdue", label: "เกินกำหนด", color: "#dc2626", list: list.filter((e) => e.overdueDays > 0) },
      { key: "later", label: "ยังไม่ถึงกำหนด / ไม่มีกำหนด", color: "#7c3aed", list: list.filter((e) => !e.dueSoon && e.overdueDays === 0) },
    ];
  } else if (groupBy === "person") {
    const m = new Map<string, Group>();
    for (const e of list) for (const k of e.who.length ? e.who : ["ยังไม่มีคนรับผิดชอบ"]) {
      (m.get(k) ?? m.set(k, { key: `p:${k}`, label: k, color: null, list: [] }).get(k)!).list.push(e);
    }
    groups = [...m.values()].sort((a, b) => b.list.length - a.list.length);
  } else if (groupBy === "brand") {
    const m = new Map<string, Group>();
    for (const e of list) { const k = e.brand ?? "ไม่ระบุแบรนด์"; (m.get(k) ?? m.set(k, { key: `b:${k}`, label: k, color: null, list: [] }).get(k)!).list.push(e); }
    groups = [...m.values()].sort((a, b) => b.list.length - a.list.length);
  } else {
    groups = [{ key: "all", label: "", color: null, list }];
  }
  return groups.filter((g) => g.list.length > 0);
}

export async function creativeTasksPending(admin: Admin, _filters: EmailReportFilters, opts: ResolvedReportOptions): Promise<BuiltReport> {
  const now = new Date();
  const today = thDate(now);
  const { data: sData, error: sErr } = await admin.from("erp_creative_statuses").select("key, label, color, sort_order, is_terminal");
  if (sErr) throw new Error("โหลดสถานะงานไม่สำเร็จ");
  const allStatuses = (sData ?? []) as (CtStatus & { is_terminal: boolean | null })[];
  const closed = new Set(allStatuses.filter((s) => s.is_terminal).map((s) => s.key));
  const { data, error } = await admin.from("erp_creative_tasks")
    .select("id, task_no, title, status, due_date, updated_at, created_at, priority, brand_id, assignee_id, cover_image_r2_key")
    .eq("is_active", true).limit(3000);
  if (error) throw new Error("โหลดงานไม่สำเร็จ");
  const tasks = ((data ?? []) as CtTask[]).filter((t) => !closed.has(t.status));

  // คนรับผิดชอบ = ช่องหลัก + คนช่วย (เหมือนการ์ดงาน)
  const ids = tasks.map((t) => t.id);
  const owners = new Map<string, Set<string>>();
  for (const t of tasks) if (t.assignee_id) owners.set(t.id, new Set([t.assignee_id]));
  if (ids.length) {
    const { data: extra } = await admin.from("erp_creative_task_assignees").select("task_id, user_id").in("task_id", ids);
    for (const r of (extra ?? []) as { task_id: string; user_id: string }[]) owners.set(r.task_id, (owners.get(r.task_id) ?? new Set()).add(r.user_id));
  }
  const userIds = [...new Set([...owners.values()].flatMap((s) => [...s]))];
  const names = new Map<string, string>();
  if (userIds.length) {
    const { data: ps } = await admin.from("user_profiles").select("id, display_name, username, email").in("id", userIds);
    for (const p of (ps ?? []) as { id: string; display_name: string | null; username: string | null; email: string | null }[]) names.set(p.id, p.display_name || p.username || p.email || "ไม่ทราบชื่อ");
  }
  const people = new Map<string, string[]>([...owners.entries()].map(([k, s]) => [k, [...s].map((u) => names.get(u)).filter(Boolean) as string[]]));
  const brandIds = [...new Set(tasks.map((t) => t.brand_id).filter(Boolean))] as string[];
  const brands = new Map<string, string>();
  if (brandIds.length) {
    const { data: b } = await admin.from("brands").select("id, name").in("id", brandIds);
    for (const x of (b ?? []) as { id: string; name: string }[]) brands.set(x.id, x.name);
  }

  const { due_soon_days: dueSoonDays, stale_days: staleDays, max_rows: maxRows } = opts;
  const entries = ctEntries(tasks, people, brands, now, dueSoonDays, staleDays);
  const flagged = (e: CtEntry) => e.overdueDays > 0 || e.dueSoon || e.stale;
  const list = opts.only_flagged ? entries.filter(flagged) : entries.slice();
  const sorters: Record<string, (a: CtEntry, b: CtEntry) => number> = {
    urgent_compact: ctUrgentSort, urgent: ctUrgentSort,
    due: (a, b) => dueOf(a) - dueOf(b) || pRank(a) - pRank(b),
    newest: (a, b) => Date.parse(b.t.created_at) - Date.parse(a.t.created_at),
  };
  list.sort(sorters[opts.sort_by] ?? ctUrgentSort);
  const compact = opts.sort_by === "urgent_compact";
  const statusMeta = new Map(allStatuses.map((s) => [s.key, s]));

  // ── แถว ──
  const show = new Set(opts.row_fields);
  const taskLink = (id: string) => absoluteUrl(`/tasks?task=${encodeURIComponent(id)}`);
  const flagOf = (e: CtEntry): { text: string; tone: ReportTone } | null => {
    if (e.overdueDays > 0) return { text: `เกิน ${e.overdueDays} วัน`, tone: "danger" };
    if (e.dueSoon) return { text: ctDueLabel(e.t.due_date, today) ?? "ใกล้กำหนด", tone: "warn" };
    if (e.stale) return { text: `ไม่ขยับ ${Math.floor((now.getTime() - Date.parse(e.t.updated_at)) / DAY)} วัน`, tone: "muted" };
    return null;
  };
  const toRow = (e: CtEntry, groupBy: string): ReportRow => {
    const parts: ReportPart[] = [];
    for (const k of opts.row_fields) {
      if (k === "who") parts.push({ kind: "meta", text: e.who.length ? e.who.join(", ") : "ยังไม่มีคนรับ" });
      else if (k === "status" && !(groupBy === "status_all" || (groupBy === "status" && e.who.length))) parts.push({ kind: "meta", text: statusMeta.get(e.t.status)?.label ?? e.t.status });
      else if (k === "brand" && e.brand && groupBy !== "brand") parts.push({ kind: "meta", text: e.brand });
      else if (k === "due" && e.t.due_date) parts.push({ kind: "meta", text: `กำหนด ${thShort(e.t.due_date)}` });
    }
    return {
      id: e.t.id,
      imageUrl: show.has("cover") && e.t.cover_image_r2_key ? absoluteUrl(r2ImageUrl(e.t.cover_image_r2_key, 200)) : null,
      title: e.t.title || e.t.task_no || "งาน",
      code: show.has("code") ? e.t.task_no : null,
      parts,
      flag: show.has("flag") ? flagOf(e) : null,
      link: taskLink(e.t.id),
      linkLabel: show.has("open") ? "เปิดงาน" : null,
    };
  };
  /** งานเกินกำหนดนาน → 1 บรรทัด "อีก N งาน…" + รหัสงาน · ลิงก์ไปหน้ารวมงาน */
  const oldRow = (key: string, old: CtEntry[]): ReportRow => {
    const codes = old.map((e) => e.t.title || e.t.task_no || "").filter(Boolean);
    return {
      id: `old:${key}`, imageUrl: null,
      title: `อีก ${old.length} งานเกินกำหนดนานกว่า ${OLD_OVERDUE_DAYS} วัน`,
      parts: [{ kind: "small", text: codes.slice(0, 8).join(" · ") + (codes.length > 8 ? ` · +${codes.length - 8}` : "") }],
      flag: { text: `เกิน ${Math.max(...old.map((e) => e.overdueDays))} วัน`, tone: "muted" },
      link: absoluteUrl("/tasks"), linkLabel: null,
    };
  };

  let budget = maxRows;
  let shown = 0;   // งานที่อยู่ในรายงาน (รวมงานที่ย่อในบรรทัด "อีก N งาน")
  const sections: ReportSection[] = ctGroups(list, opts.group_by, allStatuses).map((g) => {
    const old = compact ? g.list.filter((e) => e.overdueDays > OLD_OVERDUE_DAYS) : [];
    const recent = compact ? g.list.filter((e) => e.overdueDays <= OLD_OVERDUE_DAYS) : g.list;
    const take = Math.max(0, Math.min(recent.length, budget));
    budget -= take;
    const rows = recent.slice(0, take).map((e) => toRow(e, opts.group_by));
    if (old.length) rows.push(oldRow(g.key, old));
    shown += take + old.length;
    return { key: g.key, label: g.label, color: g.color, total: g.list.length, rows };
  });

  // ── ตัวเลขสรุป ──
  const overdue = entries.filter((e) => e.overdueDays > 0).length;
  const dueSoon = entries.filter((e) => e.dueSoon).length;
  const noOwner = entries.filter((e) => e.who.length === 0).length;
  const stale = entries.filter((e) => e.stale).length;
  const statOf: Record<string, ReportStat> = {
    total: { label: "ค้างทั้งหมด", value: entries.length },
    overdue: { label: "เกินกำหนด", value: overdue, tone: overdue > 0 ? "danger" : undefined },
    due_soon: { label: `ใกล้กำหนด (≤ ${dueSoonDays} วัน)`, value: dueSoon, tone: dueSoon > 0 ? "warn" : undefined },
    no_owner: { label: "ไม่มีคนรับ", value: noOwner, tone: noOwner > 0 ? "warn" : undefined },
    stale: { label: `ไม่ขยับเกิน ${staleDays} วัน`, value: stale, tone: stale > 0 ? "muted" : undefined },
  };
  const stats = opts.stats.filter((k) => statOf[k]).map((k) => statOf[k]);
  let breakdown: BuiltReport["breakdown"];
  if (opts.stats.includes("by_status")) {
    breakdown = ctGroups(entries, "status_all", allStatuses).map((g) => ({ label: g.label, color: g.color, count: g.list.length }));
  }

  const count = (fn: (e: CtEntry) => unknown) => entries.filter((e) => !!fn(e)).length;
  return {
    heading: "งานค้างเช้านี้",
    subjectCore: `งานค้าง ${entries.length} งาน${overdue ? ` · เกินกำหนด ${overdue}` : ""}`,
    viewAllLink: absoluteUrl("/tasks"),
    viewAllLabel: "ดูงานค้างทั้งหมด",
    emptyText: "วันนี้ไม่มีงานค้างในแอปจัดการงาน",
    total: list.length, shown, sections, stats, breakdown,
    showImages: show.has("cover"),
    tokens: { "จำนวน": entries.length, "เกินกำหนด": overdue, "ใกล้กำหนด": dueSoon, "ไม่มีคนรับ": noOwner },
    fieldFill: { who: count((e) => e.who.length), brand: count((e) => e.brand), due: count((e) => e.t.due_date), cover: count((e) => e.t.cover_image_r2_key), code: count((e) => e.t.task_no) },
    overdue,
  };
}
