import { describe, expect, it } from "vitest";
import { buildTimecards, pickScanRows, scanTimes, splitLate, timecardTotals } from "@/lib/payroll-timecard";
import { TIMECARD_DEFAULTS, buildTimecardHtml, cleanTimecardOptions, dayText, durationText } from "@/lib/payroll-timecard-print";

const period = { id: "p", period_name: "ทดสอบ - ธันวาคม", start_date: "2026-12-01", end_date: "2026-12-31" };
const scan = (date: string, raw: string[], over: Record<string, unknown> = {}) => ({
  employee_id: "a", work_date: date, status: "committed", updated_at: "1", raw_scans: raw,
  result_payload: { morningIn: raw[0], noonIn: raw[1], finalOut: raw[2] }, manual_payloads: [], ...over,
});
const build = (over = {}) => buildTimecards({
  period, holidays: [{ holiday_date: "2026-12-31", holiday_name: "ปีใหม่" }], today: "2026-12-06",
  employees: [{ id: "a", employee_code: "T-1", first_name: "<b>ก</b>", last_name: "ข" }, { id: "c", employee_code: "T-2", first_name: "เหมา", last_name: "" }],
  contracts: new Map([["a", { contract_type: "permanent", start_date: "2026-01-01" }], ["c", { contract_type: "contractor", start_date: "2026-01-01" }]]),
  attendance: [{ employee_id: "a", work_date: "2026-12-03", absence_hours: 8, late_minutes: 0, status: "approved" }, { employee_id: "a", work_date: "2026-12-02", late_minutes: 99, status: "cancelled" }],
  leaves: [], overtime: [{ employee_id: "a", work_date: "2026-12-06", hours: 8, status: "approved" }],
  scans: [1, 2, 3, 4].map((d) => scan(`2026-12-0${d}`, ["07:50", "12:45", "17:01"])), ...over,
});

describe("ใบเช็กเวลา — ข้อมูล", () => {
  it("แยกมาสายกับออกก่อน · ยอดไม่ตรง = ไม่เดา", () => {
    const row = { manual_payloads: [{ entry_type: "late", minutes: 5 }, { entry_type: "early_leave", minutes: 26 }] };
    expect(splitLate(31, row)).toEqual({ late: 5, early: 26 });
    expect(splitLate(26, row)).toEqual({ early: 26 });
    expect(splitLate(40, row)).toEqual({ lateOrEarly: 40 });
    expect(splitLate(12, undefined)).toEqual({ late: 12 });
    expect(splitLate(0, row)).toEqual({});
  });
  it("เวลาที่แก้ด้วยมือติดดอกจันเฉพาะช่องที่ไม่ได้มาจากเครื่อง", () => {
    const row = { raw_scans: ["08:06", "13:00", "17:00"], result_payload: { morningIn: "08:06", manual_edit: { before: ["08:06"], after: [] } } };
    expect(scanTimes(row)).toEqual({ in: "08:06", noon: "13:00", out: "17:00", edited: ["noon", "out"] });
    expect(scanTimes(scan("x", ["07:50", "12:45", "17:01"])).edited).toBeUndefined();
  });
  it("นำเข้าซ้ำ → ใช้แถวที่ยืนยันแล้ว", () => {
    const m = pickScanRows([scan("2026-12-01", ["07:00"]), scan("2026-12-01", ["09:00"], { status: "skipped", updated_at: "9" })]);
    expect(m.get("a::2026-12-01")?.raw_scans).toEqual(["07:00"]);
  });
  it("เตือนวันที่ข้อมูลขัดกัน · ไม่เตือนวันหยุด/วันในอนาคต · ไม่นับรายการที่ยกเลิก", () => {
    const d = build();
    expect(d.people.map((p) => p.code)).toEqual(["T-1"]);   // งานเหมาไม่มีรายการ = ไม่ออกใบ
    expect(d.people[0].warnings).toEqual([{ date: "2026-12-03", kind: "absent_scanned" }, { date: "2026-12-05", kind: "no_record" }]);
    expect(d.people[0].days["2026-12-02"].late).toBeUndefined();
    expect(timecardTotals(d.people[0])).toMatchObject({ ot: 8, absence: 8, late: 0 });
  });
});

describe("ใบเช็กเวลา — ตัวใบ", () => {
  it("ข้อความเวลา", () => {
    expect([durationText(3), durationText(0.33), durationText(3.33, true), dayText(12), dayText(8), dayText(0)]).toEqual(["3 ชม.", "20 นาที", "3 ชม. 20 น.", "1 วัน 4 ชม.", "1 วัน", "–"]);
  });
  it("คนละแผ่น · ครบ 31 วัน · กันโค้ดแฝง · ไม่มีจำนวนเงิน", () => {
    const d = build();
    const html = buildTimecardHtml({ data: d, people: [d.people[0], d.people[0]], options: TIMECARD_DEFAULTS, printedAt: "2/1/2570" });
    expect(html.split('class="doc-page"').length - 1).toBe(2);
    expect(html.split('<div class="d"><b>').length - 1).toBe(62);
    expect(html).toContain("&lt;b&gt;ก&lt;/b&gt;");
    expect(html).toContain("ธันวาคม 2569");
    expect(html).not.toMatch(/บาท|฿/);
  });
  it("ค่าที่จำไว้เพี้ยน → ค่าเริ่มต้น", () => {
    expect(cleanTimecardOptions({ noon: false, sundayColor: "red;}" })).toEqual({ ...TIMECARD_DEFAULTS, noon: false });
    expect(cleanTimecardOptions(null)).toEqual(TIMECARD_DEFAULTS);
  });
});
