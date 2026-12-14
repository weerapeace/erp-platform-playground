import { describe, it, expect } from "vitest";
import {
  avatarDrawOrder, avatarHatClips, layerFromStack, layerStack, normalizeAvatar, normalizePartLayer, rowToExtra,
  type AvatarExtraPart, type AvatarPartLayer,
} from "@/lib/avatar-parts";
import { ZONE_2, ZONE_BACK, decodeZones, encodeZones, keepBack, withZone, zoneHas, zoneHasBack } from "@/lib/avatar-zones";

const part = (id: string, cat: AvatarExtraPart["cat"], ly?: AvatarPartLayer, more: Partial<AvatarExtraPart> = {}): AvatarExtraPart => ({ id, cat, g: null, th: id, en: id, src: `/x/${id}.png`, ...(ly ? { ly } : {}), ...more });
const keys = (o: ReturnType<typeof avatarDrawOrder>) => o.map((s) => (s.part ? `${s.k}:${s.part}` : s.k));
const DEFAULT = ["base", "eyes", "brows", "mouth", "facc", "outfit", "hair", "held", "hat"];

describe("per-part draw layer", () => {
  it("keeps the category order when nothing is set", () => {
    const c = normalizeAvatar({ g: "f", facc: "glasses" });
    expect(keys(avatarDrawOrder(c))).toEqual(DEFAULT);
  });
  it("beard over hair, top hat over everything, under-outfit", () => {
    const extra = [part("u-beard", "facc", { above: "hair" }), part("u-veil", "hat", "top"), part("u-tie", "held", "under-outfit")];
    const c = normalizeAvatar({ g: "m", facc: "u-beard", hat: "u-veil", held: "u-tie" }, extra);
    expect(keys(avatarDrawOrder(c, extra))).toEqual(["base", "eyes", "brows", "mouth", "held", "outfit", "hair", "facc", "hat"]);
  });
  it("top beats a later category: a top beard draws above the hat", () => {
    const extra = [part("u-beard", "facc", "top")];
    const c = normalizeAvatar({ g: "m", facc: "u-beard", hat: "cap" }, extra);
    expect(keys(avatarDrawOrder(c, extra)).slice(-2)).toEqual(["hat", "facc"]);
  });
  it("full-body outfit stays under the body when no layer is set", () => {
    const extra = [part("u-onesie", "outfit", undefined, { fb: true })];
    const c = normalizeAvatar({ g: "f", outfit: "u-onesie" }, extra);
    expect(keys(avatarDrawOrder(c, extra)).slice(0, 2)).toEqual(["outfit", "base"]);
  });
  it("full-body outfit set to over-hair draws above the hair", () => {
    const extra = [part("u-elf", "outfit", { above: "hair" }, { fb: true })];
    const c = normalizeAvatar({ g: "f", outfit: "u-elf" }, extra);
    const ks = keys(avatarDrawOrder(c, extra));
    expect(ks[0]).toBe("base");
    expect(ks.indexOf("outfit")).toBe(ks.indexOf("hair") + 1);
  });
  it("full-body outfit preview keeps the default hair on top and draws only one outfit", () => {
    // ตัวอย่างตอนอัปโหลด: ชุดทับตัวทั้งหมด (u-preview) + ผมตั้งต้น → ผมต้องอยู่ · ชุดเดิมไม่ถูกวาดซ้อน
    for (const cm of [undefined, "finished" as const]) {
      const extra = [part("u-preview", "outfit", undefined, { fb: true, g: "f", ...(cm ? { cm } : {}) })];
      const c = normalizeAvatar({ g: "f", outfit: "u-preview" }, extra);
      expect(c.outfit).toBe("u-preview");
      expect(c.hair).not.toBe("");
      const ks = keys(avatarDrawOrder(c, extra));
      expect(ks).toEqual(["outfit", "base", "eyes", "brows", "mouth", "facc", "hair", "held", "hat"]);
      expect(ks.filter((k) => k === "outfit")).toHaveLength(1);
      expect(ks.indexOf("hair")).toBeGreaterThan(ks.indexOf("base"));
    }
    // ใส่หมวดผิดเป็นผม = ผมหาย + ชุดตั้งต้นกลับมา (อาการที่เจ้าของเจอ) — ต้องเป็นชิ้นหมวดชุดเท่านั้น
    const wrong = [part("u-preview", "hair", undefined, { g: "f" })];
    expect(normalizeAvatar({ g: "f", outfit: "u-preview" }, wrong).outfit).not.toBe("u-preview");
  });
  it("back-layer pixels draw first, the rest stays in place", () => {
    const extra = [part("u-veil", "hat")];
    const c = normalizeAvatar({ g: "f", hat: "u-veil" }, extra);
    const o = keys(avatarDrawOrder(c, extra, { hat: true }));
    expect(o[0]).toBe("hat:back");
    expect(o[o.length - 1]).toBe("hat:front");
  });
  it("a top hat never hides hair by itself", () => {
    const top = [part("u-crown", "hat", "top", { clipHair: true })], plain = [part("u-crown", "hat", undefined, { clipHair: true })];
    expect(avatarHatClips(normalizeAvatar({ hat: "u-crown" }, top), top)).toBe(false);
    expect(avatarHatClips(normalizeAvatar({ hat: "u-crown" }, plain), plain)).toBe(true);
  });
  it("reads meta.layer safely", () => {
    expect(normalizePartLayer("top")).toBe("top");
    expect(normalizePartLayer({ above: "hair" })).toEqual({ above: "hair" });
    expect(normalizePartLayer({ above: "nope" })).toBeUndefined();
    expect(normalizePartLayer("x")).toBeUndefined();
    const row = { part_key: "u-a", category: "facc" as const, gender: null, name_th: "a", name_en: null, image_key: "k", meta: { layer: { above: "hair" } } };
    expect(rowToExtra(row).ly).toEqual({ above: "hair" });
    expect(rowToExtra({ ...row, category: "eyes" }).ly).toBeUndefined();
  });
});

