/**
 * ใบพิมพ์ชั่วโมง OT รายวันรายคน — ชื่ออยู่ซ้าย วันที่ไล่ไปทางขวา ให้พนักงานเช็กกันเอง (เจ้าของสั่ง 2026-12-30)
 * หน้าพิมพ์: app/print/payroll-ot · ข้อมูล = /api/payroll/ot-daily · ตั้งค่าหน้าพิมพ์ด้วยของกลาง ListPrintPanel
 * ห้ามใส่จำนวนเงิน: ใบนี้ติดบอร์ด/ส่งต่อกัน พนักงานเห็นของกันและกัน
 */
import { tr } from "@/lib/lang";
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns, signatureHtml,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";

export type OtDailyPerson = { id: string; code: string; name: string; nickname: string; hours: Record<string, number> };
export type OtDailyData = { period: { id: string; period_name: string; start_date: string; end_date: string }; holidays: string[]; people: OtDailyPerson[] };
export type OtDay = { iso: string; day: number; dow: number };

/** ทุกวันในงวด (คิดแบบ UTC กันวันเลื่อน) */
export function otDays(start: string, end: string): OtDay[] {
  const out: OtDay[] = [];
  const e = new Date(`${end.slice(0, 10)}T00:00:00Z`);
  for (const d = new Date(`${start.slice(0, 10)}T00:00:00Z`); d <= e && out.length < 62; d.setUTCDate(d.getUTCDate() + 1))
    out.push({ iso: d.toISOString().slice(0, 10), day: d.getUTCDate(), dow: d.getUTCDay() });
  return out;
}
/** 3 → "3" · 2.5 → "2.5" · 0 → ว่าง */
export const otHours = (h: number): string => { const v = Math.round(h * 100) / 100; return v > 0 ? String(v) : ""; };
export const otTotal = (p: OtDailyPerson): number => Object.values(p.hours).reduce((a, h) => a + h, 0);

/** ยอดรวมต่อวัน (แถวล่าง): ช่องแคบ จึงเหลือทศนิยม 1 ตำแหน่ง · ตั้งแต่ 100 ชม. ปัดเต็ม (ยอดรวมต่อคนยังละเอียดเท่าเดิม) */
const dayFoot = (h: number): string => dayCell(otHours(h >= 100 ? Math.round(h) : Math.round(h * 10) / 10));
/** 1 วัน = 8 ชม. (เจ้าของสั่ง 2026-12-30) · 71.66 ชม. → "8.96" */
export const OT_HOURS_PER_DAY = 8;
export const otAsDays = (h: number): string => otHours(h / OT_HOURS_PER_DAY);

const WEEKDAY = [["อา", "Su"], ["จ", "Mo"], ["อ", "Tu"], ["พ", "We"], ["พฤ", "Th"], ["ศ", "Fr"], ["ส", "Sa"]] as const;
export const otWeekday = (dow: number): string => tr(WEEKDAY[dow][0], WEEKDAY[dow][1]);

/** สีช่องวันอาทิตย์ (opts.sundayColor) · "" = ไม่ใส่สี · ค่าแปลก = เทาอ่อน */
export const OT_SUNDAY_COLOR = "#e9ecf0";
const HOLIDAY_COLOR = "#cfd8e3";
export const otSundayColor = (s: Pick<ListPrintSettings, "opts">): string => {
  const v = s.opts.sundayColor;
  return v === "" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) ? v : OT_SUNDAY_COLOR;
};

/** เลขในช่องวัน (~5.7 มม.) — เลขยาวย่อตัวลงให้ไม่ล้นช่อง */
const dayCell = (text: string): string => (text.length >= 5 ? `<span class="xs">${text}</span>` : text.length === 4 ? `<span class="sm">${text}</span>` : text);

