import { describe, it, expect } from "vitest";
import {
  avatarForPerson, avatarOptions, normalizeAvatar, normalizeDeptLook, partFitsGender, partGenderOf, setAvatarField,
  type AvatarExtraPart,
} from "@/lib/avatar-parts";

const part = (id: string, cat: AvatarExtraPart["cat"], g: AvatarExtraPart["g"]): AvatarExtraPart => ({ id, cat, g, th: id, en: id, src: `/x/${id}.png` });
const extra = [part("u-hf", "hair", "f"), part("u-hm", "hair", "m"), part("u-hb", "hair", null), part("u-ob", "outfit", null), part("u-om", "outfit", "m"), part("u-eb", "eyes", null)];
const ids = (cat: AvatarExtraPart["cat"], g: "f" | "m") => avatarOptions(cat, g, extra).map((o) => o.id).filter((x) => x.startsWith("u-"));

describe("unisex parts (gender = null)", () => {
  it("fit the matching gender or both", () => {
    expect(partFitsGender({ g: null }, "f")).toBe(true);
    expect(partFitsGender({ g: null }, "m")).toBe(true);
    expect(partFitsGender({ g: "f" }, "f")).toBe(true);
    expect(partFitsGender({ g: "f" }, "m")).toBe(false);
    expect(partFitsGender({}, "m")).toBe(true);
  });
  it("read the gender choice from a form: f / m / anything else = both", () => {
    expect(partGenderOf("f")).toBe("f");
    expect(partGenderOf("m")).toBe("m");
    expect(partGenderOf("both")).toBeNull();
    expect(partGenderOf("")).toBeNull();
    expect(partGenderOf(null)).toBeNull();
  });
  it("show in the maker for every category, for both genders", () => {
    expect(ids("hair", "f")).toEqual(["u-hf", "u-hb"]);
    expect(ids("hair", "m")).toEqual(["u-hm", "u-hb"]);
    expect(ids("outfit", "f")).toEqual(["u-ob"]);
    expect(ids("eyes", "m")).toEqual(["u-eb"]);
  });
  it("stay valid on save for either gender; one-gender parts fall back", () => {
    expect(normalizeAvatar({ g: "m", hair: "u-hb", outfit: "u-ob" }, extra)).toMatchObject({ hair: "u-hb", outfit: "u-ob" });
    expect(normalizeAvatar({ g: "m", hair: "u-hf" }, extra).hair).not.toBe("u-hf");
  });
  it("are kept when the character switches gender", () => {
    const f = normalizeAvatar({ g: "f", hair: "u-hb", outfit: "u-ob" }, extra);
    expect(setAvatarField(f, "g", "m", extra)).toMatchObject({ g: "m", hair: "u-hb", outfit: "u-ob" });
    const f2 = normalizeAvatar({ g: "f", hair: "u-hf" }, extra);
    expect(setAvatarField(f2, "g", "m", extra).hair).not.toBe("u-hf");
  });
  it("work in server chibi resolution and department looks", () => {
    const look = normalizeDeptLook({ same: true, f: { outfit: "u-ob", oc: "#3f5a86" } }, extra);
    expect(look.f.outfit).toBe("u-ob");
    for (const gender of ["f", "m"] as const) expect(avatarForPerson({ look, gender, seed: "x", extra }).outfit).toBe("u-ob");
    const lookM = normalizeDeptLook({ same: false, m: { outfit: "u-om" }, f: { outfit: "u-om" } }, extra);
    expect(lookM.m.outfit).toBe("u-om");
    expect(lookM.f.outfit).not.toBe("u-om");
  });
});
