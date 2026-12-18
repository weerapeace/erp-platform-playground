import { describe, expect, it } from "vitest";
import { countNoteRowsLocal, filterNoteRowsByDate, noteDaysForRange, ymdTH } from "../order-ops-stage";

const row = (o: Partial<Record<string, unknown>>) => ({
  work: "todo", kind: { card: false, engrave: false, chat: false }, print: { state: "none" }, engrave: { needs_name: false }, instructions: [],
  stage: "waiting", ordered_at: "2026-12-10T03:00:00Z", ship_by_at: null, ...o,
}) as Parameters<typeof countNoteRowsLocal>[0][number] & { ordered_at: string | null; ship_by_at: string | null };

describe("คำสั่งพิเศษ: ช่วงวันที่ + ตัวเลขในเครื่อง", () => {
  it("วันไทย: 17:30 UTC = วันถัดไป", () => {
    expect(ymdTH("2026-12-09T17:30:00Z")).toBe("2026-12-10");
    expect(ymdTH(null)).toBeNull();
  });
  it("กรองวันสั่ง / กำหนดส่ง (ไม่มีกำหนดส่ง = ไม่ผ่าน) · ไม่มีช่วง = ทุกแถว", () => {
    const rows = [row({ ordered_at: "2026-12-01T03:00:00Z" }), row({ ordered_at: "2026-12-10T03:00:00Z", ship_by_at: "2026-12-12T03:00:00Z" })];
    expect(filterNoteRowsByDate(rows, { from: "2026-12-05", to: "2026-12-31" }, "ordered")).toHaveLength(1);
    expect(filterNoteRowsByDate(rows, { from: "2026-12-12", to: "2026-12-12" }, "ship")).toHaveLength(1);
    expect(filterNoteRowsByDate(rows, null, "ordered")).toHaveLength(2);
  });
  it("วันโหลดย้อน: ไม่มีช่วง 90 · กำหนดส่งเผื่อ 45 · ไม่เกิน 365", () => {
    const now = new Date("2026-12-17T05:00:00+07:00").getTime();
    expect(noteDaysForRange(null, "ordered", now)).toBe(90);
    expect(noteDaysForRange({ from: "2026-12-10" }, "ordered", now)).toBe(8);
    expect(noteDaysForRange({ from: "2026-12-10" }, "ship", now)).toBe(53);
    expect(noteDaysForRange({ from: "2024-01-01" }, "ordered", now)).toBe(365);
  });
  it("การ์ดชนิดงานนับงานค้างทั้งหมด ไม่ขึ้นกับขั้นที่เลือก", () => {
    const rows = [row({ kind: { card: true, engrave: false }, stage: "waiting" }), row({ kind: { card: false, engrave: true }, stage: "done", work: "done" }), row({ kind: { card: false, engrave: true }, stage: "waiting" })];
    const open = countNoteRowsLocal(rows, "open");
    expect([open.kind_all, open.kind_card, open.kind_engrave]).toEqual([2, 1, 1]);
    const done = countNoteRowsLocal(rows, "done");
    expect([done.kind_all, done.kind_engrave, done.open, done.stage_done]).toEqual([2, 1, 2, 1]);
  });
});
