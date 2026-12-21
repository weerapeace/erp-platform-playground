/** Box Studio รอบ 2 — ขนาดชิ้นต่อแบบ · เส้นตัดปิด · พับ 0/50/100% (เทสต์รวมทุกแบบอยู่ใน box-templates.test.ts) */
import { describe, expect, it } from "vitest";
import { apply4, checkGeometry, generateParts, kitScene, templateDoc } from "@/lib/box-studio";

const body = (id: string) => { const d = templateDoc(id); return { d, g: generateParts(d) }; };
const close = (a: number, b: number, tol = 0.6) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe("ขนาดแผ่นคลี่ (สูตร)", () => {
  it("0204 ฝาปิดกลาง: กว้าง = ปีกกาว + 2W + 2D · สูง = H + 2 × W/2", () => {
    const { d, g } = body("fefco-0204"), p = d.parameters;
    close(g.body.w, p.G + 2 * p.W + 2 * p.D); close(g.body.h, p.H + p.W);
  });
  it("0203 ฝาทับเต็ม: ปีกนอกยาว = D", () => {
    const { d, g } = body("fefco-0203"), p = d.parameters;
    close(g.body.h, p.H + 2 * p.D);
  });
  it("ก้นล็อกลูกฟูก: ล่าง = ปีก 0.75D · บน = ปีก RSC", () => {
    const { d, g } = body("crash-lock-corr"), p = d.parameters;
    close(g.body.h, p.H + p.D / 2 + Math.max(p.D * 0.75, p.W * 0.5));
  });
  it("ปลอกสวม: สูงเท่าผนังพอดี ไม่มีฝา", () => {
    const { d, g } = body("sleeve"), p = d.parameters;
    close(g.body.h, p.H); close(g.body.w, p.G + 2 * p.W + 2 * p.D);
  });
  it("0422: ฐาน W × D อยู่กลาง · ผนังยาว 2 ชั้น", () => {
    const { d, g } = body("fefco-0422"), p = d.parameters;
    close(g.body.w, p.W + 2 * p.H);
    expect(g.body.h).toBeGreaterThan(p.D + 2 * (2 * p.H - p.t));
    expect(g.body.holes?.length).toBe(4);
  });
  it("0426: มีฝา + ลิ้นเสียบ + ผนังข้าง 2 ชั้น", () => {
    const { d, g } = body("fefco-0426"), p = d.parameters;
    close(g.body.w, p.W + 4 * p.H - 2 * p.t);
  });
  it("ถาด + ฝา: 2 ชิ้น ฝาใหญ่กว่าถาด 2(t + หลวม)", () => {
    const { d, g } = body("tray-lid"), p = d.parameters;
    expect(g.parts.map((x) => x.code)).toEqual(["body", "lid"]);
    const bw = g.parts[0].w - 2 * Math.max(p.H, 0), lw = g.parts[1].w - 2 * Math.max(p.lidH, 0);
    close(lw - bw, 2 * (p.t + p.lidClear));
    const off = { ...d, options: { ...d.options, lid: false } };
    expect(generateParts(off).parts.length).toBe(1);
  });
});

const R2 = ["fefco-0204", "fefco-0203", "crash-lock-corr", "sleeve", "fefco-0426", "fefco-0422", "tray-lid"];
describe.each(R2)("%s", (id) => {
  it("เส้นตัดปิด ไม่ตัดทับรอยพับ", () => {
    const { g } = body(id);
    expect(checkGeometry(g.parts)).toEqual([]);
  });
  it("พับ 0 / 50 / 100% ได้ค่าจริง · 0% แบนราบ", () => {
    const { d, g } = body(id);
    for (const pct of [0, 50, 100]) {
      const sc = kitScene(d, g, pct, 0);
      expect(sc.length).toBeGreaterThan(0);
      const pts = sc.flatMap((s) => s.poly.map((q) => apply4(s.m, [q[0], 0, q[1]])));
      expect(pts.flat().every(Number.isFinite)).toBe(true);
      if (pct === 0 && id !== "tray-lid") {
        // 0% = แบนราบ: ทุกจุดอยู่บนระนาบเดียว (± ความหนาที่ยกแผงซ้อน)
        const [a, b, c] = sc[0].poly.slice(0, 3).map((q) => apply4(sc[0].m, [q[0], 0, q[1]]));
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...nn);
        const dist = pts.map((q) => Math.abs((q[0] - a[0]) * nn[0] + (q[1] - a[1]) * nn[1] + (q[2] - a[2]) * nn[2]) / L);
        expect(Math.max(...dist)).toBeLessThan(d.parameters.t * 4 + 1);
      }
    }
  });
});
