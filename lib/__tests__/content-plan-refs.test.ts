import { describe, expect, it } from "vitest";
import { MAX_PLAN_REF_IMAGES, MAX_PLAN_REF_LINKS, mergeLibraryRefs, refNotesFor } from "../content-plan-refs";
import { normalizeTaskLinks } from "../record-tasks";

const empty = { images: [], links: [], notes: {} };
const img = (k: string, note: string | null = null) => ({ kind: "image" as const, r2_key: k, url: null, title: null, note });
const link = (url: string, note: string | null = null) => ({ kind: "link" as const, r2_key: null, url, title: "ชื่อ", note });

describe("content-plan-refs", () => {
  it("รวมจากคลัง พร้อมโน้ต · คีย์ลิงก์ตรงกับที่เซิร์ฟเวอร์เก็บ", () => {
    const r = mergeLibraryRefs(empty, [img("a.jpg", "แสงสวย"), link("https://a.com", "มุมนี้"), { kind: "text", r2_key: null, url: null, title: null, note: null }]);
    expect(r).toMatchObject({ added: 2, skipped: 1 });
    expect(r.next.notes).toEqual({ "a.jpg": "แสงสวย", "https://a.com/": "มุมนี้" });
    expect(normalizeTaskLinks(r.next.links).map((l) => l.url)).toEqual(r.next.links.map((l) => l.url));
  });
  it("ซ้ำและเต็ม = ข้าม", () => {
    const r = mergeLibraryRefs({ ...empty, images: ["a.jpg"] }, [img("a.jpg"), ...Array.from({ length: MAX_PLAN_REF_IMAGES }, (_, i) => img(`b${i}`))]);
    expect(r.next.images).toHaveLength(MAX_PLAN_REF_IMAGES);
    expect(r.skipped).toBe(2);
  });
  it("ลิงก์เต็มเพดานแล้วเซิร์ฟเวอร์ไม่ตัดทิ้ง", () => {
    const r = mergeLibraryRefs(empty, Array.from({ length: MAX_PLAN_REF_LINKS + 3 }, (_, i) => link(`https://a.com/${i}`)));
    expect(normalizeTaskLinks(r.next.links)).toHaveLength(r.next.links.length);
  });
  it("โน้ตของชิ้นที่เอาออกแล้วไม่ติดไปด้วย", () => {
    expect(refNotesFor({ images: ["a"], links: [{ url: "https://x/" }], notes: { a: "1", b: "2", "https://x/": "3", c: " " } })).toEqual({ a: "1", "https://x/": "3" });
  });
});
