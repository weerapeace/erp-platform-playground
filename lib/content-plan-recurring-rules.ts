// ============================================================
// งานประจำเดือนของหน้าวางแผน — กติกาบริสุทธิ์ (ไม่แตะฐานข้อมูล · ใช้ได้ทั้งหน้าเว็บ/API/MCP · มีเทสต์)
//   rule_kind  monthly_day = ทุกเดือนวันที่ X (เกินสิ้นเดือน → วันสุดท้ายของเดือน)
//              double_day  = วันเลขเบิ้ล 1.1 · 2.2 … 12.12
//   รอบ (occurrence) = วันแคมเปญ · วันต้องส่ง = วันแคมเปญ − lead_days
//   สถานะรอบ: planned (ยังไม่ทำอะไร — ไม่มีแถวในฐานข้อมูล) · task_created · done (งานจบแล้ว) · skipped
// ตาราง: content_plan_recurring (เทมเพลต) · content_plan_occurrences (เฉพาะรอบที่เปลี่ยนสถานะแล้ว)
// ============================================================

//   2026-12-14 (ปฏิทินรวมแผน · เทมเพลตประจำ): daily = ทุกวัน · weekly = ทุกสัปดาห์ (weekday 0=อา..6=ส)
//              biweekly = ทุก 2 สัปดาห์ (weekday + นับจาก start_date) · every_n_days = ทุก N วัน (interval_days นับจาก start_date)
//   รอบเปลี่ยนเป็นโพสต์จริงได้ (status content_created + content_id) → การ์ดส้มในปฏิทินหายไป เหลือโพสต์จริง

export type PlanRuleKind = "monthly_day" | "double_day" | "daily" | "weekly" | "biweekly" | "every_n_days";
export type PlanRule = {
  id: string; name: string; rule_kind: PlanRuleKind; day_of_month: number | null; lead_days: number;
  weekday?: number | null; interval_days?: number | null; start_date?: string | null;
  /** ประเภทโพสต์ (คั่นจุลภาค) + ช่องทาง — ใช้ตอนเปลี่ยนรอบเป็นโพสต์จริง */
  post_type?: string | null; platforms?: string[] | null;
  brand_id: string | null; assignee_id: string | null; task_template_id: string | null;
  auto_create: boolean; auto_days: number; note: string | null; sort_order: number; is_active: boolean;
  /** ชื่อไว้โชว์ (API เติมให้) */
  assignee_name?: string | null; template_name?: string | null; brand_name?: string | null;
};
export type OccStatus = "planned" | "task_created" | "done" | "skipped" | "content_created";
export type PlanOccurrence = {
  /** recurring_id|campaign_date */
  key: string; recurring_id: string; name: string; campaign_date: string; due_date: string;
  status: OccStatus; task_id: string | null; task_no: string | null; task_status: string | null;
  brand_id: string | null; auto_create: boolean;
  /** รอบที่เปลี่ยนเป็นโพสต์จริงแล้ว */
  content_id?: string | null;
};

export const PLAN_RULE_KINDS: { value: PlanRuleKind; th: string; en: string }[] = [
  { value: "monthly_day", th: "ทุกเดือน วันที่…", en: "Every month on day…" },
  { value: "double_day", th: "วันเลขเบิ้ล (1.1 … 12.12)", en: "Double-digit days (1.1 … 12.12)" },
  { value: "daily", th: "ทุกวัน", en: "Every day" },
  { value: "weekly", th: "ทุกสัปดาห์ (เลือกวัน)", en: "Every week (pick a day)" },
  { value: "biweekly", th: "ทุก 2 สัปดาห์", en: "Every 2 weeks" },
  { value: "every_n_days", th: "ทุก N วัน", en: "Every N days" },
];
export const WEEKDAY_LABELS: { th: string; en: string }[] = [
  { th: "อาทิตย์", en: "Sunday" }, { th: "จันทร์", en: "Monday" }, { th: "อังคาร", en: "Tuesday" }, { th: "พุธ", en: "Wednesday" },
  { th: "พฤหัสบดี", en: "Thursday" }, { th: "ศุกร์", en: "Friday" }, { th: "เสาร์", en: "Saturday" },
];
const KIND_SET = new Set<string>(PLAN_RULE_KINDS.map((k) => k.value));

