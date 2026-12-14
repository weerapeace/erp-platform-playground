import { afterEach, describe, expect, it } from "vitest";
import {
  avatarBuiltins, avatarOptions, avatarPickable, builtinKey, cleanHiddenBuiltins, isBuiltinHidden, normalizeAvatar, randomAvatar, setAvatarHiddenBuiltins,
} from "@/lib/avatar-parts";

afterEach(() => setAvatarHiddenBuiltins([]));

describe("hidden built-in parts", () => {
  it("cleans the stored list (bad entries dropped, duplicates removed)", () => {
    expect(cleanHiddenBuiltins(["hat:cap", "hat:cap", "nope:x", 3, "outfit:a b", "outfit:hoodie"])).toEqual(["hat:cap", "outfit:hoodie"]);
    expect(cleanHiddenBuiltins(null)).toEqual([]);
  });
  it("marks hidden built-ins so pickers skip them, but keeps the one being worn", () => {
    const first = avatarBuiltins("outfit", "f")[0];
    setAvatarHiddenBuiltins([builtinKey("outfit", first.id)]);
    expect(isBuiltinHidden("outfit", first.id)).toBe(true);
    const opts = avatarOptions("outfit", "f");
    const o = opts.find((x) => x.id === first.id)!;
    expect(o.hid).toBe(true);
    expect(opts.filter((x) => avatarPickable(x)).some((x) => x.id === first.id)).toBe(false);
    expect(opts.filter((x) => avatarPickable(x, first.id)).some((x) => x.id === first.id)).toBe(true);
  });
  it("a saved avatar wearing a hidden built-in still renders it", () => {
    const hat = avatarBuiltins("hat", "f")[0];
    setAvatarHiddenBuiltins([builtinKey("hat", hat.id)]);
    expect(normalizeAvatar({ g: "f", hat: hat.id }).hat).toBe(hat.id);
  });
  it("random avatars never pick a hidden built-in", () => {
    const all = avatarBuiltins("hair", "f");
    setAvatarHiddenBuiltins(all.slice(1).map((o) => builtinKey("hair", o.id)));
    for (let i = 0; i < 20; i++) {
      let n = i; const rand = () => { n = (n * 9301 + 49297) % 233280; return n / 233280; };
      const c = randomAvatar(rand);
      if (c.g === "f") expect(c.hair).toBe(all[0].id);
    }
  });
  it("hiding in one category doesn't hide the same id elsewhere", () => {
    const id = avatarBuiltins("eyes", "f")[0].id;
    setAvatarHiddenBuiltins([builtinKey("hat", id)]);
    expect(avatarOptions("eyes", "f").find((x) => x.id === id)?.hid).toBeFalsy();
  });
});
