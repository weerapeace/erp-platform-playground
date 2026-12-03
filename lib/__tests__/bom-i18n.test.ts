import { describe, expect, it } from "vitest";
import { bomTypeLabel, bomUomLabel } from "@/lib/bom-i18n";
import { lineArea } from "@/lib/bom-calc";

describe("bom-i18n", () => {
  it("ชนิดวัตถุดิบ: ไทยคงเดิม · EN แปล · ไม่รู้จัก = ชื่อเดิม", () => {
    expect(bomTypeLabel("หนัง", "th")).toBe("หนัง");
    expect(bomTypeLabel("หนัง", "en")).toBe("Leather");
    expect(bomTypeLabel("อะไหล่", "en")).toBe("Hardware");
    expect(bomTypeLabel("ชนิดใหม่", "en")).toBe("ชนิดใหม่");
    expect(bomTypeLabel(null, "en")).toBe("");
  });
  it("หน่วย: ตารางแปล > display_name ส่วนอังกฤษ > ชื่อเดิม", () => {
    expect(bomUomLabel("หลา", "en")).toBe("yd");
    expect(bomUomLabel("Units", "en")).toBe("Units");
    expect(bomUomLabel("กิโลกรัม", "en", "กิโลกรัม · kg")).toBe("kg");
    expect(bomUomLabel("หลา", "th")).toBe("หลา");
  });
});

describe("lineArea area_cm2", () => {
  it("มีพื้นที่จริงจากรูปวาด = ใช้แทนกว้าง×ยาว", () => {
    expect(lineArea({ cut_width: 10, cut_length: 10, pieces: 2 })).toBe(200);
    expect(lineArea({ cut_width: 10, cut_length: 10, pieces: 2, area_cm2: 78.5 })).toBe(157);
    expect(lineArea({ cut_width: 10, cut_length: 10, pieces: 2, area_cm2: 0 })).toBe(200);
  });
});