const DAYS_COL = "days";
/** ช่อง "รวม" แตกเป็น 2 ช่องตอนสร้างใบ: ชั่วโมง + คิดเป็นวัน */
const TOTAL_COL = "total";
export const otPrintTitle = () => tr("ตารางชั่วโมง OT รายวัน", "Daily OT hours");
/** วันทั้งเดือนนับเป็นคอลัมน์เดียวในแผงตั้งค่า (ไม่งั้นมี 31 บรรทัด) แล้วค่อยแตกเป็นช่องละวันตอนสร้างใบ */
export function otPrintColumns(): ListPrintColumn[] {
  return [
    { key: "code", label: tr("รหัส", "Code"), widthMm: 16 },
    { key: "name", label: tr("พนักงาน", "Employee"), widthMm: 42, minMm: 28, locked: true },
    { key: DAYS_COL, label: tr("วันที่", "Days"), widthMm: 180, minMm: 174, locked: true },
    { key: TOTAL_COL, label: tr("รวม (ชม.)", "Total (h)"), widthMm: 24, minMm: 23, align: "right" },
    { key: "x_sign", label: tr("ลายเซ็น", "Signature"), blank: "line", widthMm: 20, minMm: 16 },
  ];
}
export const otPrintSorts = () => [
  { value: "", label: tr("รหัสพนักงาน", "Employee code") },
  { value: "name", label: tr("ชื่อ ก-ฮ", "Name A-Z") },
  { value: "total", label: tr("OT มากก่อน", "Most OT first") },
];
export const otPrintGroups = () => [{ value: "", label: tr("ไม่จัดกลุ่ม", "No grouping") }];
export const otPrintDefaults = (): ListPrintSettings => defaultListPrintSettings(otPrintColumns(), {
  orientation: "landscape", image: "none", fontPx: 10, density: "normal",
  columns: otPrintColumns().map((c) => ({ key: c.key, on: c.key !== "code" })),
  opts: { showAll: false, sundayColor: OT_SUNDAY_COLOR },
});
export const otPrintPresets = (): ListPrintPreset[] => [
  { id: "ot-normal", name: tr("ปกติ (ค่าเริ่ม)", "Normal (default)"), settings: { orientation: "landscape", density: "normal", fontPx: 10 } },
  { id: "ot-compact", name: tr("แน่น ประหยัดกระดาษ", "Compact, saves paper"), settings: { orientation: "landscape", density: "compact", fontPx: 9 } },
];

