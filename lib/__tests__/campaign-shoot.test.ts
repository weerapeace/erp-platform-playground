import { describe, expect, it } from "vitest";
import { albumKey, buildShootAlbums, clipAuthor, OTHER_ALBUM_KEY } from "@/lib/campaign-shoot";

const scene = {
  elements: [
    { id: "f1", type: "frame", name: "Reference", x: 0, y: 0 },
    { id: "f2", type: "frame", name: "งาน (Tasks)", x: 2000, y: 0 },
    { id: "f3", type: "frame", name: " reference ", x: 0, y: 3000 },        // ชื่อซ้ำ → รวมกับ f1
    { id: "f4", type: "frame", name: "ว่าง", x: 5000, y: 0 },                // ไม่มีของ → ไม่โชว์
    { id: "e2", type: "embeddable", frameId: "f1", x: 400, y: 10, link: "https://www.tiktok.com/@lativestudio/video/7702056049532030214" },
    { id: "e1", type: "embeddable", frameId: "f1", x: 10, y: 20, link: "https://www.pinterest.com/pin/429671620721639164/" },
    { id: "e3", type: "embeddable", frameId: "f3", x: 10, y: 3010, link: "https://www.youtube.com/shorts/97YyuOHwEws" },
    { id: "i1", type: "image", frameId: "f2", x: 2010, y: 10, fileId: "a" },
    { id: "i2", type: "image", frameId: null, x: 0, y: 9000, fileId: "b" },
    { id: "i3", type: "image", frameId: null, x: 0, y: 9000, fileId: "c" },    // base64 ยังไม่ขึ้น R2 → ข้าม
    { id: "e4", type: "embeddable", frameId: "f2", x: 2100, y: 10, link: "https://x.com/a", isDeleted: true },
  ],
  files: {
    a: { dataURL: "/api/r2-image?key=a.jpg" },
    b: { dataURL: "/api/r2-image?key=b.jpg" },
    c: { dataURL: "data:image/png;base64,AAAA" },
  },
};

describe("แอปอ้างอิงถ่ายงาน — จัดอัลบัมจากกระดาน", () => {
  const albums = buildShootAlbums(scene);
  it("อัลบัมตามกรอบ รวมชื่อซ้ำ ของนอกกรอบไปท้าย 'อื่น ๆ' และข้ามอัลบัมว่าง", () => {
    expect(albums.map((a) => a.key)).toEqual(["reference", "งาน (tasks)", OTHER_ALBUM_KEY]);
    expect(albums[0].label).toBe("Reference");
  });
  it("เรียงตามแถวบนกระดาน (ซ้าย→ขวา) และรวมของจากกรอบชื่อซ้ำ", () => {
    expect(albums[0].items.map((i) => i.key)).toEqual(["e1", "e2", "e3"]);
    expect(albums[0].items.map((i) => i.platform)).toEqual(["pinterest", "tiktok", "youtube"]);
  });
  it("รูปใช้เฉพาะที่ขึ้น R2 แล้ว · ข้ามของที่ลบ", () => {
    expect(albums[1].items).toEqual([{ key: "i1", kind: "image", url: "/api/r2-image?key=a.jpg", platform: null }]);
    expect(albums[2].items.map((i) => i.key)).toEqual(["i2"]);
  });
  it("scene ว่าง/เสีย ไม่พัง", () => {
    expect(buildShootAlbums(null)).toEqual([]);
    expect(buildShootAlbums({ elements: [null, 3, "x"] as unknown[] })).toEqual([]);
  });
  it("ตัวช่วย", () => {
    expect(albumKey("  Foo   Bar ")).toBe("foo bar");
    expect(albumKey("")).toBe("กรอบ");
    expect(clipAuthor("https://www.tiktok.com/@a.b_c/video/1")).toBe("@a.b_c");
    expect(clipAuthor("https://www.pinterest.com/pin/1/")).toBeNull();
  });
});
