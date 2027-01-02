import { describe, expect, it } from "vitest";
import { METAL_PSDS, isTypeKey, typeKey, typeOf, typeTag } from "@/lib/studio-type-art";
import { cleanDraftData } from "@/lib/studio-tpl-drafts";
import { cleanElements, elementType } from "@/lib/studio-tpl-elements";

const spec = { line1: "New", line2: "Season", style_key: "brush", color: "gold", decor: null }, safe = (k: string) => !!k && !k.includes("..");
const key = typeKey(spec), at = { "4x5": { x: 0.5, y: 0.3, w: 0.5, rot: 0 } };

describe("Typography ในหน้าแก้เทมเพลต", () => {
  it("คำและสไตล์ไปกลับได้ครบ", () => { expect(isTypeKey(key)).toBe(true); expect(typeOf(key)).toEqual(spec); expect(typeKey(typeOf(key)!)).toBe(key); });
  it("ไม่มีคำ / ของเสีย = ใช้ไม่ได้", () => {
    expect(typeKey({ ...spec, line1: "", line2: " " })).toBe("");
    for (const k of ["type:", "type:{}", "type:[1]", "a/b.png", null, `type:["${"x".repeat(1000)}"]`]) expect(typeOf(k)).toBeNull();
    expect(typeTag("มั่ว")).toEqual({});
  });
  it("ดราฟต์เก็บชุดที่ยังไม่ส่งได้ ทั้งแบบแทนหัวเรื่องและแบบเป็นชิ้น", () => {
    const d = cleanDraftData({ lettering: { id: "", key, label: "New Season", width: 10, height: 5, typed: true, by: {} }, elements: [{ id: "e1", key, label: "New", ratio: 2, opacity: 100, at }] }, safe)!;
    expect(d.lettering?.key).toBe(key); expect(d.elements).toHaveLength(1); expect(elementType(d.elements[0])).toEqual(spec);
  });
  it("ที่อยู่รูปเสมือนที่เสียไม่หลุดเข้าดราฟต์", () => { expect(cleanDraftData({ lettering: { id: "11111111-2222-3333-4444-555555555555", key: "type:[bad" } }, safe)!.lettering).toBeNull(); });
  it("ส่งเป็นไฟล์จริงแล้วยังแก้คำได้", () => {
    const r = cleanElements([{ id: "e1", key: "studio/lettering/a.png", type: key, label: "New", ratio: 2, opacity: 100, x: 0.5, y: 0.5, w: 0.4, rot: 0 }], safe);
    expect(r.ok && elementType(r.elements[0])).toEqual(spec);
  });
  it("ไฟล์ Photoshop ชุดโลหะไม่ซ้ำกัน", () => { expect(new Set(METAL_PSDS.map((x) => x.id)).size).toBe(METAL_PSDS.length); });
});