export function buildOtPrint(input: { data: OtDailyData; settings: ListPrintSettings; printedAt: string }): { html: string; title: string; groupCounts: number[]; lines: number } {
  const { data, settings: s } = input;
  const title = s.title.trim() || otPrintTitle();
  const days = otDays(data.period.start_date, data.period.end_date);
  const holidays = new Set(data.holidays);
  const people = data.people.filter((p) => s.opts.showAll === true || otTotal(p) > 0).sort((a, b) =>
    (s.sortBy === "total" ? otTotal(b) - otTotal(a) : s.sortBy === "name" ? a.name.localeCompare(b.name, "th") : 0) || a.code.localeCompare(b.code, "en", { numeric: true }));

  const cols = fitListColumns(resolveListColumns(s, otPrintColumns()), s).flatMap((c): ListPrintColumn[] => c.key === TOTAL_COL
    ? [{ ...c, widthMm: (c.widthMm ?? 24) / 2 }, { key: "total_days", label: tr("รวม (วัน)", "Total (days)"), align: "right", widthMm: (c.widthMm ?? 24) / 2 }]
    : c.key !== DAYS_COL ? [c] : days.map((d) => ({ key: d.iso, label: String(d.day), align: "center" as const, widthMm: Math.round(((c.widthMm ?? 186) / days.length) * 100) / 100 })));
  let table = renderListTable(cols, people.map((p) => ({
    code: esc(p.code),
    name: `${esc(p.name)}${p.nickname ? ` (${esc(p.nickname)})` : ""}`,
    total: `<b>${otHours(otTotal(p)) || "0"}</b>`,
    total_days: `<b>${otAsDays(otTotal(p)) || "0"}</b>`,
    ...Object.fromEntries(days.map((d) => [d.iso, dayCell(otHours(p.hours[d.iso] ?? 0))])),
  })), {
    label: tr("รวมทั้งหมด", "Total"),
    cells: {
      ...Object.fromEntries(days.map((d) => [d.iso, dayFoot(people.reduce((a, p) => a + (p.hours[d.iso] ?? 0), 0))])),
      total: `<b>${otHours(people.reduce((a, p) => a + otTotal(p), 0)) || "0"}</b>`,
      total_days: `<b>${otAsDays(people.reduce((a, p) => a + otTotal(p), 0)) || "0"}</b>`,
    },
  });
  // ตัวย่อวันเหนือเลขวันที่ (หัวตารางกลางรับข้อความล้วน จึงเติมทีหลัง)
  for (const d of days) table = table.replace(`data-col="${d.iso}">${d.day}</th>`, `data-col="${d.iso}"><span class="dow">${otWeekday(d.dow)}</span>${d.day}</th>`);

  const body = (people.length ? table : `<div class="wb-empty">${tr("งวดนี้ยังไม่มีรายการ OT", "No OT entries in this period")}</div>`)
    + (s.signature && people.length ? signatureHtml([tr("ผู้จัดทำ", "Prepared by"), tr("ผู้ตรวจสอบ", "Checked by")]) : "");
  const sub = `${data.period.period_name} · ${tr(`${people.length} คน`, `${people.length} people`)} · ${tr(`ตัวเลข = จำนวนชั่วโมง OT ของวันนั้น · 1 วัน = ${OT_HOURS_PER_DAY} ชม.${holidays.size ? " · ช่องสีเทาเข้ม = วันหยุดพิเศษ" : ""}`, `Numbers = OT hours that day · 1 day = ${OT_HOURS_PER_DAY} h${holidays.size ? " · dark grey = holiday" : ""}`)}`;
  const header = `<div class="wb-head"><div><div class="wb-title">${esc(title)}</div><div class="wb-sub">${esc(sub)}</div></div><div class="wb-no">${tr("พิมพ์", "Printed")} ${esc(input.printedAt)}</div></div>`;
  // ระบายสีวันหยุดทั้งแนว: คอลัมน์ (col) อยู่ใต้ช่อง ช่องจึงต้องโปร่ง
  const sunday = otSundayColor(s);
  const shade = days.map((d) => {
    const color = holidays.has(d.iso) ? HOLIDAY_COLOR : d.dow === 0 ? sunday : "";
    return color ? `.wb-t col[data-col="${d.iso}"], .wb-t th[data-col="${d.iso}"] { background: ${color}; }` : "";
  }).join("\n");
  const css = OT_CSS + listPrintCss(s) + OT_CSS_AFTER + shade;
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: css };
  return { html: buildReportHtml(tpl, { header, body }, `${title} ${data.period.period_name}`), title, groupCounts: [people.length + 1], lines: people.length };
}

const OT_CSS = `
.doc { color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.wb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 4mm; border-bottom: 2px solid #111827; padding-bottom: 3mm; margin-bottom: 3mm; }
.wb-title { font-weight: 800; }
.wb-sub { font-size: 10px; color: #4b5563; margin-top: 1mm; }
.wb-no { text-align: right; font-size: 10px; color: #4b5563; white-space: nowrap; }
.wb-t { width: 100%; border-collapse: collapse; }
.wb-t th, .wb-t td { border: 1px solid #94a3b8; vertical-align: middle; }
.wb-t th { background: #f8fafc; font-weight: 700; text-align: left; }
.wb-t td.r, .wb-t th.r { text-align: right; }
.wb-t tr { break-inside: avoid; page-break-inside: avoid; }
.wb-t tfoot { display: table-row-group; }
.wb-t tfoot td { font-weight: 700; border-top: 2px solid #475569; }
.wb-empty { padding: 10mm 0; text-align: center; color: #64748b; }
`;
/** ช่องวันแคบ (~6 มม.) — ตัดระยะซ้ายขวาออกให้ "2.25" ลงบรรทัดเดียว */
const OT_CSS_AFTER = `
.wb-t td.c, .wb-t th.c { padding-left: 0; padding-right: 0; overflow-wrap: normal !important; white-space: nowrap; }
.wb-t td.r, .wb-t th.r { padding-left: 1mm; padding-right: 1mm; overflow-wrap: normal !important; }
.wb-t .sm { font-size: 0.86em; }
.wb-t .xs { font-size: 0.72em; }
.wb-t th .dow { display: block; font-size: 0.85em; font-weight: 400; color: #475569; }
`;
