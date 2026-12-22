import { describe, expect, it } from "vitest";
import { carryMatches, clean3d, type Lay3dMesh } from "@/lib/fabric-lay-3d";

// โมเดลตอนเปิด (CLO kl25): ชิ้นเดิมขนาดเท่าเดิม ลำดับเดิม + ผ้าซับต่อท้าย → ใช้คู่ของตอนปิด
describe("carryMatches (โมเดลตอนเปิดกระเป๋า)", () => {
  const closed: Lay3dMesh[] = [
    { name: "a", area: 500, piece: "front", pname: "Front", by: "area" },
    { name: "b", area: 500 },                       // ชั้นคู่ (ยังไม่จับ)
    { name: "c", area: 300, piece: "fabric", fill: { kind: "plain", color: "#000000" } },
    { name: "d", area: 120, piece: "strap", rot: 1, flip: true },
  ];
  it("ชิ้นเดิมใช้คู่เดิม · ชิ้นใหม่ใช้ผลจับคู่ของไฟล์ใหม่", () => {
    const next: Lay3dMesh[] = [
      { name: "a", area: 502, piece: "back" },     // เดาผิด → ต้องได้ front ตามตอนปิด
      { name: "b", area: 501, piece: "back" },     // ตอนปิดไม่ได้จับ → ไม่จับเหมือนกัน
      { name: "c", area: 297 },
      { name: "d", area: 121 },
      { name: "lining", area: 900, piece: "lining1", by: "area" },
    ];
    const r = carryMatches(closed, next);
    expect(r.carried).toBe(4);
    expect(r.meshes[0]).toMatchObject({ piece: "front", same: 0 });
    expect(r.meshes[1].piece).toBeUndefined();
    expect(r.meshes[2]).toMatchObject({ piece: "fabric", same: 2, fill: { kind: "plain", color: "#000000" } });
    expect(r.meshes[3]).toMatchObject({ piece: "strap", rot: 1, flip: true, same: 3 });
    expect(r.meshes[4]).toMatchObject({ piece: "lining1" });
    expect(r.meshes[4].same).toBeUndefined();
  });
  it("ขนาดต่างเกิน 5% = ไม่นับเป็นชิ้นเดียวกัน", () => {
    const r = carryMatches(closed, [{ name: "x", area: 560 }]);
    expect(r.carried).toBe(0);
  });
  it("clean3d เก็บโมเดลตอนเปิด (ชั้นเดียว)", () => {
    const m = clean3d({ file: "a/b.json", scale: 100, meshes: [{ name: "a", area: 1 }], open: { file: "a/c.json", scale: 100, meshes: [{ name: "a", area: 1, same: 0 }], open: { file: "a/d.json", scale: 1, meshes: [] } } });
    expect(m?.open?.file).toBe("a/c.json");
    expect(m?.open?.meshes[0].same).toBe(0);
    expect(m?.open?.open).toBeUndefined();
  });
});
