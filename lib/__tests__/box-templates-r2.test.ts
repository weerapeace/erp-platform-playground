/** Box Studio รอบ 2 — ขนาดชิ้นต่อแบบ · เส้นตัดปิด · พับ 0/50/100% (เทสต์รวมทุกแบบอยู่ใน box-templates.test.ts) */
import { describe, expect, it } from "vitest";
import { apply4, checkGeometry, generateParts, kitScene, round, templateDoc, validateParameters } from "@/lib/box-studio";
import { cellWidths, dividerCenters, equalCenters, suggestCells } from "@/lib/box-templates/divider";
import { getTemplate } from "@/lib/box-templates";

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

describe("ชุด 2", () => {
  it("แผ่นกั้นไขว้ 3×3: แผ่นยาว 2 + สั้น 2 · ร่องครึ่งแผ่น · ยาวพอดีช่องในกล่องลบระยะเว้น", () => {
    const { d, g } = body("cross-divider"), p = d.parameters, c = 1;
    expect(g.parts.map((x) => [x.perSet, x.w])).toEqual([[2, p.W - 2 * c], [2, p.D - 2 * c]]);
    expect(g.parts.every((x) => x.h === p.H)).toBe(true);
    expect(g.parts[0].outline.length).toBe(4 + 4 * 2);
  });
  it("แผ่นกั้นไขว้ 4×1: มีแต่แผ่นสั้น 3 แผ่น · ช่องเล็กเกิน = error", () => {
    const d = templateDoc("cross-divider");
    (d.parameters as Record<string, number>).cols = 4; (d.parameters as Record<string, number>).rows = 1;
    const g = generateParts(d);
    expect(g.parts.length).toBe(1); expect(g.parts[0].perSet).toBe(3);
    (d.parameters as Record<string, number>).cols = 12; (d.parameters as Record<string, number>).rows = 12; d.parameters.W = 100;
    expect(validateParameters(d).some((x) => x.level === "error" && x.field === "cols")).toBe(true);
  });
  it("แผ่นกั้นไขว้ ช่องไม่เท่า: ร่องตามเส้นที่ลาก · จำนวนไม่ตรง = แบ่งเท่า", () => {
    const d = templateDoc("cross-divider"); const p = d.parameters;
    d.options.gridX = [60, 200]; d.options.gridZ = [70, 140];
    const g = generateParts(d);
    const long = g.parts[0], slotXs = long.outline.filter((q) => q[1] === 0).map((q) => q[0]);
    expect(slotXs).toContain(60 - 1 - Math.max(p.t + 0.5, 1) / 2);
    expect(dividerCenters({ L: 300, Wd: 200, Hd: 150, t: 3, cols: 3, rows: 3, clear: 1, xs: [60] }).xs).toEqual(equalCenters(300, 3, 3));
    expect(cellWidths(300, [60, 200], 3)).toEqual([58.5, 137, 98.5]);
  });
  it("แผ่นกั้นไขว้: รอยเว้านิ้ว + ถาดชั้นบน (แผ่นกั้นเตี้ยลง) · แนะนำช่องจากของ", () => {
    const d = templateDoc("cross-divider"); const P = d.parameters as Record<string, number>;
    P.finger = 10; P.trayH = 40;
    const g = generateParts(d);
    expect(validateParameters(d).filter((x) => x.level === "error")).toEqual([]);
    expect(g.parts.some((x) => x.code === "tray")).toBe(true);
    expect(g.parts[0].h).toBe(round(P.H - 40 - P.t - 1, 2));
    expect(g.parts[0].outline.length).toBeGreaterThan(4 + 4 * 2 + 3 * 10);
    expect(suggestCells(300, 200, 3, { a: 60, b: 40, n: 6 })).toMatchObject({ cols: 3, rows: 2, fits: true });
    expect(suggestCells(100, 100, 3, { a: 60, b: 60, n: 6 })?.fits).toBe(false);
  });
  it("ตัวเสริมแผ่นกั้นในกล่องทรงปลอก: คำนวณจากด้านในกล่อง", () => {
    const d = templateDoc("fefco-0204"); d.options.flags.div = true;
    const g = generateParts(d), p = d.parameters, dv = g.parts.filter((x) => x.code.startsWith("divider"));
    expect(dv.map((x) => x.perSet)).toEqual([1, 2]);   // ค่าเริ่ม 3 × 2 ช่อง
    close(dv[0].w, p.W - p.t - 2); close(dv[0].h, p.H - 2 * p.t - 1);
    expect(kitScene(d, g, 100, 0).filter((x) => x.code.startsWith("divider")).length).toBe(3 + 2 * 2);
  });
  it("RTE: ฝาบนติดผนังหลัง ฝาล่างติดผนังหน้า (สลับกัน)", () => {
    const { g } = body("rte-tuck");
    expect(g.body.creases.some((c) => c.panels.join() === "back,t-back")).toBe(true);
    expect(g.body.creases.some((c) => c.panels.join() === "front,b-front")).toBe(true);
  });
  it("หน้าต่าง + หูแขวน: เจาะช่องผนังหน้า · แผ่นใสเป็นชิ้นแยกมีวัสดุ · กล่องสูงขึ้นตามหู", () => {
    const d = templateDoc("rte-tuck"); d.options.flags.win = true; d.options.flags.hang = true;
    const g = generateParts(d);
    expect(g.body.panels.find((x) => x.id === "front")?.holes?.length).toBe(1);
    expect(g.parts.find((x) => x.code === "film")?.material).toBeTruthy();
    close(g.envelope[2], d.parameters.H + 2 * d.parameters.t + (d.parameters as Record<string, number>).hangH, 0.01);
  });
  it("ก้นล็อก 1-2-3 / อัตโนมัติ / ฝากาว: ก้นต่างกันตามแบบ", () => {
    expect(body("lock-123").g.body.panels.some((x) => x.id.startsWith("b-"))).toBe(true);
    expect(body("auto-lock").g.body.glue.length).toBeGreaterThanOrEqual(5);
    expect(body("seal-end").g.body.glue.length).toBe(3);
  });
});

