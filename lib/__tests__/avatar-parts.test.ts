import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  AVATAR_BROWS, AVATAR_DEFAULT, AVATAR_EYES, AVATAR_FACC, AVATAR_HAIR, AVATAR_HATS, AVATAR_MOUTH, AVATAR_OUTFIT,
  avatarLayerSrc, avatarOptionSrc, normalizeAvatar, randomAvatar, setAvatarField, type AvatarGender,
} from "@/lib/avatar-parts";
import { clipHairUnderHat, tintCloth, tintFlat, tintHair } from "@/lib/avatar-tint";

const pub = (src: string) => path.join(process.cwd(), "public", src);

describe("avatar-parts", () => {
  it("ค่าแปลก ๆ จากฐานข้อมูล → กลับเป็นค่าที่ใช้ได้", () => {
    const c = normalizeAvatar({ g: "x", hair: "nope", hc: "red", bc: "", hat: "beanie", facc: "zzz" });
    expect(c.g).toBe("f");
    expect(c.hair).toBe(AVATAR_DEFAULT.hair);
    expect(c.hc).toBe(AVATAR_DEFAULT.hc);
    expect(c.hat).toBe("beanie");
    expect(c.facc).toBe("");
    expect(normalizeAvatar(null)).toEqual(AVATAR_DEFAULT);
  });
  it("เปลี่ยนเพศ → ผม/ชุดเปลี่ยนเป็นของเพศนั้น · เปลี่ยนหมวก → สีหมวกกลับเป็นสีเดิม", () => {
    const m = setAvatarField(AVATAR_DEFAULT, "g", "m");
    expect(AVATAR_HAIR.m.some((o) => o.id === m.hair)).toBe(true);
    expect(AVATAR_OUTFIT.m.some((o) => o.id === m.outfit)).toBe(true);
    const h = setAvatarField({ ...AVATAR_DEFAULT, hat: "cap", tc: "#111111" }, "hat", "beanie");
    expect(h.tc).toBe("");
  });
  it("สุ่มแล้วได้ค่าที่ถูกต้องเสมอ", () => {
    for (let i = 0; i < 50; i++) { const r = randomAvatar(); expect(normalizeAvatar(r)).toEqual(r); }
  });
  it("ไฟล์รูปทุกชิ้นมีอยู่จริงใน public/avatar", () => {
    const missing: string[] = [];
    for (const g of ["f", "m"] as AvatarGender[]) {
      const lists = { hair: AVATAR_HAIR[g], outfit: AVATAR_OUTFIT[g], eyes: AVATAR_EYES, brows: AVATAR_BROWS, mouth: AVATAR_MOUTH, hat: AVATAR_HATS, facc: AVATAR_FACC } as const;
      for (const [cat, list] of Object.entries(lists)) for (const o of list) {
        const s = avatarOptionSrc(cat as keyof typeof lists, g, o.id);
        if (s && !existsSync(pub(s))) missing.push(s);
      }
      const base = avatarLayerSrc({ ...AVATAR_DEFAULT, g }).base;
      if (!existsSync(pub(base))) missing.push(base);
    }
    expect(missing).toEqual([]);
  });
});

describe("avatar-tint", () => {
  it("ผมเทา → สีที่เลือก · เส้นขอบเข้มคงเดิม", () => {
    const p = new Uint8ClampedArray([200, 200, 200, 255, 40, 30, 30, 255]);
    tintHair(p, "#d6a868");
    expect(p[0]).toBeGreaterThan(p[2]);     // โทนน้ำตาลทอง (แดง > น้ำเงิน)
    expect([p[4], p[5], p[6]]).toEqual([40, 30, 30]);
  });
  it("ชุด: ส่วนสีจัดคงเดิม · ส่วนเทาเปลี่ยน", () => {
    const p = new Uint8ClampedArray([230, 40, 40, 255, 180, 180, 180, 255]);
    tintCloth(p, "#3f5a86", 2);
    expect([p[0], p[1], p[2]]).toEqual([230, 40, 40]);
    expect(p[6]).toBeGreaterThan(p[4]);     // โทนน้ำเงิน
  });
  it("คิ้วสีเรียบ + ผมใต้หมวกถูกซ่อน", () => {
    const b = new Uint8ClampedArray([1, 2, 3, 255]); tintFlat(b, "#ffffff");
    expect(b[0]).toBe(230);
    const w = 3, h = 3, hair = new Uint8ClampedArray(w * h * 4).fill(255), hat = new Uint8ClampedArray(w * h * 4);
    hat[(1 * w + 1) * 4 + 3] = 255;         // หมวกที่ (1,1)
    clipHairUnderHat(hair, hat, w, h);
    expect(hair[(0 * w + 1) * 4 + 3]).toBe(0);   // ผมเหนือหมวกหาย
  });
});

