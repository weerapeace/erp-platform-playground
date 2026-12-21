/** เลือกชิ้นที่จะผลิต (ไฟล์มีด · เลเซอร์ · ต้นทุน) — สูตรกลาง applyPartPick */
import { describe, expect, it } from "vitest";
import { applyPartPick, cleanPartPick, generateParts, partPickSkipped, partRows, templateDoc } from "@/lib/box-studio";
import { setLines } from "@/lib/box-nesting";

const g = generateParts(templateDoc("cross-divider"));

describe("เลือกชิ้น", () => {
  it("แบบแผ่นกั้นมีหลายชิ้น", () => { expect(g.parts.length).toBeGreaterThan(1); });
  it("ไม่เลือก = ตัวเดิม", () => {
    expect(applyPartPick(g, {})).toBe(g);
    expect(applyPartPick(g, null)).toBe(g);
    expect(applyPartPick(g, { [g.parts[0].code]: g.parts[0].perSet })).toBe(g);
  });
  it("ตัดชิ้นออก + ปรับจำนวน + นับชิ้นต่อชุดใหม่", () => {
    const [a, b] = g.parts;
    const gp = applyPartPick(g, { [a.code]: 0, [b.code]: 1, ghost: 3 });
    expect(gp.parts.find((p) => p.code === a.code)).toBeUndefined();
    expect(gp.parts.find((p) => p.code === b.code)?.perSet).toBe(1);
    expect(gp.piecesPerSet).toBe(gp.parts.reduce((s, p) => s + p.perSet, 0));
    expect(g.parts.find((p) => p.code === b.code)?.perSet).toBe(b.perSet); // ไม่แตะแบบเดิม
    expect(partRows(gp, 10).map((r) => r.code)).not.toContain(a.code);
    expect(setLines(gp).cut).toBeLessThan(setLines(g).cut); // ต้นทุนเส้นตัดลดตาม
  });
  it("ค่าแปลก ๆ ถูกตัด/ปัด + รายการชิ้นที่ไม่ครบ", () => {
    const [a, b] = g.parts;
    expect(cleanPartPick(g, { [a.code]: -2, [b.code]: 2.7, nope: 1 })).toEqual(b.perSet === 2 ? { [a.code]: 0 } : { [a.code]: 0, [b.code]: 2 });
    const sk = partPickSkipped(g, { [a.code]: 0 });
    expect(sk).toEqual([{ code: a.code, th: a.th, en: a.en, take: 0, of: a.perSet }]);
    expect(partPickSkipped(g, { [a.code]: a.perSet + 3 })).toEqual([]); // เอาเพิ่ม ไม่นับว่าขาด
  });
});