describe("drag list ↔ stored layer", () => {
  it("round-trips every insertion point", () => {
    expect(layerStack("facc", undefined)).toEqual(["body", "face", "this", "outfit", "hair", "held", "hat"]);
    expect(layerStack("facc", { above: "hair" })).toEqual(["body", "face", "outfit", "hair", "this", "held", "hat"]);
    expect(layerStack("hat", "under-outfit")).toEqual(["body", "face", "facc", "this", "outfit", "hair", "held"]);
    for (const ly of [undefined, "top", "under-outfit", { above: "hair" }, { above: "face" }] as (AvatarPartLayer | undefined)[]) {
      const back = layerFromStack("facc", layerStack("facc", ly));
      expect(layerStack("facc", back)).toEqual(layerStack("facc", ly));
    }
  });
  it("dragging to the top = top · back to the default slot = by category", () => {
    expect(layerFromStack("facc", ["body", "face", "outfit", "hair", "held", "hat", "this"])).toBe("top");
    expect(layerFromStack("facc", ["body", "face", "this", "outfit", "hair", "held", "hat"])).toBeUndefined();
    expect(layerFromStack("facc", ["this", "body", "face", "outfit", "hair", "held", "hat"])).toEqual({ above: "body" });
  });
});

describe("back-layer bit in the zone map", () => {
  it("survives PNG encoding and is invisible to old readers", () => {
    const z = new Uint8Array([0, 1 | ZONE_BACK, ZONE_2, 5 | ZONE_BACK, ZONE_BACK]);
    const px = encodeZones(z);
    expect(Array.from({ length: 5 }, (_, i) => Math.round(px[i * 4] / 50))).toEqual([0, 1, 4, 5, 0]);
    expect(Array.from(decodeZones(px))).toEqual(Array.from(z));
    expect(zoneHas(z, ZONE_2)).toBe(true);
    expect(zoneHas(z, 5)).toBe(true);
    expect(zoneHasBack(z)).toBe(true);
    expect(withZone(1 | ZONE_BACK, 4)).toBe(4 | ZONE_BACK);
    expect(Array.from(keepBack(new Uint8Array([3, 3, 3, 3, 3]), z))).toEqual([3, 3 | ZONE_BACK, 3, 3 | ZONE_BACK, 3 | ZONE_BACK]);
  });
});