describe("ชุด 3", () => {
  it("การ์ดคลัง \"มีหน้าต่าง\" / \"มีหูแขวน\" = กล่องฝาเสียบที่เปิดสวิตช์ไว้", () => {
    const pr = getTemplate("rte-tuck")!.presets ?? [];
    const win = pr.find((x) => x.id === "window")!.doc(), hang = pr.find((x) => x.id === "hang")!.doc();
    expect(win.options.flags.win).toBe(true);
    expect(validateParameters(win).filter((x) => x.level === "error")).toEqual([]);
    expect(hang.options.flags.hang).toBe(true); expect(hang.parameters.D).toBe(20);
    const g = generateParts(hang);
    expect(validateParameters(hang).filter((x) => x.level === "error")).toEqual([]);
    expect(checkGeometry(g.parts)).toEqual([]);
    expect(g.body.holes?.length).toBe(1);   // รูยูโร
  });
  it("กล่องหมอน: รอยพับโค้ง 4 เส้น (ท่อนละ 16) + รอยพับตรง 2 · ลิ้นปลายลึก = H/2 ทั้งสองข้าง", () => {
    const { d, g } = body("pillow-box"), p = d.parameters;
    expect(g.body.creases.length).toBe(4 * 16 + 2);
    close(g.body.h, p.W + p.H); close(g.body.w, p.G + 2 * p.D);
    expect(g.envelope[1]).toBeLessThan(p.D);   // ผิวโค้ง → กว้างจริงแคบกว่าหน้ากว้างบนแผ่น
  });
  it("กล่องหมอน: ป่องเกิน 55% ของหน้ากว้าง = error", () => {
    const d = templateDoc("pillow-box"); d.parameters.H = d.parameters.D * 0.6;
    expect(validateParameters(d).some((x) => x.level === "error" && x.field === "H")).toBe(true);
  });
  it("กล่องหิ้ว: หลังคา + หูหิ้วเจาะช่องมือ 2 ข้าง · กล่องสูงขึ้นตามหลังคา", () => {
    const { d, g } = body("gable-box");
    expect(g.body.panels.filter((x) => /^t-(front|back)-h$/.test(x.id) && x.holes?.length).length).toBe(2);
    expect(g.envelope[2]).toBeGreaterThan(d.parameters.H + (d.parameters as Record<string, number>).handleH);
  });
  it("ฉีกหน้า: เส้นปรุต่อเนื่องหน้า-ข้าง (ไม่ใช่เส้นตัด)", () => {
    const { g } = body("tear-display");
    expect((g.body.lines ?? []).filter((x) => x.kind === "perf").length).toBeGreaterThanOrEqual(3);
  });
  it("หกเหลี่ยม: ผนัง 6 · ฝาหกเหลี่ยมต่อผนัง · กว้าง 2 × ด้าน", () => {
    const { d, g } = body("hex-box");
    expect(g.body.panels.filter((x) => /^w\d$/.test(x.id)).length).toBe(6);
    expect(g.body.panels.find((x) => x.id === "t-w2")?.parent).toBe("w2");
    close(g.envelope[0], 2 * d.parameters.W + d.parameters.t, 0.01);
  });
});

const R2 = ["fefco-0204", "fefco-0203", "crash-lock-corr", "sleeve", "fefco-0426", "fefco-0422", "tray-lid", "cake-tray", "cross-divider", "rte-tuck", "lock-123", "auto-lock", "seal-end", "pillow-box", "gable-box", "tear-display", "hex-box"];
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
      if (pct === 0 && !["tray-lid", "cross-divider"].includes(id)) {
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
