// ============================================================
// งานประจำเดือนของหน้าวางแผน — กติกาบริสุทธิ์ (ไม่แตะฐานข้อมูล · ใช้ได้ทั้งหน้าเว็บ/API/MCP · มีเทสต์)
//   rule_kind  monthly_day = ทุกเดือนวันที่ X (เกินสิ้นเดือน → วันสุดท้ายของเดือน)
//              double_day  = วันเลขเบิ้ล 1.1 · 2.2 … 12.12
//   รอบ (occurrence) = วันแคมเปญ · วันต้องส่ง = วันแคมเปญ − lead_days
//   สถานะรอบ: planned (ยังไม่ทำอะไร — ไม่มีแถวในฐานข้อมูล) · task_created · done (งานจบแล้ว) · skipped
// ตาราง: content_plan_recurring (เทมเพลต) · content_plan_occurrences (เฉพาะรอบที่เปลี่ยนสถานะแล้ว)
// ============================================================

export type PlanRuleKind = "monthly_day" | "double_day";
export type PlanRule = {
  id: string; name: string; rule_kind: PlanRuleKind; day_of_month: number | null; lead_days: number;
  brand_id: string | null; assignee_id: string | null; task_template_id: string | null;
  auto_create: boolean; auto_days: number; note: string | null; sort_order: number; is_active: boolean;
  /** ชื่อไว้โชว์ (API เติมให้) */
  assignee_name?: string | null; template_name?: string | null; brand_name?: string | null;
};
export type OccStatus = "planned" | "task_created" | "done" | "skipped";
export type PlanOccurrence = {
  /** recurring_id|campaign_date */
  key: string; recurring_id: string; name: string; campaign_date: string; due_date: string;
  status: OccStatus; task_id: string | null; task_no: string | null; task_status: string | null;
  brand_id: string | null; auto_create: boolean;
};

export const PLAN_RULE_KINDS: { value: PlanRuleKind; th: string; en: string }[] = [
  { value: "monthly_day", th: "ทุกเดือน วันที่…", en: "Every month on day…" },
  { value: "double_day", th: "วันเลขเบิ้ล (1.1 … 12.12)", en: "Double-digit days (1.1 … 12.12)" },
];

