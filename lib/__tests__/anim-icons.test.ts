import { describe, expect, it } from "vitest";
import { animUploadCode, animUploadValue, checkLottieJson, checkSvgMarkup, cleanAnimCategory, cleanAnimRefs, newAnimCode, ANIM_CODE_RE } from "../anim-icons";
import { parseAnimValue } from "../icon-anim-value";
import { DEFAULT_ICON_SETTINGS, cleanIconSettings, resolveIcon } from "../icon-registry";
import { cleanTypeIcon, typeIconKind } from "../pattern-tickets";

describe("คลังไอคอนขยับ — ค่า a:u-", () => {
  it("สร้าง/อ่านรหัส", () => {
    const code = newAnimCode();
    expect(ANIM_CODE_RE.test(code)).toBe(true);
    expect(animUploadCode(animUploadValue(code))).toBe(code);
    expect(animUploadCode("a:bell")).toBeNull();
  });
  it("parseAnimValue รู้จัก u- และไม่มีท่า", () => {
    const p = parseAnimValue("a:u-abcd1234");
    expect(p?.upload).toBe(true);
    expect(p?.move ?? null).toBeNull();
    expect(parseAnimValue("a:bell")?.upload).toBe(false);
  });
  it("หมวดไม่รู้จัก = other", () => {
    expect(cleanAnimCategory("doc")).toBe("doc");
    expect(cleanAnimCategory("xx")).toBe("other");
  });
});

describe("cleanAnimRefs + วาด", () => {
  const refs = cleanAnimRefs([
    { code: "lot1abcd", kind: "lottie", src: "anim-icons/a.json", tint: true, name: "กระดิ่ง" },
    { code: "gif1abcd", kind: "gif", src: "anim-icons/a.gif", tint: true, name: "ดาว" },
    { code: "svg1abcd", kind: "svg", svg: "<svg xmlns='http://www.w3.org/2000/svg'><circle r='4'/></svg>", name: "วง" },
    { code: "BAD!", kind: "lottie", src: "x" },
  ]);
  it("กรองรายการผิด · tint เฉพาะ lottie", () => {
    expect(refs.map((r) => r.code)).toEqual(["lot1abcd", "gif1abcd", "svg1abcd"]);
    expect(refs.find((r) => r.code === "gif1abcd")?.tint).toBe(false);
  });
  it("resolveIconValue วาดได้ทุกชนิด · ไม่รู้จัก = null", () => {
    const s = { ...DEFAULT_ICON_SETTINGS, anim: refs };
    const l = resolveIcon({ value: "a:u-lot1abcd" }, s);
    expect(l && l.kind === "img" && l.tint && !l.raw).toBeTruthy();
    const g = resolveIcon({ value: "a:u-gif1abcd" }, s);
    expect(g && g.kind === "img" && g.raw).toBeTruthy();
    const v = resolveIcon({ value: "a:u-svg1abcd" }, s);
    expect(v && v.kind === "img" && v.src.startsWith("data:image/svg+xml")).toBeTruthy();
    expect(resolveIcon({ value: "a:u-nothere1" }, s)).toBeNull();
  });
  it("cleanIconSettings เก็บ anim", () => {
    expect(cleanIconSettings({ anim: refs }).anim).toHaveLength(3);
    expect(cleanIconSettings({}).anim).toEqual([]);
  });
});

describe("checkSvgMarkup — กันโค้ดอันตราย", () => {
  const ok = (s: string) => checkSvgMarkup(s).ok;
  it("SVG ขยับปกติผ่าน · อ้าง #id ภายในได้", () => {
    expect(ok('<svg viewBox="0 0 24 24"><circle r="4"><animate attributeName="r" values="2;4;2" dur="1s" repeatCount="indefinite"/></circle></svg>')).toBe(true);
    expect(ok('<svg><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/><use href="#g"/></svg>')).toBe(true);
  });
  it("สคริปต์ / on* / ลิงก์นอก / foreignObject ไม่ผ่าน", () => {
    expect(ok("<svg><script>alert(1)</script></svg>")).toBe(false);
    expect(ok('<svg><rect onclick="x()"/></svg>')).toBe(false);
    expect(ok('<svg><a href="javascript:alert(1)"><rect/></a></svg>')).toBe(false);
    expect(ok('<svg><image href="https://evil.example/x.png"/></svg>')).toBe(false);
    expect(ok("<svg><rect fill=\"url('https://evil.example/x')\"/></svg>")).toBe(false);
    expect(ok("<svg><foreignObject><div/></foreignObject></svg>")).toBe(false);
    expect(ok("not svg")).toBe(false);
  });
});

describe("checkLottieJson", () => {
  it("ต้องมี layers + w + h", () => {
    expect(checkLottieJson(JSON.stringify({ v: "5", w: 24, h: 24, layers: [] })).ok).toBe(true);
    expect(checkLottieJson(JSON.stringify({ hello: 1 })).ok).toBe(false);
    expect(checkLottieJson("{bad").ok).toBe(false);
  });
});

describe("ไอคอนประเภทงานรับค่าขยับจากตัวเลือกกลาง", () => {
  it("a:* บันทึกได้ · ขนาดแบบไลบรารี", () => {
    expect(cleanTypeIcon("a:u-abcd1234", "x")).toBe("a:u-abcd1234");
    expect(cleanTypeIcon("a:needle-thread~bounce", "x")).toBe("a:needle-thread~bounce");
    expect(cleanTypeIcon("a:<script>", "x")).toBeNull();
    expect(typeIconKind("a:u-abcd1234")).toBe("library");
    expect(typeIconKind("a:sc-truck")).toBe("library");
    expect(typeIconKind("a:bell")).toBe("line");
  });
});
