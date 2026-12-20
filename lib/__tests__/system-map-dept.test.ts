import { describe, expect, it } from "vitest";
import { STARTER_DEPTS, SYSTEM_MAP_DEPT_PREF, resolveSystemMapDept } from "@/lib/system-plan";

// แผนกที่ผังวางแผนระบบเปิด (หน้า /tasks/system-map + แท็บในแผนงาน ใช้กฎเดียวกัน)
describe("resolveSystemMapDept", () => {
  it("?dept= ในลิงก์ชนะแผนกที่จำไว้", () => {
    expect(resolveSystemMapDept("sales", "qc")).toBe("sales");
  });
  it("ไม่มี ?dept= → ใช้แผนกล่าสุดที่จำไว้", () => {
    expect(resolveSystemMapDept(null, "purchasing")).toBe("purchasing");
    expect(resolveSystemMapDept("", "stock")).toBe("stock");
  });
  it("?dept= ผิด (ไม่มีแผนกนี้) → ใช้แผนกที่จำไว้ · ไม่มีทั้งคู่ → แผนกแรก", () => {
    expect(resolveSystemMapDept("nope", "production")).toBe("production");
    expect(resolveSystemMapDept("nope", 42)).toBe(STARTER_DEPTS[0]);
    expect(resolveSystemMapDept(undefined, null)).toBe(STARTER_DEPTS[0]);
  });
  it("คีย์จำค่าต่อคนคงที่ (หน้าและแท็บต้องใช้คีย์เดียวกัน)", () => {
    expect(SYSTEM_MAP_DEPT_PREF).toBe("system_map_dept");
  });
});