export const OCC_STATUS_META: Record<OccStatus, { th: string; en: string; cls: string; dot: string }> = {
  planned:      { th: "วางแผน",      en: "Planned",      cls: "bg-amber-50 text-amber-800 border-amber-200",     dot: "bg-amber-400" },
  task_created: { th: "สร้างงานแล้ว", en: "Task created", cls: "bg-sky-50 text-sky-800 border-sky-200",           dot: "bg-sky-500" },
  done:         { th: "เสร็จแล้ว",     en: "Done",         cls: "bg-emerald-50 text-emerald-800 border-emerald-200", dot: "bg-emerald-500" },
  skipped:      { th: "ข้าม",         en: "Skipped",      cls: "bg-slate-50 text-slate-500 border-slate-200",      dot: "bg-slate-300" },
};

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** เลื่อนวัน (YYYY-MM-DD) ไป n วัน — คิดแบบ UTC ล้วน กันวันร่นตามเขตเวลา */
export function addDaysKey(key: string, n: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** วันแคมเปญทั้งหมดของกฎในช่วง [from, to] (รวมหัวท้าย) เรียงจากเก่าไปใหม่ */
export function campaignDatesFor(rule: Pick<PlanRule, "rule_kind" | "day_of_month">, from: string, to: string): string[] {
  if (!from || !to || from > to) return [];
  const out: string[] = [];
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const endY = Number(to.slice(0, 4)), endM = Number(to.slice(5, 7));
  let guard = 0;
  while ((y < endY || (y === endY && m <= endM)) && guard++ < 60) {
    let d: number | null = null;
    if (rule.rule_kind === "double_day") d = m;   // 1.1 · 2.2 … 12.12
    else if (rule.day_of_month) d = Math.min(Math.max(1, rule.day_of_month), lastDay(y, m));
    if (d) { const k = keyOf(y, m, d); if (k >= from && k <= to) out.push(k); }
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** "ทุกเดือน วันที่ 25" / "วันเลขเบิ้ล 1.1–12.12" */
export function ruleLabel(rule: Pick<PlanRule, "rule_kind" | "day_of_month">, lang: "th" | "en" = "th"): string {
  if (rule.rule_kind === "double_day") return lang === "th" ? "วันเลขเบิ้ล 1.1–12.12" : "Double days 1.1–12.12";
  return lang === "th" ? `ทุกเดือน วันที่ ${rule.day_of_month ?? "?"}` : `Monthly on day ${rule.day_of_month ?? "?"}`;
}

/** ชื่องานที่จะสร้าง: "แบนเนอร์วันเลขเบิ้ล 12.12" / "แบนเนอร์เงินเดือนออก 25 ธ.ค." */
export function occurrenceTaskTitle(rule: Pick<PlanRule, "name" | "rule_kind">, campaignDate: string): string {
  const m = Number(campaignDate.slice(5, 7)), d = Number(campaignDate.slice(8, 10));
  if (rule.rule_kind === "double_day") return `${rule.name} ${m}.${m}`;
  const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${rule.name} ${d} ${TH_MONTH[m - 1]}`;
}

/** ถึงเวลาสร้างงานอัตโนมัติไหม: เปิดอัตโนมัติ + ยังวางแผนอยู่ + วันนี้ ≥ วันต้องส่ง − auto_days + วันแคมเปญยังไม่ผ่าน */
export function shouldAutoCreate(rule: Pick<PlanRule, "auto_create" | "auto_days" | "is_active">, occ: Pick<PlanOccurrence, "status" | "due_date" | "campaign_date">, today: string): boolean {
  if (!rule.auto_create || !rule.is_active || occ.status !== "planned") return false;
  if (occ.campaign_date < today) return false;
  return today >= addDaysKey(occ.due_date, -Math.max(0, rule.auto_days));
}

/** ล้างค่าที่ส่งมาจากฟอร์ม → แถวที่บันทึกได้ (ผิด = ข้อความไทย) */
export function cleanPlanRule(body: Record<string, unknown>, partial = false): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const row: Record<string, unknown> = {};
  const has = (k: string) => body[k] !== undefined;
  if (!partial || has("name")) {
    const name = String(body.name ?? "").trim().slice(0, 120);
    if (!name) return { ok: false, error: "กรุณาใส่ชื่องานประจำ" };
    row.name = name;
  }
  if (!partial || has("rule_kind")) {
    const k = String(body.rule_kind ?? "monthly_day");
    if (k !== "monthly_day" && k !== "double_day") return { ok: false, error: "รูปแบบรอบไม่ถูกต้อง" };
    row.rule_kind = k;
  }
  if (!partial || has("day_of_month") || has("rule_kind")) {
    const kind = (row.rule_kind ?? body.rule_kind) as string | undefined;
    const d = body.day_of_month == null || body.day_of_month === "" ? null : Math.round(Number(body.day_of_month));
    if (kind === "monthly_day" || (!kind && d != null)) {
      if (d == null || !Number.isFinite(d) || d < 1 || d > 31) return { ok: false, error: "วันที่ต้องอยู่ระหว่าง 1–31" };
      row.day_of_month = d;
    } else if (kind === "double_day") row.day_of_month = null;
  }
  const int = (k: string, min: number, max: number, def: number) => {
    if (partial && !has(k)) return;
    const n = Math.round(Number(body[k] ?? def));
    row[k] = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  int("lead_days", 0, 60, 5);
  int("auto_days", 0, 60, 3);
  int("sort_order", 0, 9999, 0);
  const uuidOrNull = (k: string) => { if (partial && !has(k)) return; const v = String(body[k] ?? "").trim(); row[k] = /^[0-9a-f-]{36}$/i.test(v) ? v : null; };
  uuidOrNull("brand_id"); uuidOrNull("assignee_id"); uuidOrNull("task_template_id");
  if (!partial || has("auto_create")) row.auto_create = body.auto_create === true;
  if (!partial || has("is_active")) row.is_active = body.is_active !== false;
  if (!partial || has("note")) row.note = String(body.note ?? "").trim().slice(0, 500) || null;
  return { ok: true, row };
}
