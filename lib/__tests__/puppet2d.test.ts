import { describe, expect, it } from "vitest";
import { blinkAt, dropKey, faceAt, layerShown, moveKey, ownFace, poseAt, presetTracks, sample, scaleDur, setFace, setKey, splitEyes } from "@/lib/puppet2d/anim";
import { checkPuppet } from "@/lib/puppet2d/check";
import { flatPieces, suggestSet } from "@/lib/puppet2d/psd-pieces";
import { ID, aimBone, apply, boneOrder, defaultBones, flipArm, gridMesh, guessBind, moveJoint, pointWeights, removeBone, worldMats, wrapDeg } from "@/lib/puppet2d/rig";
import type { PuppetDoc, PuppetLayer } from "@/lib/puppet2d/types";

const bones = defaultBones({ x: 0, y: 0, w: 1000, h: 2000 });
const get = (id: string, l = bones) => l.find((b) => b.id === id)!;
const layer = (p: Partial<PuppetLayer>): PuppetLayer => ({ id: "a", name: "a", src: "s", left: 0, top: 0, w: 1000, h: 2000, opacity: 1, role: "none", bones: [], ...p });
const doc = (p: Partial<PuppetDoc> = {}): PuppetDoc => ({ v: 1, w: 1000, h: 2000, layers: [], bones, dur: 2, speed: 1, tracks: {}, faces: [], autoSway: true, autoBlink: true, eyes: [], ...p });

describe("กระดูก", () => {
  it("ท่าพัก = ทุกจุดอยู่ที่เดิม", () => {
    for (const m of worldMats(bones, { rot: {}, x: 0, y: 0 }).values()) m.forEach((v, i) => expect(v).toBeCloseTo(ID[i], 9));
  });
  it("หมุนต้นแขน → มือไปด้วย · ความยาวแขนไม่เปลี่ยน", () => {
    const m = worldMats(bones, { rot: { arm: 40 }, x: 0, y: 0 }), h = get("hand"), a = get("arm"), p = apply(m.get("hand")!, h.x, h.y);
    expect(Math.hypot(p.x - a.x, p.y - a.y)).toBeCloseTo(Math.hypot(h.x - a.x, h.y - a.y), 6);
    expect(Math.hypot(p.x - h.x, p.y - h.y)).toBeGreaterThan(50);
  });
  it("ลากปลายกระดูก → ปลายชี้ไปที่เมาส์ แม้แม่หมุนอยู่", () => {
    const pose = { rot: { arm: 30, fore: -10 }, x: 5, y: -8 }, to = { x: 100, y: 300 };
    pose.rot.fore = aimBone(bones, pose, "fore", to);
    const f = get("fore"), m = worldMats(bones, pose).get("fore")!, pv = apply(m, f.x, f.y), tip = apply(m, f.tx, f.ty);
    expect(Math.atan2(tip.y - pv.y, tip.x - pv.x)).toBeCloseTo(Math.atan2(to.y - pv.y, to.x - pv.x), 6);
  });
  it("แม่วนเป็นวง/หาย ไม่ค้าง", () => {
    const b = [{ ...get("arm"), id: "p", parent: "q" }, { ...get("arm"), id: "q", parent: "p" }, { ...get("arm"), id: "r", parent: "zz" }];
    expect(boneOrder(b)).toHaveLength(3); expect(worldMats(b, { rot: { p: 5 }, x: 0, y: 0 }).size).toBe(3);
  });
  it("ย้ายข้อศอก = ปลายต้นแขนกับโคนปลายแขนไปด้วยกัน", () => {
    const e = get("fore"), r = moveJoint(bones, { x: e.x, y: e.y }, { x: 1, y: 2 });
    expect([get("arm", r).tx, get("arm", r).ty, get("fore", r).x, get("fore", r).y]).toEqual([1, 2, 1, 2]);
    expect(get("head", r)).toBe(get("head"));
  });
  it("สลับแขน 2 ครั้ง = เดิม", () => expect(flipArm(flipArm(bones))).toEqual(bones));
  it("น้ำหนักรวม = 1 ทุกจุด ทุกแบบผูก", () => {
    for (const ids of [["head"], ["legs", "body", "head"], ["head", "hair"], ["hair"], ["body", "legs", "skirt"], ["arm", "fore", "hand"], ["hair", "skirt", "body"]])
      for (let x = -200; x <= 1200; x += 175) for (let y = -100; y <= 2100; y += 230) {
        const w = pointWeights(ids, bones, x, y);
        expect(w.reduce((a, [, v]) => a + v, 0)).toBeCloseTo(1, 6); w.forEach(([, v]) => expect(v).toBeGreaterThan(0));
      }
    expect(pointWeights([], bones, 0, 0)).toEqual([]);
  });
  it("โคนผมติดหัว ปลายผมพลิ้ว", () => {
    const h = get("hair"), at = (x: number, y: number) => new Map(pointWeights(["head", "hair"], bones, x, y));
    expect(at(h.x, h.y).get("hair") ?? 0).toBeLessThan(0.01); expect(at(h.tx, h.ty).get("hair")).toBeGreaterThan(0.99);
  });
  it("เดาชั้นจากชื่อ/ตำแหน่ง", () => {
    expect(guessBind({ name: "Eyes", left: 0, top: 0, w: 9, h: 9 }, bones)).toEqual({ bones: ["head"], role: "eye" });
    expect(guessBind({ name: "ผมหน้า", left: 0, top: 0, w: 9, h: 9 }, bones).bones).toEqual(["head", "hair"]);
    expect(guessBind({ name: "Layer 9", left: 400, top: 100, w: 100, h: 200 }, bones).bones).toEqual(["head"]);
    expect(guessBind({ name: "Layer 5", left: 300, top: 1300, w: 100, h: 600 }, bones).bones).toEqual(["legs"]);
  });
  it("ลบกระดูก → ชั้นไปอยู่กับแม่ จังหวะหาย", () => {
    const d = removeBone(doc({ layers: [layer({ bones: ["fore", "hand"] })], tracks: { fore: [{ t: 0, v: 1 }], arm: [{ t: 0, v: 2 }] } }), "fore");
    expect(d.bones.some((b) => b.id === "hand")).toBe(false); expect(d.layers[0].bones).toEqual(["arm"]); expect(Object.keys(d.tracks)).toEqual(["arm"]);
  });
  it("ตาข่ายใหญ่ไม่เกินดัชนี 16 บิต", () => { const g = gridMesh(4000, 4000, 4); expect(g.pts.length / 2).toBeLessThanOrEqual(65535); expect(g.idx.reduce((a, v) => Math.max(a, v), 0)).toBe(g.pts.length / 2 - 1); });
  it("wrapDeg", () => { expect(wrapDeg(350)).toBe(-10); expect(wrapDeg(-190)).toBe(170); expect(wrapDeg(540)).toBe(180); });
});

