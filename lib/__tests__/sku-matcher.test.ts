import { describe, it, expect } from "vitest";
import { sizeOfCode, sizeSiblings, nameWithSize, validateNewCodes } from "@/lib/sku-matcher";

describe("sizeOfCode", () => {
  it("ส่วนท้ายหลังรหัสสี", () => {
    expect(sizeOfCode("MGN188-03L", "MGN188-03")).toBe("L");
    expect(sizeOfCode("MGN194-01XL", "mgn194-01")).toBe("XL");
    expect(sizeOfCode("WL32-11/1", "WL32-11")).toBe("1");
  });
  it("ไม่มีรหัสสี = ตัดตัวอักษรท้าย", () => expect(sizeOfCode("MGW224-04M")).toBe("M"));
  it("จากชื่อตัวเลือก", () => expect(sizeOfCode("X-1", null, "สี: ดำ · ไซซ์: XL")).toBe("XL"));
  it("ไม่มีไซซ์ = null", () => expect(sizeOfCode("IG-P001", null, "แบบ A")).toBeNull());
});

describe("sizeSiblings", () => {
  it("หาไซซ์อื่นของสีเดียวกัน", () => {
    const all = [{ code: "MGN188-03S" }, { code: "MGN188-03M" }, { code: "MGN188-03L" }, { code: "MGN188-04L" }];
    expect(sizeSiblings("MGN188-03L", all).map((x) => x.code)).toEqual(["MGN188-03S", "MGN188-03M"]);
  });
});

describe("nameWithSize + validateNewCodes", () => {
  it("ต่อไซซ์ท้ายชื่อ ไม่ซ้ำ", () => {
    expect(nameWithSize("เข็มขัด แทน", "L")).toBe("เข็มขัด แทน ไซซ์ L");
    expect(nameWithSize("เข็มขัด ไซซ์ L", "L")).toBe("เข็มขัด ไซซ์ L");
    expect(nameWithSize(null, "M")).toBe("ไซซ์ M");
  });
  it("รหัสว่าง/ซ้ำ", () => {
    expect(validateNewCodes(["A", "a", ""])).toEqual(["a: ซ้ำในรายการ", "มีรหัสว่าง"]);
    expect(validateNewCodes(["A-1", "A-2"])).toEqual([]);
  });
});
