import { describe, expect, it } from "vitest";
import { followStacks, stackBaseAt, stackClash, stackCode, stackFits, stackPlace } from "@/lib/warehouse-stack";

type Rk = { id: string; floor_id: string; pos_x: number; pos_y: number; width: number; depth: number; parked?: boolean; wheels?: unknown; stack_on?: string | null; stack_align?: "center" | "front" | "back" | "left" | "right" | null };
const R = (id: string, o: Partial<Rk> = {}): Rk => ({ id, floor_id: "F", pos_x: 0, pos_y: 0, width: 3, depth: 1, ...o });

describe("ชั้นซ้อน", () => {
  it("รับได้เมื่อเล็กกว่า · ชั้นล่างมีชั้นบนแล้ว/ติดล้อ/ชั้นซ้อนต่อ = ไม่ได้", () => {
    const base = R("B"), small = R("S", { width: 1.5, depth: 1.2 }), big = R("X", { width: 4 });
    expect(stackFits(base, R("S", { width: 1, depth: 0.8 }), [base])).toBe(true);
    expect(stackFits(base, small, [base])).toBe(false);   // ด้านสั้น 1.2 > ด้านสั้นของชั้นล่าง 1
    expect(stackFits(base, big, [base])).toBe(false);
    const top = R("T", { width: 1, depth: 0.5, stack_on: "B" });
    expect(stackFits(base, R("U", { width: 1, depth: 0.5 }), [base, top])).toBe(false);   // 1 ตัวต่อชั้นล่าง
    expect(stackFits(top, R("U", { width: 0.5, depth: 0.5 }), [base, top])).toBe(false);   // ไม่ซ้อน 3 ชั้น
    expect(stackFits(R("W", { wheels: { on: true } }), R("U", { width: 1, depth: 0.5 }), [])).toBe(false);
  });
  it("หันด้านยาวตามชั้นล่าง + ชิดด้าน", () => {
    const base = R("B", { pos_x: 2, pos_y: 5, width: 1, depth: 3 });   // ชั้นล่างวางแนวตั้ง
    expect(stackPlace(base, { width: 2, depth: 0.5 }, "center")).toEqual({ pos_x: 2.25, pos_y: 5.5, width: 0.5, depth: 2 });
    expect(stackPlace(base, { width: 2, depth: 0.5 }, "left").pos_y).toBe(5);
    expect(stackPlace(base, { width: 2, depth: 0.5 }, "right").pos_y).toBe(6);
    const h = R("H", { width: 3, depth: 1 });
    expect(stackPlace(h, { width: 1, depth: 0.5 }, "front")).toEqual({ pos_x: 1, pos_y: 0.5, width: 1, depth: 0.5 });
    expect(stackPlace(h, { width: 1, depth: 0.5 }, "back").pos_y).toBe(0);
  });
  it("ย้ายชั้นล่าง = ชั้นบนตาม · ชั้นล่างหาย/ไปที่พัก = ชั้นบนลงพื้น", () => {
    const t = { racks: [R("B", { pos_x: 4, pos_y: 4 }), R("T", { width: 1, depth: 0.5, stack_on: "B", stack_align: "center" })] };
    const a = followStacks(t);
    expect(a.racks[1]).toMatchObject({ pos_x: 5, pos_y: 4.25 });
    expect(followStacks(a)).toBe(a);   // ไม่เปลี่ยน = คืนตัวเดิม
    const b = followStacks({ racks: [R("B", { parked: true }), t.racks[1]] });
    expect(b.racks[1].stack_on).toBeNull();
    expect(followStacks({ racks: [t.racks[1]] }).racks[0].stack_on).toBeNull();
  });
  it("ปล่อยบนชั้นวาง = หาชั้นล่าง · รหัสแนะนำ · เตือนชน", () => {
    const base = R("B"), top = R("T", { width: 1, depth: 0.5, pos_x: 9, pos_y: 9 });
    expect(stackBaseAt(top, 1, 0.2, [base, top])?.id).toBe("B");
    expect(stackBaseAt(top, 5, 5, [base, top])).toBeNull();
    expect(stackCode("HK-01", ["HK-01-TOP"])).toBe("HK-01-TOP2");
    const c = stackClash(3.4, base, [{ pos_x: 1, pos_y: 0, width: 0.5, depth: 0.5, elev: 3, name: "โคมไฟ" }, { pos_x: 8, pos_y: 8, width: 1, depth: 1, elev: 2, name: "ไกล" }]);
    expect(c).toEqual({ top: 3.4, tall: true, hits: ["โคมไฟ"] });
  });
});

describe("ชั้นซ้อนในตัวเลือกช่อง/รอบนับ/ค้นของ", () => {
  it("ชื่อที่เก็บบอกว่าเป็นชั้นซ้อนบนชั้นไหน", async () => {
    const { holderOf } = await import("@/lib/warehouse-layout");
    const tree = { racks: [{ ...R("B"), code: "HK-01", levels: 3, bins: 3 }, { ...R("T", { stack_on: "B" }), code: "HK-01-TOP", levels: 2, bins: 2 }], items: [] } as never;
    expect(holderOf(tree, "T")).toMatchObject({ title: "ชั้นซ้อน HK-01-TOP (บน HK-01)", stackedOn: "HK-01" });
    expect(holderOf(tree, "B")?.title).toBe("ชั้นวาง HK-01");
  });
});