describe("จังหวะ", () => {
  const k = [{ t: 0.5, v: 0 }, { t: 1, v: 10 }];
  it("ผ่านค่าของทุกจังหวะ และวนต่อกันพอดี", () => {
    expect(sample(k, 0.5, 2)).toBe(0); expect(sample(k, 1, 2)).toBe(10); expect(sample(k, 0.75, 2)).toBeCloseTo(5, 6);
    expect(sample(k, 0, 2)).toBeCloseTo(sample(k, 2, 2), 9); expect(sample(k, 1.999, 2)).toBeCloseTo(sample(k, 0, 2), 1);
    expect(sample(undefined, 1, 2)).toBe(0); expect(sample([{ t: 1, v: 4 }], 0, 2)).toBe(4);
  });
  it("เพิ่ม/ทับ/ลบ/ย้ายจังหวะ เรียงเวลาเสมอ", () => {
    expect(setKey(k, 0.1, 3).map((x) => x.t)).toEqual([0.1, 0.5, 1]); expect(setKey(k, 1.005, 7)).toHaveLength(2);
    expect(dropKey(k, 1)).toHaveLength(1); expect(moveKey(k, 0.5, 1.5)).toEqual([{ t: 1, v: 10 }, { t: 1.5, v: 0 }]); expect(moveKey(k, 0.8, 1.5)).toEqual(k);
  });
  it("ยืดความยาว", () => expect(scaleDur(doc({ tracks: { arm: k }, faces: [{ t: 1, face: "smile" }] }), 4)).toMatchObject({ dur: 4, tracks: { arm: [{ t: 1 }, { t: 2 }] }, faces: [{ t: 2 }] }));
  it("ท่าทั้งตัววนต่อกันพอดี (รวมผมพลิ้ว) ทุกท่าสำเร็จรูป", () => {
    for (const p of ["wave", "breathe", "nod"] as const) {
      const d = doc(presetTracks(p, bones)), a = poseAt(d, 0), b = poseAt(d, d.dur);
      for (const id of new Set([...Object.keys(a.rot), ...Object.keys(b.rot)])) expect(a.rot[id]).toBeCloseTo(b.rot[id], 6);
      expect(a.y).toBeCloseTo(b.y, 6);
    }
  });
  it("โบกมือ: มือขึ้นสูงกว่าไหล่ ทั้งแขนซ้ายและขวา", () => {
    for (const bs of [bones, flipArm(bones)]) {
      const d = doc({ bones: bs, ...presetTracks("wave", bs) }), h = get("hand", bs), a = get("arm", bs);
      const p = apply(worldMats(bs, poseAt(d, 1)).get("hand")!, h.x, h.y);
      expect(p.y).toBeLessThan(a.y); expect(Math.sign(p.x - 500)).toBe(Math.sign(a.x - 500));
    }
  });
  it("ปิดผมพลิ้ว = ผมนิ่ง", () => expect(poseAt(doc({ autoSway: false }), 0.7).rot).toEqual({}));
  it("กะพริบ: หลับจริงและส่วนใหญ่ลืม", () => {
    const v = Array.from({ length: 600 }, (_, i) => blinkAt((i / 600) * 3, 3));
    expect(Math.max(...v)).toBe(1); expect(v.filter((x) => x === 0).length).toBeGreaterThan(500);
  });
});

