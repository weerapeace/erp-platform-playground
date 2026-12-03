import { describe, it, expect } from "vitest";
import { adjustDelta, parseMode, parseImportRows } from "@/lib/stock-adjust";

describe("adjustDelta", () => {
  it("เพิ่ม / ลด / ตั้งยอด", () => {
    expect(adjustDelta("add", 5, 12)).toEqual({ delta: 5, after: 17, error: null });
    expect(adjustDelta("sub", 2, 12)).toEqual({ delta: -2, after: 10, error: null });
    expect(adjustDelta("set", 20, 12)).toEqual({ delta: 8, after: 20, error: null });
    expect(adjustDelta("set", 0, 12)).toEqual({ delta: -12, after: 0, error: null });
  });
  it("กันติดลบ / เลขผิด", () => {
    expect(adjustDelta("sub", 20, 12).error).toMatch(/ติดลบ/);
    expect(adjustDelta("add", 0, 12).error).toBeTruthy();
    expect(adjustDelta("add", -1, 12).error).toBeTruthy();
    expect(adjustDelta("set", 1.5, 12).error).toBeTruthy();
  });
});

describe("parseMode", () => {
  it("อ่านแบบจากไฟล์", () => {
    expect(parseMode("ตั้งยอด", "add")).toBe("set");
    expect(parseMode("+", "set")).toBe("add");
    expect(parseMode("ลด", "set")).toBe("sub");
    expect(parseMode("", "set")).toBe("set");
  });
});

describe("parseImportRows", () => {
  it("หัวคอลัมน์ยืดหยุ่น + แจ้งแถวผิด", () => {
    const lines = parseImportRows([
      { "SKU": "MGN377-01L", "คลัง": "WH-ONLINE", "จำนวน": "20", "แบบ": "" },
      { "SKU": "WL32-11", "คลัง": "", "จำนวน": "1,200", "แบบ": "บวก" },
      { "SKU": "X-1", "คลัง": "", "จำนวน": "abc", "แบบ": "" },
      { "SKU": "", "คลัง": "", "จำนวน": "", "แบบ": "" },
    ], "set");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ row: 2, code: "MGN377-01L", warehouse: "WH-ONLINE", qty: 20, mode: "set", error: null });
    expect(lines[1]).toMatchObject({ qty: 1200, mode: "add", warehouse: null });
    expect(lines[2].error).toMatch(/ตัวเลข/);
  });
});
