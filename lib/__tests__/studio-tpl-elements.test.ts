import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DECORS } from "@/lib/studio-lettering-styles";
import { ELEMENT_MAX, addElement, cleanElements, copyElement, decorKey, elementUrl, inSize, moveElement, normRot, orderElement, posIn, rotateTo, scaleBy, toDraft } from "@/lib/studio-tpl-elements";

const ok = (k: string) => k.startsWith("assets/");
const one = { id: "e1", key: decorKey("gift"), label: "", ratio: 1, x: 0.5, y: 0.5, w: 0.2, rot: 0, opacity: 100, flip: false, back: false };

describe("ชิ้นส่วนบนเทมเพลต", () => {
  it("รูปประกอบทุกแบบมีไฟล์ให้ Photoshop โหลด", () => { for (const d of DECORS) expect(existsSync(`public${elementUrl(decorKey(d.key), 100)}`), d.key).toBe(true); });
  it("รับเฉพาะรูปที่ปลอดภัย รหัสไม่ซ้ำ ไม่เกินจำนวน", () => {
    expect(cleanElements([one, { ...one, id: "e2", key: "assets/a.png" }], ok).ok).toBe(true);
    for (const key of ["drive:abc", "decor:nope", "http://x/y.png", ""]) expect(cleanElements([{ ...one, key }], ok).ok, key).toBe(false);
    expect(cleanElements([one, one], ok).ok).toBe(false);
    expect(cleanElements(Array.from({ length: ELEMENT_MAX + 1 }, (_, i) => ({ ...one, id: `e${i}` })), ok).ok).toBe(false);
    expect(cleanElements(undefined, ok)).toEqual({ ok: true, elements: [] });
    expect(cleanElements("x", ok).ok).toBe(false);
  });
  it("ค่าที่หลุดช่วงถูกดึงกลับ", () => { const r = cleanElements([{ ...one, x: 9, w: 99, rot: 450, opacity: 0 }], ok); expect(r.ok && r.elements[0]).toMatchObject({ x: 1.2, w: 3, rot: 90, opacity: 5 }); });
  it("ตำแหน่งแยกแต่ละขนาด ขนาดที่ยังไม่ขยับใช้ของขนาดแรก", () => {
    const a = addElement([], "4x5", { key: decorKey("gift"), label: "", ratio: 1 }), b = moveElement(a.list, a.id, "1x1", { x: 0.1 });
    expect(posIn(b[0], "4x5").x).toBe(0.5); expect(posIn(b[0], "1x1").x).toBe(0.1); expect(posIn(b[0], "16x9").x).toBe(0.5);
    const p = posIn(b[0], "4x5"), q = posIn(b[0], "16x9");
    expect(q.w * q.w * (16 / 9)).toBeCloseTo(p.w * p.w * 0.8, 3); // กินพื้นที่เท่ากัน
    expect(toDraft(inSize(b, "1x1"), "1x1")[0].at).toEqual({ "1x1": b[0].at["1x1"] });
  });
  it("ทำซ้ำได้รหัสใหม่ · สลับชั้นไม่หลุดขอบ", () => {
    const a = addElement([], "s", { key: decorKey("gift"), label: "", ratio: 1 }), c = copyElement(a.list, a.id)!;
    expect(c.list.map((x) => x.id)).toEqual(["e1", "e2"]);
    expect(orderElement(c.list, "e1", 1).map((x) => x.id)).toEqual(["e2", "e1"]); expect(orderElement(c.list, "e1", -1).map((x) => x.id)).toEqual(["e1", "e2"]);
  });
  it("หมุนและย่อ", () => {
    expect(normRot(-180)).toBe(180); expect(normRot(270)).toBe(-90);
    expect(rotateTo({ x: 0, y: 0 }, { x: 0, y: -10 })).toBe(0); expect(rotateTo({ x: 0, y: 0 }, { x: 10, y: 0.3 })).toBe(90);
    expect(scaleBy({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 })).toBe(2);
  });
});
