import { describe, expect, it } from "vitest";
import { splitPastedLines, TEMPLATE_MAX_ITEMS } from "@/lib/record-tasks";

// วางหลายบรรทัดในช่องเพิ่มข้อ = แยกเป็นหลายข้อ (2026-11-30)
describe("splitPastedLines", () => {
  it("แยกบรรทัด · ตัดหัวข้อ/ว่าง/ซ้ำ", () => {
    expect(splitPastedLines("- ถ่ายพื้นขาว\r\n• ถ่ายไลฟ์สไตล์\n\n1. ส่งตรวจ\n2) แต่งรูป\n[ ] อัปโหลด\n☐ ถ่ายพื้นขาว")).toEqual(["ถ่ายพื้นขาว", "ถ่ายไลฟ์สไตล์", "ส่งตรวจ", "แต่งรูป", "อัปโหลด"]);
  });
  it("บรรทัดเดียว = 1 ข้อ · สูงสุดตามแม่แบบ", () => {
    expect(splitPastedLines("ข้อเดียว")).toEqual(["ข้อเดียว"]);
    expect(splitPastedLines(Array.from({ length: 50 }, (_, i) => `ข้อ ${i}`).join("\n"))).toHaveLength(TEMPLATE_MAX_ITEMS);
  });
});
