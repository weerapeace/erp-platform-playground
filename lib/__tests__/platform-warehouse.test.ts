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

import { reconcileRows, mismatchCount, refillSuggest, guessFileColumns, fileStockRows } from "@/lib/platform-warehouse";
describe("รอบ 3: เทียบยอด + แนะนำเติม + ไฟล์", () => {
  it("เทียบยอด: ต่าง / ตรง / ไม่รู้ / มีแต่ที่แพลตฟอร์ม", () => {
    const rows = reconcileRows([{ sku_id: "a", code: "A", stock: 40 }, { sku_id: "b", code: "B", stock: 12 }, { sku_id: "c", code: "C", stock: 3 }],
      { at: "", source: "api", rows: [{ sku_id: "a", code: "A", qty: 38 }, { sku_id: "b", code: "B", qty: 12 }, { sku_id: "d", code: "D", qty: 5 }], missing: [], errors: [] });
    expect(rows.find((r) => r.sku_id === "a")?.diff).toBe(-2);
    expect(rows.find((r) => r.sku_id === "b")?.diff).toBe(0);
    expect(rows.find((r) => r.sku_id === "c")).toMatchObject({ platform: null, diff: null });
    expect(rows.find((r) => r.sku_id === "d")).toMatchObject({ ours: 0, diff: 5 });
    expect(mismatchCount(rows)).toBe(2);
    expect(reconcileRows([{ sku_id: "a", code: "A", stock: 1 }], null)[0].diff).toBeNull();
  });
  it("แนะนำเติม: ปัดขึ้น · ไม่ติดลบ · ไม่เกินคลังเรา", () => {
    expect(refillSuggest({ sold: 60, stock: 38, transit: 0, online: 60 }, 30, 30)).toEqual({ rate: 2, need: 22, can: 22, short: 0 });
    expect(refillSuggest({ sold: 21, stock: 12, transit: 0, online: 4 }, 30, 30)).toMatchObject({ need: 9, can: 4, short: 5 });
    expect(refillSuggest({ sold: 10, stock: 50, transit: 5, online: 9 }, 30, 30).need).toBe(0);
    expect(refillSuggest({ sold: 0, stock: 0, transit: 0, online: 9 }, 30, 30).need).toBe(0);
    expect(refillSuggest({ sold: 30, stock: -3, transit: 0, online: 99 }, 10, 30).need).toBe(10);
  });
  it("เดาคอลัมน์ไฟล์ + อ่านแถว", () => {
    expect(guessFileColumns(["ชื่อสินค้า", "Parent SKU", "SKU ตัวเลือก", "จำนวนพร้อมขาย", "จำนวนจอง"])).toEqual({ sku: "SKU ตัวเลือก", qty: "จำนวนพร้อมขาย" });
    expect(guessFileColumns(["Product", "Seller SKU", "Sellable Stock"])).toEqual({ sku: "Seller SKU", qty: "Sellable Stock" });
    expect(guessFileColumns(["a", "b"])).toEqual({ sku: null, qty: null });
    expect(fileStockRows([{ s: "A", q: "1,200" }, { s: "A", q: "3" }, { s: "", q: "1" }, { s: "B", q: "x" }], "s", "q")).toEqual([{ code: "A", qty: 1203 }]);
  });
});

// ออร์เดอร์ "ส่งจากคลัง" — ซ่อนจากคิวแพ็ค / ไม่นับเลยกำหนด / ไม่นับรอส่ง (เจ้าของเลือก 2026-12-17)
import { shipsFromPlatformWh, platformWhShipLabel, NOT_PLATFORM_WH_OR, WH_FLAG_SELECT } from "@/lib/platform-warehouse";
import { shipDue } from "@/lib/platform-order-status";
import { packGate } from "@/lib/packing";
import { orderClosedForOps } from "@/lib/order-ops-stage";
describe("ส่งจากคลังแพลตฟอร์ม", () => {
  it("รู้ว่าใบไหนส่งจากคลัง Shopee · ร้านส่งเอง/ไม่รู้ = ไม่ใช่", () => {
    expect(shipsFromPlatformWh("fulfilled_by_shopee")).toBe(true);
    expect(shipsFromPlatformWh(" Fulfilled_By_Shopee ")).toBe(true);
    expect(shipsFromPlatformWh("fulfilled_by_local_seller")).toBe(false);
    expect(shipsFromPlatformWh(null)).toBe(false);
    expect(shipsFromPlatformWh("")).toBe(false);
  });
  it("ป้ายบนการ์ด 2 ภาษา", () => {
    expect(platformWhShipLabel("fulfilled_by_shopee")).toEqual({ th: "ส่งจากคลัง Shopee", en: "Ships from Shopee warehouse" });
    expect(platformWhShipLabel("fulfilled_by_local_seller")).toBeNull();
  });
  it("ตัวกรองฐานข้อมูลเก็บใบที่ไม่รู้ค่า (null) ไว้", () => {
    expect(NOT_PLATFORM_WH_OR).toBe("raw->shopee->>fulfillment_flag.is.null,raw->shopee->>fulfillment_flag.not.in.(fulfilled_by_shopee)");
    expect(WH_FLAG_SELECT).toBe("wh_flag:raw->shopee->>fulfillment_flag");
  });
  it("ไม่นับเลยกำหนดส่ง", () => {
    const past = new Date(Date.now() - 86_400_000).toISOString();
    expect(shipDue({ ship_by_at: past, status: "packed" })).toBe("late");
    expect(shipDue({ ship_by_at: past, status: "packed", wh_flag: "fulfilled_by_shopee" })).toBe("none");
    expect(shipDue({ ship_by_at: past, status: "packed", wh_flag: "fulfilled_by_local_seller" })).toBe("late");
  });
  it("ยิงที่สถานีแพ็ค = เตือน (ไม่ห้าม)", () => {
    const g = packGate({ status: "packed", wh_label: platformWhShipLabel("fulfilled_by_shopee") });
    expect(g.level).toBe("warn");
    expect(g.reasons[0]).toContain("ไม่ต้องแพ็ค");
    expect(packGate({ status: "packed", wh_label: platformWhShipLabel("fulfilled_by_shopee") }, "en").reasons[0]).toContain("no need to pack");
    expect(packGate({ status: "new" }).level).toBe("ok");
  });
  it("งานพิเศษ: ปิดงานเสมอ", () => {
    expect(orderClosedForOps("packed", null, true, "fulfilled_by_shopee")).toBe(true);
    expect(orderClosedForOps("packed", null, true, "fulfilled_by_local_seller")).toBe(false);
    expect(orderClosedForOps("new", null, false)).toBe(false);
  });
});
