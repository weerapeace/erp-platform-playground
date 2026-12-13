import { describe, it, expect } from "vitest";
import { fillNames, parseNameList } from "@/lib/avatar-name-list";
import { avatarMultiPrompt } from "@/lib/avatar-parts";

describe("avatar-name-list", () => {
  it("แบบมาตรฐาน 1. ไทย | อังกฤษ + ตัดคำเกริ่น/คำปิด", () => {
    const t = "นี่คือรายชื่อทรงผมครับ:\n1. ผมบ็อบ | Bob cut\n2. ผมหางม้า | Ponytail\n\nหวังว่าจะชอบนะครับ";
    expect(parseNameList(t)).toEqual([{ th: "ผมบ็อบ", en: "Bob cut" }, { th: "ผมหางม้า", en: "Ponytail" }]);
  });
  it("ตัวคั่นหลายแบบ: / แท็บ - ) ** และไม่มีเลข", () => {
    expect(parseNameList("1) ผมหยิก / Curly\n**2.** ผมยาว – Long hair\n- ผมสั้น\tShort hair")).toEqual([
      { th: "ผมหยิก", en: "Curly" }, { th: "ผมยาว", en: "Long hair" }, { th: "ผมสั้น", en: "Short hair" },
    ]);
    expect(parseNameList("ผมเปีย | Braids\nผมมวย | Bun")).toEqual([{ th: "ผมเปีย", en: "Braids" }, { th: "ผมมวย", en: "Bun" }]);
  });
  it("อังกฤษมาก่อน = สลับให้ · มีแค่ภาษาเดียว", () => {
    expect(parseNameList("1. Wolf cut | ผมวูล์ฟคัท\n2. ผมทอง\n3. Mohawk")).toEqual([
      { th: "ผมวูล์ฟคัท", en: "Wolf cut" }, { th: "ผมทอง", en: "" }, { th: "", en: "Mohawk" },
    ]);
  });
  it("ข้อความว่าง/มั่ว = ไม่มีรายการ", () => {
    expect(parseNameList("")).toEqual([]);
    expect(parseNameList("1. ---\n2. ***")).toEqual([]);
  });
  it("เติมเฉพาะช่องที่ว่าง ตามลำดับ", () => {
    const items = [{ id: 1, nameTh: "", nameEn: "" }, { id: 2, nameTh: "ตั้งเอง", nameEn: "" }, { id: 3, nameTh: "", nameEn: "" }];
    const r = fillNames(items, [{ th: "ก", en: "A" }, { th: "ข", en: "B" }]);
    expect(r.filled).toBe(2);
    expect(r.items.map((x) => [x.nameTh, x.nameEn])).toEqual([["ก", "A"], ["ตั้งเอง", "B"], ["", ""]]);
  });
  it("prompt หลายทรงบอกจำนวน + รูปแบบรายชื่อ", () => {
    const p = avatarMultiPrompt("hair", 5);
    expect(p).toContain("5 DIFFERENT designs");
    expect(p).toContain("1. ชื่อภาษาไทย | English name");
    expect(avatarMultiPrompt("hat", 3, true)).toContain("Do NOT draw the character");
  });
});
