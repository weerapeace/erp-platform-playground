/**
 * ใบเช็กเวลาทำงาน + OT — ปฏิทิน A4 แนวตั้ง คนละแผ่น ให้พนักงานเช็กเองแล้วเซ็น (เจ้าของเลือกแบบ A 2027-01-02)
 *   ข้อมูล lib/payroll-timecard · หน้าพิมพ์ app/print/payroll-timecard · ห้ามใส่จำนวนเงิน
 */
import { tr } from "@/lib/lang";
import { escapeHtml as esc } from "@/lib/list-print";
import { buildReportHtmlMulti, type ReportTemplate } from "@/lib/template";
import { OT_SUNDAY_COLOR, otAsDays, otWeekday } from "@/lib/payroll-ot-print";
import { TIMECARD_HOURS_PER_DAY, timecardDates, timecardTotals, type TimecardData, type TimecardDay, type TimecardPerson, type TimecardWarnKind } from "@/lib/payroll-timecard";

export type TimecardOptions = { summary: boolean; fixBox: boolean; noon: boolean; star: boolean; sundayColor: string };
export const TIMECARD_DEFAULTS: TimecardOptions = { summary: true, fixBox: true, noon: true, star: true, sundayColor: OT_SUNDAY_COLOR };
/** ค่าที่จำไว้ (อาจเก่า/เพี้ยน) → ค่าที่ใช้ได้เสมอ */
export function cleanTimecardOptions(raw: unknown): TimecardOptions {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const on = (k: "summary" | "fixBox" | "noon" | "star") => (typeof o[k] === "boolean" ? (o[k] as boolean) : TIMECARD_DEFAULTS[k]);
  const c = o.sundayColor;
  return { summary: on("summary"), fixBox: on("fixBox"), noon: on("noon"), star: on("star"), sundayColor: c === "" || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) ? c : OT_SUNDAY_COLOR };
}

export const timecardTitle = () => tr("ใบเช็กเวลาทำงานและ OT", "Time and OT check sheet");
export const timecardWarnText = (k: TimecardWarnKind): string => ({
  absent_scanned: tr("ลงขาดงานทั้งวัน แต่มีเวลาสแกน", "Marked absent all day but has scans"),
  absent_partial_scanned: tr("ลงขาดบางช่วง แต่สแกนครบทั้งวัน", "Marked partly absent but scanned the full day"),
  no_record: tr("ไม่มีเวลาสแกน และไม่ได้ลงขาด/ลา", "No scans, and no absence or leave recorded"),
  over_day: tr("ขาด+ลา+สาย รวมเกิน 8 ชม.", "Absence + leave + late adds up to over 8 h"),
}[k]);

/** รวมคำเตือนคนเดียวกัน เรื่องเดียวกัน เป็นบรรทัดเดียว (บางคนไม่มีเวลาสแกนทั้งเดือน) */
export function groupWarnings(people: TimecardPerson[]): { key: string; person: TimecardPerson; kind: TimecardWarnKind; dates: string[] }[] {
  const out = new Map<string, { key: string; person: TimecardPerson; kind: TimecardWarnKind; dates: string[] }>();
  for (const person of people) for (const w of person.warnings) {
    const key = `${person.id}-${w.kind}`;
    const g = out.get(key);
    if (g) g.dates.push(w.date); else out.set(key, { key, person, kind: w.kind, dates: [w.date] });
  }
  return [...out.values()].sort((a, b) => a.dates.length - b.dates.length);
}

