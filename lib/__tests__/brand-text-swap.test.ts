import { describe, expect, it } from "vitest";
import { swapBrandText, swapBrandHashtags } from "../brand-text-swap";

const P = "Pixie Dustie"; const L = "Louis Montini";
describe("swapBrandText", () => {
  it("เปลี่ยนชื่อในประโยค ไม่แตะเนื้อหาอื่น", () => {
    expect(swapBrandText("คริสต์มาสนี้ให้กระเป๋าจาก Pixie Dustie เป็นตัวช่วย ♥️\nบรรทัดสอง", P, L)).toBe("คริสต์มาสนี้ให้กระเป๋าจาก Louis Montini เป็นตัวช่วย ♥️\nบรรทัดสอง");
    expect(swapBrandText("กระเป๋าpixie dustieสวย", P, L)).toBe("กระเป๋าLouis Montiniสวย");
  });
  it("แฮชแท็กคงรูปแบบติดกัน / ขีดล่าง", () => {
    expect(swapBrandText("#PixieDustie #pixie_dustie", P, L)).toBe("#LouisMontini #Louis_Montini");
    expect(swapBrandText("#Nekomeow Nekomeow", "Nekomeow", L)).toBe("#LouisMontini Louis Montini");
  });
  it("ไม่แตะลิงก์ โดเมน @บัญชี และคำที่ยาวกว่า", () => {
    const s = "https://x.co/pixiedustie pixiedustie.com @pixiedustie #PixieDustieClub";
    expect(swapBrandText(s, P, L)).toBe(s);
  });
  it("แบรนด์ว่าง/อื่นๆ = ไม่เปลี่ยน", () => {
    expect(swapBrandText("Pixie Dustie", P, "อื่นๆ")).toBe("Pixie Dustie");
    expect(swapBrandText("Pixie Dustie", null, L)).toBe("Pixie Dustie");
    expect(swapBrandText(null, P, L)).toBe("");
  });
  it("แฮชแท็กซ้ำตัดออก", () => {
    expect(swapBrandHashtags("#PixieDustie #กระเป๋า #LouisMontini", P, L)).toBe("#LouisMontini #กระเป๋า");
    expect(swapBrandHashtags("#a #a", P, L)).toBe("#a #a");
  });
});
