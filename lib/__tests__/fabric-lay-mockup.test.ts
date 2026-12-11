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
