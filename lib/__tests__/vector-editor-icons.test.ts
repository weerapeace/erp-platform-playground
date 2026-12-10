/**
 * ไอคอนทุกตัวที่ Vector Editor ใช้ ต้องมีในชุดไอคอนกลาง (lib/erp-icons) หรือทะเบียนความหมาย (lib/icon-registry)
 * กันบั๊ก "ปุ่มว่าง" แบบที่เคยเจอ (a57bde737 · ปุ่มจัดชิด/หมุน 2026-12-10) — ชื่อไอคอนที่ไม่มีในชุด = Icon วาดว่างเงียบ ๆ
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { erpIconDef } from "@/lib/erp-icons";
import { iconMeaning } from "@/lib/icon-registry";
import { EDITOR_TOOLS, EDITOR_PANELS } from "@/lib/vector-editor/registry";
import { STROKE_ALIGNS } from "@/lib/vector-editor/stroke-align";

const ROOT = path.resolve(__dirname, "../..");
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  const p = path.join(dir, d.name);
  return d.isDirectory() ? walk(p) : /\.(tsx|ts)$/.test(d.name) ? [p] : [];
});
// หน้าฟอนต์ (font-creator / fonts) ดูแลโดยเซสชันอื่น — ยังไม่รวม (มีไอคอน arrow-up/down/right ที่ยังไม่อยู่ในชุด)
const FILES = [...walk(path.join(ROOT, "components/vector-editor")), ...walk(path.join(ROOT, "app/design/vector")).filter((f) => !/[\\/](font-creator|fonts)[\\/]/.test(f)), path.join(ROOT, "lib/vector-editor/registry.ts")];
const ok = (k: string) => !!erpIconDef(k) || !!iconMeaning(k);

/** ชื่อไอคอนในโค้ด: icon="x" · icon: "x" · <Icon name="x"> · icon={a ? "x" : "y"} · ทูเพิล ["x-y", "ป้ายไทย"] (ชื่อมีขีด) */
function iconNames(src: string): string[] {
  const out = new Set<string>();
  for (const m of src.matchAll(/\b(?:icon|name)\s*[=:]\s*"([a-z0-9-]+)"/g)) out.add(m[1]);
  for (const m of src.matchAll(/\b(?:icon|name)=\{([^{}]*)\}/g)) for (const q of m[1].matchAll(/[?:]\s*\(?\s*"([a-z0-9-]+)"/g)) out.add(q[1]); // ผลของ ? : เท่านั้น (ไม่เอาค่าที่เอาไปเทียบ)
  for (const m of src.matchAll(/"([a-z]+(?:-[a-z0-9]+)+)",\s*"[^"]*[\u0E00-\u0E7F]/g)) out.add(m[1]);
  return [...out];
}

describe("ไอคอน Vector Editor มีครบในชุดกลาง", () => {
  it("เครื่องมือ + แผง ในทะเบียน", () => {
    const miss = [...EDITOR_TOOLS.map((t) => t.icon), ...EDITOR_PANELS.map((p) => p.icon)].filter((k) => k && !ok(k));
    expect(miss).toEqual([]);
  });
  it("ปุ่มตำแหน่งเส้น (นอก/กลาง/ใน)", () => {
    expect(STROKE_ALIGNS.map((a) => a.icon).filter((k) => !ok(k))).toEqual([]);
  });
  it("ทุกชื่อไอคอนในไฟล์ของตัวแก้ไข", () => {
    const miss: string[] = [];
    for (const f of FILES) for (const k of iconNames(fs.readFileSync(f, "utf8"))) if (!ok(k)) miss.push(`${path.relative(ROOT, f)}: ${k}`);
    expect(miss).toEqual([]);
  });
});
