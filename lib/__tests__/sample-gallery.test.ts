import { describe, expect, it } from "vitest";
import { cleanLinkInput, cleanReply, customerPhotos, expandAlbums, replyCounts } from "@/lib/sample-gallery";
import { sampleAlbumMark } from "@/lib/sample-images";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b", C = "00000000-0000-4000-8000-00000000000c", BR = "00000000-0000-4000-8000-0000000000ff";
const row = (id: string, name: string, parent: string | null) => ({ id, name, description: sampleAlbumMark(BR, parent), display_name: null, created_at: "2026-12-01T00:00:00Z", sort_order: null });

describe("sample gallery", () => {
  it("ลิงก์ต้องมีชื่อและอัลบั้ม · อัลบั้มซ้ำ/ค่าแปลกตัดทิ้ง", () => {
    expect(cleanLinkInput({ title: " ", album_ids: [A] })).toHaveProperty("error");
    expect(cleanLinkInput({ title: "x", album_ids: ["bad"] })).toHaveProperty("error");
    expect(cleanLinkInput({ title: " งาน ", message: "", album_ids: [A, A, "bad"] })).toEqual({ title: "งาน", message: null, album_ids: [A] });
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
  it("ลูกค้าไม่เห็นรูปในถังขยะ และไม่ได้ชื่อไฟล์", () => {
    const p = { r2_key: "k", width: 1, height: 1, created_at: "2026-12-01", updated_at: null, sort_order: null };
    const out = customerPhotos([{ ...p, id: "1", status: "active" }, { ...p, id: "2", status: "trashed" }]);
    expect(out).toEqual([{ id: "1", key: "k", width: 1, height: 1 }]);
  });
});
