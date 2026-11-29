import { describe, expect, it } from "vitest";
import {
  bumpLine, buildReturnReport, cancelledBeforeShip, cleanAlertDays, cleanReturnLines, daysSince, isOverdue, isRefundRef,
  linesUnchecked, needsPhysicalReturn, returnCause, returnSummary, setLineState, type ReturnLine,
} from "../order-returns";
import { canMoveCase, caseStatusInfo } from "../order-ops";

const L = (p: Partial<ReturnLine> = {}): ReturnLine => ({ key: "a", sku_id: "s1", sku_code: "BL-1", name: "เข็มขัด", image_key: null, qty: 2, ok: 0, missing: 0, damaged: 0, ...p });

describe("needsPhysicalReturn — ออเดอร์ไหนต้องรอของกลับ", () => {
  it("ยกเลิกก่อนส่ง (ไม่มีเลขพัสดุ) = ไม่ต้องรอ", () => {
    const o = { status: "cancelled", platform_status: "CANCELLED", tracking_no: null };
    expect(needsPhysicalReturn(o)).toBe(false);
    expect(cancelledBeforeShip(o)).toBe(true);
  });
  it("ยกเลิกหลังได้เลขพัสดุ / แพ็กแล้ว = รอของกลับ", () => {
    expect(needsPhysicalReturn({ status: "cancelled", platform_status: "CANCELLED", tracking_no: "SPXTH1" })).toBe(true);
    expect(needsPhysicalReturn({ status: "cancelled", platform_status: null, tracking_no: " ", packed_at: "2026-11-01" })).toBe(true);
  });
  it("สถานะบนร้านคืนสินค้า (Shopee TO_RETURN · Lazada returned) = รอของกลับ แม้ status = shipped", () => {
    expect(needsPhysicalReturn({ status: "shipped", platform_status: "TO_RETURN", tracking_no: "x" })).toBe(true);
    expect(needsPhysicalReturn({ status: "shipped", platform_status: "returned", tracking_no: null })).toBe(true);
    expect(needsPhysicalReturn({ status: "shipped", platform_status: "COMPLETED", tracking_no: "x" })).toBe(false);
  });
  it("เหตุภาษาคน", () => {
    expect(returnCause({ status: "shipped", platform_status: "TO_RETURN", tracking_no: "x" })).toContain("รอคืน");
    expect(returnCause({ status: "cancelled", platform_status: "CANCELLED", tracking_no: "x" }, "261127000000001")).toContain("คำขอคืนเงิน");
    expect(returnCause({ status: "cancelled", platform_status: "CANCELLED", tracking_no: "x" }, null, "Failed Delivery")).toBe("ส่งไม่สำเร็จ ตีกลับ");
    expect(returnCause({ status: "cancelled", platform_status: "CANCELLED", tracking_no: "x" }, null, "Parcel lost in transit.")).toContain("พัสดุหาย");
  });
});

describe("รายการรับคืน ครบ/ขาด/เสียหาย", () => {
  it("รวมเกินจำนวนสั่ง = ผิด", () => {
    const r = cleanReturnLines([{ key: "a", qty: 1, ok: 1, damaged: 1 }]);
    expect(r.ok).toBe(false);
  });
  it("ค่าติดลบ/ไม่ใช่ตัวเลข = 0 · ไม่มีรายการ = ผิด", () => {
    const r = cleanReturnLines([{ key: "a", qty: 2, ok: -3, missing: "x" }]);
    expect(r.ok && r.lines[0]).toMatchObject({ ok: 0, missing: 0, qty: 2 });
    expect(cleanReturnLines([]).ok).toBe(false);
  });
  it("ปุ่มทั้งรายการ + ปรับทีละชิ้นไม่เกินจำนวน", () => {
    let l = setLineState(L(), "ok");
    expect(l).toMatchObject({ ok: 2, missing: 0, damaged: 0 });
    l = bumpLine(l, "damaged", 1);            // เต็มแล้ว → ดึงจาก "ครบ" มา 1
    expect(l).toMatchObject({ ok: 1, damaged: 1 });
    l = bumpLine(l, "damaged", 1);
    expect(l).toMatchObject({ ok: 0, damaged: 2 });
    l = bumpLine(l, "damaged", 1);            // ไม่มีให้ดึงแล้ว = เท่าเดิม
    expect(l.damaged).toBe(2);
    l = bumpLine(l, "damaged", -1);
    expect(l).toMatchObject({ ok: 0, damaged: 1 });
    expect(linesUnchecked([l])).toBe(1);
  });
  it("สรุปผล", () => {
    expect(returnSummary([L({ ok: 2 })]).text).toBe("ครบ สภาพดี");
    const s = returnSummary([L({ ok: 1, damaged: 1 }), L({ key: "b", qty: 1, missing: 1 })]);
    expect(s).toMatchObject({ complete: false, damaged: 1, missing: 1, unchecked: 0 });
    expect(s.text).toBe("ดี 1/3 · เสียหาย 1 · ขาด 1");
    expect(returnSummary([L()]).text).toContain("ยังไม่ตรวจ 2");
  });
});

