import { describe, expect, it } from "vitest";
import { mapLegacyRepairs, mapLegacyReturns, parseRrTime } from "../order-ops-legacy";

describe("order-ops-legacy — แอปซ่อม/คืนเก่า (สเปก 6 ธ.ค. 2.1)", () => {
  it("เวลา 2 รูปแบบ + ปี พ.ศ.", () => {
    expect(parseRrTime("2026-12-01 07:21")).toBe("2026-12-01T07:21:00.000Z");
    expect(parseRrTime("4/28/2026 13:16:44")).toBe("2026-04-28T13:16:00.000Z");   // เดือน/วัน
    expect(parseRrTime("2569-05-07")).toBe("2026-05-07T00:00:00.000Z");
    expect(parseRrTime("")).toBeNull();
    expect(parseRrTime("13/45/2026")).toBeNull();
  });

  it("งานซ่อม: สถานะ วิธีแก้ ค่าส่ง สลิป", () => {
    const [r] = mapLegacyRepairs([{ ID: "abc", CreatedAt: "4/28/2026 13:16:44", OrderNo: "1087633609832546", SKU: "SUM12-05", Qty: 1, RepairTopic: "ขาด/ชำรุด", RepairDetail: "ซ่อมหูกระเป๋า", RepairStatus: "ส่งคืนแล้ว", PackConfirmed: true, ReturnConfirmed: true, ReturnDate: "2569-05-07", ShippingCharge: "50", ShippingRefund: "", Note: "เงินสด", SlipUrl: "data:image/png;base64,xx" }]);
    expect(r).toMatchObject({ legacy_ref: "rrm:abc", kind: "repair", order_no: "1087633609832546", order_ok: true, status: "shipped_back", shipping_charge: 50, shipping_refund: null, return_date: "2026-05-07", topic: "ขาด/ชำรุด" });
    expect(r.note).toBe("เงินสด · มีรูปสลิปในแอปเก่า");
    expect(r.shipped_back_at).toBe("2026-05-07T00:00:00.000Z");
    const [w] = mapLegacyRepairs([{ ID: "x", OrderNo: "2611221GCN09VE", RepairStatus: "" }]);
    expect(w.status).toBe("waiting_customer");
  });

  it("ของคืน: เลขออเดอร์ซ้ำ = รวมใบเดียว · สถานะว่าง + ตรวจแล้ว = checked", () => {
    const rows = mapLegacyReturns([
      { ID: "b", CreatedAt: "2026-12-01 07:22", OrderNo: "261126A8YTDPCW", SKU: "BSD11-01", Qty: 1, CheckedPacking: true, CancelledZORT: true, Status: "" },
      { ID: "a", CreatedAt: "2026-12-01 07:21", OrderNo: "261126A8YTDPCW", SKU: "BELTA001-01", Qty: 2, CheckedPacking: true, CancelledZORT: true, CancelledZORTAt: "2026-12-02 06:16", Status: "" },
      { ID: "c", CreatedAt: "2026-11-01 07:21", OrderNo: "261101703JH9W7", SKU: "X", Qty: 1, CheckedPacking: false, Status: "ส่งคืนแล้ว" },
    ]);
    expect(rows).toHaveLength(2);
    const g = rows.find((r) => r.order_no === "261126A8YTDPCW")!;
    expect(g).toMatchObject({ legacy_ref: "rrr:a", sku: "BELTA001-01", qty: 3, status: "checked", zort_cancelled_at: "2026-12-02T06:16:00.000Z" });
    expect(g.note).toContain("+ BSD11-01 ×1");
    expect(rows.find((r) => r.order_no === "261101703JH9W7")!.status).toBe("closed");
  });
});
