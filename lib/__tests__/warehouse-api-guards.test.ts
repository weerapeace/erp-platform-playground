/**
 * กันบั๊กเดิมกลับมา (2026-12-16) — API ผังคลัง/ตำแหน่งของ
 *  1) ตั้งชั้นวาง: ต้องมีด่านสิทธิ์ + ชื่อผู้ทำมาจาก session (ไม่รับ actor จากคำขอ)
 *  2-3) ผังคลัง: ห้ามพึ่ง .limit(20000) (PostgREST ตัดที่ 1,000 เงียบ ๆ) · ปรับยอดตามของในช่องต้องล้มเมื่อโหลดไม่ครบ
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("ตั้งชั้นวาง /api/inventory/location", () => {
  const s = src("app/api/inventory/location/route.ts");
  it("มีด่านสิทธิ์ stock.adjust", () => { expect(s).toMatch(/guardApi\(request, "stock\.adjust"\)/); });
  it("ไม่รับชื่อผู้ทำจากคำขอ", () => { expect(s).not.toMatch(/body\.actor/); expect(s).toMatch(/requestActor\(/); });
});

describe("ผังคลัง /api/inventory/layout", () => {
  const s = src("app/api/inventory/layout/route.ts");
  it("ไม่มีการโหลดทั้งตารางแบบ .limit(...) ที่โดนเพดาน 1,000", () => { expect(s).not.toMatch(/\.limit\(20000\)/); });
  it("ปรับยอดตามของในช่อง: แบ่งหน้าครบ + ล้มเมื่อโหลดไม่ครบ", () => {
    const a = s.slice(s.indexOf('case "adjust_to_located"'), s.indexOf('case "delete_bin_item"'));
    expect(a).toMatch(/allRows\(\(a, z\) => admin\.from\(BOXES\)/);
    expect(a).toMatch(/throw new Bad\("โหลดของในช่องไม่ครบ/);
  });
  it("คิดที่อยู่หลักใหม่: โหลดไม่ครบ = ไม่แตะ", () => {
    const a = s.slice(s.indexOf("async function syncLocations"), s.indexOf("async function syncLocations") + 2500);
    expect(a).toMatch(/if \(se\) throw se;/);
  });
});
