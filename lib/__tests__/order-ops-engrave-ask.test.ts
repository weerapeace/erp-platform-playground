import { describe, expect, it } from "vitest";
import { engraveAskInfo, engraveAskMessage, engraveCharCount, engraveNeedsAsk, insertEngraveChar, invalidEngraveChars, planEngraveSpecials, guessEngraveFromNote, guessEngraveNamesFromNote } from "../order-ops";

/** เจ้าของสั่ง 2026-12-20: ลูกค้าใส่สัญลักษณ์แปลก ๆ ระบบห้ามตัดเอง ต้องแจ้งลูกค้าก่อน */
describe("เดาชื่อสลัก — ไม่ตัดสัญลักษณ์ของลูกค้า", () => {
  it("เก็บสัญลักษณ์/อีโมจิที่ติดกับชื่อ", () => {
    expect(guessEngraveFromNote("สลักชื่อ Mint♥ ฟอยทอง ห่อของขวัญด้วยค่ะ").text).toBe("Mint♥");
    expect(guessEngraveFromNote("ชื่อ J&K ★ 2026 ตรงกลาง").text).toBe("J&K ★ 2026");
    expect(guessEngraveFromNote("สลักชื่อ MN🤍").text).toBe("MN🤍");
    expect(guessEngraveFromNote("สลัก ♡Ploy♡ สีเงิน").text).toBe("♡Ploy♡");
    expect(guessEngraveFromNote("สลักชื่อ “Tom & Amy!”").text).toBe("Tom & Amy!");
  });
  it("ของเดิมยังเหมือนเดิม", () => {
    expect(guessEngraveFromNote("สลักชื่อ Thaninnut ฟอยทอง ห่อของขวัญด้วยค่ะ").text).toBe("Thaninnut");
    expect(guessEngraveFromNote("name Mint vertical").text).toBe("Mint");
    expect(guessEngraveFromNote("Name: Mint").text).toBe("Mint");
    expect(guessEngraveFromNote("ขอการ์ดวันเกิด").text).toBeNull();
    expect(guessEngraveNamesFromNote("สลักชื่อ 1.Tom 2.Amy 3.MAX ฟอยทอง")).toEqual(["Tom", "Amy", "MAX"]);
  });
  it("ชื่อไทยหลังคำว่า ชื่อ/สลัก = ใส่ให้เห็น (ข้อเสนอ 3)", () => {
    expect(guessEngraveFromNote("สลักชื่อ ปอย สีเงิน").text).toBe("ปอย");
    expect(guessEngraveFromNote("สลักชื่อฟรีค่ะ").text).toBeNull();
    expect(guessEngraveFromNote("สลักด้วยค่ะ").text).toBeNull();
  });
});

describe("ทักลูกค้า", () => {
  const sp = ["♡", "&"];
  it("รอลูกค้าตอบเมื่อมีตัวที่สลักไม่ได้", () => {
    expect(engraveNeedsAsk("Mint♥", sp)).toBe(true);
    expect(engraveNeedsAsk("Mint♡", sp)).toBe(false);
    expect(engraveNeedsAsk("", sp)).toBe(false);
  });
  it("ตัดออก / ตัวแทนที่ใกล้กัน (ข้อเสนอ 6)", () => {
    expect(engraveAskInfo("Mint♥", sp)).toEqual({ bad: ["♥"], removed: "Mint", suggest: "Mint♡" });
    expect(engraveAskInfo("J&K ★ 2026", sp)).toEqual({ bad: ["★"], removed: "J&K 2026", suggest: null });
    expect(engraveAskInfo("Ｍｉｎｔ", sp).suggest).toBe("Mint");
    expect(engraveAskInfo("ปอย", sp).removed).toBe("");
  });
  it("ข้อความทัก 2 ภาษา", () => {
    expect(engraveAskMessage("Mint♥", sp, "th")).toContain("“♥”");
    expect(engraveAskMessage("Mint♥", sp, "th")).toContain("“Mint♡”");
    expect(engraveAskMessage("ปอย", sp, "th")).toContain("ภาษาไทยไม่ได้");
    expect(engraveAskMessage("Mint♥", sp, "en")).toContain("can't do “♥”");
    expect(engraveAskMessage("Mint", sp, "th")).toBe("");
  });
});

/** เจ้าของส่งรายการ 2026-12-25 */
describe("ตัวพิเศษที่ร้านมี", () => {
  const sp = ["_", "-", ".", ",", "&", "♥", "/"];
  it("ครบทุกตัวในรายการ · หัวใจทึบทุกแบบเป็นตัวเดียวกัน", () => {
    for (const n of ["LEO_RICH", "a_umbrooo", "Tom, Amy", "W/O G", "J&K", "A-B.C", "Mint ❤", "Mint ❤️", "Mint ♥", "Mint ♥︎"]) expect(invalidEngraveChars(n, sp)).toEqual([]);
    expect(invalidEngraveChars("Mint ♥", ["❤️"])).toEqual([]);
  });
  it("หัวใจสีอื่น/โปร่ง/ดาว ยังต้องถามลูกค้า", () => {
    expect(invalidEngraveChars("A🖤B🤍C♡D★", sp)).toEqual(["🖤", "🤍", "♡", "★"]);
    expect(invalidEngraveChars("Mint ❤️", ["&"])).toEqual(["❤️"]);
  });
  it("นับ ❤️ เป็น 1 ตัว", () => expect(engraveCharCount("A ❤️ B")).toBe(5));
  it("ใส่ตรงเคอร์เซอร์ / แทนที่ช่วงที่เลือก / ไม่รู้ตำแหน่ง = ต่อท้าย", () => {
    expect(insertEngraveChar("LEORICH", "_", { start: 3, end: 3 })).toEqual({ text: "LEO_RICH", pos: 4 });
    expect(insertEngraveChar("LEO RICH", "_", { start: 3, end: 4 })).toEqual({ text: "LEO_RICH", pos: 4 });
    expect(insertEngraveChar("Tom", "♥", null)).toEqual({ text: "Tom♥", pos: 4 });
    expect(insertEngraveChar("Tom", "♥", { start: 9, end: 9 })).toEqual({ text: "Tom♥", pos: 4 });
  });
  it("วางหลายตัว: เพิ่มใหม่ · เปิดตัวที่ซ่อน · ข้ามตัวที่มี", () => {
    const rows = [{ id: "h", label: "♥", is_active: true }, { id: "s", label: "★", is_active: false }];
    expect(planEngraveSpecials("_ - ❤️ ★ A _", rows)).toEqual({ add: ["_", "-"], show: ["s"], skip: ["❤️", "A"] });
    expect(planEngraveSpecials("!#$%()*+,-./:;<=>?@[]^_~", []).add).toHaveLength(24);
  });
  it("ข้อความทักลูกค้าบอกตัวที่ทำได้ ทั้งไทย/อังกฤษ และเคสชื่อไทย", () => {
    expect(engraveAskMessage("A🖤", sp, "th")).toContain("สัญลักษณ์ที่ร้านสลักได้: _ - . , & ♥ /");
    expect(engraveAskMessage("ปอย", sp, "th")).toContain("สัญลักษณ์ที่ร้านสลักได้: _ - . , & ♥ /");
    expect(engraveAskMessage("A🖤", sp, "en")).toContain("Symbols we can engrave: _ - . , & ♥ /");
    expect(engraveAskMessage("A🖤", [], "th")).not.toContain("สัญลักษณ์ที่ร้าน");
  });
});
