import { describe, expect, it } from "vitest";
import { brandsIn, isBlankText, staleTranslation, translationIssues } from "@/lib/field-translate";
import { placeDefaultModel } from "@/lib/paid-services";

const kinds = (a: string, b: string, br: string[] = []) => translationIssues(a, b, br).map((i) => i.kind);

describe("ตรวจคำแปล: รหัส ตัวเลข แบรนด์ บรรทัด", () => {
  it("ครบ = ไม่เตือน", () => {
    expect(translationIssues("กระเป๋า MGN369-01 ขนาด 12x8 ซม.\nหนัก 1,000 กรัม", "MGN369-01 bag, 12x8 cm\nWeighs 1000 g")).toEqual([]);
    expect(kinds("กว้าง ๑๒ ซม.", "12 cm wide")).toEqual([]);
    expect(kinds("ยาว 15cm", "15 cm long")).toEqual([]);
  });
  it("รหัสเปลี่ยน / ตัวเลขหาย / บรรทัดหาย", () => {
    expect(translationIssues("รุ่น MGN369-01", "Model MGN396-01")).toEqual([{ kind: "code", items: ["MGN369-01"] }]);
    expect(translationIssues("ขนาด 12x8 ซม.", "Size 12 cm")).toEqual([{ kind: "number", items: ["8"] }]);
    expect(translationIssues("ก\n\nข", "a\nb")).toEqual([{ kind: "lines", items: ["3", "2"] }]);
    expect(kinds("1 ช่อง 1 ซิป", "1 slot, a zip")).toEqual(["number"]);
  });
  it("แบรนด์ตรวจเฉพาะที่อยู่ในต้นฉบับ", () => {
    expect(brandsIn("กระเป๋า Louis Montini แท้", ["Louis Montini", "Pandora", "ไทย", "LM"])).toEqual(["Louis Montini"]);
    expect(kinds("กระเป๋า Louis Montini", "Louis Montini bag", ["Louis Montini", "Pandora"])).toEqual([]);
    expect(kinds("กระเป๋า Louis Montini", "A bag", ["Louis Montini"])).toEqual(["brand"]);
  });
});

describe("จุดส้ม: ไทยแก้แล้วยังไม่แปลใหม่", () => {
  const base = { src: "เดิม", dst: "old" };
  it("ขึ้นเมื่อแก้ไทยแต่ไม่แตะอังกฤษ · แก้อังกฤษเองหรือแปลใหม่ = หาย", () => {
    expect(staleTranslation(base, base)).toBe(false);
    expect(staleTranslation({ src: "ใหม่", dst: "old" }, base)).toBe(true);
    expect(staleTranslation({ src: "ใหม่", dst: "new" }, base)).toBe(false);
    expect(staleTranslation({ src: "ใหม่", dst: "new" }, base, { src: "ใหม่", dst: "new" })).toBe(false);
    expect(staleTranslation({ src: "ใหม่กว่า", dst: "new" }, base, { src: "ใหม่", dst: "new" })).toBe(true);
    expect(staleTranslation({ src: "ใหม่", dst: "-" }, base)).toBe(false);
  });
});

it("ค่าว่าง และรุ่นตั้งต้นรายที่", () => {
  for (const v of ["", " - ", null, "<p></p>"]) expect(isBlankText(v)).toBe(true);
  for (const v of ["a", "<p>a</p>", "1 < 2 > 0", '<p><img src="x"></p>']) expect(isBlankText(v)).toBe(false);
  expect(placeDefaultModel("ai.translate", "form")).toBe("claude-haiku-5-5");
  expect(placeDefaultModel("ai.translate", "ticket")).toBeNull();
});
