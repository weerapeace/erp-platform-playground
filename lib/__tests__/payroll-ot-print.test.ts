import { describe, expect, it } from "vitest";
import { buildOtPrint, otDays, otHours, otPrintDefaults, type OtDailyData } from "@/lib/payroll-ot-print";

const data: OtDailyData = {
  period: { id: "p", period_name: "ทดสอบ - ธันวาคม", start_date: "2026-12-01", end_date: "2026-12-31" }, holidays: ["2026-12-10"],
  people: [
    { id: "2", code: "T-2", name: "<b>ข</b>", nickname: "", hours: { "2026-12-01": 3, "2026-12-31": 2.25 } },
    { id: "1", code: "T-1", name: "ก", nickname: "กอ", hours: {} },
  ],
};
const build = (over = {}) => buildOtPrint({ data, settings: { ...otPrintDefaults(), ...over }, printedAt: "30/12/2569" });

describe("ใบพิมพ์ OT รายวัน", () => {
  it("ครบทุกวัน ไม่เลื่อนวัน", () => {
    const d = otDays("2026-12-01", "2026-12-31");
    expect(d.length).toBe(31);
    expect(d[0]).toEqual({ iso: "2026-12-01", day: 1, dow: 2 });
    expect(d[30].iso).toBe("2026-12-31");
  });
  it("ชั่วโมงตัดศูนย์ท้าย", () => { expect([otHours(3), otHours(2.5), otHours(0)]).toEqual(["3", "2.5", ""]); });
  it("คนไม่มี OT ไม่พิมพ์ เว้นแต่เปิดเอง", () => {
    expect(build().lines).toBe(1);
    expect(build({ opts: { showAll: true } }).lines).toBe(2);
  });
  it("31 ช่องวัน + ชื่อ + รวม + ลายเซ็น · กว้างไม่เกินกระดาษ · กันโค้ดแฝงในชื่อ", () => {
    const { html } = build();
    const cols = [...html.matchAll(/<col data-col="[^"]+" style="width:([\d.]+)mm"/g)].map((m) => Number(m[1]));
    expect(cols.length).toBe(34);
    expect(cols.reduce((a, w) => a + w, 0)).toBeLessThanOrEqual(265.5);
    expect(html).toContain("&lt;b&gt;ข&lt;/b&gt;");
    expect(html).toContain("<b>5.25</b>");
  });
});
