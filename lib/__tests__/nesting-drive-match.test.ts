// หน้าจัดเรียงงานพิมพ์: ใส่ไฟล์พิมพ์จากโฟลเดอร์ Drive ของลายให้เอง — เฉพาะ PNG ชื่อตรงกันไฟล์เดียว
import { describe, expect, it } from "vitest";
import { pickDriveMatch, printStem } from "@/app/tasks/nesting/drive-match";

const files = ["Goat-Keyring-1.png", "Goat-Keyring-2.png", "Goat-Keyring-logo.png"].map((name, i) => ({ id: `d${i}`, name }));

describe("จับคู่ไฟล์ Drive กับลาย", () => {
  it("ชื่อเทียบแบบไม่สนนามสกุล ตัวเล็ก/ใหญ่ ช่องว่าง/ขีด", () => {
    expect(printStem("Goat_Keyring 1.PNG")).toBe("goat keyring 1");
    expect(printStem("Goat-Keyring-1")).toBe("goat keyring 1");
  });
  it("ตรงไฟล์เดียว = ใส่ให้เอง (ใช้ชื่อการ์ดหรือชื่อไฟล์ก็ได้)", () => {
    expect(pickDriveMatch(files, ["Goat-Keyring-2.png", null])?.id).toBe("d1");
    expect(pickDriveMatch(files, ["ชื่อการ์ดอื่น", "goat keyring logo.png"])?.id).toBe("d2");
  });
  it("ไม่ตรง / ตรงหลายไฟล์ = ไม่ใส่ (ให้ผู้ใช้เลือกเอง)", () => {
    expect(pickDriveMatch(files, ["Goat-Keyring"])).toBeNull();
    expect(pickDriveMatch([...files, { id: "x", name: "goat keyring 1.png" }], ["Goat-Keyring-1"])).toBeNull();
    expect(pickDriveMatch([], ["a"])).toBeNull();
  });
});
