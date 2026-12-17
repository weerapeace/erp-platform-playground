import { describe, it, expect } from "vitest";
import { gridToParsed, findHeaderRow } from "../import";

describe("gridToParsed — หาแถวหัวตาราง (ไฟล์ Export Zort มีแถวหัวกลุ่มบนสุด)", () => {
  const zort = [
    ["สินค้า", "", "", "", ""],
    ["รหัสสินค้า", "ชื่อสินค้า", "บาร์โค้ด", "พร้อมขาย", "คงเหลือ"],
    ["LM001", "กระเป๋า A", "885", "3", "4"],
    ["", "", "", "", ""],
    ["LM002", "กระเป๋า B", "", "0", "1"],
  ];

  it("ไม่ใส่ตัวเลือก = แถวแรกเป็นหัวเหมือนเดิม", () => {
    const p = gridToParsed(zort);
    expect(p.headers).toEqual(["สินค้า", "", "", "", ""]);
    expect(p.rows).toHaveLength(4);
  });

  it("detectHeader = ใช้แถวที่มีช่องมากสุดเป็นหัว · ข้ามแถวว่าง", () => {
    expect(findHeaderRow(zort)).toBe(1);
    const p = gridToParsed(zort, { detectHeader: true });
    expect(p.headers).toEqual(["รหัสสินค้า", "ชื่อสินค้า", "บาร์โค้ด", "พร้อมขาย", "คงเหลือ"]);
    expect(p.rows.map((r) => [r["รหัสสินค้า"], r["พร้อมขาย"]])).toEqual([["LM001", "3"], ["LM002", "0"]]);
  });

  it("หัวว่าง/ซ้ำ ได้ชื่อไม่ชนกัน", () => {
    const p = gridToParsed([["รหัส", "", "ยอด", "ยอด"], ["A", "x", "1", "2"]], { detectHeader: true });
    expect(p.headers).toEqual(["รหัส", "คอลัมน์ 2", "ยอด", "ยอด (2)"]);
    expect(p.rows[0]["ยอด (2)"]).toBe("2");
  });

  it("ไฟล์ปกติ (หัวอยู่แถวแรก) ผลเหมือนเดิม", () => {
    const p = gridToParsed([["sku", "qty"], ["A", "1"], ["B", "2"]], { detectHeader: true });
    expect(p.headers).toEqual(["sku", "qty"]);
    expect(p.rows).toHaveLength(2);
  });
});
