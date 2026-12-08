import { describe, expect, it } from "vitest";
import { DEFAULT_DEBT_REMINDER_SETTINGS, cleanDebtReminderSettings, daysBetween, pickReminders, shouldRemind, todayBangkok, whenLabel } from "@/lib/debt-reminders";

describe("debt-reminders", () => {
  it("นับวันข้ามเดือน/ปีถูก", () => {
    expect(daysBetween("2026-12-31", "2027-01-07")).toBe(7);
    expect(daysBetween("2026-03-01", "2026-02-28")).toBe(-1);
  });
  it("เตือน 7 / 1 / 0 วัน และเลยแล้วทุก 7 วัน", () => {
    expect([7, 1, 0].every(shouldRemind)).toBe(true);
    expect([6, 5, 2, 3].some(shouldRemind)).toBe(false);
    expect(shouldRemind(-7)).toBe(true);
    expect(shouldRemind(-14)).toBe(true);
    expect(shouldRemind(-1)).toBe(false);
    expect(shouldRemind(-8)).toBe(false);
  });
  it("คัดและเรียงรายการ", () => {
    const r = pickReminders([
      { id: "a", kind: "loan", name: "A", due_date: "2026-12-15", amount: 1, what: "งวด" },
      { id: "b", kind: "card", name: "B", due_date: "2026-12-01", amount: 1, what: "ใบแจ้งยอด" },
      { id: "c", kind: "od", name: "C", due_date: "2026-12-10", amount: 0, what: "ต่ออายุ" },
      { id: "d", kind: "loan", name: "D", due_date: "", amount: 1, what: "งวด" },
    ], "2026-12-08");
    expect(r.map((x) => x.id)).toEqual(["b", "a"]);
    expect(whenLabel(r[0].days)).toBe("เลยกำหนด 7 วัน");
  });
  it("วันไทยตอนเช้ามืด UTC = วันถัดไป", () => {
    expect(todayBangkok(new Date("2026-12-07T18:30:00Z"))).toBe("2026-12-08");
  });
});

describe("debt-reminders · ค่าตั้งจากการ์ดตั้งค่าการเตือน", () => {
  it("ปิดบางเกณฑ์แล้วไม่เตือน", () => {
    const s = cleanDebtReminderSettings({ before7: false, repeatOverdue: false });
    expect(shouldRemind(7, s)).toBe(false);
    expect(shouldRemind(1, s)).toBe(true);
    expect(shouldRemind(0, s)).toBe(true);
    expect(shouldRemind(-7, s)).toBe(false);
  });
  it("ค่าแปลก ๆ ใช้ค่าเริ่ม", () => {
    expect(cleanDebtReminderSettings({ before1: "no", line: false })).toEqual({ ...DEFAULT_DEBT_REMINDER_SETTINGS, line: false });
    expect(cleanDebtReminderSettings(null)).toEqual(DEFAULT_DEBT_REMINDER_SETTINGS);
  });
});