describe("avatar-parts: ชิ้นจากคลัง", () => {
  const extra = [
    { id: "u-hat1", cat: "hat" as const, g: null, th: "หมวกใหม่", en: "New hat", src: "/x/hat.png", clipHair: true },
    { id: "u-hairm", cat: "hair" as const, g: "m" as const, th: "ผมชาย", en: "Male hair", src: "/x/h.png" },
  ];
  it("ค่าที่ใช้ชิ้นจากคลังยังอยู่ ถ้าส่งคลังมาด้วย · ไม่ส่ง = กลับเป็นค่าเริ่มต้น", () => {
    expect(normalizeAvatar({ ...AVATAR_DEFAULT, hat: "u-hat1" }, extra).hat).toBe("u-hat1");
    expect(normalizeAvatar({ ...AVATAR_DEFAULT, hat: "u-hat1" }).hat).toBe("");
    // ผมชายใช้กับตัวผู้หญิงไม่ได้
    expect(normalizeAvatar({ ...AVATAR_DEFAULT, hair: "u-hairm" }, extra).hair).toBe(AVATAR_DEFAULT.hair);
    expect(normalizeAvatar({ ...AVATAR_DEFAULT, g: "m", hair: "u-hairm" }, extra).hair).toBe("u-hairm");
  });
  it("path รูป + กติกาหมวก (ไม่ระบายสีเมื่อยังไม่เลือกสี · ซ่อนผมตามที่ตั้ง)", async () => {
    const { avatarHatColor, avatarHatClips } = await import("@/lib/avatar-parts");
    const c = normalizeAvatar({ ...AVATAR_DEFAULT, hat: "u-hat1" }, extra);
    expect(avatarLayerSrc(c, extra).hat).toBe("/x/hat.png");
    expect(avatarHatColor(c)).toBe("");
    expect(avatarHatClips(c, extra)).toBe(true);
  });
});

describe("avatar-cut", () => {
  it("วางตรง: รูปตัวเปล่าที่เลื่อน/ย่อ → หาค่ากลับได้ · ตัดหมวก = เอาเฉพาะส่วนที่เพิ่ม", async () => {
    const sharp = (await import("sharp")).default;
    const { alignToBase, warpImage, cutPart, cropToAvatar, CUT_W, CUT_H, CUT_CROP } = await import("@/lib/avatar-cut");
    const base = new Uint8ClampedArray(await sharp(pub("/avatar/src/base_f.png")).ensureAlpha().raw().toBuffer());
    expect(base.length).toBe(CUT_W * CUT_H * 4);
    // รูป AI จำลอง = ตัวเปล่าที่ขยับ (เลื่อน 24,16 และย่อ 0.96) → warp ด้วยค่าที่หาได้ต้องกลับมาเกือบตรง
    const moved = warpImage(base, { s: 1 / 0.96, tx: -24, ty: -16 });
    const a = alignToBase(base, moved);
    const back = warpImage(moved, a);
    let same = 0, cnt = 0;
    for (let i = 0; i < base.length; i += 4 * 97) { cnt++; if (Math.abs(back[i] - base[i]) < 40) same++; }
    expect(same / cnt).toBeGreaterThan(0.95);
    const img = new Uint8ClampedArray(base);
    for (let y = 250; y < 420; y++) for (let x = 380; x < 650; x++) img.set([150, 150, 150, 255], (y * CUT_W + x) * 4);   // หมวกเทา
    const layer = cutPart("hat", img, base, base);
    expect(layer[(330 * CUT_W + 500) * 4 + 3]).toBe(255);   // ในหมวก
    expect(layer[(650 * CUT_W + 500) * 4 + 3]).toBe(0);     // หน้า (ไม่ใช่หมวก)
    expect(cropToAvatar(layer).length).toBe(CUT_CROP.width * CUT_CROP.height * 4);
  }, 60000);
});

