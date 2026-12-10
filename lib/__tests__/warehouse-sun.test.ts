import { describe, expect, it } from "vitest";
import { cleanSite, monthWithDay, northVec, outdoorSun } from "@/lib/warehouse-layout";

describe("แดด + ทิศเหนือของสาขา (รอบ ④ · 2026-12-10)", () => {
  it("ทิศเหนือของสาขาบันทึกเป็น 0-359", () => {
    expect(cleanSite({ north_deg: -90 }).north_deg).toBe(270);
    expect(cleanSite({}).north_deg).toBe(0);
  });
  it("วันที่ในเดือน → เดือนมีเศษ (15 = กลางเดือน)", () => {
    expect(monthWithDay(6, 15)).toBe(6);
    expect(monthWithDay(6, null)).toBe(6);
    expect(monthWithDay(1, 1)).toBeLessThan(1);
  });
  it("กลางคืนไม่มีแดด · บ่ายแดดอยู่ทางตะวันตก (เหนือ = บนผัง → ตะวันตก = ซ้าย)", () => {
    expect(outdoorSun(22, 6, 15, 0).dir).toBeNull();
    const pm = outdoorSun(16, 3, 21, 0).dir!;
    expect(pm.x).toBeLessThan(0);
    expect(pm.z).toBeGreaterThan(0);
    // หมุนผัง: เหนืออยู่ขวา → ตะวันตกอยู่บน
    const rot = outdoorSun(16, 3, 21, 90).dir!;
    expect(rot.y).toBeLessThan(0);
  });
  it("ป้ายทิศเหนือ: 0° = บน · 90° = ขวา", () => {
    expect(northVec(0).y).toBeCloseTo(-1);
    expect(northVec(90).x).toBeCloseTo(1);
  });
});
