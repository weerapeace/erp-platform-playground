import { describe, expect, it } from "vitest";
import { cleanPart, partStyle, styleDef, wallGlassFrom, isSlidingDoor, PART_STYLES, snapshotKey } from "@/lib/warehouse-layout";

describe("แบบประตู/หน้าต่าง/ผนัง (2026-12-10)", () => {
  it("ไม่ใส่แบบ = แบบแรกของชนิดนั้น · ชนิดที่ไม่มีแบบ = null", () => {
    expect(partStyle({ kind: "window", style: null })).toBe("sliding");
    expect(partStyle({ kind: "door", style: undefined })).toBe("hinged");
    expect(partStyle({ kind: "wall", style: "zzz" })).toBe("solid");
    expect(partStyle({ kind: "column", style: "glass" })).toBeNull();
  });
  it("cleanPart เก็บแบบที่รู้จักเท่านั้น", () => {
    expect(cleanPart({ kind: "door", style: "roller" }).style).toBe("roller");
    expect(cleanPart({ kind: "door", style: "louver" }).style).toBeNull();
    expect(cleanPart({ kind: "stairs", style: "glass" }).style).toBeNull();
    expect(cleanPart({ kind: "wall", style: "half_glass" }).style).toBe("half_glass");
  });
  it("ผนังกระจก: เต็ม = 0 · ครึ่งบน = 1 ม. · ทึบ = null", () => {
    expect(wallGlassFrom({ kind: "wall", style: "glass" })).toBe(0);
    expect(wallGlassFrom({ kind: "wall", style: "half_glass" })).toBe(1);
    expect(wallGlassFrom({ kind: "wall", style: null })).toBeNull();
  });
  it("ประตูม้วน/เลื่อนไม่มีบานกวาด · ขนาดตั้งต้นของแบบ", () => {
    expect(isSlidingDoor({ kind: "door", style: "roller" })).toBe(true);
    expect(isSlidingDoor({ kind: "door", style: "glass" })).toBe(false);
    expect(styleDef("window", "strip")).toMatchObject({ sill: 2, h: 0.5 });
    expect(PART_STYLES.door).toHaveLength(9);   // รอบ 4: บานคู่ · บานเลื่อน · หนีไฟ · ช่องโล่ง
    expect(isSlidingDoor({ kind: "door", style: "open" })).toBe(true);
    expect(PART_STYLES.window).toHaveLength(6);
  });
  it("เปลี่ยนแบบ = ผังนับว่าเปลี่ยน (จดเวอร์ชันได้)", () => {
    const p = { id: "a", floor_id: "f", kind: "door" as const, label: "", pos_x: 1, pos_y: 0, width: 1, depth: 0.2 };
    const a = snapshotKey({ racks: [], zones: [], parts: [p], items: [] });
    const b = snapshotKey({ racks: [], zones: [], parts: [{ ...p, style: "roller" }], items: [] });
    expect(a).not.toBe(b);
  });
});