describe("avatar-parts: ชุดตามแผนก + หน้าสุ่มคงที่", () => {
  it("ชุดเดียวกันทั้งสองเพศ: เดรส → ผู้ชายได้เสื้อยืด · ค่าแปลก ๆ กลับเป็นค่าเริ่มต้น", async () => {
    const { normalizeDeptLook } = await import("@/lib/avatar-parts");
    const l = normalizeDeptLook({ same: true, f: { outfit: "dress", oc: "#c94f5a", hat: "hairnet", tc: "" } });
    expect(l.f.outfit).toBe("dress"); expect(l.m.outfit).toBe("tee"); expect(l.m.hat).toBe("hairnet");
    expect(normalizeDeptLook({ f: { outfit: "zzz", oc: "red" } }).f).toEqual({ outfit: "polo", oc: "#3b6ea8", hat: "", tc: "" });
  });
  it("ใส่ชุดแผนก เปลี่ยนแค่ชุด/หมวก · คนเดิมได้หน้าเดิมทุกครั้ง · แต่งเองแล้วใช้ของเขา", async () => {
    const { normalizeDeptLook, applyDeptLook, avatarForPerson } = await import("@/lib/avatar-parts");
    const look = normalizeDeptLook({ same: false, f: { outfit: "polo", oc: "#2f7d6d" }, m: { outfit: "factory", oc: "#2b2b30", hat: "helmet" } });
    const c = applyDeptLook(normalizeAvatar({ ...AVATAR_DEFAULT, g: "m", hair: "center" }), look);
    expect(c.outfit).toBe("factory"); expect(c.hat).toBe("helmet"); expect(c.hair).toBe("center");
    const a = avatarForPerson({ seed: "user-1", look, gender: "f" }), b = avatarForPerson({ seed: "user-1", look, gender: "f" });
    expect(a).toEqual(b); expect(a.outfit).toBe("polo"); expect(a.oc).toBe("#2f7d6d");
    const faces = new Set(Array.from({ length: 12 }, (_, i) => { const x = avatarForPerson({ seed: "p" + i, gender: "f" }); return x.hair + x.eyes + x.skin + x.hc; }));
    expect(faces.size).toBeGreaterThan(6);
    expect(avatarForPerson({ seed: "x", saved: { ...AVATAR_DEFAULT, hair: "bob" }, look }).outfit).toBe(AVATAR_DEFAULT.outfit);
  });
});

describe("avatar-parts: หัวหน้าแผนก", () => {
  it("หัวหน้าที่ยังไม่แต่ง ได้โบว์/หมวกแก๊ปสีทอง · แผนกตั้งหมวกไว้แล้ว หรือแต่งเอง = ไม่ทับ", async () => {
    const { avatarForPerson, normalizeDeptLook } = await import("@/lib/avatar-parts");
    expect(avatarForPerson({ seed: "a", gender: "f", head: true }).hat).toBe("bow");
    expect(avatarForPerson({ seed: "a", gender: "m", head: true }).hat).toBe("cap");
    expect(avatarForPerson({ seed: "a", gender: "m", head: true, look: normalizeDeptLook({ f: { outfit: "factory", hat: "helmet" } }) }).hat).toBe("helmet");
    expect(avatarForPerson({ seed: "a", head: true, saved: { ...AVATAR_DEFAULT } }).hat).toBe("");
  });
});

describe("avatar-parts: ผังที่นั่ง", () => {
  it("ส่งเฉพาะชิ้นจากคลังที่ใช้ · อารมณ์ตามงานค้าง", async () => {
    const { personChibi, chibiMood } = await import("@/lib/avatar-parts");
    const extra = [{ id: "u-a", cat: "hat" as const, g: null, th: "", en: "", src: "/a.png" }, { id: "u-b", cat: "hat" as const, g: null, th: "", en: "", src: "/b.png" }];
    const c = normalizeAvatar({ ...AVATAR_DEFAULT, hat: "u-a" }, extra);
    expect(personChibi(c, extra).extra.map((e) => e.id)).toEqual(["u-a"]);
    expect(personChibi(normalizeAvatar(AVATAR_DEFAULT), extra).extra).toEqual([]);
    expect(chibiMood(c, 0).mouth).toBe("smile");
    expect(chibiMood(c, 5).mouth).toBe("frown");
    expect(chibiMood(c, 1).mouth).toBe(c.mouth);
  });
});

