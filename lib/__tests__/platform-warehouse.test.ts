import { describe, it, expect } from "vitest";
import {
  allowedActions, canDo, cleanShipLines, resolveReceive, receiveSummary, coverDays, inPlatformWhView, isPlatformFulfilled, platformWhOf, linesEditable,
  type PlatformWhRow,
} from "@/lib/platform-warehouse";

const row = (p: Partial<PlatformWhRow>): PlatformWhRow => ({ sku_id: "a", code: "A", name: null, color: null, image_key: null, brand_id: null, online: 0, stock: 0, transit: 0, sold: 0, ...p });

describe("สถานะใบส่งของ", () => {
  it("ทำอะไรได้ในแต่ละสถานะ", () => {
    expect(allowedActions("draft", false)).toEqual(["edit", "ship", "cancel", "delete"]);
    expect(allowedActions("shipped", false)).toEqual(["edit", "receive", "cancel"]);
    expect(allowedActions("received", false)).toEqual(["edit", "unreceive"]);
    expect(allowedActions("cancelled", false)).toEqual(["delete"]);
    expect(allowedActions("draft", true)).toEqual(["restore"]);
  });
  it("ลบได้เฉพาะใบที่ไม่มียอดค้าง · แก้รายการได้เฉพาะร่าง", () => {
    expect(canDo("shipped", false, "delete")).toBe(false);
    expect(canDo("received", false, "cancel")).toBe(false);
    expect(linesEditable("draft")).toBe(true);
    expect(linesEditable("shipped")).toBe(false);
  });
});

describe("cleanShipLines", () => {
  it("รวม SKU ซ้ำ · ข้ามแถวไม่มี SKU", () => {
    const r = cleanShipLines([{ sku_id: "x", qty: 2 }, { sku_id: "x", qty: 3 }, { sku_id: "", qty: 1 }, { sku_id: "y", qty: 1, note: " ด่วน " }]);
    expect(r.error).toBeNull();
    expect(r.lines).toEqual([{ sku_id: "x", qty: 5, note: null }, { sku_id: "y", qty: 1, note: "ด่วน" }]);
  });
  it("จำนวนต้องเป็นเลขเต็ม > 0 · ว่าง = ผิด", () => {
    expect(cleanShipLines([{ sku_id: "x", qty: 0 }]).error).not.toBeNull();
    expect(cleanShipLines([{ sku_id: "x", qty: 1.5 }]).error).not.toBeNull();
    expect(cleanShipLines([]).error).not.toBeNull();
    expect(cleanShipLines("x").error).not.toBeNull();
  });
});

describe("resolveReceive", () => {
  const lines = [{ id: "l1", qty: 50 }, { id: "l2", qty: 10 }];
  it("ไม่กรอก = รับครบ · กรอกน้อยกว่า = ขาด", () => {
    const r = resolveReceive(lines, { l1: "48" });
    expect(r.error).toBeNull();
    expect(r.lines).toEqual([{ id: "l1", qty: 50, received: 48 }, { id: "l2", qty: 10, received: 10 }]);
  });
  it("รับเกิน / ติดลบ / ทศนิยม = ผิด", () => {
    expect(resolveReceive(lines, { l1: 51 }).error).not.toBeNull();
    expect(resolveReceive(lines, { l1: -1 }).error).not.toBeNull();
    expect(resolveReceive(lines, { l1: 1.2 }).error).not.toBeNull();
  });
  it("สรุปรับ X จาก Y ขาด Z", () => {
    expect(receiveSummary([{ qty: 50, received_qty: 48 }, { qty: 10, received_qty: 10 }])).toEqual({ sent: 60, got: 58, short: 2 });
  });
});

