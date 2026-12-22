import { describe, expect, it } from "vitest";
import { buildCalendarDayPrint, cdPrintDefaults, type CalendarDayPrint } from "@/lib/calendar-day-print";

const data: CalendarDayPrint = { title: "ต้องส่งวันที่ 24", subtitle: "ยังไม่ถึง", rows: [
  { sku: "CTL-2", name: "กระเป๋า <ใหญ่>", mo: "MO-2", lot: "งวด 1/2", desk: "โต๊ะ A", status: "ยังไม่ถึง", qty: 645, img: "/api/r2-image?key=a.jpg&w=200" },
  { sku: "CTL-1", name: "", mo: "MO-1", lot: "", desk: "", status: "อยู่ QC", qty: 344, img: null },
] };
const run = (sortBy = "") => buildCalendarDayPrint({ data, settings: { ...cdPrintDefaults(), sortBy }, printedAt: "22/12/2569", origin: "https://erp.test" }).html;

describe("calendar day print", () => {
  it("prints every row with total, escaped text and absolute image", () => {
    const html = run();
    expect(html).toContain("CTL-1"); expect(html).toContain("CTL-2"); expect(html).toContain("989");
    expect(html).toContain("&lt;ใหญ่&gt;"); expect(html).not.toContain("<ใหญ่>");
    expect(html).toContain("https://erp.test/api/r2-image?key=a.jpg&amp;w=200");
  });
  it("sorts by code only when asked", () => {
    expect(run().indexOf("CTL-2")).toBeLessThan(run().indexOf("CTL-1"));
    expect(run("code").indexOf("CTL-1")).toBeLessThan(run("code").indexOf("CTL-2"));
  });
});

describe("calendar day print columns", () => {
  it("drops desk and status columns when every row is blank", () => {
    const blank = { ...data, rows: data.rows.map((r) => ({ ...r, desk: "", status: "" })) };
    const html = buildCalendarDayPrint({ data: blank, settings: cdPrintDefaults(), printedAt: "", origin: "https://erp.test" }).html;
    expect(run()).toContain('data-col="status"');
    expect(html).not.toContain('data-col="status"'); expect(html).not.toContain('data-col="desk"');
  });
});
