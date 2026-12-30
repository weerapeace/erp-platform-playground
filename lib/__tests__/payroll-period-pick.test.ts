import { describe, expect, it } from "vitest";
import { bangkokToday, defaultPeriod, splitPeriods, type PayrollPeriod } from "@/lib/payroll-period-pick";

const P = (id: string, co: string, start: string, end: string, status = "draft"): PayrollPeriod => ({ id, period_name: id, status, start_date: start, end_date: end, company_id: co });
const list = [
  P("i6", "I", "2026-06-01", "2026-06-30", "locked"), P("i10", "I", "2026-10-01", "2026-10-31"),
  P("i11", "I", "2026-11-01", "2026-11-30", "review"), P("l11", "L", "2026-11-01", "2026-11-30"),
  P("l12", "L", "2026-12-01", "2026-12-31"), P("i12", "I", "2026-12-01", "2026-12-31", "review"),
];

describe("งวดเงินเดือน: เปิดมาเป็นงวดไหน", () => {
  it("เดือนปัจจุบัน ของบริษัทที่ใช้ล่าสุด", () => {
    expect(defaultPeriod(list, "2026-12-30", "I")?.id).toBe("i12");
    expect(defaultPeriod(list, "2026-12-30", "L")?.id).toBe("l12");
    expect(defaultPeriod(list, "2026-12-30")?.id).toBe("i12");
  });
  it("ยังไม่ได้สร้างงวดเดือนนี้ → งวดล่าสุดที่เริ่มแล้ว (ไม่กระโดดไปงวดเก่าสุด)", () => {
    expect(defaultPeriod(list, "2027-01-02", "L")?.id).toBe("l12");
  });
  it("งวดยกเลิกไม่ถูกเลือก · ไม่มีงวดเลย = null", () => {
    expect(defaultPeriod([P("x", "I", "2026-12-01", "2026-12-31", "cancelled"), list[4]], "2026-12-30", "I")?.id).toBe("l12");
    expect(defaultPeriod([], "2026-12-30")).toBeNull();
  });
  it("เวลาไทย: ตีหนึ่งวันที่ 1 = เดือนใหม่แล้ว", () => {
    expect(bangkokToday(new Date("2026-12-31T18:00:00Z"))).toBe("2027-01-01");
  });
});

describe("งวดเก่าพับไว้", () => {
  it("ล็อกแล้ว + เก่ากว่าเดือนก่อน อยู่ในงวดเก่า", () => {
    const r = splitPeriods(list, "2026-12-30");
    expect(r.active.map((p) => p.id).sort()).toEqual(["i11", "i12", "l11", "l12"]);
    expect(r.old.map((p) => p.id)).toEqual(["i10", "i6"]);
  });
  it("ข้ามปี: มกราคมยังเห็นธันวาคม", () => {
    expect(splitPeriods(list, "2027-01-05").active.map((p) => p.id).sort()).toEqual(["i12", "l12"]);
  });
});