describe("ภาพรวมคลังแพลตฟอร์ม", () => {
  it("พอขายกี่วัน · ไม่มียอดขาย = null", () => {
    expect(coverDays({ stock: 30, sold: 60 }, 30)).toBe(15);
    expect(coverDays({ stock: 30, sold: 0 }, 30)).toBeNull();
  });
  it("กลุ่มกรอง", () => {
    expect(inPlatformWhView("low", row({ stock: 10, sold: 60 }), 30)).toBe(true);    // พอ 5 วัน
    expect(inPlatformWhView("low", row({ stock: 100, sold: 60 }), 30)).toBe(false);  // พอ 50 วัน
    expect(inPlatformWhView("low", row({ stock: 0, sold: 60 }), 30)).toBe(false);    // หมดแล้ว = อยู่กลุ่มหมด
    expect(inPlatformWhView("empty", row({ stock: 0 }), 30)).toBe(true);
    expect(inPlatformWhView("transit", row({ transit: 5 }), 30)).toBe(true);
  });
});

describe("ป้ายผู้ส่งในออเดอร์", () => {
  it("Shopee ส่งเอง = fulfilled_by_shopee เท่านั้น", () => {
    expect(isPlatformFulfilled("shopee", "fulfilled_by_shopee")).toBe(true);
    expect(isPlatformFulfilled("shopee", "FULFILLED_BY_SHOPEE")).toBe(true);
    expect(isPlatformFulfilled("shopee", "fulfilled_by_local_seller")).toBe(false);
    expect(isPlatformFulfilled("shopee", null)).toBe(false);
  });
  it("ร้านที่ยังไม่เปิด = ไม่มีคลัง", () => {
    expect(platformWhOf("shopee")?.stock).toBe("WH-SHOPEE");
    expect(platformWhOf("lazada")).toBeNull();
  });
});

import { saleIntent, saleMoves, PLATFORM_WAREHOUSES as PW } from "@/lib/platform-warehouse";
describe("รอบ 2: ตัดคลังตามออเดอร์ที่แพลตฟอร์มส่งเอง", () => {
  const sp = PW[0];
  const from = "2026-12-17T08:00:00Z";
  const o = (st: string, flag = "fulfilled_by_shopee", at = "2026-12-17T09:00:00Z") => ({ platform_status: st, flag, ordered_at: at });
  it("ปิดอยู่ = ไม่แตะเลย แม้ยกเลิก", () => { expect(saleIntent(sp, o("READY_TO_SHIP"), null)).toBe("keep"); expect(saleIntent(sp, o("CANCELLED"), null)).toBe("keep"); });
  it("ตัดเมื่อ Shopee ส่งเอง + หลังวันเริ่ม + จ่ายแล้ว", () => {
    expect(saleIntent(sp, o("READY_TO_SHIP"), from)).toBe("deduct");
    expect(saleIntent(sp, o("COMPLETED"), from)).toBe("deduct");
    expect(saleIntent(sp, o("UNPAID"), from)).toBe("keep");
    expect(saleIntent(sp, o("READY_TO_SHIP", "fulfilled_by_local_seller"), from)).toBe("keep");
    expect(saleIntent(sp, o("READY_TO_SHIP", "fulfilled_by_shopee", "2026-12-17T07:59:00Z"), from)).toBe("keep");
    expect(saleIntent(sp, o("CANCELLED"), from)).toBe("zero");
  });
  it("ยอดต่าง: ตัดเพิ่ม / คืน / ไม่ซ้ำ", () => {
    const want = new Map([["a", 2], ["b", 1]]);
    expect(saleMoves("deduct", want, new Map())).toEqual([{ sku_id: "a", delta: 2 }, { sku_id: "b", delta: 1 }]);
    expect(saleMoves("deduct", want, new Map([["a", 2], ["b", 1]]))).toEqual([]);
    expect(saleMoves("deduct", want, new Map([["a", 4]]))).toEqual([{ sku_id: "a", delta: -2 }, { sku_id: "b", delta: 1 }]);
    expect(saleMoves("zero", want, new Map([["a", 2]]))).toEqual([{ sku_id: "a", delta: -2 }]);
    expect(saleMoves("keep", want, new Map())).toEqual([]);
  });
});
