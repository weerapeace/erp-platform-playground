import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALBUM_MAX, albumPage, cleanJobInput, cleanTplSizes, type JobPhoto, type TplPage, type TplSize } from "../studio-psd-templates";
import { addPage, changePage, copyPage, dropTargets, firstPages, movePage, removePage, slotsOf, swapPhotos, type Album } from "../studio-album";
import { BLUR_W, CUT_H, CUT_W, cutRect } from "@/app/tasks/studio/ps-templates/preview-render";

const id = "1AbCdEfGhIjKlMn", top = "[ข้อความ] มุมบน (ทุกแผ่น)", head = "[ข้อความ] หัวเรื่องปก {สีหลัก}";
const page = (key: string, n: number, texts: string[]): TplPage => ({ key, label: key, label_en: key, psd_file_id: id, psd_bytes: 1, cover_key: null, preview_key: null, color: null,
  slots: Array.from({ length: n }, (_, i) => ({ n: String(i + 1), th: `คน ${i + 1}`, en: `P${i + 1}` })), texts: texts.map((x) => ({ id: x, label: x, label_en: "", text: "OLD" })) });
const cover = page("cover", 3, [head]), pair = page("pair", 2, [top]);
const size: TplSize = { key: "4x5", label: "4:5", w: 2160, h: 2700, psd_file_id: id, psd_bytes: 1, cover_key: null, preview_key: null, slots: [], texts: [], color: null, fonts: [], pages: [cover, pair] };
const P = (key: string, x: Partial<JobPhoto> = {}): JobPhoto => ({ key, label: "", ...x }), safe = (k: string) => !k.includes("..");
const album: Album = { pages: [{ uid: "aaaa", page: "cover" }, { uid: "bbbb", page: "pair" }], photos: { "aaaa:1": P("a"), "aaaa:2": P("b"), "aaaa:3": P("c"), "bbbb:1": P("d"), "bbbb:2": P("e", { blur: 55 }) }, words: { [`aaaa|${head}`]: "NEW", [`*|${top}`]: "HELLO" } };
const send = (a: Partial<Album>) => cleanJobInput({ size_key: "4x5", ...album, ...a }, { name: "x", sizes: [size] }, safe);

describe("อัลบั้ม: ตรวจข้อมูล", () => {
  it("เทมเพลตอัลบั้มไม่ต้องมีช่องรูปที่ระดับขนาด แต่ทุกแผ่นต้องมี PSD และช่องรูป", () => {
    expect(cleanTplSizes([size])).toMatchObject({ ok: true, sizes: [{ pages: [{ key: "cover" }, { key: "pair" }] }] });
    expect(cleanTplSizes([{ ...size, pages: [{ ...cover, psd_file_id: "" }] }]).ok).toBe(false);
    expect(cleanTplSizes([{ ...size, pages: [cover, cover] }]).ok).toBe(false);
    expect(cleanTplSizes([size, { ...size, key: "1x1", pages: undefined, slots: cover.slots }]).ok).toBe(false);
  });
  it("งานครบผ่าน · รูปขาด/แผ่นน้อยไป/มากไป/แบบไม่รู้จัก ไม่ผ่าน", () => {
    const r = send({});
    expect(r).toMatchObject({ ok: true, input: { pages: album.pages, words: album.words } });
    if (r.ok) expect(Object.keys(r.input.photos)).toHaveLength(5);
    expect(send({ photos: { ...album.photos, "bbbb:1": undefined as never } }).ok).toBe(false);
    expect(send({ pages: [album.pages[0]] }).ok).toBe(false);
    expect(send({ pages: Array.from({ length: ALBUM_MAX + 1 }, (_, i) => ({ uid: `p${i}`, page: "pair" })) }).ok).toBe(false);
    expect(send({ pages: [album.pages[0], { uid: "bbbb", page: "nope" }] }).ok).toBe(false);
    expect(send({ pages: [album.pages[0], { uid: "aaaa", page: "pair" }] }).ok).toBe(false);
  });
  it("คุมช่วงเบลอ/ขนาด และไม่รับรูปก่อนตัดที่คีย์ไม่ปลอดภัย", () => {
    const r = send({ photos: { ...album.photos, "aaaa:1": P("a", { blur: 900, zoom: 5, raw: "../x" }) } });
    expect(r.ok && r.input.photos["aaaa:1"]).toEqual({ key: "a", label: "", blur: 100, zoom: 50 });
  });
  it("คำที่ใช้ทุกแผ่นไปถึงทุกแผ่น คำของแผ่นอยู่แผ่นเดียว", () => {
    expect(albumPage("bbbb", pair, album)).toEqual({ photos: { 1: P("d"), 2: P("e", { blur: 55 }) }, words: { [top]: "HELLO" } });
    expect(albumPage("aaaa", cover, album).words).toEqual({ [head]: "NEW" });
  });
});

