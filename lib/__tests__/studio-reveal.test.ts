import { describe, expect, it } from "vitest";
import { tidyCut } from "@/lib/studio-reveal-cut";
import { EMPTY_ITEM, REVEAL_SIZES, cleanReveal, fitBag, placeItems, revealDuration, revealFrame, revealStill, revealSounds, sixItems, slotsFor, textMaxW, type RevealSize } from "@/lib/studio-reveal";

type R = { x0: number; y0: number; x1: number; y1: number };
const hit = (a: R, b: R) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const rect = ([x, y, m]: number[], w: number, h: number): R => { const r = fitBag(w, h, m); return { x0: x - r.w / 2, y0: y - r.h / 2, x1: x + r.w / 2, y1: y + r.h / 2 }; };

describe("จัดวาง 3–6 ใบ", () => {
  for (const size of Object.keys(REVEAL_SIZES) as RevealSize[]) for (const n of [3, 4, 5, 6])
    it(`${size} · ${n} ใบ ไม่ทับกัน ไม่ทับคำ ไม่ล้นขอบ`, () => {
      const S = REVEAL_SIZES[size], slots = slotsFor(size, n), half = textMaxW(n) / 2, text: R = { x0: 540 - half, x1: 540 + half, y0: S.cy - 183, y1: S.cy + 100 }, brand: R = { x0: 420, x1: 660, y0: S.brandY - 20, y1: S.brandY + 6 };
      expect(slots).toHaveLength(n);
      for (const [w, h] of [[2, 1], [1, 1], [3, 4], [4, 3]]) {   // กว้าง · จัตุรัส · สูง
        const all = slots.map((s) => rect(s, w, h));
        all.forEach((a, i) => { expect(a.x0).toBeGreaterThan(8); expect(a.x1).toBeLessThan(1072); expect(a.y0).toBeGreaterThan(40); expect(hit(a, text)).toBe(false); expect(hit(a, brand)).toBe(false); all.slice(i + 1).forEach((b) => expect(hit(a, b)).toBe(false)); });
      }
    });
});
describe("เวลา", () => {
  it("เริ่มเบลอ → เฉลยครบ → จบเบลอ ต่อวนได้", () => {
    for (const n of [3, 6]) for (const hold of [2, 6]) {
      const a = revealFrame(0, n, hold), m = revealFrame(revealStill(hold), n, hold), z = revealFrame(revealDuration(hold), n, hold);
      expect(a.bags.every((b) => b.blur === 1 && b.spin === 1)).toBe(true); expect(a.text * a.w1).toBe(0);
      expect(m.bags.every((b) => b.blur < 0.01 && b.spin === 0)).toBe(true); expect([m.w1, m.w2, m.text, m.barAlpha]).toEqual([1, 1, 1, 0]); expect(m.big).toBeGreaterThan(0.99);
      expect(z.bags.every((b) => b.blur === 1)).toBe(true); expect(z.text).toBe(0); expect(z.barAlpha).toBe(1);
    }
  });
  it("เสียงติ๊งครบทุกใบ", () => expect(revealSounds(6).filter((s) => s.kind === "ding")).toHaveLength(6));
});
describe("ลงช่อง", () => {
  const img = { ...EMPTY_ITEM, image_key: "a" };
  it("เลือกช่องไว้ + รูปเดียว = แทนช่องนั้น", () => expect(placeItems(sixItems([img, img]), 5, 1, 1)).toEqual({ at: [1], n: 5 }));
  it("หลายรูป = ลงช่องว่าง และเพิ่มจำนวนใบให้ ไม่เกิน 6", () => { expect(placeItems(sixItems([img]), 3, 0, 4)).toEqual({ at: [1, 2, 3, 4], n: 5 }); expect(placeItems(sixItems([img]), 5, null, 9).at).toEqual([1, 2, 3, 4, 5]); });
  it("ค่าผิดกลับเป็นค่าปกติ", () => { expect(cleanReveal(null)).toEqual({ n: 5, blur: 19, hold: 3 }); expect(cleanReveal({ n: 99, blur: 1, hold: 50 })).toEqual({ n: 6, blur: 6, hold: 6 }); });
});
describe("เก็บงานหลังตัดพื้น", () => {
  it("ทิ้งโลโก้มุมรูป เจาะช่องในหูหิ้ว เก็บตัวกระเป๋า", () => {
    const w = 60, h = 60, d = new Uint8ClampedArray(w * h * 4), set = (x: number, y: number, v: number, a = 255) => d.set([v, v, v, a], (y * w + x) * 4);
    for (let y = 20; y < 55; y++) for (let x = 15; x < 50; x++) set(x, y, 90);
    for (let y = 24; y < 34; y++) for (let x = 24; x < 40; x++) set(x, y, 255);
    for (let x = 2; x < 9; x++) for (let y = 2; y < 5; y++) set(x, y, 10);
    tidyCut(d, w, h, [255, 255, 255]);
    const a = (x: number, y: number) => d[(y * w + x) * 4 + 3];
    expect([a(4, 3), a(30, 28), a(20, 45), a(16, 21)]).toEqual([0, 0, 255, 255]);
  });
});