describe("สีหน้า", () => {
  it("จังหวะล่าสุดชนะ · ก่อนจังหวะแรก = ท้ายรอบก่อน", () => {
    const m = setFace(setFace([], 1, "smile"), 0.5, "closed");
    expect(faceAt(m, 0.7, 2)).toBe("closed"); expect(faceAt(m, 1.5, 2)).toBe("smile"); expect(faceAt(m, 0.1, 2)).toBe("smile"); expect(faceAt([], 1, 2)).toBe("normal");
  });
  it("มีชั้นวาดเฉพาะยิ้ม = ตาปกติหลบให้", () => {
    const ls = [layer({ id: "e", role: "eye" }), layer({ id: "s", role: "eye", face: "smile" })];
    const shown = (f: "smile" | "normal") => ls.filter((l) => layerShown(l, f, ownFace(ls, f))).map((l) => l.id);
    expect(shown("smile")).toEqual(["s"]); expect(shown("normal")).toEqual(["e"]);
  });
  it("แยกตา 2 ข้าง", () => {
    const cols = Array.from({ length: 100 }, (_, i) => (i >= 10 && i < 40) || (i >= 60 && i < 90));
    expect(splitEyes(cols)).toEqual([[10, 39], [60, 89]]); expect(splitEyes(Array(20).fill(true))).toEqual([[0, 19]]); expect(splitEyes([false])).toEqual([]);
  });
});

describe("ตรวจชั้น", () => {
  const f = get("fore"), nearArm = (x: number, y: number) => (Math.hypot(x - (f.x + f.tx) / 2, y - (f.y + f.ty) / 2) < 260 ? 1 : 0);
  it("ชั้นเดียว + แขนติดเสื้อ = เตือน ชี้ชั้นถูก", () => {
    const r = checkPuppet(doc({ layers: [layer({ id: "coat", name: "coat", bones: ["body"] })] }), () => 1);
    expect(r[0].level).toBe("bad"); expect(r.map((c) => c.key)).toContain("single"); expect(r.find((c) => c.key === "arm")).toMatchObject({ level: "bad", layerId: "coat", fix: "cut-arm" });
  });
  it("แขนแยก + หลังแขนทึบ = ผ่าน · หลังแขนเป็นรู = เตือน", () => {
    const ls = [layer({ id: "body", bones: ["body"] }), layer({ id: "arm", bones: ["arm", "fore", "hand"] })];
    const thin = (x: number, y: number) => (Math.abs(x - (get("arm").x + ((get("fore").tx - get("arm").x) * (y - get("arm").y)) / (get("fore").ty - get("arm").y))) < 60 ? 1 : 0);
    expect(checkPuppet(doc({ layers: ls }), (id, x, y) => (id === "arm" ? nearArm(x, y) : 1)).find((c) => c.key === "arm")?.level).toBe("ok");
    expect(checkPuppet(doc({ layers: ls }), (id, x, y) => (id === "arm" ? thin(x, y) : 1 - thin(x, y))).some((c) => c.key === "hole")).toBe(true);
  });
});

describe("ชุดชั้นใน PSD", () => {
  const px = (name: string, hidden = false) => ({ name, hidden, left: 0, top: 0, right: 10, bottom: 10 });
  it("ภาพรวม 1 ชั้น + กลุ่มซ่อนที่แยกชั้นไว้ = แนะนำชุดที่ซ่อน", () => {
    const p = flatPieces([{ name: "g", hidden: true, opacity: 0.5, children: [px("a"), px("b"), px("c"), px("d"), px("old", true)] }, px("Inserted Image")]);
    expect(p.map((x) => x.set)).toEqual(["hidden", "hidden", "hidden", "hidden", "off", "visible"]); expect(p[0].opacity).toBe(0.5); expect(suggestSet(p)).toBe("hidden");
    expect(suggestSet(flatPieces([px("a"), px("b"), px("c")]))).toBe("visible");
  });
});

describe("ที่เก็บกลาง", () => {
  const doc = { v: 1, w: 10, h: 10, layers: [{ id: "a", name: "A", src: "s1", left: 0, top: 0, w: 5, h: 5, bones: [] }], bones: [], tracks: {}, faces: [] };
  it("ต้องมีชื่อและรูปครบทุกชั้น · ทิ้งรูปที่ไม่มีชั้นใช้", async () => {
    const { cleanPuppet } = await import("@/lib/puppet2d/server");
    expect(cleanPuppet({ name: " ", doc, images: { s1: "puppet/u/1.png" } }).error).toBeTruthy();
    expect(cleanPuppet({ name: "x", doc, images: {} }).error).toBeTruthy();
    expect(cleanPuppet({ name: "x", doc, images: { s1: "slips/u/1.png" } }).error).toBeTruthy();
    expect(cleanPuppet({ name: "x", doc, images: { s1: "puppet/u/1.png", s2: "puppet/u/2.png" }, thumb: "javascript:1" }).row).toMatchObject({ images: { s1: "puppet/u/1.png" }, thumb: null });
  });
});
