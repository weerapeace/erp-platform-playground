import { describe, expect, it } from "vitest";
import { cleanBagViews, resolveRegions, type LayPiece } from "@/lib/fabric-lay";

const view = (regions: unknown) => ({ key: "v_front", label: "ด้านหน้า", image: "bags/a.jpg", pins: [], regions });
const R = { id: "m_1", piece: "p_a", name: "ตัวหน้า", part: "body", quad: [0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9], shade: 0.5 };

describe("ภาพจำลอง: พื้นที่ผ้าบนรูปกระเป๋า", () => {
  it("เก็บพื้นที่ที่ถูกต้อง · ปัดทศนิยม · ไม่มีพื้นที่ = ไม่ใส่ช่อง regions", () => {
    const r = cleanBagViews([view([{ ...R, quad: R.quad.map((v) => v + 0.000001), rot: 2 }])]);
    expect(r.ok && r.value[0].regions?.[0]).toMatchObject({ id: "m_1", shade: 0.5, rot: 2, quad: R.quad });
    const e = cleanBagViews([view([])]);
    expect(e.ok && "regions" in e.value[0]).toBe(false);
  });
  it("ทิ้งพื้นที่เสีย (มุมไม่ครบ/นอกรูปมาก/รหัสเสีย) · เงาเกินช่วงถูกบีบ", () => {
    const r = cleanBagViews([view([{ ...R, quad: [0, 0, 1, 1] }, { ...R, id: "m_2", quad: R.quad.map(() => 5) }, { ...R, id: "bad id" }, { ...R, id: "m_3", shade: 7 }])]);
    expect(r.ok && r.value[0].regions?.map((x) => x.id)).toEqual(["m_3"]);
    expect(r.ok && r.value[0].regions?.[0].shade).toBe(1);
  });
  it("จับคู่ชิ้น: รหัสตรงก่อน ไม่ตรง = ส่วน+ชื่อเดียวกัน (ไซส์อื่น) · ไม่เจอ = ข้าม", () => {
    const pcs = [{ id: "p_x", name: "ตัวหน้า", part: "body" }, { id: "p_y", name: "ฝา", part: "flap" }] as unknown as LayPiece[];
    const out = resolveRegions([R as never, { ...R, id: "m_2", piece: "p_z", name: "สาย", part: "strap" } as never], pcs);
    expect(out.map((x) => [x.id, x.hit.id])).toEqual([["m_1", "p_x"]]);
  });
});

describe("ภาพจำลอง: ดัดผ้าลง 4 มุม", () => {
  it("มุมทั้ง 4 + จุดกลาง (สี่เหลี่ยมเอียง) ตรงตำแหน่ง", async () => {
    const { homography, quadPx } = await import("@/components/fabric-lay/mockup");
    const P: [number, number][] = [[100, 30], [300, 60], [300, 270], [100, 240]];
    const H = homography(P);
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    expect(near(H(0, 0), P[0]) && near(H(1, 0), P[1]) && near(H(1, 1), P[2]) && near(H(0, 1), P[3])).toBe(true);
    // ขอบซ้าย-ขวาขนานแนวตั้ง → จุดกลางแนวนอนอยู่ x=200
    expect(Math.abs(H(0.5, 0.5)[0] - 200)).toBeLessThan(1e-6);
    // หมุนผ้า 1 ครั้ง = เริ่มที่มุมบนขวา
    expect(quadPx({ quad: [0, 0, 1, 0, 1, 1, 0, 1], rot: 1 }, 10, 10)[0]).toEqual([10, 0]);
  });
});

describe("ภาพจำลองแบบเลเยอร์ (ชื่อชั้น PSD)", () => {
  it("แยกหน้าที่จากชื่อชั้น", async () => {
    const { psdRoleOf } = await import("@/lib/fabric-lay");
    expect(psdRoleOf("piece-หน้า")).toEqual({ role: "piece", rest: "หน้า" });
    expect(psdRoleOf("ชิ้น A")).toEqual({ role: "piece", rest: "A" });
    expect(psdRoleOf("Shadow copy").role).toBe("shadow");
    expect(psdRoleOf("เงา").role).toBe("shadow");
    expect(psdRoleOf("light").role).toBe("light");
    expect(psdRoleOf("top").role).toBe("top");
    expect(psdRoleOf("photo").role).toBe("photo");
    expect(psdRoleOf("พื้น").role).toBe("photo");
    expect(psdRoleOf("basket").role).toBe("skip");
    expect(psdRoleOf("Layer 3").role).toBe("skip");
  });
  it("จับคู่ชิ้นด้วยตัวอักษร / ชื่อตรง / ชื่อมีคำนี้", async () => {
    const { matchPsdPiece } = await import("@/lib/fabric-lay");
    const ps = [{ id: "a", name: "ด้านหน้า" }, { id: "b", name: "ด้านข้าง" }];
    expect(matchPsdPiece("B", ps)).toBe("b");
    expect(matchPsdPiece("ด้านหน้า", ps)).toBe("a");
    expect(matchPsdPiece("ข้าง", ps)).toBe("b");
    expect(matchPsdPiece("หู", ps)).toBeNull();
  });
  it("cleanBagViews เก็บ mask + layers · ค่าเสียถูกทิ้ง", async () => {
    const { cleanBagViews } = await import("@/lib/fabric-lay");
    const r = cleanBagViews([{ key: "v1", label: "หน้า", image: "a.jpg", pins: [], regions: [{ id: "m1", piece: "p1", name: "x", part: "body", quad: [0, 0, 1, 0, 1, 1, 0, 1], shade: 0.5, mask: "fabric-lay/m.png" }], layers: { shadow: "s.png", top: "<bad>", k: 0.6 } }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value[0].regions?.[0].mask).toBe("fabric-lay/m.png");
    expect(r.value[0].layers).toEqual({ shadow: "s.png", k: 0.6 });
  });
});
