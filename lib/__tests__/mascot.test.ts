import { describe, expect, it } from "vitest";
import { blank, buildParts, fillHole } from "@/lib/mascot/cut";
import { BUILTIN_RIGS, jointWeight } from "@/lib/mascot/engine";
import { cleanPack, packRef, parseRef } from "@/lib/mascot/pack";
import { placeMascot } from "@/lib/mascot/place";
import { builtinDoc, cleanDoc, defaultMarks, guessArm, guessMarks, isMascotRef, MASCOT_KEY, newDoc, rigFromMarks, type Img } from "@/lib/mascot/rig";
import { animatedWebp, webpImageChunks } from "@/lib/mascot/webp";
import { newBlock, normalizeBlocks } from "@/lib/website-blocks";

const ID = "0f0e0d0c-1111-4222-8333-444455556666";
const SKIN = [245, 215, 200], HAIR = [240, 150, 190], EYE = [60, 40, 90], CLOTH = [40, 60, 200];
/** ตัวการ์ตูนจำลอง: ผม หน้า ตา 2 ข้าง ลำตัว + แขนกางไปทางซ้ายของภาพ */
function toy(): { img: Img; arm: Uint8Array } {
  const img = blank(300, 600), arm = new Uint8Array(300 * 600);
  const put = (x: number, y: number, c: number[]) => { const i = (y * 300 + x) * 4; img.d.set([...c, 255], i); };
  const oval = (cx: number, cy: number, rx: number, ry: number, c: number[]) => { for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) put(x, y, c); };
  oval(160, 100, 75, 85, HAIR); oval(160, 125, 50, 50, SKIN); oval(140, 120, 9, 11, EYE); oval(180, 120, 9, 11, EYE);
  for (let y = 175; y < 580; y++) for (let x = 115; x < 205; x++) put(x, y, CLOTH);
  for (let y = 190; y < 340; y++) for (let x = 85; x < 114; x++) { put(x, y, CLOTH); arm[y * 300 + x] = 1; }
  return { img, arm };
}

describe("เดาจุดขยับ", () => {
  const { img, arm } = toy(), g = guessMarks(img);
  it("หาตาทั้งสองข้างเจอ", () => {
    expect(g.ok).toBe(true);
    expect(Math.abs(g.marks.eyeL[0] - 140)).toBeLessThan(15); expect(Math.abs(g.marks.eyeR[0] - 180)).toBeLessThan(15); expect(Math.abs(g.marks.eyeL[1] - 120)).toBeLessThan(15);
  });
  it("ภาพว่าง = วางตามสัดส่วน ไม่พัง", () => expect(guessMarks(blank(200, 400)).ok).toBe(false));
  it("แขนห้อย: ไหล่อยู่บน มืออยู่ล่าง", () => { const a = guessArm(arm, 300, 600, g.marks)!; expect(a.shoulder[1]).toBeLessThan(a.elbow[1]); expect(a.elbow[1]).toBeLessThan(a.wrist[1]); });
  it("แขนห้อยต้องยกขึ้นตอนโบก · ยกอยู่แล้วแค่แกว่ง", () => {
    const m = defaultMarks(300, 600), lift = (w: [number, number]) => rigFromMarks({ ...m, arm: { shoulder: [100, 200], elbow: [90, 270], wrist: w, raise: 1, back: false } }, 300, 600, true).arm!.joints.reduce((s, j) => s + Math.abs(j.lift), 0);
    expect(lift([88, 340])).toBeGreaterThan(100); expect(lift([88, 200])).toBeLessThan(10);
  });
});

describe("ตัดชิ้นส่วน", () => {
  const { img, arm } = toy(), marks = guessMarks(img).marks; marks.arm = guessArm(arm, 300, 600, marks)!;
  const b = buildParts(img, { arm, marks });
  it("แขนออกจากตัว · เผื่อที่รอบตัวพอ", () => { expect(b.hand).not.toBeNull(); expect(b.pad.x).toBeGreaterThanOrEqual(110); expect(b.eyes).toHaveLength(2); });
  it("ไม่แก้ภาพต้นทาง", () => expect(Array.from(img.d)).toEqual(Array.from(toy().img.d)));
  it("ไม่มีแขน = ไม่มีชิ้นแขน แต่ยังขยับได้", () => { const c = buildParts(img, { marks }); expect(c.hand).toBeNull(); expect(c.rig.arm).toBeUndefined(); });
  it("เติมรูด้วยสีรอบ ๆ", () => { const i = blank(20, 20); for (let p = 0; p < 400; p++) i.d.set([200, 100, 50, 255], p * 4); const h = new Uint8Array(400); h[210] = 1; i.d.set([0, 0, 0, 255], 840); fillHole(i, h); expect(Math.abs(i.d[840] - 200)).toBeLessThan(4); });
  it("ชุดที่ส่งขึ้นเว็บผ่านด่านตรวจ และหมุนเหมือนเดิม", () => {
    const raw = JSON.parse(JSON.stringify({ W: b.W, H: b.H, eyes: b.eyes, atlas: b.atlas, hand: b.hand, map: b.map, pad: b.pad, rig: b.rig, play: builtinDoc("gold").play })), p = cleanPack(raw)!;
    expect(p).not.toBeNull(); const r = p.rig as typeof b.rig; expect(r).toEqual(JSON.parse(JSON.stringify(b.rig))); expect(jointWeight(r.arm!.joints[0], 100, 300)).toBe(jointWeight(b.rig.arm!.joints[0], 100, 300));
    expect(cleanPack({ ...raw, rig: "x" })).toBeNull(); expect(cleanPack({ ...raw, W: "1" })).toBeNull();
  });
});