describe("อัลบั้ม: แถบแผ่น", () => {
  it("เปิดครั้งแรกได้ทุกแบบ รหัสไม่ซ้ำ", () => { const p = firstPages([cover, pair]); expect(p.map((x) => x.page)).toEqual(["cover", "pair"]); expect(new Set(p.map((x) => x.uid)).size).toBe(2); });
  it("โยนทั้งชุด = ช่องที่เลือกก่อน แล้วไล่ช่องว่าง ไม่ทับรูปเดิม · รูปเดียว = แทนช่องที่เลือก", () => {
    const s = slotsOf(album.pages, [cover, pair]);
    expect(dropTargets(s, {}, "aaaa:3", 9)).toEqual(["aaaa:3", "aaaa:1", "aaaa:2", "bbbb:1", "bbbb:2"]);
    expect(dropTargets(s, { "aaaa:1": P("a") }, "aaaa:1", 2)).toEqual(["aaaa:2", "aaaa:3"]);
    expect(dropTargets(s, { "aaaa:1": P("a") }, "aaaa:1", 1)).toEqual(["aaaa:1"]);
  });
  it("เพิ่ม ทำซ้ำ ย้าย ลบ เปลี่ยนแบบ", () => {
    const c = copyPage(album, "bbbb");
    expect(c.pages.map((p) => p.page)).toEqual(["cover", "pair", "pair"]); expect(c.photos[`${c.uid}:2`]).toEqual(P("e", { blur: 55 }));
    const r = removePage(c, "bbbb");
    expect(Object.keys(r.photos).some((k) => k.startsWith("bbbb"))).toBe(false); expect(r.words[`*|${top}`]).toBe("HELLO");
    expect(removePage(album, "aaaa")).toBe(album);
    expect(movePage(album, "bbbb", -1).pages[0].uid).toBe("bbbb"); expect(movePage(album, "bbbb", 1)).toBe(album);
    expect(addPage(album, "pair", "aaaa").pages[1].page).toBe("pair");
    expect(Object.keys(changePage(album, "aaaa", pair).photos).filter((k) => k.startsWith("aaaa"))).toEqual(["aaaa:1", "aaaa:2"]);
  });
  it("สลับรูป: เบลออยู่กับช่อง · ช่องว่าง = ย้าย", () => {
    const s = swapPhotos(album.photos, "aaaa:1", "bbbb:2");
    expect(s["aaaa:1"]).toEqual(P("e")); expect(s["bbbb:2"]).toEqual(P("a", { blur: 55 }));
    expect(swapPhotos({ x: P("a") }, "x", "y")).toEqual({ y: P("a") });
  });
});

describe("อัลบั้ม: เว็บกับ Photoshop ใช้กติกาเดียวกัน", () => {
  const host = readFileSync("desktop/isg-studio-panel/jsx/host.jsx", "utf8");
  it("ตัวเลขวางรูปและเบลอตรงกัน", () => { const m = /CUTW=([\d.]+),CUTH=([\d.]+),BLURW=([\d.]+)/.exec(host); expect(m?.slice(1).map(Number)).toEqual([CUT_W, CUT_H, BLUR_W]); });
  it("รูปชิดล่าง กลางช่อง ไม่เกินช่อง แม้ขยายสุด", () => { const r = cutRect(300, 900, 800, 1000, 120); expect(r.y + r.h).toBeCloseTo(1000); expect(r.x + r.w / 2).toBeCloseTo(400); expect(r.h).toBeLessThanOrEqual(1000); });
});
