/**
 * ป้ายราคาปุ่ม AI (ของกลาง) — กันลืม (ข้อ 6 ที่เจ้าของเลือก 2026-12-14)
 *   ฟีเจอร์ AI ทุกตัวในทะเบียน (lib/paid-services · ai_chat) ต้องมีป้าย <AiPriceTag k="…" /> ข้างปุ่ม
 *   ยกเว้นที่อยู่ในรายการ "ยังไม่ได้ใส่" (AI_PRICE_TAG_PENDING · ทยอยใส่) หรือ "ไม่มีปุ่ม" (AI_PRICE_NO_BUTTON)
 * เทสต์นี้ไม่ผ่าน = ทำปุ่ม AI ใหม่แล้วไม่ได้วางป้าย / ใส่ป้ายแล้วลืมเอาออกจากรายการรอ / รายการชี้ key ที่ไม่มีแล้ว
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PAID_SERVICES, callCostThb, perCallThb } from "@/lib/paid-services";
import { AI_PRICE_KIND, AI_PRICE_NO_BUTTON, AI_PRICE_TAG_PENDING, formatAiThb, shortModelLabel } from "@/lib/ai-price";

const ROOT = path.resolve(__dirname, "../..");
const SKIP = /[\\/](node_modules|__tests__|\.next)[\\/]/;
function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP.test(p + path.sep)) continue;
    if (e.isDirectory()) walk(p, out);
    else if (/\.tsx$/.test(e.name)) out.push(p);
  }
  return out;
}
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
/** key ที่มีป้ายวางจริงในหน้าจอ */
const TAGGED = new Set<string>();
for (const f of ["app", "components"].flatMap((d) => walk(path.join(ROOT, d)))) {
  for (const m of code(fs.readFileSync(f, "utf8")).matchAll(/<AiPriceTag\b[^>]*?\bk=["']([^"']+)["']/g)) TAGGED.add(m[1]);
}
const AI_KEYS = PAID_SERVICES.filter((s) => s.kind === AI_PRICE_KIND).map((s) => s.key);

describe("ป้ายราคาปุ่ม AI — กันลืม", () => {
  it("ทุกฟีเจอร์ AI มีป้ายราคา (หรืออยู่ในรายการรอ/ไม่มีปุ่ม)", () => {
    const missing = AI_KEYS.filter((k) => !TAGGED.has(k) && !AI_PRICE_TAG_PENDING.includes(k) && !AI_PRICE_NO_BUTTON.includes(k));
    expect(missing, 'ปุ่ม AI ต้องโชว์ราคา: วาง <AiPriceTag k="<key>" /> ข้างปุ่ม (components/ai-price-tag) · ไม่มีปุ่ม = ใส่ AI_PRICE_NO_BUTTON พร้อมเหตุผล').toEqual([]);
  });
  it("ใส่ป้ายแล้วต้องเอาออกจากรายการรอ (AI_PRICE_TAG_PENDING)", () => {
    expect(AI_PRICE_TAG_PENDING.filter((k) => TAGGED.has(k)), "เอา key เหล่านี้ออกจาก AI_PRICE_TAG_PENDING ใน lib/ai-price.ts").toEqual([]);
  });
  it("รายการรอ/ไม่มีปุ่ม/ป้ายในหน้า ชี้ key ที่มีจริงในทะเบียน · ไม่ซ้ำกัน", () => {
    const listed = [...AI_PRICE_TAG_PENDING, ...AI_PRICE_NO_BUTTON];
    expect(listed.filter((k) => !AI_KEYS.includes(k)), "key ไม่มีในทะเบียน (หรือไม่ใช่งาน AI)").toEqual([]);
    expect(listed.length, "key ซ้ำในรายการ").toBe(new Set(listed).size);
    expect([...TAGGED].filter((k) => !AI_KEYS.includes(k)), "<AiPriceTag k> ใช้ key ที่ไม่มีในทะเบียน").toEqual([]);
  });
  it("ปุ่ม AI ตั้งชื่อชิ้นส่วนตัวละคร = ที่แรกที่มีป้าย", () => {
    expect(TAGGED.has("ai.avatar_part_name")).toBe(true);
  });
});

describe("ราคาต่อครั้ง (perCallThb · ศูนย์ AI + ป้ายใช้ตัวเดียวกัน)", () => {
  // ข้อมูลจริง 2026-12-14: AI ตั้งชื่อชิ้นส่วน เฉลี่ย 371 คำเข้า / 111 คำออก · Claude Sonnet 5.5 · คิดระดับกลาง
  const hist = { in: 371, out: 111, source: "history" as const };
  it("ใช้จริงแล้ว = ไม่บวกเวลาคิดซ้ำ (เดิมโชว์ ฿0.61 ทั้งที่จริง ~฿0.044)", () => {
    const v = perCallThb("claude-sonnet-5-5", hist, "medium", { model: "claude-sonnet-5-5", effort: "medium" });
    expect(v).toBeCloseTo((371 * 72 + 111 * 360) / 1e6, 3);   // ราคา Sonnet ฿72/฿360 ต่อล้านคำ
    expect(perCallThb("claude-sonnet-5-5", hist)).toBe(v);    // ไม่ส่งระดับ = เท่ากัน (ไม่บวกเวลาคิดแอบ ๆ)
    expect(callCostThb("claude-sonnet-5-5", hist, "medium")).toBeGreaterThan(0.5);
  });
  it("ยังไม่เคยใช้ = บวกเผื่อเวลาคิดตามระดับ (เท่าเดิม)", () => {
    const est = { in: 600, out: 60, source: "estimate" as const };
    expect(perCallThb("gpt-5.4-mini", est, "medium")).toBe(callCostThb("gpt-5.4-mini", est, "medium"));
  });
  it("ดูราคาที่ระดับ/รุ่นอื่น = ปรับเฉพาะส่วนต่าง", () => {
    const same = perCallThb("gpt-5.4-mini", hist, "medium", { model: "gpt-5.4-mini", effort: "medium" });
    expect(perCallThb("gpt-5.4-mini", hist, "high", { model: "gpt-5.4-mini", effort: "medium" })).toBeGreaterThan(same);
    expect(perCallThb("gpt-5.4-mini", hist, "low", { model: "gpt-5.4-mini", effort: "medium" })).toBeLessThan(same);
    // ประวัติมาจากรุ่นที่ไม่คิดก่อนตอบ → เปลี่ยนไปรุ่นที่คิด = บวกเวลาคิดเพิ่ม
    expect(perCallThb("gpt-5.4-mini", hist, "medium", { model: "gpt-4.1-mini", effort: "medium" })).toBeGreaterThan(same);
  });
});

describe("ป้ายราคาปุ่ม AI — รูปแบบตัวเลข", () => {
  it("เงินแบบสั้น", () => {
    expect(formatAiThb(0)).toBe("฿0");
    expect(formatAiThb(0.0004)).toBe("<฿0.001");
    expect(formatAiThb(0.0583)).toBe("฿0.058");
    expect(formatAiThb(0.42)).toBe("฿0.42");
    expect(formatAiThb(12.345)).toBe("฿12.35");
    expect(formatAiThb(2500.4)).toBe("฿2,500");
    expect(formatAiThb(Number.NaN)).toBe("฿0");
  });
  it("ชื่อรุ่นสั้น", () => {
    expect(shortModelLabel("claude-sonnet-5-5")).toBe("Sonnet 5.5");
    expect(shortModelLabel("gpt-5.4-mini")).toBe("gpt-5.4-mini");
    expect(shortModelLabel("some-new-model")).toBe("some-new-model");
    expect(shortModelLabel(null)).toBe("");
  });
});
