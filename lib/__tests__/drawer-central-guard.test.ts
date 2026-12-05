// กันลิ้นชักเขียนเองกลับมา (สเปกช่องทางขาย หัวข้อ 0 · เจ้าของเลือกข้อ 5 · 2026-12-05)
// ลิ้นชักข้างขวาทุกตัวต้องใช้ของกลาง: <Drawer> (หัว/ปิด/ลากกว้าง/ก่อน-ถัดไป ครบ) หรือ <DrawerShell> (โครงเปล่า หัวทำเอง) จาก components/modal
// ไฟล์ใหม่ที่เขียน "แผงติดขอบขวา" เอง (fixed right-0 / inset-y-0 right-0) = เทสต์แดง
// รายชื่อด้านล่าง = ของเก่าที่ยังไม่ได้ย้าย — ย้ายแล้วลบชื่อออก · ห้ามเพิ่มชื่อใหม่ (ใช้ของกลางแทน)
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const SELF_DRAWER = /\bfixed\s+(?:inset-y-0\s+right-0|right-0\s+top-0|top-0\s+right-0|inset-y-0\s+end-0)\b/;

/** ของเก่า (นับ 2026-12-05) — ย้ายไปของกลางทีละกลุ่มตามที่เจ้าของเลือก */
const LEGACY = new Set([
  "app/master/design-sheets/quotation-cart-drawer.tsx",
  "components/partner-manager/index.tsx",
  "components/product-platform-manager/index.tsx",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("ลิ้นชักต้องใช้ของกลาง (components/modal Drawer / DrawerShell)", () => {
  const files = [...walk(path.join(ROOT, "app")), ...walk(path.join(ROOT, "components"))]
    .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
    .filter((f) => !f.startsWith("components/modal/"));
  const offenders = files.filter((f) => SELF_DRAWER.test(readFileSync(path.join(ROOT, f), "utf8")));

  it("ไม่มีไฟล์ใหม่ที่เขียนลิ้นชักข้างขวาเอง", () => {
    expect(offenders.filter((f) => !LEGACY.has(f))).toEqual([]);
  });

  it("รายชื่อของเก่ายังเขียนเองอยู่จริง (ย้ายแล้วต้องลบชื่อออก)", () => {
    expect([...LEGACY].filter((f) => !offenders.includes(f))).toEqual([]);
  });
});
