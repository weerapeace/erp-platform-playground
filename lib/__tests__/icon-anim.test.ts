import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FULL_ANIMS, ICON_MOVES, animFromLine, animValue, autoMove, effectiveMove, parseAnimValue } from "../icon-anim";
import { erpIconDef, ERP_ICONS } from "../erp-icons";
import { isLegacyIconValue, joinIconColor, resolveIcon, splitIconColor, DEFAULT_ICON_SETTINGS } from "../icon-registry";
import { isIconValue } from "../flowchart";

const css = readFileSync(join(process.cwd(), "components/icon/icon-anim.css"), "utf8");

describe("ไอคอนขยับกลาง (lib/icon-anim · เจ้าของเลือก 2026-12-04)", () => {
  it("ค่า a: แยก/สร้างกลับได้ · ท่าผิด/ชื่อแปลก = null", () => {
    expect(parseAnimValue("a:bell")).toEqual({ key: "bell", move: null, color: null, lottie: false, upload: false });
    expect(parseAnimValue("a:truck~slide#2563EB")).toEqual({ key: "truck", move: "slide", color: "#2563eb", lottie: false, upload: false });
    expect(parseAnimValue("a:lt-confetti")).toMatchObject({ key: "lt-confetti", lottie: true });
    expect(parseAnimValue("a:bell~dance")).toBeNull();
    expect(parseAnimValue("i:bell")).toBeNull();
    expect(parseAnimValue("a:<svg>")).toBeNull();
    expect(animValue("truck", "slide", "#2563EB")).toBe("a:truck~slide#2563eb");
    expect(animFromLine("i:bell#d85a30")).toBe("a:bell#d85a30");
  });

  it("แอนิเมชันเต็มชุดแรก ~40-60 ตัว · ทุกตัวมีไอคอนจริง · ชิ้นส่วนอ้างเส้นที่มีจริง · ทุกท่ามีใน CSS", () => {
    const keys = Object.keys(FULL_ANIMS);
    expect(keys.length).toBeGreaterThanOrEqual(40);
    for (const k of keys) {
      const def = erpIconDef(k);
      expect(def, k).not.toBeNull();
      for (const [i, part] of Object.entries(FULL_ANIMS[k].parts)) {
        expect(Number(i), `${k}#${i}`).toBeLessThan(def!.d.length);
        expect(css.includes(`.ia-go .ia-${part.c},`), `${k}: ท่า ${part.c} ไม่มีใน CSS`).toBe(true);
      }
    }
    for (const m of ICON_MOVES) if (m !== "draw") expect(css.includes(`.ia-m-${m}`), m).toBe(true);
  });

  it("ท่าอัตโนมัติตามความหมาย · ไม่เข้าหมวด = วาดเส้น · มีแอนิเมชันเต็ม = เต็ม", () => {
    expect(autoMove("alarm")).toBe("shake");
    expect(autoMove("refresh-dot")).toBe("spin");
    expect(autoMove("bus")).toBe("slide");
    expect(autoMove("table")).toBe("draw");
    expect(effectiveMove("bell", null)).toBe("full");
    expect(effectiveMove("bell", "spin")).toBe("spin");
    // หน้าคำสั่งพิเศษ (2026-12-14): ลายเซ็น + การ์ดของขวัญ มีท่าเต็มของตัวเอง
    expect(effectiveMove("signature", null)).toBe("full");
    expect(effectiveMove("gift-card", null)).toBe("full");
    // ทุกไอคอนในชุดกลางเล่นได้อย่างน้อย 1 แบบ
    for (const i of ERP_ICONS) expect(effectiveMove(i.key, null)).toBeTruthy();
  });

  it("ระบบไอคอนกลางรู้จัก a: (สี · ไม่ใช่อีโมจิเก่า · วาดได้ · กระดานรับค่า)", () => {
    expect(splitIconColor("a:bell~shake#d85a30")).toEqual({ value: "a:bell~shake", color: "#d85a30" });
    expect(joinIconColor("a:bell", "#123456")).toBe("a:bell#123456");
    expect(isLegacyIconValue("a:bell")).toBe(false);
    expect(resolveIcon({ value: "a:bell~shake" }, DEFAULT_ICON_SETTINGS)).toMatchObject({ kind: "anim", key: "bell", move: "shake" });
    expect(resolveIcon({ value: "a:no-such-icon" }, DEFAULT_ICON_SETTINGS)).toBeNull();
    expect(resolveIcon({ value: "a:lt-abc" }, DEFAULT_ICON_SETTINGS)).toMatchObject({ kind: "img", src: "/lottie/oss/abc.json" });
    expect(isIconValue("a:truck~slide#2563eb")).toBe(true);
  });

  it("เครื่องที่ตั้งลดการเคลื่อนไหว = ปิดแอนิเมชัน", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation: none !important/);
  });
});

describe("ชุดไอคอนขยับพิเศษ (lib/lottie-oss · useAnimations MIT)", () => {
  it("ทุกตัวมีไฟล์ Lottie จริง · key ใช้เป็นค่า a:lt- ได้ · ไม่ซ้ำ · หมวดย่อยถูก · มีไฟล์ลิขสิทธิ์", async () => {
    const { LOTTIE_OSS, LOTTIE_OSS_CATS } = await import("../lottie-oss");
    const { existsSync } = await import("node:fs");
    expect(LOTTIE_OSS.length).toBeGreaterThanOrEqual(70);
    expect(new Set(LOTTIE_OSS.map((x) => x.key)).size).toBe(LOTTIE_OSS.length);
    for (const x of LOTTIE_OSS) {
      expect(parseAnimValue(`a:lt-${x.key}`), x.key).toMatchObject({ lottie: true });
      expect(existsSync(join(process.cwd(), "public/lottie/oss", `${x.key}.json`)), x.key).toBe(true);
      expect(x.th.trim(), x.key).not.toBe("");
      expect(LOTTIE_OSS_CATS[x.c], x.key).toBeTruthy();
    }
    expect(existsSync(join(process.cwd(), "public/lottie/oss/LICENSE.md"))).toBe(true);
    const one = JSON.parse(readFileSync(join(process.cwd(), "public/lottie/oss", `${LOTTIE_OSS[0].key}.json`), "utf8"));
    expect(Array.isArray(one.layers)).toBe(true);
  });
});
