import { describe, expect, it } from "vitest";
import { isElementSet, isSilver, metalRamp, pieceLabel, setLabel, setName, tintMetal } from "../studio-elements";

const px = (...c: number[][]) => new Uint8ClampedArray(Array.from({ length: 100 }, (_, i) => [...c[i % c.length], 255]).flat());
describe("studio-elements", () => {
  it("ชื่อชุดไป-กลับได้ และไม่หลุดจากแท็บ", () => {
    const n = setName("ฟอยล์เงินนูน", "Silver Foil");
    expect(n).toBe("ฟอยล์เงินนูน · Silver Foil Elements");
    expect(setLabel(n)).toEqual({ th: "ฟอยล์เงินนูน", en: "Silver Foil" });
    expect(setLabel("Coquette Elements")).toEqual({ th: "Coquette", en: "Coquette" });
    expect(setName("ดอกไม้", "")).toBe("ดอกไม้ Elements");
    expect(setName("Coquette Elements", "Coquette")).toBe("Coquette Elements");
    expect(setName(" ", "")).toBe("");
    for (const x of [n, setName("ดอกไม้", ""), "Coquette Elements"]) expect(isElementSet(x)).toBe(true);
    expect(isElementSet("ของตกแต่งเว็บ · Louis Montini")).toBe(false);
  });
  it("ชื่อชิ้น 2 ภาษา", () => {
    expect(pieceLabel({ title: "หงส์.png", keywords: "Swan" })).toEqual({ th: "หงส์", en: "Swan" });
    expect(pieceLabel({ title: "หงส์", keywords: "นก ขาว" })).toEqual({ th: "หงส์", en: "หงส์" });
  });
  it("เปลี่ยนสีได้เฉพาะโลหะเงิน", () => {
    expect(isSilver(px([90, 90, 92], [200, 200, 202]))).toBe(true);
    expect(isSilver(px([200, 120, 40], [60, 30, 10]))).toBe(false);
    expect(isSilver(px([255, 255, 255]))).toBe(false);
  });
  it("ไล่สว่างขึ้นเสมอ และไม่แตะความใส", () => {
    const r = metalRamp("#cf974a");
    for (let i = 1; i < 256; i++) expect(r[i * 3]).toBeGreaterThanOrEqual(r[i * 3 - 3]);
    const d = new Uint8ClampedArray([165, 165, 165, 77, 10, 10, 10, 0]); tintMetal(d, "#cf974a");
    expect([...d]).toEqual([0xcf, 0x97, 0x4a, 77, 10, 10, 10, 0]);
  });
});
