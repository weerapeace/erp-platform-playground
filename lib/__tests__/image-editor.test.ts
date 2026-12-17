import { describe, expect, it } from "vitest";
import {
  FULL_RECT, GEO0, apply, bakeFilterSvg, clampAngle, contentSize, editorLayout, fillMethods, geoMatrix, inv, lineToAngle, mul, registerFillMethod, subscribeFillMethods,
  cloneStamp, isDataMask, mergeLook, paintMask, refineMask,
} from "@/lib/image-editor";

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("geoMatrix", () => {
  it("ไม่แปลง = เลื่อนให้กึ่งกลางเป็น 0,0", () => {
    const m = geoMatrix(200, 100, GEO0);
    const p = apply(m, { x: 0, y: 0 });
    close(p.x, -100); close(p.y, -50);
  });
  it("หมุนขวา 90 = มุมซ้ายบนไปอยู่ขวาบน", () => {
    const m = geoMatrix(200, 100, { ...GEO0, turns: 1 });
    const p = apply(m, { x: 0, y: 0 });   // (-100,-50) หมุน 90 ตามเข็ม → (50,-100)
    close(p.x, 50); close(p.y, -100);
  });
  it("กลับซ้าย-ขวา + ยืด", () => {
    const m = geoMatrix(200, 100, { ...GEO0, flipX: true, sx: 1.5 });
    const p = apply(m, { x: 0, y: 0 });
    close(p.x, 150); close(p.y, -50);
  });
  it("inv · m = เดิม", () => {
    const m = geoMatrix(300, 120, { turns: 3, flipX: true, flipY: false, angle: 12, sx: 1.2, sy: 0.8 });
    const q = apply(mul(inv(m), m), { x: 37, y: 91 });
    close(q.x, 37, 1e-6); close(q.y, 91, 1e-6);
  });
});

describe("contentSize", () => {
  it("หมุน 90 สลับกว้างสูง", () => {
    const c = contentSize(200, 100, { ...GEO0, turns: 1 }, false);
    close(c.w, 100); close(c.h, 200);
  });
  it("หมุนองศา: กรอบนอกใหญ่ขึ้น · ซ่อนมุม = เล็กลงแต่สัดส่วนเดิม", () => {
    const out = contentSize(200, 100, { ...GEO0, angle: 10 }, false);
    const inn = contentSize(200, 100, { ...GEO0, angle: 10 }, true);
    expect(out.w).toBeGreaterThan(200);
    expect(inn.w).toBeLessThan(200);
    close(inn.w / inn.h, 2, 1e-9);
  });
  it("กรอบในสุดอยู่ในรูปที่หมุนจริง (มุมทั้ง 4 กลับไปอยู่ในรูปเดิม)", () => {
    const g = { ...GEO0, angle: 17 };
    const inn = contentSize(300, 200, g, true);
    const back = inv(geoMatrix(300, 200, g));
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = apply(back, { x: (sx * inn.w) / 2, y: (sy * inn.h) / 2 });
      expect(p.x).toBeGreaterThan(-1e-6); expect(p.x).toBeLessThan(300 + 1e-6);
      expect(p.y).toBeGreaterThan(-1e-6); expect(p.y).toBeLessThan(200 + 1e-6);
    }
  });
});

describe("editorLayout", () => {
  const base = { imgW: 400, imgH: 200, geo: GEO0, hide: true, zoom: 1, ox: 0, oy: 0, rect: FULL_RECT, maxSide: 4000 };
  it("ตามรูปเดิม = ขนาดเดิม · มุมรูปตรงมุมกรอบ", () => {
    const L = editorLayout({ ...base, aspect: "orig" });
    expect([L.frameW, L.frameH, L.outW, L.outH]).toEqual([400, 200, 400, 200]);
    const p = apply(L.m, { x: 0, y: 0 });
    close(p.x, 0); close(p.y, 0);
  });
  it("1:1 = กรอบจัตุรัส รูปอยู่กลาง (เติมสีบนล่าง)", () => {
    const L = editorLayout({ ...base, aspect: "1:1" });
    expect([L.frameW, L.frameH]).toEqual([400, 400]);
    const p = apply(L.m, { x: 0, y: 0 });
    close(p.x, 0); close(p.y, 100);
  });
  it("กรอบอิสระ = ตัดตาม % · หมุน 90 คิดหลังหมุน (แบบเดียวกับ ImageFreeCropModal)", () => {
    const L = editorLayout({ ...base, geo: { ...GEO0, turns: 1 }, aspect: "free", rect: { x: 50, y: 25, w: 50, h: 50 } });
    expect([Math.round(L.frameW), Math.round(L.frameH)]).toEqual([100, 200]);
    // มุมซ้ายล่างของรูปเดิม (0,200) หลังหมุนขวา 90 = มุมซ้ายบนของรูปหลังหมุน → อยู่ที่ (-50%·200, -25%·400) ของกรอบ
    const p = apply(L.m, { x: 0, y: 200 });
    close(p.x, -100); close(p.y, -100);
  });
  it("บังคับสัดส่วนชนะกรอบอิสระ", () => {
    const L = editorLayout({ ...base, aspect: "free", lockAspect: 2 / 1 });
    close(L.frameW / L.frameH, 2);
  });
  it("ไม่เกิน maxSide", () => {
    const L = editorLayout({ ...base, aspect: "orig", maxSide: 100 });
    expect(Math.max(L.outW, L.outH)).toBe(100);
  });
});

