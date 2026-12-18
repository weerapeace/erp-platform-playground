import { describe, it, expect } from "vitest";
import { readEntryState, entryQuery, defaultBrandId, buildListRows, inListTab, listTotals, ENTRY_STORAGE_KEY } from "@/lib/online-stock-entry";
import { DEFAULT_LOW_AT, type OnlineStockRow } from "@/lib/online-stock";
import type { PlatformWhRow } from "@/lib/platform-warehouse";

const row = (over: Partial<OnlineStockRow> = {}): OnlineStockRow => ({
  sku_id: "s1", code: "BELTA001-01", name: "เข็มขัด", color: "ดำ", parent_id: "p1", parent_code: "BELTA001", brand_id: "lm", image_key: null,
  shops: {}, sold: 0, pending: 0, pending_orders: 0, erp: null, low_at: DEFAULT_LOW_AT, low_at_custom: false, ...over,
});
const pf = (over: Partial<PlatformWhRow> = {}): PlatformWhRow => ({ sku_id: "s1", code: "BELTA001-01", name: "เข็มขัด", color: "ดำ", image_key: null, brand_id: "lm", online: 0, stock: 0, transit: 0, sold: 0, ...over });

describe("readEntryState", () => {
  it("ไม่มีอะไรเลย = หน้าทางเข้า แบบรายการ", () => {
    expect(readEntryState("", null)).toEqual({ mode: "list", wh: null, brand: null, legacy: false });
  });
  it("ลิงก์ตรงเข้าคลัง", () => {
    expect(readEntryState("?mode=detail&wh=shopee&brand=b9", null)).toMatchObject({ mode: "detail", wh: "shopee", brand: "b9" });
  });
  it("จำรูปแบบ/แบรนด์ล่าสุด แต่ไม่ข้ามหน้าทางเข้าเอง", () => {
    const s = readEntryState("", JSON.stringify({ mode: "detail", wh: "fg", brand: "ig" }));
    expect(s).toMatchObject({ mode: "detail", wh: null, brand: "ig" });
  });
  it("ลิงก์เก่าของหน้าเดิม (?view=low · ?tab= · ?sku=) = แบบละเอียดทุกคลังทันที", () => {
    for (const q of ["?view=low", "?tab=match", "?sku=abc"]) expect(readEntryState(q, null)).toMatchObject({ mode: "detail", wh: "all", legacy: true });
  });
  it("ค่าที่จำไว้เสีย = ไม่พัง", () => {
    expect(readEntryState("?wh=xx", "{bad")).toMatchObject({ mode: "list", wh: null });
    expect(ENTRY_STORAGE_KEY).toBe("online-stock-entry");
  });
});

describe("entryQuery / defaultBrandId", () => {
  it("เขียนลิงก์กลับได้ค่าเดิม", () => {
    const q = entryQuery({ mode: "list", wh: "online", brand: "b1" });
    expect(q).toBe("?mode=list&wh=online&brand=b1");
    expect(readEntryState(q, null)).toMatchObject({ mode: "list", wh: "online", brand: "b1" });
    expect(entryQuery({ mode: "list", wh: null, brand: "b1" })).toBe("");
  });
  it("แบรนด์เริ่มต้น = Louis Montini · ไม่มี = ทุกแบรนด์", () => {
    expect(defaultBrandId([{ id: "x", name: "IG International" }, { id: "lm", name: "Louis Montini" }])).toBe("lm");
    expect(defaultBrandId([{ id: "x", name: "IG International" }])).toBe("all");
  });
});

