import { describe, expect, it } from "vitest";
import { cleanLayPieces as cleanPieces, aiPrompt, cleanBags, layoutPieces, printAiResult, resizePieceTo, turnPiece, type LayPiece } from "@/lib/fabric-lay";

const rect = (w: number, h: number) => ({ k: "rect" as const, x: 0, y: 0, w, h });
const piece = (id: string, w: number, h: number, extra: Partial<LayPiece> = {}): LayPiece => ({ id, part: "other", name: id, shape: rect(w, h), count: 1, mirror: false, allow: 0, src: "rect", ...extra });

describe("resizePieceTo", () => {
  it("ยืดชิ้น + รูเจาะ + เส้นใน ตามสัดส่วน", () => {
    const r = resizePieceTo({ shape: rect(10, 20), holes: [{ k: "rect", x: 2, y: 2, w: 2, h: 2 }], inner: [[[5, 0], [5, 20]]] }, 20, 10)!;
    expect(r.shape).toMatchObject({ w: 20, h: 10 });
    expect(r.holes?.[0]).toMatchObject({ x: 4, y: 1, w: 4, h: 1 });
    expect(r.inner?.[0]).toEqual([[10, 0], [10, 10]]);
  });
  it("ขนาดเท่าเดิม/ผิด = null", () => {
    expect(resizePieceTo({ shape: rect(10, 20) }, 10, 20)).toBeNull();
    expect(resizePieceTo({ shape: rect(10, 20) }, 0, 20)).toBeNull();
    expect(resizePieceTo({ shape: rect(10, 20) }, 600, 20)).toBeNull();
  });
});

describe("piece.at (ตำแหน่งในไฟล์)", () => {
  it("เก็บ at ที่ถูกต้อง · ทิ้งค่าผิด", () => {
    const r = cleanPieces([{ ...piece("p1", 5, 5), at: [12.345, 3] }, { ...piece("p2", 5, 5), at: ["x", 1] }]);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value[0].at).toEqual([12.35, 3]); expect(r.value[1].at).toBeUndefined(); }
  });
});

describe("layoutPieces", () => {
  it("ชิ้นมี at วางตามไฟล์ (เลื่อนมุมบนซ้ายเป็น 0) · ชิ้นไม่มี at เรียงด้านล่าง", () => {
    const { laid } = layoutPieces([piece("a", 10, 10, { at: [100, 50] }), piece("b", 10, 10, { at: [130, 50] }), piece("c", 5, 5)]);
    const pos = Object.fromEntries(laid.map((l) => [l.p.id, [l.ox, l.oy]]));
    expect(pos.a).toEqual([0, 0]);
    expect(pos.b).toEqual([30, 0]);
    expect(pos.c[1]).toBeGreaterThan(10);
  });
  it("ไม่มี at เลย = เรียงเป็นแถวไม่ทับกัน", () => {
    const { laid } = layoutPieces([piece("a", 60, 10), piece("b", 60, 10)]);
    const [a, b] = laid;
    expect(b.oy > a.oy + 9 || b.ox >= a.ox + 60).toBe(true);
  });
});

describe("turnPiece", () => {
  it("หมุน 90° สลับกว้าง/ยาว + รูเจาะหมุนตาม · มุมกลับไป 0,0", () => {
    const r = turnPiece({ shape: rect(10, 4), holes: [{ k: "rect", x: 0, y: 0, w: 2, h: 1 }], inner: [[[0, 0], [10, 0]]] }, "cw");
    expect(r.shape).toMatchObject({ x: 0, y: 0, w: 4, h: 10 });
    // มุมซ้ายบนของชิ้นเดิม → มุมขวาบนหลังหมุนตามเข็ม
    expect(r.holes?.[0]).toMatchObject({ w: 1, h: 2 });
    expect(r.holes![0]).toMatchObject({ x: 3, y: 0 });
    expect(r.inner?.[0].map(([x, y]) => [Math.round(x), Math.round(y)])).toEqual([[4, 0], [4, 10]]);
  });
  it("หมุน cw แล้ว ccw = กลับที่เดิม · พลิก 2 ครั้ง = กลับที่เดิม", () => {
    const p = { shape: rect(10, 4), holes: [{ k: "rect" as const, x: 1, y: 1, w: 2, h: 1 }] };
    expect(turnPiece(turnPiece(p, "cw"), "ccw").holes?.[0]).toMatchObject({ x: 1, y: 1, w: 2, h: 1 });
    expect(turnPiece(p, "flip").holes?.[0]).toMatchObject({ x: 7, y: 1 });
    expect(turnPiece(turnPiece(p, "flip"), "flip").holes?.[0]).toMatchObject({ x: 1, y: 1 });
  });
});

describe("printAiResult (รูป AI ในใบตัด)", () => {
  const results = [{ key: "r1", image: "a.jpg" }, { key: "r2", image: "b.jpg", star: true }];
  it("ไม่เลือก = รูปดาว · เลือก = รูปนั้น · none = ไม่ใส่", () => {
    expect(printAiResult({ results })?.key).toBe("r2");
    expect(printAiResult({ results, print_ai: "r1" })?.key).toBe("r1");
    expect(printAiResult({ results, print_ai: "none" })).toBeNull();
    expect(printAiResult({ results: [] })).toBeNull();
  });
});

describe("สีเพ้นท์ขอบ (bag.edge)", () => {
  it("เก็บสีที่ถูกต้อง · ทิ้งสีผิด · คำสั่ง AI มีสีเพ้นท์", () => {
    const pid = "11111111-1111-4111-8111-111111111111";
    const ok = cleanBags([{ key: "b1", pattern_id: pid, label: "ใบ 1", color: "#4f46e5", edge: { color: "#3B2314", th: "น้ำตาลเข้ม", en: "dark brown" } }, { key: "b2", pattern_id: pid, label: "ใบ 2", color: "#4f46e5", edge: { color: "red" } }]);
    expect(ok.ok).toBe(true);
    if (ok.ok) { expect(ok.value[0].edge).toEqual({ color: "#3b2314", th: "น้ำตาลเข้ม", en: "dark brown" }); expect(ok.value[1].edge).toBeUndefined(); }
    const pr = aiPrompt({ bagName: "Birkin", fabricName: "ผ้า", views: ["ด้านหน้า"], lines: [], edge: { color: "#3b2314", th: "น้ำตาลเข้ม", en: "dark brown" } });
    expect(pr.en).toContain("edge-painted dark brown");
    expect(pr.th).toContain("เพ้นท์ขอบสีน้ำตาลเข้ม");
  });
});