describe("avatar-parts: อารมณ์วันนี้", () => {
  it("หมดอายุเมื่อข้ามวัน (เวลาไทย) · ข้อความตัดที่ 20 ตัว · อารมณ์แปลก ๆ ทิ้ง", async () => {
    const { readAvatarMood, bangkokDay } = await import("@/lib/avatar-parts");
    // 2026-12-12 17:30 UTC = 00:30 ของวันที่ 13 ตามเวลาไทย
    expect(bangkokDay(Date.UTC(2026, 11, 12, 17, 30))).toBe("2026-12-13");
    expect(readAvatarMood({ mood: "happy", note: "ลุย", day: "2026-12-13" }, "2026-12-13")).toEqual({ mood: "happy", note: "ลุย" });
    expect(readAvatarMood({ mood: "happy", day: "2026-12-12" }, "2026-12-13")).toBeNull();
    expect(readAvatarMood({ mood: "zzz", note: "x".repeat(30), day: "d" }, "d")).toEqual({ mood: null, note: "x".repeat(20) });
  });
  it("เปลี่ยนแค่ตา/คิ้ว/ปาก · ตั้งเอง > อัตโนมัติจากงานค้าง", async () => {
    const { applyAvatarMood, autoMood } = await import("@/lib/avatar-parts");
    const c = normalizeAvatar({ ...AVATAR_DEFAULT, hair: "bob" });
    const a = applyAvatarMood(c, "angry");
    expect(a.brows).toBe("angry"); expect(a.mouth).toBe("frown"); expect(a.eyes).toBe(c.eyes); expect(a.hair).toBe("bob");
    expect(autoMood("idea", 9)).toBe("idea"); expect(autoMood(null, 5)).toBe("tired"); expect(autoMood(null, 0)).toBe("good"); expect(autoMood(null, 1)).toBeNull(); expect(autoMood(null)).toBeNull();
  });
});

describe("avatar-cut: ตัวเก็บขอบ", () => {
  // ชิ้น 10×1: [โปร่ง, ขาว, ขาว, เข้ม, ขาว, เข้ม, ...] — คราบขาวติดช่องโปร่งต้องหาย · ขาวที่มีเส้นเข้มกั้นต้องอยู่
  const row = (cols: ([number, number, number, number])[]) => new Uint8ClampedArray(cols.flat());
  const T: [number, number, number, number] = [0, 0, 0, 0], Wt: [number, number, number, number] = [250, 250, 250, 255], D: [number, number, number, number] = [60, 40, 40, 255];
  it("ล้างคราบขาวที่ติดช่องโปร่ง แต่หยุดที่เส้นเข้ม", async () => {
    const { cleanFringe } = await import("@/lib/avatar-cut");
    const px = row([T, Wt, Wt, D, Wt, D, D, D, D, D]);
    const n = cleanFringe(px, 10, 1);
    expect(n).toBe(2);
    expect([3, 7, 11, 15, 19].map((i) => px[i])).toEqual([0, 0, 0, 255, 255]);
  });
  it("dry ไม่แก้รูป · mask จำกัดเฉพาะในกรอบ · fringePercent", async () => {
    const { cleanFringe, fringePercent } = await import("@/lib/avatar-cut");
    const px = row([T, Wt, Wt, D, D]);
    expect(cleanFringe(px, 5, 1, { dry: true })).toBe(2); expect(px[7]).toBe(255);
    expect(cleanFringe(px, 5, 1, { mask: new Uint8Array([0, 1, 0, 0, 0]) })).toBe(1); expect(px[11]).toBe(255);
    expect(fringePercent(row([T, Wt, D, D, D]), 5, 1)).toBeCloseTo(25);
  });
  it("ลบพื้นสีเรียบจากขอบเข้ามา ชิ้นตรงกลางอยู่ครบ", async () => {
    const { removeSolidBg } = await import("@/lib/avatar-cut");
    const w = 20, h = 20, px = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p++) { const x = p % w, y = (p / w) | 0, inside = x >= 8 && x < 12 && y >= 8 && y < 12; px.set(inside ? [200, 30, 30, 255] : [255, 255, 255, 255], p * 4); }
    removeSolidBg(px, w, h);
    expect(px[3]).toBe(0);
    expect(px[(10 * w + 10) * 4 + 3]).toBe(255);
  });
});

