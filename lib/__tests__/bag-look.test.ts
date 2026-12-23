import { describe, expect, it } from "vitest";
import { LOOK_DEFAULT, MAX_LOOK_PHOTOS, cleanLook, cleanLookPhotos, lookHardware, lookPhotoPrompt, lookText, mergeLookTrims, partOf, type BagLook } from "@/lib/bag-look";
import { cleanTrims, type ProjectTrim } from "@/lib/pattern-trims";

describe("หน้าตาพรีเมียมของกระเป๋า (lib/bag-look)", () => {
  it("ค่าว่าง/ค่าเพี้ยน = ค่าตั้งต้น · ค่าดีไปกลับได้เท่าเดิม · ชิ้นย่อยที่ไม่ตั้ง = เหมือนตัว", () => {
    expect(cleanLook(null)).toEqual(LOOK_DEFAULT);
    expect(cleanLook({ thread: "red", pull: "x", parts: { body: { gloss: 999, color: "javascript:1" } }, light: { dir: NaN } })).toEqual({ ...LOOK_DEFAULT, parts: { ...LOOK_DEFAULT.parts, body: { ...LOOK_DEFAULT.parts.body, gloss: 100 } } });
    const l: BagLook = { ...LOOK_DEFAULT, parts: { ...LOOK_DEFAULT.parts, hand: { color: "#111111", tex: "suede", gloss: 5, grain: 80, deep: 20 } }, lining: { kind: "own", key: "assets/a.png", cm: 12 } };
    expect(cleanLook(JSON.parse(JSON.stringify(l)))).toEqual(l);
    expect([partOf(l, "hand").tex, partOf(l, "side")]).toEqual(["suede", l.parts.body]);
  });
  it("ลายซับ: ไม่มีไฟล์ = กลับลายตั้งต้น · ไม่รับลิงก์นอกระบบ", () => {
    expect(cleanLook({ lining: { kind: "own" } }).lining.kind).toBe("apple");
    expect(cleanLook({ lining: { kind: "own", key: "https://x.com/a.png" } }).lining).toEqual({ kind: "apple", cm: 24 });
  });
  it("รูปนางแบบ: เก็บเฉพาะรหัสไฟล์ ไม่ซ้ำ ไม่เกินเพดาน · คำสั่งมีขนาดจริง · ประวัติเป็นข้อความ", () => {
    expect(cleanLookPhotos(["a/1.png", "a/1.png", "https://x/y.png", 3, "a/2.png"])).toEqual(["a/1.png", "a/2.png"]);
    expect(cleanLookPhotos(Array.from({ length: 30 }, (_, i) => `p/${i}.png`))).toHaveLength(MAX_LOOK_PHOTOS);
    expect(lookPhotoPrompt("cafe", 22.5, 16.5, 7.5)).toContain("22.5 cm wide");
    expect([lookText(null), lookText(LOOK_DEFAULT)?.includes("ลายจระเข้ #b02c38")]).toEqual([null, true]);
  });
  it("อะไหล่ตามที่เลือก → แถวตีราคา ผ่านตัวตรวจของระบบ · เปลี่ยนแบบแล้วแถวที่เลิกใช้หาย · แถวที่ใส่เองอยู่ครบ", () => {
    const m = { id: "m1", name: "หัวซิป", mode: "count" as const }, own: ProjectTrim = { id: "mine", mat: m, qty: 3 };
    const chain: BagLook = { ...LOOK_DEFAULT, hand: "chain" };
    expect(lookHardware(chain).map((h) => [h.id, h.qty])).toEqual([["look_pull", 2], ["look_ring", 2], ["look_chain", 1], ["look_tag", 1]]);
    const a = mergeLookTrims([own], chain, { look_pull: m, look_ring: m, look_chain: { id: "c", name: "โซ่", mode: "length" } });
    expect(cleanTrims(a)).toHaveLength(4);
    const b = mergeLookTrims(a.map((t) => (t.id === "look_pull" ? { ...t, qty: 5 } : t)), LOOK_DEFAULT, { look_pull: m, look_ring: m });
    expect(b.map((t) => [t.id, t.qty])).toEqual([["mine", 3], ["look_pull", 5]]);
  });
});
