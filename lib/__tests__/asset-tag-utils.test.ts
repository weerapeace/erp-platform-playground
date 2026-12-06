import { describe, expect, it } from "vitest";
import { groupTags, similarTagGroups, sortTags, UNGROUPED_ID } from "@/components/asset-library/tag-utils";
import type { AssetTag, AssetTagGroup } from "@/app/api/assets/tags/route";

const tag = (id: string, name: string, count = 0, group_id: string | null = null): AssetTag => ({ id, name, count, group_id, color: null, aliases: [] });

describe("asset tag utils", () => {
  it("จับแท็กชื่อคล้ายกัน (ขีด/ขีดล่าง/วงเล็บ/png) แต่ไม่จับคำสั้น ๆ มั่ว", () => {
    const m = similarTagGroups([tag("a", "parent_skus"), tag("b", "parent-skuspng"), tag("c", "สินค้า"), tag("d", "สินค้า (SKU)"), tag("e", "สี"), tag("f", "สีแดง")]);
    expect(m.get("a")).toBeDefined();
    expect(m.get("a")).toBe(m.get("b"));
    expect(m.get("c")).toBe(m.get("d"));
    expect(m.has("e")).toBe(false);   // "สี" สั้นกว่า 4 ตัว → ไม่นับว่าอยู่ใน "สีแดง"
  });

  it("เรียงใช้บ่อย / ก-ฮ", () => {
    const list = [tag("a", "ข", 1), tag("b", "ก", 5), tag("c", "ค", 5)];
    expect(sortTags(list, "count").map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(sortTags(list, "az").map((x) => x.id)).toEqual(["b", "a", "c"]);
  });

  it("แบ่งกลุ่มตามลำดับ + ยังไม่จัดกลุ่มก่อนกลุ่มระบบ · ข้ามกลุ่มว่าง", () => {
    const groups: AssetTagGroup[] = [
      { id: "sys", name: "ระบบ", color: null, sort_order: 90, is_system: true },
      { id: "brand", name: "แบรนด์", color: null, sort_order: 10, is_system: false },
      { id: "empty", name: "ว่าง", color: null, sort_order: 20, is_system: false },
    ];
    const out = groupTags([tag("a", "x", 1, "sys"), tag("b", "y", 1, "brand"), tag("c", "z", 1, null), tag("d", "w", 1, "gone")], groups);
    expect(out.map((g) => g.group.id)).toEqual(["brand", UNGROUPED_ID, "sys"]);
    expect(out[1].tags.map((x) => x.id)).toEqual(["c", "d"]);   // กลุ่มที่ถูกลบไปแล้ว = ยังไม่จัดกลุ่ม
  });
});