describe("ข้อมูลตัวละคร", () => {
  const key = `mascots/${ID}/src/${ID}.webp`;
  it("ภาพต้องอยู่ในโฟลเดอร์ของระบบนี้เท่านั้น", () => {
    expect(MASCOT_KEY.test(key)).toBe(true); const d = newDoc(300, 600, { pic: key }, defaultMarks(300, 600));
    expect(cleanDoc(d)?.src?.pic).toBe(key); expect(cleanDoc({ ...d, src: { pic: "payroll/slip.png" } })).toBeNull();
    expect(cleanDoc({ ...d, src: { pic: "local:1" } })).toBeNull(); expect(cleanDoc({ ...d, src: { pic: "local:1" } }, true)).not.toBeNull();
  });
  it("ตัวที่มีให้ไม่ต้องมีภาพ · มีข้อต่อครบ", () => { expect(cleanDoc(builtinDoc("shopper"))).toEqual(builtinDoc("shopper")); expect(Object.keys(BUILTIN_RIGS).sort()).toEqual(["gold", "satchel", "shopper"]); });
  it("รหัสชุดไป-กลับตรงกัน", () => { const r = packRef(ID, 1798000000, 845, 1600, { x: 300, top: 260, bottom: 30 }); expect(isMascotRef(r)).toBe(true); expect(parseRef(r)).toMatchObject({ id: ID, ver: 1798000000, W: 845, H: 1600, pad: { x: 300, top: 260 } }); expect(isMascotRef(r + "/../x")).toBe(false); });
});

describe("ใส่ในหน้าร้าน", () => {
  type B = Record<string, unknown> & { type: string };
  const make = () => newBlock("mascot", 1, { uniqueId: true }) as unknown as B, ref = packRef(ID, 1, 300, 600), lines = [{ th: "สวัสดี", en: "Hi" }], hero = newBlock("hero", 1) as unknown as B;
  const cast = (b: B) => b.cast as { who: string }[];
  it("ยังไม่มี Section = เพิ่มใหม่ท้ายหน้า มีแค่ตัวเรา", () => { const o = placeMascot([hero], ref, lines, { banner: true, corner: false }, make); expect(o).toHaveLength(2); expect(o[0]).toBe(hero); expect(cast(o[1]).map((c) => c.who)).toEqual([ref]); expect(o[1].corner).toBe(false); });
  it("ส่งรุ่นใหม่ = แทนตัวเดิม ไม่เพิ่มซ้ำ", () => { const a = placeMascot([], ref, lines, { banner: true, corner: true }, make), r2 = packRef(ID, 2, 300, 600), o = placeMascot(a, r2, lines, { banner: true, corner: true }, make); expect(cast(o[0]).map((c) => c.who)).toEqual([r2]); expect(o[0].cornerWho).toBe(r2); });
  it("เต็ม 3 ตัว = แจ้ง ไม่ทับของเดิม", () => expect(() => placeMascot([make()], ref, lines, { banner: true, corner: false }, make)).toThrow());
  it("ตัวตรวจของเว็บร้านเก็บตัวที่ทำเอง + คำพูดอังกฤษไว้ · ค่ามั่ว = ตัวเริ่มต้น", () => {
    const [b] = normalizeBlocks(placeMascot([], ref, lines, { banner: true, corner: true }, make)) as unknown as (B & { cast: { who: string; says_en: string[] }[] })[];
    expect(b.cast[0].who).toBe(ref); expect(b.cast[0].says_en).toEqual(["Hi"]); expect(b.cornerWho).toBe(ref);
    const [x] = normalizeBlocks([{ ...b, cornerWho: "pack:x" }]) as unknown as B[]; expect(x.cornerWho).toBe("gold");
  });
});

it("ไฟล์ภาพขยับ: หัวไฟล์ถูก มีครบทุกเฟรม", () => {
  const u = (s: string) => [...s].map((c) => c.charCodeAt(0)), one = new Uint8Array([...u("RIFF"), 16, 0, 0, 0, ...u("WEBP"), ...u("VP8L"), 4, 0, 0, 0, 1, 2, 3, 4]);
  expect(webpImageChunks(one).length).toBe(12);
  const f = animatedWebp([one, one, one], 10, 20, 50), s = String.fromCharCode(...f);
  expect(s.slice(0, 4) + s.slice(8, 16)).toBe("RIFFWEBPVP8X"); expect(s.split("ANMF")).toHaveLength(4); expect(new DataView(f.buffer).getUint32(4, true)).toBe(f.length - 8);
});
