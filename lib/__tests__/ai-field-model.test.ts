import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { AI_MODEL_CHOICES, ECONOMY_MODEL } from "@/lib/ai-caption-models";

const price = (id: string) => AI_MODEL_CHOICES.find((m) => m.id === id)!.inPerM;
describe("เลือกรุ่นรายครั้งของปุ่ม AI คิด", () => {
  it("รุ่นประหยัดมีจริงในรายการกลาง และถูกกว่ารุ่นแนะนำ", () => {
    expect(AI_MODEL_CHOICES.some((m) => m.id === ECONOMY_MODEL)).toBe(true);
    expect(price(ECONOMY_MODEL)).toBeLessThan(price("claude-sonnet-5-5"));
  });
  it("API รับเฉพาะรุ่นประหยัด — ส่งรุ่นแพงมาไม่มีผล · ทุกการเรียก AI ใช้รุ่นที่เลือก", () => {
    const src = fs.readFileSync("app/api/ai/product-detail/route.ts", "utf8");
    expect(src).toContain("body.model === ECONOMY_MODEL ? ECONOMY_MODEL : null");
    expect(src).not.toContain("model, { request })");
  });
});

it("ป๊อปคิดรวมส่งรุ่นที่เลือกผ่านคำขอพื้นฐาน และไม่เขียนราคาตายตัวบนปุ่ม", () => {
  const src = fs.readFileSync("components/ai-product-detail/index.tsx", "utf8");
  expect(src).toContain("parent_id: parentId, model: ai.model");
  expect(src).not.toMatch(/t\("[^"]*~฿/);
});