describe("buildListRows", () => {
  const stock = [
    row({ sku_id: "a", erp: 10, pending: 3, shops: { shopee: { stock: 7, listings: 1 }, tiktok: { stock: 7, listings: 1 } } }),
    row({ sku_id: "b", erp: null, fg: 5 }),
    row({ sku_id: "c", erp: 0, brand_id: "ig" }),
  ];
  it("คลังออนไลน์: เฉพาะที่ตั้งยอดแล้ว · พร้อมขาย = คงเหลือ − จอง · กรองแบรนด์", () => {
    const r = buildListRows("online", stock, null, "lm");
    expect(r.map((x) => x.sku_id)).toEqual(["a"]);
    expect(r[0]).toMatchObject({ on_hand: 10, ready: 7, shops: ["shopee", "tiktok"] });
    expect(buildListRows("online", stock, null, "all").map((x) => x.sku_id)).toEqual(["a", "c"]);
  });
  it("คลังสินค้าสำเร็จ: เฉพาะที่มียอด WH-FG", () => {
    expect(buildListRows("fg", stock, null, "lm")).toMatchObject([{ sku_id: "b", on_hand: 5, ready: 5 }]);
  });
  it("คลัง Shopee: ใช้ยอดคลังแพลตฟอร์ม + ระหว่างทาง", () => {
    expect(buildListRows("shopee", stock, [pf({ sku_id: "a", stock: 4, transit: 2 }), pf({ sku_id: "z", brand_id: "ig" })], "lm"))
      .toMatchObject([{ sku_id: "a", on_hand: 4, ready: 4, transit: 2, shops: ["shopee", "tiktok"] }]);
  });
  it("ทุกคลัง: รวมออนไลน์ + สำเร็จ + Shopee · SKU ที่อยู่แค่คลัง Shopee ก็โผล่", () => {
    const r = buildListRows("all", stock, [pf({ sku_id: "a", stock: 4 }), pf({ sku_id: "z", stock: 9 })], "lm");
    expect(r.find((x) => x.sku_id === "a")).toMatchObject({ on_hand: 14, ready: 7 });
    expect(r.find((x) => x.sku_id === "b")).toMatchObject({ on_hand: 5 });
    expect(r.find((x) => x.sku_id === "z")).toMatchObject({ on_hand: 9, ready: null, src: null });
  });
});

describe("แท็บ + ตัวเลขหัวหน้า", () => {
  it("มีสินค้าในสต๊อก / สินค้าหมด", () => {
    expect(inListTab("in", { on_hand: 1 })).toBe(true);
    expect(inListTab("out", { on_hand: 0 })).toBe(true);
    expect(inListTab("out", { on_hand: null })).toBe(true);
    expect(inListTab("in", { on_hand: -2 })).toBe(false);
  });
  it("จำนวนรายการ + คงเหลือ (ติดลบไม่หักผลรวม)", () => {
    expect(listTotals([{ on_hand: 5 }, { on_hand: -2 }, { on_hand: null }, { on_hand: 3 }])).toEqual({ count: 4, onHand: 8 });
  });
});

describe("editLine (ช่องแก้สต็อกในลิ้นชัก)", () => {
  it("ว่าง = ไม่แก้", async () => {
    const { editLine } = await import("@/lib/online-stock-entry");
    expect(editLine("set", "", 10)).toBeNull();
    expect(editLine("add", "  ", 10)).toBeNull();
  });
  it("ตั้งยอดเป็น", async () => {
    const { editLine } = await import("@/lib/online-stock-entry");
    expect(editLine("set", "7", 10)).toMatchObject({ mode: "set", qty: 7, delta: -3, after: 7, error: null });
    expect(editLine("set", "-1", 10)?.error).toBeTruthy();
  });
  it("เพิ่ม / ลด (ติดลบ = ลด · ลดจนติดลบไม่ได้)", async () => {
    const { editLine } = await import("@/lib/online-stock-entry");
    expect(editLine("add", "5", 10)).toMatchObject({ mode: "add", qty: 5, delta: 5, after: 15 });
    expect(editLine("add", "-4", 10)).toMatchObject({ mode: "sub", qty: 4, delta: -4, after: 6 });
    expect(editLine("add", "-11", 10)?.error).toBeTruthy();
    expect(editLine("add", "1.5", 10)?.error).toBeTruthy();
  });
});

describe("entry snapshot (เลขการ์ดที่จำไว้)", () => {
  it("อ่านค่าเสีย = null · เขียนแล้วอ่านกลับได้ · เก็บหลายแบรนด์", async () => {
    const { readEntrySnapshot, writeEntrySnapshot } = await import("@/lib/online-stock-entry");
    expect(readEntrySnapshot(null)).toBeNull();
    expect(readEntrySnapshot("{bad")).toBeNull();
    expect(readEntrySnapshot('{"brands":1}')).toBeNull();
    const c = { online: 5, urgent: 1, low: 2, shopee: 0, shopeeLow: 0, fg: 3, all: 9 };
    const a = writeEntrySnapshot(null, [{ id: "b1", name: "LM" }], "b1", c);
    const b = writeEntrySnapshot(readEntrySnapshot(JSON.stringify(a)), null, "all", { ...c, online: 7 });
    expect(b.brands).toEqual([{ id: "b1", name: "LM" }]);
    expect(b.counts.b1.online).toBe(5);
    expect(b.counts.all.online).toBe(7);
  });
});
