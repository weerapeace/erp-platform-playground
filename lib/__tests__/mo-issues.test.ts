import { describe, expect, it } from "vitest";
import { classifyMoIssues, monthsAgoYmd, parseIssueSettings, type IssueMoIn } from "@/lib/mo-issues";

const mo = (id: string, o: Partial<IssueMoIn> = {}): IssueMoIn => ({
  id, mo_no: `MO-${id}`, product_sku: `SKU-${id}`, product_name: "x", qty: 10, status: "draft", is_active: true,
  bom_code: "B1", due_date: null, order_date: null, created_at: "2026-12-01T00:00:00Z", ...o,
});
const base = { soldByMo: new Map<string, number>(), woByMoNo: new Map(), ignores: new Map(), settings: parseIssueSettings(null), today: "2026-12-10" };

describe("mo-issues", () => {
  it("เดือนย้อนหลัง ปัดสิ้นเดือน", () => {
    expect(monthsAgoYmd("2026-12-10", 4)).toBe("2026-08-10");
    expect(monthsAgoYmd("2026-03-31", 1)).toBe("2026-02-28");
    expect(monthsAgoYmd("2026-02-15", 4)).toBe("2025-10-15");
  });

  it("ไม่มีสูตร · เลยกำหนด · ใบปิด/ยกเลิก/ลบไม่นับ", () => {
    const r = classifyMoIssues({ ...base, mos: [
      mo("1", { bom_code: "" }), mo("2", { due_date: "2026-12-09" }), mo("3", { due_date: "2026-12-10" }),
      mo("4", { bom_code: null, status: "done" }), mo("5", { bom_code: null, is_active: false }), mo("6", { bom_code: null, status: "cancelled" }),
    ] });
    expect(r.counts.nobom).toBe(1);
    expect(r.counts.overdue).toBe(1);
  });

  it("เปิดซ้ำ SKU เดียวกัน (ไม่สนตัวพิมพ์)", () => {
    const r = classifyMoIssues({ ...base, mos: [mo("1", { product_sku: "ab-1" }), mo("2", { product_sku: "AB-1 " }), mo("3", { product_sku: "AB-1", status: "done" })] });
    expect(r.counts.dup).toBe(2);
    expect(r.items.find((i) => i.mo_id === "1")?.dup_with).toEqual(["MO-2"]);
  });

  it("ค้างนาน แยกตามยอดขาย · order_date ก่อน created_at", () => {
    const old = "2026-07-01";
    const r = classifyMoIssues({ ...base, soldByMo: new Map([["1", 10], ["2", 3]]), mos: [
      mo("1", { order_date: old }), mo("2", { order_date: old }), mo("3", { order_date: old }),
      mo("4", { order_date: "2026-11-01", created_at: "2026-01-01T00:00:00Z" }),
    ] });
    expect([r.counts.stale_full, r.counts.stale_part, r.counts.stale_none]).toEqual([1, 1, 1]);
  });

  it("ไม่ต้องเตือน = ไม่นับ แต่ยังอยู่ในรายการ · ปิดกอง = ไม่คิด", () => {
    const r = classifyMoIssues({ ...base, ignores: new Map([["iss:nobom:mo:1", { reason: "ok", by: null, at: null }]]), mos: [mo("1", { bom_code: null })] });
    expect(r.counts.nobom).toBe(0);
    expect(r.ignoredCounts.nobom).toBe(1);
    const off = classifyMoIssues({ ...base, settings: { months: 4, off: ["nobom"] }, mos: [mo("1", { bom_code: null })] });
    expect(off.items.length).toBe(0);
  });

  it("ตั้งค่าผิดรูป = ค่าเริ่มต้น", () => {
    expect(parseIssueSettings({ months: 0 }).months).toBe(4);
    expect(parseIssueSettings({ months: 6, off: ["dup", 3] })).toEqual({ months: 6, off: ["dup"] });
  });
});
