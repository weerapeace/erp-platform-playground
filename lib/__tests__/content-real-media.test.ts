import { describe, expect, it } from "vitest";
import { addMedia, applyEdit, attachmentBody, diffMedia, mediaFromAttachments, mediaFromLibrary, mediaWarnings, putBack, remapPlatformImages, revertEdit, type RealMedia } from "@/lib/content-real-media";

const im = (key: string, o: Partial<RealMedia> = {}): RealMedia => ({ key, kind: "image", ...o });
const att = (id: string, o: object) => ({ id, kind: "image", r2_key: null, url: null, file_name: null, content_type: null, size_bytes: null, ...o });

describe("รูปจริงที่จะโพสต์", () => {
  it("อ่านจากไฟล์แนบ: ตัดลิงก์ เรียงตามลำดับที่ตั้ง จำรูปก่อนแต่ง", () => {
    const m = mediaFromAttachments([att("1", { r2_key: "a" }), att("2", { kind: "link", url: "https://x" }), att("3", { kind: "video", url: "drive:v" }), att("4", { r2_key: "b", url: "orig:b0" })], ["b", "drive:v"]);
    expect(m.map((x) => x.key)).toEqual(["b", "drive:v", "a"]);
    expect(m[0].orig?.key).toBe("b0");
    expect(m[1].kind).toBe("video");
  });
  it("ส่งไปแนบ: ไฟล์ในระบบ / Drive / รูปที่แต่งแล้ว", () => {
    expect(attachmentBody(im("a"))).toMatchObject({ kind: "image", r2_key: "a" });
    expect(attachmentBody(im("a"))).not.toHaveProperty("url");
    expect(attachmentBody(im("drive:z"))).toMatchObject({ url: "drive:z" });
    expect(attachmentBody(im("a2", { orig: im("a") }))).toMatchObject({ r2_key: "a2", url: "orig:a" });
    expect(mediaFromLibrary({ r2_key: "v", asset_type: "video", file_name: "v.mp4", content_type: null, size_bytes: 1 }).kind).toBe("video");
  });
  it("เพิ่ม: ข้ามตัวซ้ำและตัวที่เกิน", () => {
    const r = addMedia([im("a")], [im("a"), im("b"), im("c")], 2);
    expect([r.next.map((x) => x.key), r.added, r.skipped]).toEqual([["a", "b"], 1, 2]);
  });
  it("แต่งซ้ำยังกลับไปรูปแรกสุดได้ อยู่ช่องเดิม", () => {
    const base = [im("x"), im("a", { attId: "1" })];
    const two = applyEdit(applyEdit(base, "a", im("a2")), "a2", im("a3"));
    expect(two.map((m) => m.key)).toEqual(["x", "a3"]);
    expect(two[1].attId).toBeUndefined();
    expect(revertEdit(two, "a3")).toEqual(base);
    expect(revertEdit([...two, im("a")], "a3")).toHaveLength(3);
  });
  it("ย้อนที่เอาออก: กลับตำแหน่งเดิม ไม่ซ้ำ", () => {
    expect(putBack([im("b"), im("c")], im("a"), 0).map((m) => m.key)).toEqual(["a", "b", "c"]);
    expect(putBack([im("a")], im("a"), 0)).toHaveLength(1);
  });
  it("เทียบกับที่บันทึกไว้ + รูปรายแพลตฟอร์มตามรูปที่แต่ง", () => {
    const before = [im("a", { attId: "1" }), im("b", { attId: "2" }), im("c", { attId: "3" })];
    const after = [before[2], im("a2", { orig: before[0] })];
    const d = diffMedia(before, after);
    expect([d.add.map((m) => m.key), d.remove, d.changed]).toEqual([["a2"], ["1", "2"], true]);
    expect(diffMedia(before, before).changed).toBe(false);
    expect(remapPlatformImages({ facebook: ["a", "b"], instagram: ["task1", "c"], _order: ["a", "task1", "b"] }, before, after))
      .toEqual({ facebook: ["a2"], instagram: ["task1", "c"], _order: ["c", "a2", "task1"] });
  });
  it("กลับเป็นรูปเดิมหลังบันทึกแล้ว รูปรายแพลตฟอร์มตามกลับ", () => {
    const before = [im("a2", { attId: "9", orig: im("a") })];
    expect(remapPlatformImages({ facebook: ["a2"] }, before, revertEdit(before, "a2")).facebook).toEqual(["a"]);
  });
  it("เตือนสัดส่วนเฉพาะ IG ฟีด · จำนวนเกิน · สตอรี่ไม่เตือน", () => {
    const m = Array.from({ length: 11 }, (_, i) => im(`k${i}`));
    expect(mediaWarnings(m, ["instagram", "shopee"], { k0: 0.5625, k1: 1 })).toEqual([{ kind: "count", platform: "instagram", n: 11, max: 10 }, { kind: "ratio", platform: "instagram", n: 1 }]);
    expect(mediaWarnings(m, ["instagram"], { k0: 0.5625 }, true)).toEqual([]);
  });
});
