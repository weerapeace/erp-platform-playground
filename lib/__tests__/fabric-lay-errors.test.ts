import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { layErrorText } from "@/lib/fabric-lay-errors";

const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") ? [join(d, e.name)] : []));
/** ข้อความที่ขึ้นเฉพาะหน้าพนักงาน (ออกลิงก์/รหัส) */
const STAFF = /ออกรหัสใหม่|อายุรหัส|สร้างลิงก์ไม่สำเร็จ|รหัสที่ตั้งเอง|ใส่ชื่อร้าน|โหลดค่าตั้งผ้า/;
describe("ข้อความผิดพลาดหน้าลูกค้า", () => {
  it("ทุกข้อความไทยที่ /api/lay ตอบ มีคำแปลอังกฤษ", () => {
    const miss = new Set<string>();
    for (const f of [...files("app/api/lay"), "lib/fabric-lay-customer-server.ts"]) {
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/console\.\w+\([^\n]*/g, "");
      for (const m of src.matchAll(/(?:error:|fail\(|bad\(|Error\(|err\(|\?\?|\|\||[?:])\s*"([^"\n]*[ก-๙][^"\n]*)"/g)) if (/[ก-๙]/.test(layErrorText(m[1], "en")) && !(f.startsWith("lib") && STAFF.test(m[1]))) miss.add(`${f}: ${m[1]}`);
    }
    expect([...miss]).toEqual([]);
  });
});