/** ชั่วโมง → "3 ชม. 20 น." (short) / "3 ชม. 20 นาที" · 20 นาที = "20 นาที" */
export function durationText(hours: number, short = false): string {
  const total = Math.round(hours * 60), h = Math.floor(total / 60), m = total % 60;
  const hh = h ? tr(`${h} ชม.`, `${h} h`) : "";
  const mm = m ? (h && short ? tr(`${m} น.`, `${m} m`) : tr(`${m} นาที`, `${m} min`)) : "";
  return [hh, mm].filter(Boolean).join(" ") || "0";
}
/** ขาด/ลา: 12 ชม. → "1 วัน 4 ชม." */
export function dayText(hours: number): string {
  const d = Math.floor((hours + 0.001) / TIMECARD_HOURS_PER_DAY), rest = hours - d * TIMECARD_HOURS_PER_DAY;
  const parts = [d ? tr(`${d} วัน`, `${d} d`) : "", Math.round(rest * 60) > 0 ? durationText(rest) : ""].filter(Boolean);
  return parts.join(" ") || "–";
}
const leaveText = (type?: string) => (String(type ?? "").startsWith("sick") ? tr("ลาป่วย", "Sick") : tr("ลา", "Leave"));

const MONTHS: [string, string][] = [["มกราคม", "January"], ["กุมภาพันธ์", "February"], ["มีนาคม", "March"], ["เมษายน", "April"], ["พฤษภาคม", "May"], ["มิถุนายน", "June"], ["กรกฎาคม", "July"], ["สิงหาคม", "August"], ["กันยายน", "September"], ["ตุลาคม", "October"], ["พฤศจิกายน", "November"], ["ธันวาคม", "December"]];
const monthName = (iso: string) => { const [th, en] = MONTHS[Number(iso.slice(5, 7)) - 1]; const y = Number(iso.slice(0, 4)); return tr(`${th} ${y + 543}`, `${en} ${y}`); };
const shortDate = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
export const timecardPeriodText = (start: string, end: string) => (start.slice(0, 7) === end.slice(0, 7) ? monthName(start) : `${shortDate(start)} – ${shortDate(end)} · ${monthName(end)}`);

const line = (label: string, value: string, cls = "") => `<div class="t ${cls}"><span>${label}</span><span>${value}</span></div>`;

function cellHtml(c: TimecardDay, o: TimecardOptions): string {
  const time = (k: "in" | "noon" | "out") => esc(c[k] ?? "") + (o.star && c.edited?.includes(k) ? "*" : "");
  const mins = (m: number) => durationText(m / 60, true);
  return [
    c.in ? line(tr("เข้า", "In"), time("in")) : "",
    o.noon && c.noon ? line(tr("บ่าย", "Noon"), time("noon")) : "",
    c.out ? line(tr("ออก", "Out"), time("out")) : "",
    c.late ? line(tr("สาย", "Late"), mins(c.late), "late") : "",
    c.early ? line(tr("ออกก่อน", "Early"), mins(c.early), "late") : "",
    c.lateOrEarly ? line(tr("สาย/ออกก่อน", "Late/early"), mins(c.lateOrEarly), "late") : "",
    c.absence && c.absence < TIMECARD_HOURS_PER_DAY ? line(tr("ขาด", "Absent"), durationText(c.absence, true), "abs") : "",
    c.leave && c.leave < TIMECARD_HOURS_PER_DAY ? line(leaveText(c.leaveType), durationText(c.leave, true), "lv") : "",
    c.ot ? `<div class="ot">OT ${durationText(c.ot, true)}</div>` : "",
  ].join("");
}