describe("เตือนของยังไม่กลับ + เลขคำขอคืนเงิน", () => {
  it("นับวันแบบเวลาไทย", () => {
    const now = Date.parse("2026-11-29T01:00:00Z");           // 08:00 ไทย
    expect(daysSince("2026-11-28T18:00:00Z", now)).toBe(0);  // 01:00 ไทยวันเดียวกัน
    expect(daysSince("2026-11-28T16:00:00Z", now)).toBe(1);  // 23:00 ไทยเมื่อวาน
    expect(daysSince(null, now)).toBeNull();
  });
  it("เกินกำหนดเฉพาะที่ยังรอของ", () => {
    expect(isOverdue("waiting", 10, 10)).toBe(true);
    expect(isOverdue("waiting", 9, 10)).toBe(false);
    expect(isOverdue("received", 30, 10)).toBe(false);
    expect(cleanAlertDays("abc")).toBe(10);
    expect(cleanAlertDays(500)).toBe(10);
    expect(cleanAlertDays("14")).toBe(14);
  });
  it("เลขคำขอ 15 หลัก ≠ เลขออเดอร์", () => {
    expect(isRefundRef("261127123456789")).toBe(true);
    expect(isRefundRef("2611280GSTQC3KM")).toBe(true);
    expect(isRefundRef("2611270KX4P9QD")).toBe(false);   // เลขออเดอร์ 14 ตัว
  });
});

describe("สถานะงานคืน (lib/order-ops)", () => {
  it("รอของกลับ → ได้รับ/ตรวจแล้ว/ยกเลิก · ย้อนได้", () => {
    expect(caseStatusInfo("return", "waiting").label).toBe("รอของกลับ");
    expect(canMoveCase("return", "waiting", "checked")).toBe(true);
    expect(canMoveCase("return", "received", "waiting")).toBe(true);
    expect(canMoveCase("return", "cancelled", "waiting")).toBe(true);
    expect(canMoveCase("return", "closed", "waiting")).toBe(false);
  });
});

describe("รายงานสินค้าถูกคืนบ่อย", () => {
  it("ไม่นับยกเลิก/ยังรอ · เรียงจำนวนออเดอร์", () => {
    const r = buildReturnReport([
      { platform: "Shopee", return_reason: "ส่งผิด", received_at: null, created_at: "", status: "checked", return_items: [L({ ok: 1, damaged: 1 })] },
      { platform: "Shopee", return_reason: null, received_at: null, created_at: "", status: "closed", return_items: [L({ qty: 1, ok: 1 }), L({ key: "b", sku_id: "s2", sku_code: "BL-2", qty: 1, missing: 1 })] },
      { platform: "Lazada", return_reason: "ส่งผิด", received_at: null, created_at: "", status: "waiting", return_items: [L({ ok: 2 })] },
      { platform: "TikTok", return_reason: "x", received_at: null, created_at: "", status: "cancelled", return_items: [L({ ok: 2 })] },
    ]);
    expect(r.cases).toBe(2);
    expect(r.bySku[0]).toMatchObject({ sku_code: "BL-1", orders: 2, pieces: 3, damaged: 1 });
    expect(r.bySku[1]).toMatchObject({ sku_code: "BL-2", pieces: 0, missing: 1 });
    expect(r.byReason).toEqual([{ reason: "ส่งผิด", count: 1 }, { reason: "ไม่ได้ระบุ", count: 1 }]);
    expect(r.byPlatform).toEqual([{ platform: "Shopee", count: 2 }]);
  });
});