describe("ตั้งตรงด้วยเส้น", () => {
  it("เส้นเอียงลง 10° → หมุนกลับ −10°", () => {
    const rad = (10 * Math.PI) / 180;
    close(lineToAngle({ x: 0, y: 0 }, { x: Math.cos(rad) * 100, y: Math.sin(rad) * 100 }), -10, 0.05);
  });
  it("เส้นเกือบตั้ง → ทำให้ตั้งตรง", () => {
    close(lineToAngle({ x: 0, y: 0 }, { x: 5, y: 100 }), 2.9, 0.05);
  });
  it("จำกัด ±45", () => { expect(clampAngle(60)).toBe(45); expect(clampAngle(-50)).toBe(-45); });
});

describe("วิธีเติมยางลบ (เพิ่มได้)", () => {
  it("มีวิธีเกลี่ยเป็นค่าเริ่ม และเติมพิกเซลที่ระบายจริง", async () => {
    const m = fillMethods()[0];
    expect(m.key).toBe("smooth");
    const w = 5, h = 5, d = new Uint8ClampedArray(w * h * 4).fill(200), mask = new Uint8Array(w * h);
    const c = (2 * w + 2) * 4; d[c] = 0; d[c + 1] = 0; d[c + 2] = 0; mask[2 * w + 2] = 1;
    await m.run(d, w, h, mask);
    expect(d[c]).toBeGreaterThan(150);
  });
  it("registerFillMethod เพิ่ม/แทนตาม key + แจ้งผู้ฟัง", () => {
    let n = 0;
    const off = subscribeFillMethods(() => { n++; });
    registerFillMethod({ key: "test-ai", th: "ทดสอบ", en: "Test", hintTh: "", hintEn: "", run: () => undefined });
    registerFillMethod({ key: "test-ai", th: "ทดสอบ 2", en: "Test 2", hintTh: "", hintEn: "", run: () => undefined });
    off();
    expect(n).toBe(2);
    expect(fillMethods().filter((x) => x.key === "test-ai")).toHaveLength(1);
    expect(fillMethods().find((x) => x.key === "test-ai")?.th).toBe("ทดสอบ 2");
  });
});

describe("bakeFilterSvg", () => {
  it("ไม่มีค่าแต่ง = null", () => { expect(bakeFilterSvg(undefined, "u", 100)).toBeNull(); expect(bakeFilterSvg({}, "u", 100)).toBeNull(); });
  it("ปรับสี = ฟิลเตอร์ SVG ล้วน (ไม่มี CSS function) · เงาไม่อบลงไฟล์", () => {
    const f = bakeFilterSvg({ adj: { sat: 30, contrast: 10, shadow: { color: "#000000", x: 1, y: 1, blur: 2, amount: 50 } } }, "uid1", 1000);
    expect(f?.filter).toBe("url(#uid1)");
    expect(f?.defs).toContain("saturate");
    expect(f?.defs).not.toContain("feOffset");
  });
});

