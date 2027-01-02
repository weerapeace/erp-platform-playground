import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CURTAIN_ART, SCENE_KEY, SCENE_KEYS, SCENE_MAX, SCENE_PHOTOS, SCENE_SIZES, SCENE_IDLES, addPiece, cleanScene, cloudOpen, copyPiece, freshScene, maxStart, movePiece, orderPiece, sceneArtUrl, scenePose, sceneSounds, sceneStill } from "@/lib/studio-scene";
import { MOTION_KEYS, MOTION_TEMPLATES } from "@/lib/studio-motion";

const d = freshScene();
describe("ฉากแพะ 2027", () => {
  it("ภาพของแบบมีไฟล์จริงครบ", () => { for (const k of [...CURTAIN_ART, ...d.pieces.filter((p) => p.kind === "art").map((p) => p.key)]) expect(existsSync(`public${sceneArtUrl(k)}`), k).toBe(true); });
  it("อยู่ในทะเบียนแบบขยับ จำนวนรูปตรงกัน", () => { expect(MOTION_KEYS).toContain(SCENE_KEY); expect(MOTION_TEMPLATES.find((m) => m.key === SCENE_KEY)?.photos[1]).toBe(SCENE_PHOTOS); });
  it("ค่าตั้งต้นผ่านการตรวจโดยไม่เปลี่ยน", () => expect(cleanScene(JSON.parse(JSON.stringify(d)))).toEqual(d));
  it("วนต่อไม่สะดุด: ท่าวนทุกท่าและเมฆ ต้นคลิป = ท้ายคลิป ทุกความยาว", () => {
    for (const sec of [6, 7, 9.5, 12]) {
      for (const i of SCENE_IDLES) { const p = { ...d.pieces[0], idle: i.key, in: "none" as const }, a = scenePose(p, p.at["3x4"], 100, 1440, 0, sec), b = scenePose(p, p.at["3x4"], 100, 1440, sec, sec);
        for (const k of ["x", "y", "sx", "sy"] as const) expect(b[k]).toBeCloseTo(a[k], 6); expect(Math.sin(b.rot)).toBeCloseTo(Math.sin(a.rot), 6); }
      for (const c of [0, 0.2, 0.36]) { expect(cloudOpen(0, c, { seconds: sec, close: true })).toBe(0); expect(cloudOpen(sec, c, { seconds: sec, close: true })).toBeCloseTo(0, 6); expect(cloudOpen(sec, c, { seconds: sec, close: false })).toBe(1); }
    }
  });
  it("ภาพนิ่ง: ทุกชิ้นเข้าครบ เมฆเปิดหมด แม้ตั้งให้เข้าช้าสุด", () => {
    for (const sec of [6, 7, 12]) for (const close of [true, false]) { const x = { ...d, seconds: sec, close }, late = { ...x, pieces: x.pieces.map((p) => ({ ...p, t: maxStart(x) })) };
      for (const q of [x, late]) { const t = sceneStill(q); expect(t).toBeLessThan(sec); for (const c of [0, 0.36]) expect(cloudOpen(t, c, q)).toBeGreaterThan(0.995); for (const p of q.pieces) expect(p.in === "none" || t >= p.t + 0.84).toBe(true); } }
  });
  it("เสียงอยู่ในคลิป", () => { for (const s of sceneSounds(d)) { expect(s.t).toBeGreaterThan(0); expect(s.t).toBeLessThan(d.seconds); } });
});
describe("จัดการชิ้น", () => {
  it("ย้ายเฉพาะขนาดที่ทำอยู่", () => { const l = movePiece(d.pieces, "goat", "3x4", { x: 300 }), g = l.find((p) => p.id === "goat")!; expect(g.at["3x4"].x).toBe(300); expect(g.at["9x16"]).toEqual(d.pieces.find((p) => p.id === "goat")!.at["9x16"]); });
  it("ทำซ้ำอยู่เหนือชิ้นเดิมและไม่ชนรหัส · เรียงชั้น", () => { const c = copyPiece(d.pieces, "goat")!, i = c.list.findIndex((p) => p.id === "goat"); expect(c.list[i + 1].id).toBe(c.id); expect(new Set(c.list.map((p) => p.id)).size).toBe(c.list.length); const u = orderPiece(d.pieces, "goat", 1); expect(u.findIndex((p) => p.id === "goat")).toBe(i + 1); expect(orderPiece(d.pieces, d.pieces[0].id, -1)).toBe(d.pieces); });
  it("เพิ่มได้ไม่เกินเพดาน", () => { let l = d.pieces; for (let i = 0; i < SCENE_PHOTOS; i++) l = addPiece(l, { kind: "photo", key: `a/${i}.png`, label: "" })!.list; expect(addPiece(l, { kind: "photo", key: "a/x.png", label: "" })).toBeNull(); while (l.length < SCENE_MAX) l = addPiece(l, { kind: "art", key: "a/b.png", label: "x" })!.list; expect(addPiece(l, { kind: "text", text: "a" })).toBeNull(); expect(cleanScene({ ...d, pieces: l }).pieces).toHaveLength(SCENE_MAX); });
});
describe("ตรวจก่อนบันทึก", () => {
  it("ทิ้งรูปจากลิงก์นอก รหัสซ้ำ และค่าที่เกิน", () => {
    const p = d.pieces[0], bad = cleanScene({ ...d, seconds: 99, pieces: [p, p, { ...p, id: "u", key: "https://x.com/a.png" }, { ...p, id: "v", key: "m:none" }, { ...p, id: "w", key: "//x/a" }, { ...p, id: "z", key: "ok/a.png", idle: "??", t: 99, at: { "3x4": { x: 1e9, w: NaN } } }] });
    expect(bad.pieces.map((x) => x.id)).toEqual([p.id, "z"]); expect(bad.seconds).toBe(12); const z = bad.pieces[1]; expect(z.idle).toBe("none"); expect(z.t).toBeLessThan(12); for (const s of SCENE_KEYS) { expect(z.at[s].y).toBeLessThanOrEqual(SCENE_SIZES[s].h + 300); expect(z.at[s].x).toBeLessThanOrEqual(1380); }
  });
  it("ไม่มีข้อมูล = ฉากตั้งต้น · ลบหมดได้", () => { expect(cleanScene(undefined)).toEqual(d); expect(cleanScene({ pieces: [] }).pieces).toEqual([]); });
});
