import { describe, expect, it } from "vitest";
import {
  applyDecision, blockingDefects, defectAgeDays, defectStats, isDefectOverdue, normDefectCode, thaiDay, validateDefectInput,
} from "@/lib/packing-defect";
import { parsePackCommand, defectCommandCode } from "@/lib/packing";

const H = 3_600_000;

describe("การ์ดยิงของเสีย", () => {
  it("อ่านการ์ด ของเสีย / รหัส D / บันทึก", () => {
    expect(parsePackCommand("*PK-DEFECT")).toEqual({ kind: "defect" });
    expect(parsePackCommand("*pk-save")).toEqual({ kind: "save" });
    expect(parsePackCommand("*PK-D05")).toEqual({ kind: "defect_code", code: "D05" });
    expect(parsePackCommand("*PK-d99")).toEqual({ kind: "defect_code", code: "D99" });
    expect(parsePackCommand("*PK-D5")).toBeNull();
    expect(parsePackCommand("*PK-D100")).toBeNull();
    expect(defectCommandCode("d01")).toBe("*PK-D01");
  });
  it("รหัสเดิมยังอ่านได้เหมือนเดิม", () => {
    expect(parsePackCommand("*PK-DONE")).toEqual({ kind: "done" });
    expect(parsePackCommand("*PK-BOX-A")).toEqual({ kind: "box", box: "A" });
  });
  it("normDefectCode", () => {
    expect(normDefectCode(" d03 ")).toBe("D03");
    expect(normDefectCode("X03")).toBeNull();
    expect(normDefectCode(null)).toBeNull();
  });
});

describe("ตรวจข้อมูลแจ้งของเสีย", () => {
  const ok = { sku: "BELT-01", qty: 1, defect_code: "D01", found_at: "packing" };
  it("ครบ = ผ่าน", () => expect(validateDefectInput(ok)).toBeNull());
  it("ขาดสินค้า/จำนวนผิด/ไม่มีรหัส/ไม่บอกที่เจอ", () => {
    expect(validateDefectInput({ ...ok, sku: " " })).toMatch(/สินค้า/);
    expect(validateDefectInput({ ...ok, qty: 0 })).toMatch(/จำนวน/);
    expect(validateDefectInput({ ...ok, qty: 1.5 })).toMatch(/จำนวน/);
    expect(validateDefectInput({ ...ok, defect_code: "" })).toMatch(/รหัส/);
    expect(validateDefectInput({ ...ok, found_at: "bin" })).toMatch(/ที่ไหน/);
    expect(validateDefectInput({ ...ok, sku: "" }, "en")).toMatch(/item/);
  });
});

describe("บล็อกการจบออเดอร์", () => {
  it("ค้าง = ยังไม่เลือกทางไปต่อ และเคสยังไม่ปิด", () => {
    const cases = [
      { status: "pending", order_action: null },
      { status: "pending", order_action: "replace" },
      { status: "closed", order_action: null },
      { status: "repairing", order_action: "junk" },
    ];
    expect(blockingDefects(cases)).toEqual([cases[0], cases[3]]);
  });
});

describe("ตัดสินใจ", () => {
  it("ไปสถานะที่ถูก · ทิ้ง = ปิดทันที", () => {
    expect(applyDecision("repair")).toEqual({ status: "repairing", closes: false });
    expect(applyDecision("return_factory")).toEqual({ status: "factory", closes: false });
    expect(applyDecision("discount")).toEqual({ status: "discount", closes: false });
    expect(applyDecision("scrap")).toEqual({ status: "closed", closes: true });
  });
});

describe("อายุ/สรุป", () => {
  const now = Date.UTC(2026, 11, 7, 5, 0); // 12:00 เวลาไทย 7 ธ.ค.
  it("อายุและค้างเกิน 3 วัน", () => {
    const old = new Date(now - 73 * H).toISOString();
    expect(defectAgeDays(old, now)).toBe(3);
    expect(isDefectOverdue({ status: "pending", created_at: old }, now)).toBe(true);
    expect(isDefectOverdue({ status: "closed", created_at: old }, now)).toBe(false);
  });
  it("วันไทย — 23:30 UTC = วันถัดไปในไทย", () => {
    expect(thaiDay(Date.UTC(2026, 11, 6, 23, 30))).toBe("2026-12-07");
  });
  it("การ์ดสรุป", () => {
    const fresh = new Date(now - H).toISOString();
    const old = new Date(now - 100 * H).toISOString();
    const s = defectStats([
      { status: "pending", created_at: fresh, closed_at: null },
      { status: "pending", created_at: old, closed_at: null },
      { status: "repairing", created_at: fresh, closed_at: null },
      { status: "factory", created_at: fresh, closed_at: null },
      { status: "closed", created_at: old, closed_at: new Date(now - 2 * H).toISOString() },
      { status: "closed", created_at: old, closed_at: new Date(now - 30 * H).toISOString() },
    ], now);
    expect(s).toEqual({ pending: 2, repairing: 1, factory: 1, discount: 0, closed_today: 1, overdue: 1, open: 4 });
  });
});
