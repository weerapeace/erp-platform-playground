import { describe, it, expect } from "vitest";
import { hugIconNode, iconHugSize, iconRoomOf, parseFlowScene } from "@/lib/flowchart";

// กรอบกล่องไอคอนพอดีไอคอน (เจ้าของเลือก 2026-12-10 แบบ B + ข้อ 2)
describe("กล่องไอคอนพอดีไอคอน", () => {
  it("ขนาดไอคอน = ด้านที่แคบกว่า หักขอบ / หักที่ชื่อ", () => {
    expect(iconRoomOf(96, 96, false)).toBe(88);
    expect(iconRoomOf(96, 104, true)).toBe(78);
    expect(iconRoomOf(140, 72, false)).toBe(64);
    expect(iconRoomOf(10, 10, false)).toBe(24);
  });
  it("กล่องกว้างเกิน → หดพอดี จุดกลางอยู่ที่เดิม", () => {
    const n = { position: { x: 100, y: 50 }, width: 140, height: 72, data: { label: "" } };
    const h = hugIconNode(n);
    expect(h.width).toBe(72); expect(h.height).toBe(72);
    expect(h.position.x + h.width / 2).toBe(170);
    expect(h.position.y + h.height / 2).toBe(86);
  });
  it("พอดีอยู่แล้ว = คืนตัวเดิม", () => {
    const n = { position: { x: 0, y: 0 }, width: 96, height: 96, data: { label: "" } };
    expect(hugIconNode(n)).toBe(n);
    expect(iconHugSize(96, 104, true)).toEqual({ w: 86, h: 104 });
  });
  it("เปิดกระดาน: หดเฉพาะกล่องไอคอน", () => {
    const s = parseFlowScene({ kind: "flowchart", nodes: [
      { id: "a", type: "icon", position: { x: 0, y: 0 }, width: 140, height: 72, data: { label: "", icon: "i:home" } },
      { id: "b", type: "step", position: { x: 0, y: 0 }, width: 140, height: 72, data: { label: "x" } },
    ], edges: [] })!;
    expect(s.nodes[0]).toMatchObject({ width: 72, height: 72, position: { x: 34, y: 0 } });
    expect(s.nodes[1]).toMatchObject({ width: 140, height: 72 });
  });
});
