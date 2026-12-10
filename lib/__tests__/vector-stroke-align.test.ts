// ตำแหน่งเส้น ด้านใน/กลาง/นอก — วาด/กรอบ/ส่งออก SVG/เปิดไฟล์ใหม่ได้ค่าเดิม
import { describe, expect, it } from "vitest";
import { buildExportSvg, collectDrawOps, opsBox } from "@/lib/vector-editor/export";
import { effectiveAlign, isClosedD, parseStrokeAlign, strokeOutset } from "@/lib/vector-editor/stroke-align";
import { prepareSvgPage } from "@/lib/vector-editor/import-svg";

const doc = (attrs: string, shape = `<rect x="10" y="10" width="40" height="20" ${attrs} data-vid="v1"/>`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100mm" height="100mm">${shape}</svg>`;
const S = `fill="#f00" stroke="#00f" stroke-width="4"`;

describe("ตำแหน่งเส้น", () => {
  it("รู้ว่าเส้นปิด/เปิด · เส้นเปิดใช้ได้แค่กึ่งกลาง", () => {
    expect(isClosedD("M0 0L10 0L10 10Z")).toBe(true);
    expect(isClosedD("M0 0L10 0L10 10Z M20 20 L30 30 z")).toBe(true);
    expect(isClosedD("M0 0L10 0L10 10")).toBe(false);
    expect(isClosedD("M0 0L10 0Z M5 5 L8 8")).toBe(false);
    expect(effectiveAlign("outside", false)).toBe("center");
    expect(effectiveAlign("inside", true)).toBe("inside");
    expect(parseStrokeAlign("weird")).toBe("center");
    expect([strokeOutset(4, "outside"), strokeOutset(4, "center"), strokeOutset(4, "inside")]).toEqual([4, 2, 0]);
  });

  it("กรอบ: นอก = โตเต็มความหนา · กลาง = ครึ่ง · ใน = เท่ารูปทรง (แบบ Illustrator)", () => {
    const box = (a: string) => opsBox(collectDrawOps(doc(`${S} ${a}`)).ops)!;
    expect(box("")).toEqual({ x: 8, y: 8, w: 44, h: 24 });
    const o = box(`data-stroke-align="outside"`);
    expect([o.x, o.y, o.w, o.h].map((v) => Math.round(v * 1000) / 1000)).toEqual([6, 6, 48, 28]);
    const i = box(`data-stroke-align="inside"`);
    expect([i.x, i.y, i.w, i.h].map((v) => Math.round(v * 1000) / 1000)).toEqual([10, 10, 40, 20]);
  });

  it("วาด/PDF: ใน/นอก = พื้นปกติ + เส้นหนา 2 เท่าที่ตัดด้วยรูปทรง", () => {
    const ops = collectDrawOps(doc(`${S} data-stroke-align="inside"`)).ops;
    expect(ops).toHaveLength(2);
    expect(ops[0]).toMatchObject({ kind: "path", stroke: null });
    expect(ops[1]).toMatchObject({ kind: "path", fill: null, strokeWidth: 8 });
    expect((ops[1] as { clips: unknown[] }).clips).toHaveLength(1);
    const out = collectDrawOps(doc(`${S} data-stroke-align="outside"`)).ops;
    expect((out[1] as { clips: { evenOdd: boolean }[] }).clips[0].evenOdd).toBe(true);
  });

  it("ส่งออก SVG: แตกเป็นพื้น + เส้นที่ตัดด้วย clipPath · ไม่มี attribute ภายในติดไป · กรอบตรง", () => {
    const { svg, box } = buildExportSvg(doc(`${S} data-stroke-align="outside"`), { onlyVids: ["v1"], mmPerUnit: 1 });
    expect(svg).toContain("<clipPath");
    expect(svg).toMatch(/clip-rule="evenodd"/);
    expect(svg).toMatch(/style="stroke:none"/);
    expect(svg).toMatch(/style="fill:none;stroke-width:8" clip-path="url\(#ve-sa-1\)"/);
    expect(svg).not.toContain("data-stroke-align");
    expect([box.x, box.y, box.w, box.h].map((v) => Math.round(v * 1000) / 1000)).toEqual([6, 6, 48, 28]);
    expect(svg).toContain(`viewBox="6 6 48 28"`);
  });

  it("เส้นปลายเปิดตั้งด้านนอกไว้ = ส่งออกแบบกึ่งกลางตามเดิม", () => {
    const { svg } = buildExportSvg(doc("", `<path d="M10 10L50 10" stroke="#000" stroke-width="2" fill="none" data-stroke-align="outside" data-vid="v1"/>`), { mmPerUnit: 1 });
    expect(svg).not.toContain("clipPath");
    expect(svg).toContain(`d="M10 10L50 10"`);
  });

  it("เปิดไฟล์ .svg ที่บันทึกไว้ใหม่ = ตำแหน่งเส้นเดิม", () => {
    const p = prepareSvgPage(doc(`${S} data-stroke-align="inside"`), { page: 1 } as never);
    expect(p.svg).toContain(`data-stroke-align="inside"`);
  });
});