export const OCC_STATUS_META: Record<OccStatus, { th: string; en: string; cls: string; dot: string }> = {
  planned:      { th: "วางแผน",      en: "Planned",      cls: "bg-amber-50 text-amber-800 border-amber-200",     dot: "bg-amber-400" },
  task_created: { th: "สร้างงานแล้ว", en: "Task created", cls: "bg-sky-50 text-sky-800 border-sky-200",           dot: "bg-sky-500" },
  done:         { th: "เสร็จแล้ว",     en: "Done",         cls: "bg-emerald-50 text-emerald-800 border-emerald-200", dot: "bg-emerald-500" },
  skipped:      { th: "ข้าม",         en: "Skipped",      cls: "bg-slate-50 text-slate-500 border-slate-200",      dot: "bg-slate-300" },
  content_created: { th: "เป็นโพสต์จริงแล้ว", en: "Made real", cls: "bg-emerald-50 text-emerald-800 border-emerald-200", dot: "bg-emerald-500" },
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

const dayNo = (key: string) => Math.floor(Date.parse(`${key}T00:00:00Z`) / 86_400_000);
const weekdayOf = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();

/** วันแคมเปญทั้งหมดของกฎในช่วง [from, to] (รวมหัวท้าย) เรียงจากเก่าไปใหม่ */
export function campaignDatesFor(rule: Pick<PlanRule, "rule_kind" | "day_of_month"> & Partial<Pick<PlanRule, "weekday" | "interval_days" | "start_date">>, from: string, to: string): string[] {
  if (!from || !to || from > to) return [];
  // รอบรายวัน/สัปดาห์/ทุก N วัน — ไล่ทีละวัน (ช่วงยาวสุดที่หน้าเว็บขอ ~400 วัน)
  if (rule.rule_kind === "daily" || rule.rule_kind === "weekly" || rule.rule_kind === "biweekly" || rule.rule_kind === "every_n_days") {
    const out: string[] = [];
    const start = rule.start_date && /^\d{4}-\d{2}-\d{2}$/.test(rule.start_date) ? rule.start_date : null;
    const step = rule.rule_kind === "every_n_days" ? Math.max(1, rule.interval_days ?? 1) : rule.rule_kind === "biweekly" ? 14 : 0;
    let k = start && start > from ? start : from; let guard = 0;
    while (k <= to && guard++ < 800) {
      let ok = true;
      if (rule.rule_kind === "weekly" || rule.rule_kind === "biweekly") ok = weekdayOf(k) === (rule.weekday ?? 1);
      if (ok && step && rule.rule_kind === "every_n_days") ok = (dayNo(k) - dayNo(start ?? from)) % step === 0;
      if (ok && rule.rule_kind === "biweekly") {
        // สัปดาห์แรก = สัปดาห์ของวันเริ่มนับ (ไม่มีวันเริ่ม = นับจากวันจันทร์ที่ 5 ม.ค. 2026)
        const anchor = start ?? "2026-01-05";
        ok = Math.floor((dayNo(k) - dayNo(anchor) + 7000) / 7) % 2 === 0;
      }
      if (ok) out.push(k);
      k = addDaysKey(k, 1);
    }
    return out;
  }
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
export function ruleLabel(rule: Pick<PlanRule, "rule_kind" | "day_of_month"> & Partial<Pick<PlanRule, "weekday" | "interval_days">>, lang: "th" | "en" = "th"): string {
  const wd = WEEKDAY_LABELS[rule.weekday ?? 1] ?? WEEKDAY_LABELS[1];
  if (rule.rule_kind === "daily") return lang === "th" ? "ทุกวัน" : "Every day";
  if (rule.rule_kind === "weekly") return lang === "th" ? `ทุกวัน${wd.th}` : `Every ${wd.en}`;
  if (rule.rule_kind === "biweekly") return lang === "th" ? `วัน${wd.th} เว้นสัปดาห์` : `Every other ${wd.en}`;
  if (rule.rule_kind === "every_n_days") return lang === "th" ? `ทุก ${rule.interval_days ?? "?"} วัน` : `Every ${rule.interval_days ?? "?"} days`;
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
    if (!KIND_SET.has(k)) return { ok: false, error: "รูปแบบรอบไม่ถูกต้อง" };
    row.rule_kind = k;
  }
  const kindNow = (row.rule_kind ?? body.rule_kind) as string | undefined;
  if (!partial || has("weekday") || has("rule_kind")) {
    if (kindNow === "weekly" || kindNow === "biweekly") {
      const w = Math.round(Number(body.weekday));
      if (!Number.isFinite(w) || w < 0 || w > 6) return { ok: false, error: "เลือกวันในสัปดาห์" };
      row.weekday = w;
    } else if (kindNow) row.weekday = null;
  }
  if (!partial || has("interval_days") || has("rule_kind")) {
    if (kindNow === "every_n_days") {
      const n = Math.round(Number(body.interval_days));
      if (!Number.isFinite(n) || n < 1 || n > 365) return { ok: false, error: "ทุกกี่วัน ต้องอยู่ระหว่าง 1–365" };
      row.interval_days = n;
    } else if (kindNow) row.interval_days = null;
  }
  if (!partial || has("start_date") || has("rule_kind")) {
    const s = String(body.start_date ?? "").trim();
    // ทุก 2 สัปดาห์ / ทุก N วัน ต้องมีวันเริ่มนับ (ไม่งั้นรอบเลื่อนตามช่วงที่เปิดดู) → ไม่ใส่ = วันนี้ (เวลาไทย)
    row.start_date = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : (kindNow === "biweekly" || kindNow === "every_n_days") ? new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) : null;
  }
  if (!partial || has("post_type")) row.post_type = String(body.post_type ?? "").trim().slice(0, 120) || null;
  if (!partial || has("platforms")) row.platforms = Array.isArray(body.platforms) ? (body.platforms as unknown[]).map((x) => String(x).trim()).filter((x) => /^[a-z0-9_-]{1,60}$/i.test(x)).slice(0, 20) : [];
  if (!partial || has("day_of_month") || has("rule_kind")) {
    const kind = (row.rule_kind ?? body.rule_kind) as string | undefined;
    const d = body.day_of_month == null || body.day_of_month === "" ? null : Math.round(Number(body.day_of_month));
    if (kind === "monthly_day" || (!kind && d != null)) {
      if (d == null || !Number.isFinite(d) || d < 1 || d > 31) return { ok: false, error: "วันที่ต้องอยู่ระหว่าง 1–31" };
      row.day_of_month = d;
    } else if (kind && kind !== "monthly_day") row.day_of_month = null;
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
