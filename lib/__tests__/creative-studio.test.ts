import { describe, it, expect } from "vitest";
import {
  canSetStatus, cleanProjectBody, cleanSizes, duplicateBody, filterProjects, sizesFromConfig,
  DEFAULT_STUDIO_SIZES, type StudioListRow,
} from "@/lib/creative-studio";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

describe("canSetStatus — ใครเปลี่ยนสถานะอะไรได้", () => {
  it("ทีมทั่วไปเลื่อน ร่าง → กำลังทำ → รอตรวจ ได้", () => {
    expect(canSetStatus("draft", "working", { approve: false }).ok).toBe(true);
    expect(canSetStatus("working", "review", { approve: false }).ok).toBe(true);
  });
  it("อนุมัติต้องมีสิทธิ์อนุมัติ", () => {
    expect(canSetStatus("review", "approved", { approve: false }).ok).toBe(false);
    expect(canSetStatus("review", "approved", { approve: true }).ok).toBe(true);
  });
  it("งานที่อนุมัติแล้ว คนไม่มีสิทธิ์ตีกลับไม่ได้", () => {
    expect(canSetStatus("approved", "working", { approve: false }).ok).toBe(false);
    expect(canSetStatus("approved", "working", { approve: true }).ok).toBe(true);
  });
  it("ส่งคอนเทนต์ได้เฉพาะงานที่อนุมัติแล้ว", () => {
    expect(canSetStatus("review", "sent", { approve: true }).ok).toBe(false);
    expect(canSetStatus("approved", "sent", { approve: true }).ok).toBe(true);
  });
});

describe("cleanSizes", () => {
  it("ต้องมีชื่อและขนาด 50–10000", () => {
    expect(cleanSizes([{ label: "", w: 1080, h: 1080 }]).ok).toBe(false);
    expect(cleanSizes([{ label: "x", w: 10, h: 1080 }]).ok).toBe(false);
  });
  it("key ซ้ำ/ว่าง ระบบตั้งให้ไม่ชนกัน", () => {
    const r = cleanSizes([{ label: "A", w: 1080, h: 1080 }, { label: "B", w: 1080, h: 1080 }]);
    expect(r.ok && r.sizes.map((s) => s.key)).toEqual(["s1080x1080", "s1080x1080_2"]);
  });
  it("ค่าใน ui_config เสีย/ว่าง = ใช้ค่าเริ่มต้น", () => {
    expect(sizesFromConfig(null)).toEqual(DEFAULT_STUDIO_SIZES);
    expect(sizesFromConfig({ sizes: [] })).toEqual(DEFAULT_STUDIO_SIZES);
  });
});

describe("cleanProjectBody", () => {
  it("สร้างใหม่ต้องมีชื่อ + ขนาดอย่างน้อย 1", () => {
    expect(cleanProjectBody({ name: "  " , sizes: DEFAULT_STUDIO_SIZES }, false).ok).toBe(false);
    expect(cleanProjectBody({ name: "A", sizes: [] }, false).ok).toBe(false);
    const r = cleanProjectBody({ name: " Holiday ", sizes: [DEFAULT_STUDIO_SIZES[0]], brand_id: "" }, false);
    expect(r.ok && r.patch).toMatchObject({ name: "Holiday", brand_id: null });
  });
  it("แก้บางช่อง ส่งเฉพาะช่องที่ส่งมา", () => {
    const r = cleanProjectBody({ note: "  " }, true);
    expect(r.ok && r.patch).toEqual({ note: null });
  });
  it("สินค้าที่ไม่ใช่ id ถูกปฏิเสธ · ซ้ำตัดออก", () => {
    expect(cleanProjectBody({ parent_sku_ids: ["abc"] }, true).ok).toBe(false);
    const r = cleanProjectBody({ parent_sku_ids: [U1, U1, U2] }, true);
    expect(r.ok && r.patch.parent_sku_ids).toEqual([U1, U2]);
  });
  it("สถานะแปลก ๆ ถูกปฏิเสธ", () => {
    expect(cleanProjectBody({ status: "done" }, true).ok).toBe(false);
  });
});

describe("duplicateBody", () => {
  it("สำเนาเริ่มเป็นร่าง ชื่อต่อท้าย (สำเนา) และจำต้นฉบับ", () => {
    const d = duplicateBody({ id: U1, name: "A", status: "approved", sizes: [], parent_sku_ids: [U2], approved_by: U2 });
    expect(d).toMatchObject({ name: "A (สำเนา)", status: "draft", duplicated_from: U1, parent_sku_ids: [U2] });
    expect(d).not.toHaveProperty("approved_by");
  });
});

describe("filterProjects", () => {
  const row = (p: Partial<StudioListRow>): StudioListRow => ({
    id: U1, name: "Holiday Sale", brand_id: U1, brand_name: "Louis Montini", status: "working", sizes: [],
    products: [{ id: U2, code: "TTM130", name: "กระเป๋า", image_key: null }], creative_task: { id: U2, task_no: "CT-0412", title: "แบนเนอร์" },
    cover_key: null, created_by: U1, created_by_name: null, note: null, updated_at: "", deleted_at: null, ...p,
  });
  it("ค้นจากรหัสสินค้า / เลขใบงาน ได้", () => {
    expect(filterProjects([row({})], { q: "ttm130" })).toHaveLength(1);
    expect(filterProjects([row({})], { q: "ct-0412" })).toHaveLength(1);
    expect(filterProjects([row({})], { q: "zzz" })).toHaveLength(0);
  });
  it("ของฉัน = คนสร้าง", () => {
    expect(filterProjects([row({ created_by: U2 })], { mineId: U1 })).toHaveLength(0);
  });
});