import { AVATAR_NECK_Y, avatarFullBody, avatarOptions, rowToExtra, type AvatarExtraPart as XP } from "@/lib/avatar-parts";
import { clipBelow } from "@/lib/avatar-tint";
describe("held item + full-body outfit", () => {
  const held: XP = { id: "u-sword", cat: "held", g: null, th: "ดาบ", en: "Sword", src: "sword.png" };
  const fbOut: XP = { id: "u-knight", cat: "outfit", g: null, th: "ชุดอัศวิน", en: "Knight", src: "knight.png", fb: true };
  it("old configs get no held item and empty held colour", () => {
    const c = normalizeAvatar({ g: "m", hair: "center" });
    expect(c.held).toBe(""); expect(c.hic).toBe("");
    expect(avatarLayerSrc(c).held).toBeNull();
  });
  it("keeps a held item from the library, drops unknown ones", () => {
    expect(normalizeAvatar({ held: "u-sword", hic: "#c0392b" }, [held]).held).toBe("u-sword");
    expect(normalizeAvatar({ held: "u-gone" }, [held]).held).toBe("");
    expect(avatarOptions("held", "f", [held]).map((o) => o.id)).toEqual(["", "u-sword"]);
    expect(avatarLayerSrc(normalizeAvatar({ held: "u-sword" }, [held]), [held]).held).toBe("sword.png");
  });
  it("changing the held item resets its colour", () => {
    const c = normalizeAvatar({ held: "u-sword", hic: "#c0392b" }, [held]);
    expect(setAvatarField(c, "held", "", [held]).hic).toBe("");
  });
  it("full-body outfit flag comes from meta and skips the body below the neck", () => {
    const ex = rowToExtra({ part_key: "u-knight", category: "outfit", gender: null, name_th: "x", name_en: null, image_key: "k.png", meta: { full_body: true } });
    expect(ex.fb).toBe(true);
    expect(rowToExtra({ part_key: "u-h", category: "hat", gender: null, name_th: "x", name_en: null, image_key: "k.png", meta: { full_body: true } }).fb).toBeUndefined();
    expect(avatarFullBody(normalizeAvatar({ outfit: "u-knight" }, [fbOut]), [fbOut])).toBe(true);
    expect(avatarFullBody(normalizeAvatar({ outfit: "denim" }, [fbOut]), [fbOut])).toBe(false);
    const w = 4, h = 4, px = new Uint8ClampedArray(w * h * 4).fill(255);
    clipBelow(px, 2, w);
    expect(px[(1 * w + 3) * 4 + 3]).toBe(255); expect(px[(2 * w) * 4 + 3]).toBe(0); expect(px[(3 * w + 3) * 4 + 3]).toBe(0);
    expect(AVATAR_NECK_Y).toBeGreaterThan(300);
  });
});

import { AVATAR_PROMPTS_PART, avatarModePrompt, avatarMultiPrompt } from "@/lib/avatar-parts";
describe("colour-mode prompts", () => {
  it("adds the key / finished colour rule for A and B", () => {
    expect(avatarModePrompt("outfit", true, null)).toBe(AVATAR_PROMPTS_PART.outfit);
    const k = avatarModePrompt("outfit", false, "key");
    for (const hex of ["#D4D4D4", "#29B6F6", "#E040FB", "#FFCCAA"]) expect(k).toContain(hex);
    expect(avatarModePrompt("held", true, "finished")).toContain("#FFCCAA");
    expect(avatarMultiPrompt("hat", 3, true, "key")).toContain("#E040FB");
  });
});
