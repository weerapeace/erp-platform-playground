import { describe, expect, it } from "vitest";
import { engraveSlotProgress, fillEmptyEngraveSlots, freePieceNumbers, guessEngraveNamesFromNote, nextPieceNumber, splitPastedNames } from "../order-ops";

describe("สลักหลายชิ้น", () => {
  it("เดาหลายชื่อจากหมายเหตุ", () => {
    expect(guessEngraveNamesFromNote("ใบ1 Tom ใบ2 Amy")).toEqual(["Tom", "Amy"]);
    expect(guessEngraveNamesFromNote("สลักชื่อ 1.Tom 2.Amy 3.MAX ฟอยทอง")).toEqual(["Tom", "Amy", "MAX"]);
    expect(guessEngraveNamesFromNote("ชื่อ Jane, Bob")).toEqual(["Jane", "Bob"]);
    expect(guessEngraveNamesFromNote("ใบที่ 1: Nann\nใบที่ 2: Ploy")).toEqual(["Nann", "Ploy"]);
    // ชื่อเดียว = ไม่เดา (ใช้ตัวเดาชื่อเดียวเดิม)
    expect(guessEngraveNamesFromNote("สลักชื่อ Thaninnut ฟอยทอง")).toEqual([]);
    expect(guessEngraveNamesFromNote("Tom, ฟอยทอง")).toEqual([]);
    expect(guessEngraveNamesFromNote("")).toEqual([]);
  });
  it("วางรายชื่อหลายบรรทัด", () => {
    expect(splitPastedNames("1. Tom\n2) Amy\n\n- MAX\nใบที่ 4: Nann\n")).toEqual(["Tom", "Amy", "MAX", "Nann"]);
    expect(splitPastedNames("")).toEqual([]);
  });
  it("เติมชื่อลงช่องว่างตามลำดับ ข้ามชิ้นไม่สลัก", () => {
    const r = fillEmptyEngraveSlots([{ text: "Tom" }, { text: "" }, { text: "", skip: true }, { text: "" }], ["Amy", "MAX", "Extra"]);
    expect(r.slots.map((s) => s.text)).toEqual(["Tom", "Amy", "", "MAX"]);
    expect(r.used).toBe(2);
    expect(r.left).toEqual(["Extra"]);
  });
  it("นับความครบ", () => {
    expect(engraveSlotProgress([{ text: "Tom" }, { text: " " }, { text: "", skip: true }, { text: "" }])).toEqual({ total: 4, active: 3, named: 1, skipped: 1, missing: [1, 3] });
  });
  it("เลขชิ้น", () => {
    expect(freePieceNumbers(3, [null])).toEqual([2, 3]);
    expect(freePieceNumbers(3, [2])).toEqual([1, 3]);
    expect(freePieceNumbers(2, [1, 2])).toEqual([]);
    expect(nextPieceNumber([null, 2, 3])).toBe(4);
    expect(nextPieceNumber([])).toBe(1);
  });
});