function calendarHtml(p: TimecardPerson, data: TimecardData, o: TimecardOptions): string {
  const dates = timecardDates(data.period.start_date, data.period.end_date);
  const holiday = new Map(data.holidays.map((h) => [h.date, h.name]));
  const multi = data.period.start_date.slice(0, 7) !== data.period.end_date.slice(0, 7);
  const lead = dates.length ? (dates[0].dow + 6) % 7 : 0;   // สัปดาห์เริ่มวันจันทร์
  const cells = [...Array<null>(lead).fill(null), ...dates];
  while (cells.length % 7) cells.push(null);
  let rows = "";
  for (let i = 0; i < cells.length; i += 7) {
    rows += "<tr>" + cells.slice(i, i + 7).map((d) => {
      if (!d) return `<td class="none"></td>`;
      const c = p.days[d.iso] ?? {};
      const hol = holiday.get(d.iso);
      const tag = hol !== undefined ? `<i>${esc(hol || tr("วันหยุด", "Holiday"))}</i>`
        : (c.absence ?? 0) >= TIMECARD_HOURS_PER_DAY ? `<i class="abs">${tr("ขาดงาน", "Absent")}</i>`
        : (c.leave ?? 0) >= TIMECARD_HOURS_PER_DAY ? `<i class="lv">${leaveText(c.leaveType)}</i>` : "";
      const cls = hol !== undefined ? "ho" : d.dow === 0 ? "su" : c.outside ? "none" : "";
      return `<td class="${cls}"><div class="d"><b>${multi ? shortDate(d.iso) : d.day}</b>${tag}</div>${cellHtml(c, o)}</td>`;
    }).join("") + "</tr>";
  }
  const head = [1, 2, 3, 4, 5, 6, 0].map((d) => `<th${d === 0 ? ' class="su"' : ""}>${otWeekday(d)}</th>`).join("");
  return `<table class="tc${cells.length > 35 ? " six" : ""}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

function summaryHtml(p: TimecardPerson): string {
  const t = timecardTotals(p);
  const box = (label: string, value: string, sub = "") => `<div>${label}<b>${value}</b>${sub}</div>`;
  const n = (k: number) => tr(`${k} วัน`, `${k} day${k === 1 ? "" : "s"}`);
  const mins = (m: number) => (m ? durationText(m / 60) : "–");
  return `<div class="sum">${[
    box(tr("OT รวม", "Total OT"), t.ot ? durationText(t.ot) : "–", t.ot ? tr(`= ${otAsDays(t.ot)} วัน (วันละ 8 ชม.)`, `= ${otAsDays(t.ot)} days (8 h each)`) : ""),
    box(tr("สายรวม", "Total late"), mins(t.late), t.late ? n(t.lateDays) : ""),
    box(tr("ออกก่อนรวม", "Total early"), mins(t.early), t.early ? n(t.earlyDays) : ""),
    ...(t.lateOrEarly ? [box(tr("สาย/ออกก่อน", "Late/early"), mins(t.lateOrEarly))] : []),
    box(tr("ขาดงานรวม", "Total absence"), dayText(t.absence)),
    box(tr("ลารวม", "Total leave"), dayText(t.leave)),
  ].join("")}</div>`;
}

function personHtml(p: TimecardPerson, data: TimecardData, o: TimecardOptions, printedAt: string): string {
  const hasStar = o.star && Object.values(p.days).some((d) => d.edited?.some((k) => k !== "noon" || o.noon));
  const notes = [
    hasStar ? tr("* เวลาที่ฝ่ายบุคคลแก้หรือเติมให้ ไม่ได้มาจากเครื่องสแกน", "* Time corrected or added by HR, not from the scanner") : "",
    Object.values(p.days).some((d) => d.ot) ? tr("OT บันทึกแยกจากเวลาสแกน จึงอาจไม่ตรงกับเวลาออก", "OT is recorded separately, so it may not match the scan-out time") : "",
  ].filter(Boolean).join(" · ");
  const sign = (who: string) => `<div>..............................................<br>${who} · ${tr("วันที่", "Date")} ....../....../......</div>`;
  return `<div class="h"><div><small>${timecardTitle()}</small><div class="n">${esc(p.name)}${p.nickname ? ` (${esc(p.nickname)})` : ""}</div><small>${tr("รหัส", "Code")} ${esc(p.code || "-")}</small></div>
<div class="rt"><small>${tr("พิมพ์", "Printed")} ${esc(printedAt)}</small><div class="n">${timecardPeriodText(data.period.start_date, data.period.end_date)}</div><small>${esc(data.period.period_name)}</small></div></div>
${calendarHtml(p, data, o)}${o.summary ? summaryHtml(p) : ""}${notes ? `<div class="note">${notes}</div>` : ""}
${o.fixBox ? `<div class="fix">${tr("ถ้ามีวันไหนไม่ถูกต้อง เขียนวันที่และสิ่งที่ต้องแก้", "If any day is wrong, write the date and what to correct")}<p></p><p></p></div>` : ""}
<div class="sg">${sign(tr("พนักงาน", "Employee"))}${sign(tr("ผู้ตรวจสอบ", "Checked by"))}</div>`;
}

export function buildTimecardHtml(input: { data: TimecardData; people: TimecardPerson[]; options: TimecardOptions; printedAt: string }): string {
  const { data, people, options: o } = input;
  const tpl: ReportTemplate = {
    paper_size: "A4", orientation: "portrait", header_html: "", body_html: "{{{body}}}", footer_html: "",
    custom_css: `${CSS}.tc .su { background: ${o.sundayColor || "#ffffff"}; }`,
  };
  return buildReportHtmlMulti(tpl, people.map((p) => ({ body: personHtml(p, data, o, input.printedAt) })),
    `${timecardTitle()} ${people.length === 1 ? `${people[0].code} ` : ""}${data.period.period_name}`);
}

const CSS = `
.doc { padding: 10mm !important; color: #111827; font-size: 12.5px; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.h { display: flex; justify-content: space-between; align-items: flex-end; gap: 4mm; border-bottom: .6mm solid #111827; padding-bottom: 2mm; margin-bottom: 3mm; }
.h .n { font-size: 20px; font-weight: 700; line-height: 1.3; }
.h small { display: block; font-size: 12px; color: #4b5563; }
.h .rt { text-align: right; white-space: nowrap; }
.tc { width: 100%; border-collapse: collapse; table-layout: fixed; }
.tc th, .tc td { border: 1px solid #94a3b8; }
.tc th { background: #eef1f5; font-size: 13px; padding: 1mm; text-align: center; }
.tc td { height: 29mm; vertical-align: top; padding: 1mm 1.3mm; font-size: 12px; line-height: 1.38; }
.tc.six td { height: 25mm; font-size: 11px; line-height: 1.3; padding: .7mm 1.2mm; }
.tc td.none { background: #fafafa; }
.tc td.ho { background: #cfd8e3; }
.d { display: flex; justify-content: space-between; align-items: baseline; gap: 1mm; }
.d b { font-size: 14px; }
.d i { font-style: normal; font-size: 11px; font-weight: 600; text-align: right; line-height: 1.15; overflow-wrap: anywhere; }
.t { display: flex; justify-content: space-between; gap: 1mm; white-space: nowrap; font-variant-numeric: tabular-nums; }
.t span:first-child { color: #4b5563; }
.t.late, .t.late span:first-child { color: #b45309; font-weight: 700; }
.t.abs, .t.abs span:first-child, .d .abs { color: #b91c1c; font-weight: 700; }
.t.lv, .t.lv span:first-child, .d .lv { color: #1d4ed8; font-weight: 700; }
.t.late, .t.abs, .t.lv { font-size: .88em; letter-spacing: -.1px; flex-wrap: wrap; }
.t.late span:last-child, .t.abs span:last-child, .t.lv span:last-child { margin-left: auto; }
.ot { margin-top: .6mm; border: 1.2px solid #111827; border-radius: 1mm; text-align: center; font-weight: 700; white-space: nowrap; font-size: .95em; background: #fff; }
.sum { display: flex; border: 1px solid #94a3b8; margin-top: 3mm; }
.sum div { flex: 1 1 0; padding: 1.5mm 2.2mm; border-left: 1px solid #94a3b8; font-size: 11px; }
.sum div:first-child { border-left: 0; flex-grow: 1.35; }
.sum b { display: block; font-size: 14px; }
.note { font-size: 10.5px; color: #4b5563; margin-top: 1.5mm; }
.fix { margin-top: 3mm; border: 1px solid #94a3b8; padding: 1.5mm 3mm 3mm; font-size: 12px; }
.fix p { margin: 0; border-bottom: 1px dotted #6b7280; height: 7.5mm; }
.sg { display: flex; justify-content: space-around; margin-top: 9mm; text-align: center; break-inside: avoid; }
`;
