/**
 * ไลบรารีใน public/vendor โหลดด้วย import(/* webpackIgnore: true *\/ ตัวแปร) — ให้เบราว์เซอร์โหลดเอง ไม่ใช่ webpack
 * ⚠️ อาร์กิวเมนต์ต้องเป็น "ชื่อตัวแปร / ข้อความ" เปล่า ๆ (ใส่ `as string` ได้) — ห้ามนิพจน์ เช่น `a ?? b`, `a || b`, ต่อข้อความ
 *    เพราะตัวแปลงโค้ด (SWC) เขียนนิพจน์ใหม่ แล้วคอมเมนต์ webpackIgnore หลุด → webpack สร้างตัวโหลดเอง → เว็บจริงพัง
 *    "Cannot find module '/vendor/…'" (เจอกับตัวแปลงรูปเป็นเส้น 2026-12-10 — ใน dev ไม่เห็น)
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..", "..");
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "__tests__" || name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) out.push(full);
  }
  return out;
}

describe("import() ของ public/vendor ต้องไม่ถูก webpack ยึด", () => {
  it("ทุก import(/* webpackIgnore */ …) รับตัวแปร/ข้อความเปล่าเท่านั้น", () => {
    const bad: string[] = [];
    let count = 0;
    for (const dir of ["app", "components", "lib"]) {
      for (const file of walk(path.join(ROOT, dir))) {
        const src = readFileSync(file, "utf8");
        for (const m of src.matchAll(/import\(\s*((?:\/\*[\s\S]*?\*\/\s*)+)([^;]*?)\)\s*(?:as\b|\)|;|\.|,)/g)) {
          if (!/webpackIgnore:\s*true/.test(m[1])) continue;
          count++;
          const arg = m[2].trim().replace(/^\(\s*/, "").replace(/\s*\)$/, "").replace(/\s+as\s+string$/, "").trim();
          if (!/^([A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*|"[^"]*"|'[^']*')$/.test(arg)) bad.push(`${path.relative(ROOT, file)}: import(… ${m[2].trim()})`);
        }
      }
    }
    expect(count).toBeGreaterThan(5);
    expect(bad).toEqual([]);
  });
});