describe("fillBox (กรอบที่ส่งให้วิธีเติม)", () => {
  it("ไม่มี context = ส่วนที่ลบ + ขอบ 6px", async () => {
    const { fillBox } = await import("@/lib/image-editor");
    expect(fillBox({ x: 100, y: 100, w: 20, h: 10 }, 1000, 800)).toEqual({ x: 94, y: 94, w: 32, h: 22 });
  });
  it("context 1.6 = จัตุรัสรอบส่วนที่ลบ ไม่หลุดขอบรูป", async () => {
    const { fillBox } = await import("@/lib/image-editor");
    const b = fillBox({ x: 0, y: 0, w: 300, h: 100 }, 1000, 800, 1.6);
    expect(b).toEqual({ x: 0, y: 0, w: 544, h: 544 });
    const c = fillBox({ x: 900, y: 700, w: 50, h: 50 }, 1000, 800, 1.6);
    expect(c.x + c.w).toBeLessThanOrEqual(1000); expect(c.y + c.h).toBeLessThanOrEqual(800); expect(c.w).toBe(256);
  });
});

describe("ตั้งขนาด/คุณภาพไฟล์ (ข้อ 2)", () => {
  it("exportSize ย่อตามด้านยาว ไม่ขยายเกินจริง", async () => {
    const { exportSize } = await import("@/lib/image-editor");
    expect(exportSize(2000, 1000, 1080)).toEqual({ w: 1080, h: 540 });
    expect(exportSize(800, 600, 1080)).toEqual({ w: 800, h: 600 });
    expect(exportSize(800, 600, 0)).toEqual({ w: 800, h: 600 });
  });
  it("encodeUnder ลดคุณภาพก่อน แล้วค่อยย่อ", async () => {
    const { encodeUnder } = await import("@/lib/image-editor");
    const enc = async (q: number, s: number) => new Blob([new Uint8Array(Math.round(1000 * q * s * s))]);
    const a = await encodeUnder(enc, { quality: 0.9, maxBytes: 700, lossy: true });
    expect(a.fit).toBe(true); expect(a.scale).toBe(1); expect(a.q).toBeLessThanOrEqual(0.7);
    const b = await encodeUnder(enc, { quality: 0.9, maxBytes: 300, lossy: true });
    expect(b.fit).toBe(true); expect(b.q).toBe(0.5); expect(b.scale).toBeLessThan(1);
    const c = await encodeUnder(enc, { quality: 1, maxBytes: 600, lossy: false });
    expect(c.q).toBe(1); expect(c.scale).toBeLessThan(1); expect(c.blob.size).toBeLessThanOrEqual(600);
  });
  it("isExportCfg กรองค่าแปลก", async () => {
    const { isExportCfg } = await import("@/lib/image-editor");
    expect(isExportCfg({ preset: "x", type: "image/gif", width: -5, quality: 9, maxMB: "a" })).toEqual({ preset: "orig", type: "auto", width: 0, quality: 1, maxMB: 0 });
  });
});

describe("cloneStamp (แปรงโคลน)", () => {
  // รูป 40×20: ซ้ายสว่าง 200 มีจุด 9 ตรงกลาง · ขวามืด 100 มีลาย (ช่องสลับ +20)
  const make = () => {
    const w = 40, h = 20, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, v = x < 20 ? 200 : 100 + ((x + y) % 2) * 20;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 9; }
    const m = new Float32Array(w * h);
    for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) m[y * w + x] = 1;
    return { w, h, d, m };
  };
  it("copy = คัดลอกลายจากต้นแบบตรง ๆ", () => {
    const { w, h, d, m } = make();
    cloneStamp(d, w, h, m, 20, 0, "copy", 4);
    expect(d[(9 * w + 9) * 4]).toBe(100 + ((29 + 9) % 2) * 20);
    expect(d[(9 * w + 10) * 4]).toBe(100 + ((30 + 9) % 2) * 20);
    expect(d[(2 * w + 2) * 4]).toBe(200);   // นอกส่วนที่ระบาย ไม่แตะ
  });
  it("blend = ได้ลายจากต้นแบบ แต่ความสว่างเข้ากับพื้นรอบ ๆ (ไม่มีจุดดำเหลือ)", () => {
    const { w, h, d, m } = make();
    cloneStamp(d, w, h, m, 20, 0, "blend", 4);
    const a = d[(9 * w + 9) * 4], b = d[(9 * w + 10) * 4];
    expect(Math.abs(b - a)).toBeGreaterThan(10);           // ยังเห็นลาย
    expect((a + b) / 2).toBeGreaterThan(185);              // สว่างเท่าพื้น 200
    expect((a + b) / 2).toBeLessThan(215);
  });
  it("ต้นแบบหลุดขอบรูป = ไม่แตะ", () => {
    const { w, h, d, m } = make();
    cloneStamp(d, w, h, m, 100, 0, "copy", 4);
    expect(d[(9 * w + 9) * 4]).toBe(9);
  });
});

