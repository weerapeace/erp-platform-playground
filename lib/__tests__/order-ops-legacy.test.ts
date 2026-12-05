import { describe, expect, it } from "vitest";
import { legacyOrderNo, mapLegacyInstructions, mapLegacyWaitlist, parseLegacyTime, stableHash, thMonth } from "../order-ops-legacy";

describe("order-ops-legacy (ย้ายจากแอปเก่า)", () => {
  it("เวลาแอปเก่า = UTC dd/mm/yyyy hh:mm", () => {
    expect(parseLegacyTime("05/12/2026 03:47")).toBe("2026-12-05T03:47:00.000Z");
    expect(parseLegacyTime("31/01/2026")).toBe("2026-01-31T00:00:00.000Z");
    expect(parseLegacyTime("bad")).toBeNull();
    expect(parseLegacyTime("32/01/2026 10:00")).toBeNull();
    // ปลายเดือน เวลาไทย = เดือนถัดไป
    expect(thMonth("2026-11-30T20:00:00.000Z")).toBe("2026-12");
  });

  it("เลขออเดอร์: คำแรก · ที่เหลือเป็นโน้ต · ไม่มีตัวเลข = ไม่ใช่เลขออเดอร์", () => {
    expect(legacyOrderNo("261012E4MRM7B5  พิมพ์ตรงกลางด้านใน")).toEqual({ order_no: "261012E4MRM7B5", ok: true, rest: "พิมพ์ตรงกลางด้านใน" });
    expect(legacyOrderNo("587575035778008090")).toEqual({ order_no: "587575035778008090", ok: true, rest: null });
    expect(legacyOrderNo("Louis Montini")).toEqual({ order_no: "Louis Montini", ok: false, rest: null });
  });

  it("แฮชคงที่", () => {
    expect(stableHash("abc")).toBe(stableHash("abc"));
    expect(stableHash("abc")).not.toBe(stableHash("abd"));
  });

  it("แปลงคำสั่ง: สลัก / การ์ด / ห่อ / สถานะ / แถวซ้ำทุกช่อง", () => {
    const rows = mapLegacyInstructions([
      { rowNumber: 3, timestamp: "05/12/2026 03:30", orderNo: "26120534GDJ1PV", command: "ห่อ + การ์ดธรรมดา", message: "HBD", note: "", status: "เสร็จ", engraveType: "", engravePosition: "มุมขวา", engraveCheck: false },
      { rowNumber: 2, timestamp: "05/12/2026 03:28", orderNo: "26120541EFYD7P", command: "-", message: "Art P.", note: "", status: "พิมพ์แล้ว", engraveType: "ฟอยเงิน", engravePosition: "มุมขวา", engraveCheck: true },
      { rowNumber: 4, timestamp: "05/12/2026 03:30", orderNo: "26120534GDJ1PV", command: "ห่อ + การ์ดธรรมดา", message: "HBD", note: "", status: "เสร็จ", engraveCheck: false },
      { rowNumber: 5, timestamp: "01/04/2026 02:00", orderNo: "X1234567", command: "อื่นๆ", message: "ขอห่วงสีดำ", note: "โทรแล้ว", status: "", engraveCheck: "false" },
      { rowNumber: 6, timestamp: "01/04/2026 02:00", orderNo: "Y1234567", command: "-", message: "ฝากบอก", note: "", status: "เสร็จ", engraveCheck: false },
    ]);
    expect(rows.map((r) => r.order_no)).toEqual(["26120541EFYD7P", "26120534GDJ1PV", "26120534GDJ1PV", "X1234567", "Y1234567"]);
    const [eng, card, cardDup, other, plain] = rows;
    expect(eng).toMatchObject({ engrave: true, engrave_text: "Art P.", engrave_type: "ฟอยเงิน", commands: [], status: "done", print_count: 1, created_at: "2026-12-05T03:28:00.000Z" });
    expect(card).toMatchObject({ engrave: false, engrave_text: null, commands: ["ห่อ", "การ์ดธรรมดา"], command_details: { "การ์ดธรรมดา": { message: "HBD" } }, status: "done", print_count: 0 });
    expect(cardDup.legacy_ref).toBe(`${card.legacy_ref}#2`);
    expect(other).toMatchObject({ commands: ["อื่นๆ"], command_details: { "อื่นๆ": { text: "ขอห่วงสีดำ" } }, note: "โทรแล้ว", status: "todo", done_at: null });
    expect(plain.note).toBe("ข้อความ: ฝากบอก");
    // รันซ้ำ = รหัสเดิม (กันซ้ำ)
    expect(mapLegacyInstructions([{ rowNumber: 2, timestamp: "05/12/2026 03:28", orderNo: "26120541EFYD7P", command: "-", message: "Art P.", note: "", status: "พิมพ์แล้ว", engraveCheck: true }])[0].legacy_ref).toBe(eng.legacy_ref);
  });

  it("คำสั่ง สลักชื่อ ในช่องคำสั่ง = ติ๊กสลัก ไม่ซ้ำเป็นคำสั่ง", () => {
    const [r] = mapLegacyInstructions([{ rowNumber: 1, timestamp: "01/10/2026 01:00", orderNo: "2610011ABCDE", command: "สลักชื่อ + ห่อ", message: "", status: "เสร็จ", engraveCheck: false }]);
    expect(r).toMatchObject({ engrave: true, engrave_text: null, commands: ["ห่อ"] });
  });

  it("แปลงรอสินค้า", () => {
    const [w] = mapLegacyWaitlist([{ rowNumber: 37, timestamp: "10/09/2026 03:50", platform: "Shopee", customerName: "fernsadanan", sku: "WL56-08", informStatus: false, note: "สีน้ำตาล" }]);
    expect(w).toMatchObject({ platform: "Shopee", customer_name: "fernsadanan", sku: "WL56-08", note: "สีน้ำตาล", informed: false, informed_at: null, created_at: "2026-09-10T03:50:00.000Z" });
    expect(w.legacy_ref.startsWith("oimw:")).toBe(true);
  });
});
