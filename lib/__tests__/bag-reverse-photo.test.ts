import { describe, expect, it } from "vitest";
import { cleanReverse } from "@/lib/bag-reverse";
import { TEMPLATES, templateOf } from "@/lib/bag-reverse-templates";
import { PHOTO_SYSTEM, clothTile, fromAi, fromMeasure, likeTemplates, measureBag, type Pixels } from "@/lib/bag-reverse-photo";

const W = 240, H = 240, make = (f: (x: number, y: number) => number[]): Pixels => { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...f(x, y), 255], (y * W + x) * 4); return { data, width: W, height: H }; };
const noise = (x: number, y: number) => ((x * 73 + y * 151) % 13) - 6, bg = (x: number, y: number) => [236, 234, 230].map((v) => v + noise(x, y) - (y / H) * 12);
/** กระเป๋ากว้าง 150 สูง 100 มุมโค้ง r · หูเป็นห่วง */
const bag = (r: number, handle = false) => make((x, y) => { const X = Math.abs(x - 120), Y = y - 90, cx = X - (75 - r), cy = Y < r ? r - Y : Y > 100 - r ? Y - (100 - r) : 0, hit = Y >= 0 && Y < 100 && X < 75 && !(cx > 0 && cy > 0 && Math.hypot(cx, cy) > r), d = Math.hypot(x - 120, y - 90), arc = handle && y < 90 && d > 40 && d < 48; return hit ? [150 + noise(x, y), 40, 50] : arc ? [40, 60, 120] : bg(x, y); });

describe("วัดกระเป๋าจากรูป", () => {
  it("ได้สัดส่วน มุม และสี", () => { const q = measureBag(bag(20))!; expect(q.ratio).toBeCloseTo(100 / 150, 1); expect(q.rt * 150).toBeGreaterThan(14); expect(q.rt * 150).toBeLessThan(26); expect(q.handle).toBe(0); expect(q.colour.slice(1, 3)).toBe("96"); });
  it("มุมเหลี่ยม = ไม่โค้ง · หูไม่นับเป็นตัวกระเป๋า และรู้สีหู", () => { expect(measureBag(bag(0.1))!.rb).toBe(0); const q = measureBag(bag(8, true))!; expect(q.ratio).toBeCloseTo(0.667, 1); expect(q.handle).toBeGreaterThan(0.2); expect(parseInt(q.accent.slice(5), 16)).toBeGreaterThan(90); });
  it("ปากบาน", () => { const q = measureBag(make((x, y) => (y > 60 && y < 190 && Math.abs(x - 120) < 80 - (y - 60) * 0.15 ? [40, 90, 60] : bg(x, y))))!; expect(q.flare).toBeGreaterThan(0.15); expect(q.flare).toBeLessThan(0.35); expect(q.rb).toBe(0); });
  it("พื้นรก ไม่มีของ หรือเต็มเฟรม = บอกว่าวัดไม่ได้", () => { expect(measureBag(make((x, y) => [(x * 97) % 255, (y * 61) % 255, (x * y) % 255]))).toBeNull(); expect(measureBag(make(bg))).toBeNull(); });
  it("ใบกลมต้องได้ทรงกลมมาก่อน · มีหูต้องได้ใบมีหู", () => { const q = measureBag(make((x, y) => (Math.hypot(x - 120, y - 120) < 80 ? [150, 60, 40] : bg(x, y))))!; expect(likeTemplates(q, 2).map((t) => t.key)).toContain("round"); });
  it("ใส่ความกว้างจริงแล้วได้ขนาดตามสัดส่วน ทุกแม่แบบ", () => { const q = measureBag(bag(20))!; for (const t of TEMPLATES) { const S = fromMeasure(q, t, 24); expect(cleanReverse(S)).toEqual(S); if (t.shape === "box") expect([t.key, S.P.W, Math.round(S.P.H)]).toEqual([t.key, 24, 16]); expect(S.col.body).toBe(q.colour); } });
});
describe("คำตอบของ AI", () => {
  const good = { is_bag: true, template: "camera", others: ["crossbody", "xx"], height: 0.7, depth: 0.3, corner_top: 0.1, corner_bottom: 0.1, colours: { body: "#AA3344", lining: null, zip: "#111111", strap: "#222222" }, metal: "gold", skin: "ph-nappa", pockets: [{ kind: "zip", x: 0, y: 0.5, w: 0.6, h: 0.4 }], hardware: [{ kind: "tassel", x: 0.3, y: 0.8, w: 0.1 }, { kind: "bomb" }], confidence: 0.8, notes_th: "ไม่เห็นด้านหลัง" };
  it("แปลงครบ ค่าแปลกถูกทิ้ง", () => { const r = fromAi(good, 20); expect(r).toMatchObject({ ok: true, confidence: 0.8, found: { pockets: 1, hardware: 1 } }); expect(r.S).toMatchObject({ shape: "box", P: { W: 20, H: 14, D: 6 }, col: { body: "#aa3344", zip: "#111111" }, hw: { zf: "gold" } }); expect(r.S.pk).toHaveLength(1); expect(r.S.ad.map((a) => a.kind)).toEqual(["tassel"]); expect(r.others.map((t) => t.key)).toEqual(["crossbody"]); expect(cleanReverse(r.S)).toEqual(r.S); });
  it("สัดส่วนที่วัดจากรูปชนะตัวเลขของ AI", () => { expect(fromAi(good, 24, measureBag(bag(20))).S.P.H).toBeCloseTo(16, 0); });
  it("คำตอบเสียไม่พัง", () => { for (const bad of [null, "x", {}, { template: "zzz", pockets: "a", hardware: [1, null], colours: [] }, { ...good, height: 1e9, depth: -4, hardware: Array(50).fill({ kind: "rivet", x: 9, y: 9 }) }]) { const r = fromAi(bad, 30); expect(cleanReverse(r.S)).toEqual(r.S); } expect(fromAi({}, 20).ok).toBe(false); });
  it("คำสั่งมีรหัสแม่แบบครบ", () => { for (const t of TEMPLATES) expect(PHOTO_SYSTEM).toContain(`${t.key} (`); expect(templateOf("camera")).toBeTruthy(); });
});
describe("แผ่นลายผ้า", () => {
  it("ขอบต่อกันสนิท และแสงเรียบขึ้น", () => {
    const src = make((x, y) => { const k = 0.6 + (x / W) * 0.7, v = 120 + (((x >> 2) + (y >> 2)) % 2) * 30; return [v * k, v * k * 0.8, v * k * 0.6]; }), out = clothTile(src), w = out.width, col = (q: Pixels, a: number, b: number) => { let s = 0, n = 0; for (let y = 0; y < q.height; y++) for (let x = a; x < b; x++) { s += q.data[(y * q.width + x) * 4]; n++; } return s / n; };
    expect(w).toBe(200); expect(Math.abs(col(out, 0, 8) - col(out, w - 8, w))).toBeLessThan(6); expect(Math.abs(col(out, 20, 40) - col(out, 150, 170))).toBeLessThan(Math.abs(col(src, 20, 40) - col(src, 150, 170)) / 3);
  });
});
