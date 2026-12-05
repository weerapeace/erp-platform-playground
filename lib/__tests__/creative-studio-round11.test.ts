import { describe, expect, it } from "vitest";
import { EFFECT_CASES, EFFECT_GROUPS, autoScore, effectCase, effectLessonHref, effectPrompt, finalPass, scoreboard, type EffectRead } from "@/lib/creative-studio-effects";
import { EMPTY_RESULT, type RefAiResult, type RefZone } from "@/lib/creative-studio-refs";

const z = (o: Partial<RefZone>): RefZone => ({ t: "text", x: 0, y: 0, w: 0.5, h: 0.2, c: "", ...o } as RefZone);
const res = (o: Partial<RefAiResult>): RefAiResult => ({ ...EMPTY_RESULT, ...o });
const read = (o: Partial<EffectRead>): EffectRead => ({ id: Math.random().toString(36), n: 3, asset_id: "a3", model: "m1", result: EMPTY_RESULT, cost_thb: 0.2, auto_pass: false, hits: [], verdict: null, verdict_at: null, created_at: "2026-12-05T00:00:00Z", deleted_at: null, ...o });

describe("รอบ 11 — ชุดทดสอบเอฟเฟกต์ 50 แบบ", () => {
  it("มีครบ 50 ข้อ เลขไม่ซ้ำ กลุ่มถูก มี prompt", () => {
    expect(EFFECT_CASES.map((c) => c.n)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    for (const g of EFFECT_GROUPS) expect(EFFECT_CASES.filter((c) => c.g === g.key).length).toBe(g.to - g.from + 1);
    for (const c of EFFECT_CASES) {
      expect(c.prompt.length).toBeGreaterThan(20);
      expect(Object.keys(c.rule).length).toBeGreaterThan(0);
      expect(effectPrompt(c)).toContain("square 1:1");
    }
  });
  it("ลิงก์บทเรียน PS เฉพาะข้อ 24–50 · ขั้น = เลขข้อ − 23", () => {
    expect(effectLessonHref(23)).toBeNull();
    expect(effectLessonHref(24)).toMatch(/step=1$/);
    expect(effectLessonHref(50)).toMatch(/step=27$/);
  });
  it("ให้คะแนนจากเอฟเฟกต์ / ชั้น / ชนิดกล่อง / คำในคำอธิบาย", () => {
    expect(autoScore(effectCase(3)!, res({ zones: [z({ t: "headline", fx: ["outline"] })] })).pass).toBe(true);
    expect(autoScore(effectCase(3)!, res({ zones: [z({ t: "headline" })] })).pass).toBe(false);
    expect(autoScore(effectCase(24)!, res({ zones: [z({ t: "headline", layer: "back" })] })).hits).toContain("layer:back");
    expect(autoScore(effectCase(45)!, res({ zones: [z({ t: "barcode" })] })).pass).toBe(true);
    expect(autoScore(effectCase(11)!, res({ notes: "ตัวอักษรแบบโครเมียมสะท้อนแสง" })).pass).toBe(true);
    expect(autoScore(effectCase(25)!, res({ zones: [z({ t: "image", mask: "star" })] })).hits).toEqual(["mask:star"]);
    expect(autoScore(effectCase(1)!, res({ zones: [z({ t: "headline", spans: [{ s: "Sweet", font: "A" }, { s: "ie", font: "B" }] })] })).hits).toContain("spans");
    expect(autoScore(effectCase(32)!, res({ zones: [z({ t: "image" }), z({ t: "image" }), z({ t: "product" })] })).hits).toContain("images≥3");
  });
  it("คนตัดสินชนะคะแนนอัตโนมัติ", () => {
    expect(finalPass({ auto_pass: true, verdict: null })).toBe(true);
    expect(finalPass({ auto_pass: true, verdict: "fail" })).toBe(false);
    expect(finalPass({ auto_pass: false, verdict: "pass" })).toBe(true);
  });
  it("ตารางคะแนน: ผลล่าสุดต่อข้อต่อรุ่น · รูปที่เปลี่ยนแล้วไม่นับ", () => {
    const cases = [{ n: 3, asset_id: "a3", r2_key: null, note: null, updated_at: null }, { n: 30, asset_id: "new", r2_key: null, note: null, updated_at: null }];
    const reads = [
      read({ n: 3, auto_pass: false, created_at: "2026-12-05T01:00:00Z" }),
      read({ n: 3, auto_pass: true, created_at: "2026-12-05T02:00:00Z" }),
      read({ n: 30, asset_id: "old", auto_pass: true }),
      read({ n: 3, model: "m2", auto_pass: true, verdict: "fail", cost_thb: 1 }),
    ];
    const b = scoreboard(reads, cases);
    const m1 = b.find((x) => x.model === "m1")!, m2 = b.find((x) => x.model === "m2")!;
    expect(m1).toMatchObject({ tested: 1, passed: 1 });
    expect(m1.byGroup.A).toEqual({ tested: 1, passed: 1 });
    expect(m2).toMatchObject({ tested: 1, passed: 0, avg_thb: 1 });
    expect(b[0].model).toBe("m1");
  });
});
