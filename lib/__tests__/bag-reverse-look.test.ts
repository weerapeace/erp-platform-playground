import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { cleanReverse, newReverse, reverseText, type PieceId, type ReverseState } from "@/lib/bag-reverse";
import { SHAPE_KEYS, type ShapeKey } from "@/lib/bag-reverse-kinds";
import { modelFor, type ShapeModel } from "@/lib/bag-reverse-shapes";
import { addPocket } from "@/lib/bag-reverse-pockets";
import { createShapeCloth } from "@/lib/bag-reverse-cloth-shapes";
import { LOOK_SETS, SKIN_CHOICES, applyLookSet, colourFor, fitStuff, skinFor, skinSlots, zipName } from "@/lib/bag-reverse-look";
import { GRAIN_STEPS, SKINS, grainText, grainToSlide, skinFile, slideToGrain } from "@/lib/surface-skins";
import { LOOK_TEX, cleanLook } from "@/lib/bag-look";
import { MATERIALS_3D } from "@/lib/fabric-lay";

const make = (k: ShapeKey) => { const S = newReverse(k); return { S, m: modelFor(() => S) }; };

describe("ผิววัสดุกลาง", () => {
  it("ทุกผิวมีไฟล์จริงทั้งใหญ่และเล็ก และทุกหน้าที่เลือกผิวเห็นครบ", () => {
    for (const s of SKINS) { expect(existsSync(`public${skinFile(s.key)}`)).toBe(true); expect(existsSync(`public${skinFile(s.key, true)}`)).toBe(true); expect(LOOK_TEX.some((x) => x.key === s.key)).toBe(true); expect(MATERIALS_3D.some((x) => x.tex.some((y) => y.key === s.key))).toBe(true); expect(SKIN_CHOICES.some((x) => x.key === s.key)).toBe(true); }
    expect(SKINS).toHaveLength(18); expect(SKIN_CHOICES).toHaveLength(20);
  });
  it("แถบขนาดลาย: ไปกลับได้ค่าเดิม และบอกขนาดจริง", () => {
    for (const g of [25, ...GRAIN_STEPS.map((x) => x.v), 400]) expect(Math.abs(slideToGrain(grainToSlide(g)) - g)).toBeLessThanOrEqual(2);
    expect(grainText("ph-croc", 100)!.th).toBe("เกล็ด ≈ 1.5 ซม."); expect(grainText("ph-saffiano", 200)!.en).toBe("Hatch ≈ 2.6 mm"); expect(grainText("", 100)).toBeNull();
  });
});
describe("หน้าตาของงานแกะ", () => {
  it("งานเก่า (ก่อนมีผิว/แสง/ซิปหลายชนิด) เปิดได้ ซิปตรงกับของเดิม", () => {
    const old = JSON.parse(JSON.stringify(newReverse("box"))); delete old.skin; delete old.light; delete old.hz.zipS; delete old.hw.zf; old.hw.zip = "z3";
    const S = cleanReverse(old); expect(S.hw.zip).toBe("coil"); expect(S.hz.zipS).toBe(3); expect(S.skin).toEqual({}); expect(S.light.mood).toBe("studio"); expect(zipName(S)[0]).toBe("ฟันไนลอน #3");
    old.hw.zip = "z5"; expect(cleanReverse(old).hz.zipS).toBe(5); old.hw.zip = "zi"; expect(cleanReverse(old).hz.zipS).toBe(3);
  });
  it("ตรวจผิวที่ส่งมา: คีย์แปลก สีผิด ค่าเกิน ถูกตัด และตรวจซ้ำได้ค่าเดิม", () => {
    const S = newReverse("box") as ReverseState; S.skin = { body: { tex: "ph-croc", gloss: 500, grain: 9999, col: "red" as string }, FO: { tex: "zzz", gloss: 10, grain: 100 }, F: { tex: "ph-duck", gloss: 10, grain: 50, photo: { key: "a/b.jpg", cm: 900 } } } as ReverseState["skin"]; (S.skin as Record<string, unknown>).evil = { tex: "ph-duck" };
    const c = cleanReverse(S); expect(c.skin.body).toEqual({ tex: "ph-croc", gloss: 100, grain: 400 }); expect(c.skin.FO!.tex).toBe(""); expect(c.skin.F!.photo).toEqual({ key: "a/b.jpg", cm: 60 }); expect("evil" in c.skin).toBe(false); expect(cleanReverse(c)).toEqual(c);
    expect(JSON.stringify(reverseText(c))).toContain("จระเข้");
  });
  it("ชิ้นที่ไม่ได้ตั้งเองใช้ผิวและสีของทั้งใบ", () => {
    const { S, m } = make("box"); S.skin.body = { tex: "ph-litchi", gloss: 40, grain: 100 }; S.skin.F = { tex: "ph-croc", gloss: 70, grain: 100, col: "#112233" };
    expect(skinFor(S, "B").tex).toBe("ph-litchi"); expect(skinFor(S, "F").tex).toBe("ph-croc"); expect(colourFor(S, "F")).toBe("#112233"); expect(colourFor(S, "G")).toBe(S.col.body); expect(skinSlots(m)).toEqual(expect.arrayContaining(["body", "F", "B", "G", "ZS"])); expect(skinSlots(m)).not.toContain("FO");
  });
  it("ชุดสำเร็จทุกชุดผ่านการตรวจโดยไม่เปลี่ยน และขนาดกระเป๋าคงเดิม", () => { for (const k of LOOK_SETS) { const { S } = make("pouch"), P = { ...S.P }; applyLookSet(S, k); expect(cleanReverse(S)).toEqual(S); expect(S.P).toEqual(P); } });
  it("บรรทัดอะไหล่บอกชนิดและเบอร์ซิป รวมตัวดึงของช่องที่เพิ่ม", () => {
    const { S, m } = make("tote"); addPocket(S, "zip"); addPocket(S, "zip"); S.hw.zip = "metal"; S.hz.zipS = 8;
    expect(m.supplies().find((s) => s.slot === "zip")!.name[0]).toBe("ฟันโลหะ #8"); expect(m.supplies().find((s) => s.slot === "pull")!.amount[0]).toBe("2 ชุด"); expect(m.rows().map((r) => r.slot)).toEqual(expect.arrayContaining(["zip", "pull"]));
  });
  it("หน้าแต่งกระเป๋าเดิมยังได้ค่าเดิม และรับผิวใหม่ได้", () => { const l = cleanLook({ parts: { body: { tex: "ph-python", grain: 350 } } }); expect(l.parts.body).toMatchObject({ tex: "ph-python", grain: 350 }); });
});
describe("ของข้างใน", () => {
  it("มือถือใส่ Tote ได้ แท็บเล็ตใส่ซองเล็กไม่ได้ และของไม่ทับกัน", () => {
    const a = make("tote"), all = fitStuff(a.S, a.m, ["phone", "wallet", "note", "bottle"]); expect(all.every((p) => p.ok)).toBe(true);
    for (const p of all) for (const q of all) if (p !== q) expect(Math.abs(p.x - q.x) >= (p.w + q.w) / 2 - 0.01 || Math.abs(p.z - q.z) >= (p.d + q.d) / 2 - 0.01).toBe(true);
    const b = make("pouch"); b.S.P.W = 15; b.S.P.H = 10; expect(fitStuff(b.S, b.m, ["tablet"])[0].ok).toBe(false); expect(fitStuff(b.S, b.m, ["bottle"])[0].ok).toBe(false);
  });
});
describe("รูดซิปเปิดปาก", () => {
  for (const k of SHAPE_KEYS.filter((x) => ["box", "pouch", "backpack"].includes(x))) it(`${k}: ปิด = เท่าเดิม · เปิด = สองข้างแยกจากกันแต่ตะเข็บยังติดกัน`, () => {
    const { m } = make(k), view = { open: 0, grav: 1 as const, ex: 0, zip: 0 }, c = createShapeCloth(m as unknown as ShapeModel, view); c.place(); for (let i = 0; i < 60; i++) c.step(); c.normals(); c.gape();
    const a = c.arc(), at = (u: number, sd: 1 | -1) => c.onRing(a.split - u * (a.total - a.low), 0.5, 0, sd), gap = (u: number) => at(u, 1)[2] - at(u, -1)[2]; expect(Math.abs(gap(0.4))).toBeLessThan(0.01); const shut = Array.from(c.X);
    view.zip = 1; c.gape(); expect(gap(0.5)).toBeGreaterThan(1.2); expect(Math.abs(gap(0))).toBeLessThan(0.05); expect(Math.abs(gap(1))).toBeLessThan(0.05); expect(Array.from(c.X)).toEqual(shut);
    const p = c.map3("F" as PieceId, 0, m.plate("F").h), near = Math.min(...Array.from({ length: 101 }, (_, i) => { const q = c.onRing(a.split - (i / 100) * (a.total - a.low), 0, 0, 1); return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); })); expect(near).toBeLessThan(0.8);
    view.zip = 0.5; c.gape(); expect(gap(0.3)).toBeGreaterThan(0.5); expect(Math.abs(gap(0.8))).toBeLessThan(0.01); for (const v of c.Dp) expect(Number.isFinite(v)).toBe(true);
  });
});
