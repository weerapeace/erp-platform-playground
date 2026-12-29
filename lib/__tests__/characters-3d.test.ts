import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { CHAR3D_KIT, CHAR3D_PART, CHAR3D_PET, CHARACTERS, char3dFileKey, char3dParts, char3dPetKey, characterOf, cleanRunners, runnersFor, cleanLook, cleanLookName, cleanThumb, lookDiffCount, lookKey, upgradeDraft, upgradeLook } from "@/lib/characters-3d";
import { isSafeR2Key } from "@/lib/r2";

const PUB = join(process.cwd(), "public/char3d");
const KIT = CHAR3D_KIT.key;
const read = (...p: string[]) => readFileSync(join(PUB, ...p), "utf8");

describe("characters-3d look", () => {
  it("keeps numbers, colours and part ids; drops anything else", () => {
    expect(cleanLook({ eo: 52, z: 0, p_hb: "gal", c_hair: "#fbe3a0", g_hair: "8f7bff-ffd9a0-y50", a_bow: true, bad: "<img src=x>", o: { a: 1 }, "x y": 1, n: Number.NaN })).toEqual({ eo: 52, p_hb: "gal", c_hair: "#fbe3a0", g_hair: "8f7bff-ffd9a0-y50", a_bow: 1 });
    expect(cleanLook([1])).toBeNull();
    expect(cleanLook(null)).toBeNull();
    expect(cleanLook(Object.fromEntries(Array.from({ length: 401 }, (_, i) => [`k${i}`, 1])))).toBeNull();
  });
  it("keeps hair edits but caps their size", () => {
    const cut = "AAZgA".repeat(90);
    expect(cleanLook({ e_b: cut, p_hmv: "silk", z_f0: "#8b52d6" })).toEqual({ e_b: cut, p_hmv: "silk", z_f0: "#8b52d6" });
    expect(cleanLook({ e_b: "A".repeat(24001), e_s: "<b>", c_hair: cut })).toEqual({});
    expect(Object.keys(cleanLook({ e_a: "A".repeat(24000), e_b: "A".repeat(24000), e_c: "A".repeat(24000) })!)).toHaveLength(2);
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
  it.each(CHARACTERS.map((c) => c.key))("%s: card and running pictures are in the repo", (key) => {
    for (const f of ["cover.webp", "run.webp"]) expect(existsSync(join(PUB, key, f)), f).toBe(true);
  });
  it("one shared kit for every character", () => {
    expect(statSync(join(PUB, KIT, "index.html")).size).toBeLessThan(400_000);
    expect(isSafeR2Key(char3dFileKey())).toBe(true);
    expect((char3dParts() - 1) * CHAR3D_PART).toBeLessThan(CHAR3D_KIT.bytes);
    expect(char3dParts() * CHAR3D_PART).toBeGreaterThanOrEqual(CHAR3D_KIT.bytes);
    expect(read(KIT, "app.js")).not.toMatch(/localStorage\.setItem\(K\+/);
  });
  it("hair, outfits and accessories of all three characters are in the kit", () => {
    const app = read(KIT, "app.js");
    for (const k of ["p_hb:'gal'", "p_hb:'punk'", "p_top:'gal'", "p_top:'punk'", "p_top:'rose'"]) expect(app, k).toContain(k);
  });
  it("pink punk's approved skin shading (pixieFit6.surface) is kept as its own skin choice", () => {
    const app = read(KIT, "app.js");
    expect(app).toMatch(/if\(pfn>\.5[^)]*pq/);
    expect(app).toContain("float arc4=");
    expect(app).toContain("SHV.p_fin==='glow'");
    expect(upgradeLook("punk-pink", {}).p_fin).toBe("glow");
  });
  it("unsaved work from before the kits were merged keeps its look", () => {
    expect(upgradeLook("pink-girl", { c_hair: "#ffffff" })).toMatchObject({ a_pcap: 1, a_ehoo: 1, c_hair: "#ffffff" });
    expect(upgradeLook("blonde-pink", { p_fin: "glow" }).p_fin).toBe("glow");
    expect(upgradeLook("punk-pink", { p_sock: "off" }).p_sock).toBe("knee");
  });
  it("unsaved new characters get the new motion, saved ones stay as they were", () => {
    expect(upgradeDraft("bunpink", { c_hair: "#ffffff" }, 2, true)).toEqual({ p_hmv: "silk", p_psk: "soft", p_pdg: "on", c_hair: "#ffffff" });
    expect(upgradeDraft("bunpink", { eo: 5 }, 2, false)).toEqual({ eo: 5 });
    expect(upgradeDraft("bunpink", { eo: 5 }, 3, true)).toEqual({ eo: 5 });
  });
  it("loading runners: chosen number, opened one leads, bad settings fall back", () => {
    const keys = (lead: string, n: number, off: string[] = []) => runnersFor(lead, { n, off }).map((c) => c.key);
    expect(keys("lace-gold", 3)).toEqual(["lace-gold", "pink-girl", "blonde-pink"]);
    expect(keys("lace-gold", 2, ["lace-gold", "pink-girl"])).toEqual(["lace-gold", "blonde-pink"]);
    expect(keys("pink-girl", 0)).toEqual([]);
    expect(cleanRunners({ n: 99, off: ["pink-girl", "x"] })).toEqual({ n: CHARACTERS.length - 1, off: ["pink-girl"] });
    expect(cleanRunners({ n: -2 })).toEqual({ n: 0, off: [] });
    expect(cleanRunners({ n: 4, off: CHARACTERS.map((c) => c.key) })?.n).toBe(1);
    expect(cleanRunners("3")).toBeNull();
  });
  it("unknown character = null", () => { expect(characterOf("../x")).toBeNull(); });

  it("every Thai word on the maker page has English", () => {
    const box = { window: {} as { char3dWords?: Record<string, string> } };
    runInNewContext(read("lang.js"), box);
    const words = Object.keys(box.window.char3dWords ?? {}).sort((a, b) => b.length - a.length);
    // ของเดิมที่เว็บไม่ใช้แล้ว (คลังในเบราว์เซอร์)
    const unused = /ตัวปัจจุบัน|บันทึกทับ|ที่เก็บในเครื่องเต็ม|บันทึกแล้ว ตั้งชื่อ|ลบแล้ว กดย้อนกลับในหน้า|^ชื่อตัวละคร|^ตัวละคร$|กด Ctrl$|^เพื่อคัดลอก$|^ส่วนที่ยังไม่เลือกสี/;
    const miss = new Set<string>();
    for (const f of ["index.html", "app.js"]) {
      const src = read(KIT, f).replace(/data:image[^"']+/g, "").replace(/<style>[\s\S]*?<\/style>/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;}])\/\/ [^\n]*/g, "$1");
      for (const m of src.matchAll(/[\u0E00-\u0E7F][\u0E00-\u0E7F\w .,()/–\-:%"]*/g)) {
        let s = m[0].trim();
        if (unused.test(s)) continue;
        for (const w of words) if (s.includes(w)) s = s.split(w).join("");
        if (/[\u0E00-\u0E7F]/.test(s)) miss.add(m[0].trim());
      }
    }
    expect([...miss]).toEqual([]);
  });

  it("pet cat: its own small file, code matches, choices survive saving", () => {
    expect(isSafeR2Key(char3dPetKey())).toBe(true);
    expect(CHAR3D_PET.bytes).toBeGreaterThan(1_000_000);
    expect(CHAR3D_PET.bytes).toBeLessThanOrEqual(CHAR3D_PART);
    expect(read("pet-cat.js")).toContain("window.petCat=");
    expect(read(KIT, "index.html")).toMatch(/<html[^>]* data-pet="[0-9a-f]{8}"/);
    expect(read("three.js")).not.toContain("PETZ=");
    const pet = { t_on: "cat", t_do: "rfol", t_sz: "l", t_xcap: 1, tc_fur: "#8fd3f2" };
    expect(cleanLook(pet)).toEqual(pet);
  });
  it("ทุกตัววาดน้อยลงตอนไม่ได้จับ (กันคอมกระตุก)", () => {
    expect(read(KIT, "app.js")).toContain("window.char3dSkip?.(!!goal");
  });
});
