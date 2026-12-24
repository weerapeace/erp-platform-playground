import { describe, expect, it } from "vitest";
import { ELEPHANT_COLORS, cleanAlbumNames, cleanElephants, nextElephantColor, cleanLinkInput, cleanReply, customerPhotos, expandAlbums, replyCounts } from "@/lib/sample-gallery";
import { sampleAlbumMark } from "@/lib/sample-images";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b", C = "00000000-0000-4000-8000-00000000000c", BR = "00000000-0000-4000-8000-0000000000ff";
const row = (id: string, name: string, parent: string | null) => ({ id, name, description: sampleAlbumMark(BR, parent), display_name: null, created_at: "2026-12-01T00:00:00Z", sort_order: null });

describe("sample gallery", () => {
  it("ช้าง: รับเฉพาะรหัสสี ไม่เกิน 8 ตัว · ไม่ได้ตั้ง = null แต่รายการว่าง = ไม่มีช้าง", () => {
    expect(cleanElephants(["#12395B", "red", 5, "#c9560f;x"])).toEqual(["#12395b"]);
    expect(cleanElephants(Array(20).fill("#111111"))).toHaveLength(8);
    expect(cleanElephants(undefined)).toBeNull();
    expect(cleanElephants([])).toEqual([]);
    expect(nextElephantColor([ELEPHANT_COLORS[0].color])).toBe(ELEPHANT_COLORS[1].color);
    expect(ELEPHANT_COLORS.map((c) => c.color)).toContain(nextElephantColor(ELEPHANT_COLORS.map((c) => c.color)));
  });
  it("ลิงก์ต้องมีอัลบั้ม · ชื่อว่างได้ · อัลบั้มซ้ำ/ค่าแปลกตัดทิ้ง", () => {
    expect(cleanLinkInput({ title: " ", album_ids: [A] })).toMatchObject({ title: null });   // ว่าง = ใช้ข้อความกลางของแบรนด์
    expect(cleanLinkInput({ title: "x", album_ids: ["bad"] })).toHaveProperty("error");
    expect(cleanLinkInput({ title: " งาน ", message: "", album_ids: [A, A, "bad"] })).toEqual({ title: "งาน", message: null, album_ids: [A], elephants: null });
  });
  it("คำตอบรับเฉพาะรูปในลิงก์ · ไม่มีอะไรเลย = null", () => {
    const allow = new Set(["p1", "p2"]);
    const r = cleanReply({ items: [{ photo_id: "p1", liked: true }, { photo_id: "p2", liked: false, note: " แก้หู " }, { photo_id: "other", liked: true }] }, allow)!;
    expect(r.items).toEqual([{ photo_id: "p1", liked: true, note: null }, { photo_id: "p2", liked: false, note: "แก้หู" }]);
    expect(replyCounts(r)).toEqual({ liked: 1, notes: 1 });
    expect(cleanReply({ items: [{ photo_id: "other", liked: true }], note: " " }, allow)).toBeNull();
    expect(cleanReply({ items: "x" }, allow)).toBeNull();
  });
  it("เลือกอัลบั้มแม่ = ได้อัลบั้มย่อยด้วย ไม่ซ้ำ · อัลบั้มที่ไม่ได้เลือกไม่หลุด", () => {
    const rows = [row(A, "แม่", null), row(B, "ลูก", A), row(C, "อื่น", null)];
    expect(expandAlbums(rows, [A, B]).map((a) => a.id)).toEqual([A, B]);
  });
  it("ลำดับเหมือนหน้า SAMPLE: ตามที่ลากจัด แล้วล่าสุดก่อน ไม่ใช่ลำดับที่ติ๊ก", () => {
    const r = (id: string, sort_order: number, day: string) => ({ ...row(id, "Product 1", null), sort_order, created_at: day });
    expect(expandAlbums([r(A, 1, "2026-12-24"), r(B, 0, "2026-12-01"), r(C, 0, "2026-12-17")], [A, B, C]).map((a) => a.id)).toEqual([C, B, A]);
  });
  it("เลือกทั้งแบรนด์ (แม่ + ลูก) = ลูกต่อท้ายแม่ ไม่ซ้ำ", () => {
    const rows = [row(A, "งานใหญ่", null), { ...row(B, "Product 1", A), created_at: "2026-12-20" }, { ...row(C, "Product 2", null), created_at: "2026-11-01" }];
    expect(expandAlbums(rows, [B, C, A]).map((a) => a.id)).toEqual([A, B, C]);
  });
  it("ชื่อรุ่น: ว่าง = ลบชื่อ · ใส่แต่อังกฤษใช้เป็นชื่อหลัก", () => {
    expect(cleanAlbumNames([])).toHaveProperty("error");
    expect(cleanAlbumNames([{ album_id: "x", name: "a" }])).toHaveProperty("error");
    expect(cleanAlbumNames([{ album_id: A, name: " กระเป๋า ", name_en: "" }, { album_id: B, name: "", name_en: "Tote" }, { album_id: C, name: " " }]))
      .toEqual([{ album_id: A, name: "กระเป๋า", name_en: null }, { album_id: B, name: "Tote", name_en: "Tote" }, { album_id: C, name: null, name_en: null }]);
  });
  it("ลูกค้าไม่เห็นรูปในถังขยะ และไม่ได้ชื่อไฟล์", () => {
    const p = { r2_key: "k", width: 1, height: 1, created_at: "2026-12-01", updated_at: null, sort_order: null };
    const out = customerPhotos([{ ...p, id: "1", status: "active" }, { ...p, id: "2", status: "trashed" }]);
    expect(out).toEqual([{ id: "1", key: "k", width: 1, height: 1 }]);
  });
});
