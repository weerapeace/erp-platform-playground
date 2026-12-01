import { describe, it, expect } from "vitest";
import {
  normalizeTableHeight, fitTableHeight, resolveTableMaxHeight, tableHeightLabel, clampPx,
  TABLE_HEIGHT_MIN_PX,
} from "../table-height";

const M = { viewportH: 900, tableTop: 200, rowH: 49, headH: 40 };

describe("normalizeTableHeight", () => {
  it("รับค่าที่ถูกต้อง", () => {
    expect(normalizeTableHeight({ mode: "fit" })).toEqual({ mode: "fit" });
    expect(normalizeTableHeight({ mode: "all", value: 3 })).toEqual({ mode: "all" });
    expect(normalizeTableHeight({ mode: "rows", value: 10.4 })).toEqual({ mode: "rows", value: 10 });
    expect(normalizeTableHeight({ mode: "px", value: 50 })).toEqual({ mode: "px", value: TABLE_HEIGHT_MIN_PX });
  });
  it("ค่าเพี้ยน → null", () => {
    expect(normalizeTableHeight(null)).toBeNull();
    expect(normalizeTableHeight("fit")).toBeNull();
    expect(normalizeTableHeight({ mode: "rows" })).toBeNull();
    expect(normalizeTableHeight({ mode: "px", value: -5 })).toBeNull();
    expect(normalizeTableHeight({ mode: "huge" })).toBeNull();
  });
});

describe("fitTableHeight", () => {
  it("หน้าที่ตารางอยู่บน ๆ ได้เท่าเดิม (ถึงล่างจอ)", () => {
    expect(fitTableHeight(900, 200)).toBe(688);
  });
  it("ตารางอยู่ลึก (มีการ์ดข้างบน) → ไม่บีบเหลือ 280 แต่สูงเกือบเต็มจอ", () => {
    expect(fitTableHeight(900, 800)).toBe(740);
  });
  it("จอเตี้ยมากยังไม่ต่ำกว่า 280", () => {
    expect(fitTableHeight(400, 380)).toBe(280);
  });
});

describe("resolveTableMaxHeight", () => {
  it("ไม่ตั้ง = พอดีจอ", () => {
    expect(resolveTableMaxHeight(null, M)).toBe(688);
  });
  it("all = ไม่จำกัด", () => {
    expect(resolveTableMaxHeight({ mode: "all" }, M)).toBeNull();
  });
  it("rows = หัว + แถว×สูงแถว", () => {
    expect(resolveTableMaxHeight({ mode: "rows", value: 10 }, M)).toBe(40 + 490 + 2);
  });
  it("px = ค่าที่ลาก (มีขั้นต่ำ)", () => {
    expect(resolveTableMaxHeight({ mode: "px", value: 500 }, M)).toBe(500);
    expect(resolveTableMaxHeight({ mode: "px", value: 20 }, M)).toBe(clampPx(20));
  });
});

describe("tableHeightLabel", () => {
  it("ข้อความบนปุ่ม", () => {
    expect(tableHeightLabel(null)).toBe("พอดีจอ");
    expect(tableHeightLabel({ mode: "rows", value: 20 })).toBe("20 แถว");
    expect(tableHeightLabel({ mode: "all" })).toBe("ตามจำนวนแถว");
    expect(tableHeightLabel({ mode: "px", value: 600 })).toBe("กำหนดเอง");
  });
});
