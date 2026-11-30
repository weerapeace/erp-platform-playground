import { describe, expect, it, vi } from "vitest";
import { AI_PARENT_EXTRA_FIELDS, OPTION_ID_TABLES, cleanDraftValues, cleanFieldsPatch, extraValueLabel } from "@/lib/ai-connect";

// ตัวโหลดรูป SKU ลูก = จำลอง (เทสต์เฉพาะลำดับ/ชนิดรูปของ Parent)
vi.mock("@/lib/sku-gallery-images", () => ({ loadSkuImagesByCode: async () => ({ "KC-02": ["s2.jpg"], "KC-01": ["s1a.jpg", "cover.jpg"] }) }));
import { loadParentImages, parentImageKeyGroups } from "@/lib/product-image-keys";

/** ฐานข้อมูลปลอมแบบง่าย: from(table) → คืนแถวตามตาราง/โมดูล ไม่สนตัวกรองอื่น */
function fakeAdmin(rows: Record<string, unknown[]>) {
  return {
    from(table: string) {
      let key = table;
      const q = {
        select: () => q, order: () => q, limit: () => q, in: () => q,
        eq: (col: string, v: unknown) => { if (col === "module") key = `${table}:${v}`; return q; },
        then: (res: (x: { data: unknown[] }) => unknown) => Promise.resolve({ data: rows[key] ?? [] }).then(res),
      };
      return q;
    },
  } as never;
}

describe("รูปสินค้าให้ AI (รายงาน KCPB018: แกลเลอรีหาย)", () => {
  const admin = fakeAdmin({
    erp_playground_attachments: [{ file_path: "g1.jpg", content_type: "image/jpeg" }, { file_path: "g2.jpg", content_type: "image/jpeg" }, { file_path: "doc.pdf", content_type: "application/pdf" }],
    "asset_usages:parent_sku": [{ asset_id: "a-old" }, { asset_id: "a-dup" }],
    "asset_usages:parent_sku_description": [{ asset_id: "a-desc" }],
    assets: [{ id: "a-old", r2_key: "old.jpg" }, { id: "a-dup", r2_key: "g1.jpg" }, { id: "a-desc", r2_key: "spec.jpg" }],
  });
  it("ปก → แกลเลอรี (ที่เก็บจริง + ของเดิม) → รายละเอียด → SKU ลูกเรียงรหัส · ไม่ซ้ำ · ข้ามไฟล์ที่ไม่ใช่รูป", async () => {
    const list = await loadParentImages(admin, "p1", "cover.jpg");
    expect(list.map((x) => `${x.kind}:${x.key}${x.sku ? `@${x.sku}` : ""}`)).toEqual([
      "cover:cover.jpg", "gallery:g1.jpg", "gallery:g2.jpg", "gallery:old.jpg", "desc:spec.jpg", "sku:s1a.jpg@KC-01", "sku:s2.jpg@KC-02",
    ]);
  });
  it("แบบกลุ่มเดิม (ป๊อป AI ใน ERP) ยังได้ parent/desc/sku + ตัดตามเพดาน", async () => {
    const g = await parentImageKeyGroups(admin, "p1", "cover.jpg", 5);
    expect(g.map((x) => x.group)).toEqual(["parent", "parent", "parent", "parent", "desc"]);
  });
});

describe("รอบ 4 ช่องสเปกที่เหลือ", () => {
  it("มีครบตามรายงาน + หมวดกลางสำหรับลงขาย", () => {
    const keys = AI_PARENT_EXTRA_FIELDS.map((f) => f.key as string);
    for (const k of ["platform_category_id", "custom_size", "handle_drop_cm", "strap_drop_cm", "strap_drop_max_cm", "show_weight", "engrave_mode", "parcel_size_id", "size_description_id", "special_description_id"])
      expect(keys).toContain(k);
    expect(OPTION_ID_TABLES.platform_category_id).toBe("platform_central_categories");
  });
  it("ตัวเลข/ใช่-ไม่ใช่/ข้อความ ทำความสะอาดถูก", () => {
    const { patch, rejected } = cleanFieldsPatch({ handle_drop_cm: "12.5", strap_drop_cm: 0, show_weight: false, custom_size: "  กว้าง 5 x สูง 13.5 ซม. ", engrave_mode: "optional" }, []);
    expect(patch).toEqual({ handle_drop_cm: "12.5", show_weight: "false", custom_size: "กว้าง 5 x สูง 13.5 ซม.", engrave_mode: "optional" });
    expect(rejected[0]).toContain("strap_drop_cm");
    expect(cleanFieldsPatch({ show_weight: "maybe" }, []).rejected[0]).toContain("show_weight");
    expect(cleanDraftValues({ show_weight: "true", parcel_size_id: "x" })).toEqual({ show_weight: "true", parcel_size_id: "x" });
  });
  it("ป้ายอ่านง่าย", () => {
    expect(extraValueLabel("engrave_mode", "none")).toBe("ไม่สลัก");
    expect(extraValueLabel("engrave_mode", null)).toBe("ไม่สลัก");
    expect(extraValueLabel("show_weight", "true", "en")).toBe("Show");
    expect(extraValueLabel("custom_size", "abc")).toBe("abc");
  });
});
