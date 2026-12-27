import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { CHAR3D_PART, CHARACTERS, characterFileKey, characterOf, characterParts, cleanLook, cleanLookName, cleanThumb, lookDiffCount, lookKey } from "@/lib/characters-3d";
import { isSafeR2Key } from "@/lib/r2";

const PUB = join(process.cwd(), "public/char3d");
const read = (...p: string[]) => readFileSync(join(PUB, ...p), "utf8");

describe("characters-3d look", () => {
  it("keeps numbers, colours and part ids; drops anything else", () => {
    expect(cleanLook({ eo: 52, z: 0, p_hb: "gal", c_hair: "#fbe3a0", a_bow: true, bad: "<img src=x>", o: { a: 1 }, "x y": 1, n: Number.NaN })).toEqual({ eo: 52, p_hb: "gal", c_hair: "#fbe3a0", a_bow: 1 });
    expect(cleanLook([1])).toBeNull();
    expect(cleanLook(null)).toBeNull();
    expect(cleanLook(Object.fromEntries(Array.from({ length: 401 }, (_, i) => [`k${i}`, 1])))).toBeNull();
  });
  it("compares looks without caring about order or empty values", () => {
    expect(lookKey({ a: 1, b: 2, c: 0 })).toBe(lookKey({ b: 2, a: 1 }));
    expect(lookKey({ a: 1 })).not.toBe(lookKey({ a: 2 }));
    expect(lookDiffCount({ a: 1, b: 2 }, { a: 1, c: 3 })).toBe(2);
  });
  it("cleans names and thumbnails", () => {
    expect(cleanLookName("  ลุค   ใหม่ ")).toBe("ลุค ใหม่");
    expect(cleanLookName(5)).toBe("");
    expect(cleanThumb("data:image/webp;base64,AAAA")).toBeTruthy();
    expect(cleanThumb("data:image/svg+xml;base64,AAAA")).toBeNull();
    expect(cleanThumb(`data:image/webp;base64,${"A".repeat(130_000)}`)).toBeNull();
  });
});

describe("characters-3d files", () => {
  it.each(CHARACTERS.map((c) => [c.key, c] as const))("%s: page, code and cover are in the repo", (key, c) => {
    for (const f of ["index.html", "app.js", "cover.webp", "run.webp"]) expect(existsSync(join(PUB, key, f)), f).toBe(true);
    expect(statSync(join(PUB, key, "index.html")).size).toBeLessThan(400_000);
    expect(isSafeR2Key(characterFileKey(c))).toBe(true);
    expect((characterParts(c) - 1) * CHAR3D_PART).toBeLessThan(c.bytes);
    expect(read(key, "app.js")).not.toMatch(/localStorage\.setItem\(K\+/);
  });
  it("pink punk keeps its approved skin shading (pixieFit6.surface), other characters stay without it", () => {
    for (const c of CHARACTERS) expect(/float arc4=/.test(read(c.key, "app.js")) && /vec3 eye4=/.test(read(c.key, "app.js")), c.key).toBe(c.key === "punk-pink");
  });
  it("unknown character = null", () => { expect(characterOf("../x")).toBeNull(); });

  it("every Thai word on the maker page has English", () => {
    const box = { window: {} as { char3dWords?: Record<string, string> } };
    runInNewContext(read("lang.js"), box);
    const words = Object.keys(box.window.char3dWords ?? {}).sort((a, b) => b.length - a.length);
    // ของเดิมที่เว็บไม่ใช้แล้ว (คลังในเบราว์เซอร์)
    const unused = /ตัวปัจจุบัน|บันทึกทับ|ที่เก็บในเครื่องเต็ม|บันทึกแล้ว ตั้งชื่อ|ลบแล้ว กดย้อนกลับในหน้า|^ชื่อตัวละคร|^ตัวละคร$|กด Ctrl$|^เพื่อคัดลอก$|^ส่วนที่ยังไม่เลือกสี/;
    const miss = new Set<string>();
    for (const c of CHARACTERS) for (const f of ["index.html", "app.js"]) {
      const src = read(c.key, f).replace(/data:image[^"']+/g, "").replace(/<style>[\s\S]*?<\/style>/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;}])\/\/ [^\n]*/g, "$1");
      for (const m of src.matchAll(/[\u0E00-\u0E7F][\u0E00-\u0E7F\w .,()/–\-:%"]*/g)) {
        let s = m[0].trim();
        if (unused.test(s)) continue;
        for (const w of words) if (s.includes(w)) s = s.split(w).join("");
        if (/[\u0E00-\u0E7F]/.test(s)) miss.add(m[0].trim());
      }
    }
    expect([...miss]).toEqual([]);
  });

  it("ทุกตัววาดน้อยลงตอนไม่ได้จับ (กันคอมกระตุก)", () => {
    for (const c of CHARACTERS) expect(readFileSync(`public/char3d/${c.key}/app.js`, "utf8")).toContain("window.char3dSkip?.(!!goal)");
  });
});
