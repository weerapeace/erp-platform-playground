import { describe, expect, it } from "vitest";
import { DEFAULT_COLOR_FAMILIES, cleanColorFamilies, cleanFamilyList, familyOfColor } from "@/lib/color-families";

describe("ชุดสี แม่สี → เฉดย่อย", () => {
  it("ไม่มีค่า/ค่าเสีย = ค่าเริ่มต้น", () => {
    expect(cleanColorFamilies(null)).toEqual(DEFAULT_COLOR_FAMILIES);
    expect(cleanColorFamilies({ hardware: "x" }).hardware).toEqual(DEFAULT_COLOR_FAMILIES.hardware);
  });
  it("ทิ้งสีผิด/ซ้ำ · แม่สีไม่มีเฉด = ทิ้ง · กันคีย์ซ้ำ", () => {
    const l = cleanFamilyList([
      { key: "a", label: "ทอง", shades: [{ color: "#D4A72C", th: "ทอง", en: "gold" }, { color: "#d4a72c" }, { color: "red" }] },
      { key: "a", label: "เงิน", shades: [{ color: "#c0c4c8" }] },
      { key: "b", label: "ว่าง", shades: [] },
      { label: "" , shades: [{ color: "#000000" }] },
    ])!;
    expect(l).toHaveLength(2);
    expect(l[0].shades).toEqual([{ color: "#d4a72c", th: "ทอง", en: "gold" }]);
    expect(l[1].key).toBe("a_");
    expect(l[1].shades[0].th).toBe("#c0c4c8");
    expect(cleanFamilyList([])).toBeNull();
  });
  it("หาแม่สีของสีปัจจุบัน (ตรงเป๊ะ / ใกล้สุด)", () => {
    const fams = DEFAULT_COLOR_FAMILIES.hardware;
    expect(familyOfColor(fams, "#c0c4c8")).toEqual({ family: "silver", exact: true });
    expect(familyOfColor(fams, "#d0a830").family).toBe("gold");
    expect(familyOfColor(fams, null).family).toBeNull();
  });
});
