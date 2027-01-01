import { describe, expect, it } from "vitest";
import { matchCut, matchScene, sceneFromColor, type Px } from "@/lib/photo-harmonize";

/** กล่องหนังสีกลาง วางกลางภาพใส */
function box(w = 80, h = 80, pad = 16, c: [number, number, number] = [150, 60, 60]): Px {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = pad; y < h - pad; y++) for (let x = pad; x < w - pad; x++) data.set([...c, 255], (y * w + x) * 4);
  return { data, w, h };
}
const mean = (d: Uint8ClampedArray | Uint8Array, ch: number) => { let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { s += d[i + ch]; n++; } return s / n; };

describe("photo-harmonize", () => {
  it("ขนาดเท่าเดิม และไม่แก้ข้อมูลต้นฉบับ", () => {
    const p = box(), before = Array.from(p.data), r = matchCut(p, "#b3121b", "set");
    expect(r?.length).toBe(p.data.length);
    expect(Array.from(p.data)).toEqual(before);
  });
  it("พื้นใสยังใส", () => { const r = matchCut(box(), "#b3121b", "set")!; expect(r[3]).toBe(0); expect(r[(40 * 80 + 40) * 4 + 3]).toBe(255); });
  it("รูปที่ยังไม่ตัดพื้น หรือว่างทั้งรูป = ไม่ปรับ", () => {
    expect(matchCut(box(40, 40, 0), "#b3121b", "set")).toBeNull();
    expect(matchCut({ data: new Uint8ClampedArray(40 * 40 * 4), w: 40, h: 40 }, "#b3121b", "set")).toBeNull();
  });
  it("สีฉากต่างกัน สินค้าได้โทนต่างกัน: ฉากแดงแดงกว่าฉากเขียว", () => {
    const red = matchCut(box(), "#b3121b", "set")!, green = matchCut(box(), "#1f6b55", "set")!;
    expect(mean(red, 0) / mean(red, 1)).toBeGreaterThan(mean(green, 0) / mean(green, 1));
  });
  it("สินค้าไม่มืดหรือสว่างจนเสียสีเดิม", () => {
    for (const c of ["#b3121b", "#f0d6ae", "#1f6b55", "#2a1512"]) for (const lit of ["set", "air"] as const) {
      const r = matchCut(box(), c, lit)!, m = mean(r, 0);
      expect(m).toBeGreaterThan(150 * 0.6); expect(m).toBeLessThan(150 * 1.45);
    }
  });
  it("ไม่มีฝ้าขาวแต้มบนสินค้า: สีแดงยังอิ่มทุกจุด", () => {
    const r = matchCut(box(200, 200, 20, [170, 25, 25]), "#b3121b", "set")!; let worst = 9;
    for (let y = 40; y < 160; y++) for (let x = 40; x < 160; x++) { const i = (y * 200 + x) * 4; worst = Math.min(worst, r[i] / Math.max(1, r[i + 1])); }
    expect(worst).toBeGreaterThan(2.6);
  });
  it("ที่ว่างรอบรูปไม่เปลี่ยนผล", () => {
    const a = box(48, 48, 0), w = 48, full = { data: a.data, w, h: 48 }, r1 = matchScene(full, "#b3121b"), r2 = matchCut(box(80, 80, 16), "#b3121b", "set")!;
    const at = (d: Uint8ClampedArray, W: number, x: number, y: number) => d[(y * W + x) * 4];
    expect(Math.abs(at(r1, 48, 24, 24) - at(r2, 80, 40, 40))).toBeLessThanOrEqual(1);
  });
  it("ฉากจำลองใช้สีที่ให้ · รหัสสีผิดไม่พัง", () => { expect(sceneFromColor("#b3121b").data.length).toBe(64 * 64 * 4); expect(() => sceneFromColor("x")).not.toThrow(); });
});