describe("refineMask / paintMask (ลบพื้นหลัง)", () => {
  const raw = Uint8ClampedArray.from([0, 30, 128, 255, 255, 255]);
  it("shrink 0 + feather 0 = เหมือนเดิม", () => {
    expect(Array.from(refineMask(raw, 6, 1, 0, 0))).toEqual(Array.from(raw));
  });
  it("shrink ตัดขอบจางทิ้ง แต่ตัวสินค้ายังทึบ", () => {
    const r = refineMask(raw, 6, 1, 5, 0);
    expect(r[1]).toBe(0);
    expect(r[2]).toBeLessThan(128);
    expect(r[3]).toBe(255);
  });
  it("feather ทำขอบนุ่ม (ไล่ค่า) · ไม่แตะของเดิม", () => {
    const hard = Uint8ClampedArray.from([0, 0, 0, 255, 255, 255]);
    const r = refineMask(hard, 6, 1, 0, 1);
    expect(r[2]).toBeGreaterThan(0);
    expect(r[3]).toBeLessThan(255);
    expect(hard[2]).toBe(0);
  });
  it("paintMask keep = ทึบขึ้น · erase = ใสลง · นอกเส้นไม่แตะ", () => {
    const m = Uint8ClampedArray.from([0, 0, 255, 255]);   // 2×2
    const s = Uint8ClampedArray.from([255]);
    expect(Array.from(paintMask(m, 2, s, 1, 1, 0, 0, "keep"))).toEqual([255, 0, 255, 255]);
    expect(Array.from(paintMask(m, 2, s, 1, 1, 1, 1, "erase"))).toEqual([0, 0, 255, 0]);
    expect(Array.from(m)).toEqual([0, 0, 255, 255]);
  });
});

describe("bakeFilterSvg + มาสก์ชิ้นปรับ (ข้อ 9)", () => {
  const look = { pieces: [{ id: "a", kind: "hueSat" as const, fx: { light: 30 }, mask: { src: "data:image/png;base64,AAAA" } }] };
  it("ส่งขนาดมา = ใส่มาสก์ (feImage) · ไม่ส่ง = ทั้งรูปเหมือนเดิม", () => {
    expect(bakeFilterSvg(look, "u", 800, { w: 800, h: 600 })?.defs).toContain("feImage");
    expect(bakeFilterSvg(look, "u", 800)?.defs).not.toContain("feImage");
  });
  it("มาสก์ที่ไม่ใช่ data URL (r2: ของการ์ด) ไม่ใช้", () => {
    const r2 = { pieces: [{ ...look.pieces[0], mask: { src: "r2:x.png" } }] };
    expect(bakeFilterSvg(r2, "u", 800, { w: 800, h: 600 })?.defs).not.toContain("feImage");
    expect(isDataMask("r2:x.png")).toBe(false);
  });
});

describe("mergeLook — ใช้ค่ากับรูปอื่น (ข้อ 3)", () => {
  const src = { preset: "warm" as never, amt: 70, adj: { bright: 20, sat: 30 }, pieces: [{ id: "p", kind: "bc" as const, fx: { bright: 10 }, mask: { src: "data:image/png;base64,AA" } }] };
  const dst = { adj: { contrast: 5, hue: 40 } };
  it("แสงอย่างเดียว: เอา bright/ลบ contrast ที่ต้นทางไม่มี · สีของปลายทางคงเดิม", () => {
    expect(mergeLook(dst, src, { light: true, color: false })).toEqual({ adj: { hue: 40, bright: 20 } });
  });
  it("สีอย่างเดียว: ชุดสำเร็จ + sat + ชิ้นปรับ (ไม่เอามาสก์) · ลบ hue ที่ต้นทางไม่มี", () => {
    const r = mergeLook(dst, src, { light: false, color: true })!;
    expect(r.adj).toEqual({ contrast: 5, sat: 30 });
    expect(r.preset).toBe("warm"); expect(r.amt).toBe(70);
    expect(r.pieces?.[0].mask).toBeUndefined();
  });
  it("ทั้งคู่ + ต้นทางว่าง = ล้างค่าแต่ง", () => {
    expect(mergeLook(dst, undefined, { light: true, color: true })).toBeUndefined();
    expect(mergeLook(dst, src, { light: false, color: false })).toBe(dst);
  });
});
