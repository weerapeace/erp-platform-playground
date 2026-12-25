import { describe, expect, it } from "vitest";
import { blinkAt, dropKey, faceAt, layerShown, moveKey, ownFace, poseAt, sample, scaleDur, setFace, setKey, splitEyes } from "@/lib/puppet2d/anim";
import { addSay, addStep, faceRange, moveStep, POSES, presetTracks, removeStep, seqOf, stepRange } from "@/lib/puppet2d/poses";
import { cleanDoc } from "@/lib/puppet2d/clean";
import { cleanPuppetPack, shelf } from "@/lib/puppet2d/pack-clean";
import { hiddenMask } from "@/lib/puppet2d/fill";
import { voiceLevels } from "@/lib/puppet2d/voice-level";
import { talkAt } from "@/lib/puppet2d/anim";
import { checkPuppet } from "@/lib/puppet2d/check";
import { flatPieces, suggestSet } from "@/lib/puppet2d/psd-pieces";
import { ID, addFullBody, isFullBody, aimBone, apply, boneOrder, defaultBones, flipArm, gridMesh, guessBind, moveJoint, pointWeights, removeBone, worldMats, wrapDeg } from "@/lib/puppet2d/rig";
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
    expect(guessBind({ name: "ผมหน้า", left: 0, top: 0, w: 9, h: 9 }, bones).bones).toEqual(["head", "hair2"]);
    expect(guessBind({ name: "Hair L", left: 0, top: 0, w: 9, h: 9 }, bones).bones).toEqual(["head", "hair"]);
    expect(guessBind({ name: "แขนซ้าย", left: 0, top: 0, w: 9, h: 9 }, bones).bones).toEqual(["arm2", "fore2", "hand2"]);
    expect(guessBind({ name: "Layer 9", left: 400, top: 100, w: 100, h: 200 }, bones).bones).toEqual(["head"]);
    expect(guessBind({ name: "Layer 5", left: 300, top: 1300, w: 100, h: 600 }, bones).bones).toEqual(["thigh", "shin", "foot"]);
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
    for (const { key: p } of POSES) {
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
    expect(r[0].level).toBe("bad"); expect(r.map((c) => c.key)).toContain("single"); expect(r.find((c) => c.key === "arm")).toMatchObject({ level: "bad", layerId: "coat", fix: "cut", part: "arm" });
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

describe("การ์ดท่า", () => {
  const add = (d: PuppetDoc, k: Parameters<typeof addStep>[1]) => addStep(d, k)!.doc;
  it("ทุกท่าเริ่มและจบที่ท่าพัก (ต่อกันได้ไม่กระตุก)", () => {
    for (const { key } of POSES) for (const [id, ks] of Object.entries(presetTracks(key, bones).tracks)) { expect(ks[0], `${key} ${id}`).toEqual({ t: 0, v: 0 }); expect(ks.at(-1)!.v, `${key} ${id}`).toBe(0); }
  });
  it("กระโดด: ย่อก่อนแล้วลอย · ตอนย่อเท้าอยู่กับพื้น", () => {
    const d = doc({ ...presetTracks("jump", bones), autoSway: false }), f = get("foot"), at = (t: number) => apply(worldMats(bones, poseAt(d, t)).get("foot")!, f.x, f.y);
    expect(poseAt(d, 0.28).y).toBeGreaterThan(5); expect(Math.abs(at(0.28).y - f.y)).toBeLessThan(40); expect(at(0.7).y).toBeLessThan(f.y - 150);
  });
  it("พับขา: เท้าข้างนั้นยกขึ้นจริง อีกข้างอยู่ที่เดิม", () => {
    const d = doc({ ...presetTracks("fold", bones), autoSway: false }), up = (id: string) => apply(worldMats(bones, poseAt(d, 0.9)).get(id)!, get(id).tx, get(id).ty).y;
    expect(up("foot2")).toBeLessThan(get("foot2").ty - 200); expect(Math.abs(up("foot") - get("foot").ty)).toBeLessThan(5);
  });
  it("ต่อ 3 ท่า · สลับลำดับ · ลบ แล้วจังหวะตามไปด้วย", () => {
    const d = add(add(add(doc(), "wave"), "jump"), "shake"); expect(d.seq!.map((s) => s.pose)).toEqual(["wave", "jump", "shake"]); expect(d.dur).toBeCloseTo(5, 6);
    const back = moveStep(moveStep(d, 0, 2), 2, 0); expect(back.seq).toEqual(d.seq);
    for (const [id, k] of Object.entries(d.tracks)) { expect(back.tracks[id].length).toBe(k.length); k.forEach((x, i) => { expect(back.tracks[id][i].t).toBeCloseTo(x.t, 2); expect(back.tracks[id][i].v).toBe(x.v); }); }
    const cut = removeStep(d, d.seq![1].id); expect(cut.dur).toBeCloseTo(3.6, 6); expect(cut.tracks.thigh).toBeUndefined(); expect(stepRange(cut, cut.seq![1].id)).toEqual([2, 3.6]);
    expect(removeStep(removeStep(cut, cut.seq![0].id), cut.seq![1].id)).toMatchObject({ seq: [], tracks: {} });
  });
  it("งานที่ขยับเองมาก่อน = การ์ดแรก ไม่หาย · ยาวเกิน 30 วิ = ไม่ให้ต่อ", () => {
    const own = doc({ tracks: { arm: [{ t: 0.5, v: 9 }] } }); expect(seqOf(own)[0].pose).toBe("custom");
    const d = add(own, "wave"); expect(d.seq!.map((s) => s.pose)).toEqual(["custom", "wave"]); expect(d.tracks.arm[0]).toEqual({ t: 0.5, v: 9 });
    let q = doc(); for (let i = 0; i < 9; i++) q = add(q, "dance"); expect(addStep(q, "dance")).toBeNull();
  });
  it("สีหน้าเฉพาะการ์ด ไม่ล้นไปการ์ดอื่น", () => {
    const d = add(add(add(doc(), "wave"), "jump"), "shake"), f = faceRange(d, stepRange(d, d.seq![1].id), "angry").faces;
    expect([1, 2.5, 4].map((t) => faceAt(f, t, d.dur))).toEqual(["normal", "angry", "normal"]); expect(faceRange(d, null, "smile").faces).toEqual([{ t: 0, face: "smile" }]);
  });
  it("คำพูด: ปากขยับเฉพาะช่วงพูด · รอบยืดให้พอ", () => {
    const d = addSay(doc(), 1, "สวัสดีค่ะ ยินดีต้อนรับสู่ร้านของเรา"), s = d.says![0]; expect(d.dur).toBeGreaterThanOrEqual(s.t + s.dur); expect(talkAt(d, 0.5)).toBe(0);
    expect(Math.max(...Array.from({ length: 30 }, (_, i) => talkAt(d, 1.1 + i * 0.03)))).toBeGreaterThan(0.5);
  });
  it("บันทึกแล้วเปิดใหม่ ชุดท่า/คำพูด/สีหน้าอยู่ครบ", () => {
    const d = faceRange(addSay(add(add(doc({ layers: [layer({})] }), "wave"), "fold"), 0.2, "ดี", "Hi"), [0, 2], "surprise"), r = cleanDoc(JSON.parse(JSON.stringify(d)))!;
    expect(r.seq).toEqual(d.seq); expect(r.says).toEqual(d.says); expect(r.faces).toEqual(d.faces);
  });
});
describe("เต็มตัว · เติมภาพ · เสียง · ชุดขึ้นเว็บ", () => {
  it("งานรุ่นแรกเพิ่มขาและแขนอีกข้างได้ ของเดิมไม่เปลี่ยน", () => {
    const old = bones.filter((b) => !/2$|^(thigh|shin|foot|hip)$/.test(b.id)).map((b) => (b.id === "body" ? { ...b, parent: "legs" } : b)); old.unshift({ ...get("hip"), id: "legs", x: 500, y: 1960, tx: 500, ty: 1040 });
    const d = addFullBody(doc({ bones: old })); expect(isFullBody(d.bones)).toBe(true); expect(d.bones.slice(0, old.length)).toEqual(old); expect(addFullBody(d)).toBe(d);
  });
  it("หารูที่ถูกบัง: ในตัวเท่านั้น ไม่ล้นออกนอกรูปร่าง", () => {
    const W = 20, own = new Uint8Array(W * 3), front = new Uint8Array(W * 3); for (let y = 0; y < 3; y++) for (let x = 0; x < W; x++) { own[y * W + x] = x >= 4 && x < 16 && !(x >= 8 && x < 11) ? 255 : 0; front[y * W + x] = x >= 7 ? 255 : 0; }
    const m = hiddenMask(own, front, W, 3, 6); expect([...m.slice(0, W)].flatMap((v, i) => (v ? [i] : []))).toEqual([8, 9, 10]);
  });
  it("ความดังเสียง: เงียบ = 0 · ดัง = เกือบ 1", () => { const s = new Float32Array(8000); for (let i = 4000; i < 8000; i++) s[i] = Math.sin(i) * 0.1; const l = voiceLevels(s, 8000); expect(l).toHaveLength(20); expect(l[3]).toBe(0); expect(l[15]).toBeGreaterThan(0.9); });
  it("ผังรูปไม่ทับกัน · ชุดที่ตำแหน่งเกินแผ่น = ไม่รับ", () => {
    const a = shelf(Array.from({ length: 30 }, (_, i) => ({ key: `r${i}`, w: 40 + i * 9, h: 300 - i * 7 })))!, r = Object.values(a.rects);
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) expect(r[i][0] + r[i][2] <= r[j][0] || r[j][0] + r[j][2] <= r[i][0] || r[i][1] + r[i][3] <= r[j][1] || r[j][1] + r[j][3] <= r[i][1]).toBe(true);
    const p = { kind: "puppet", W: 100, H: 200, pad: { x: 12, top: 30, bottom: 30 }, hop: 9, atlas: [64, 64], rects: { s: [0, 0, 64, 64] }, doc: doc({ layers: [layer({})] }) };
    expect(cleanPuppetPack(p)?.doc.layers[0].name).toBe(""); expect(cleanPuppetPack({ ...p, rects: { s: [1, 0, 64, 64] } })).toBeNull(); expect(cleanPuppetPack({ ...p, rects: {} })).toBeNull();
  });
});
