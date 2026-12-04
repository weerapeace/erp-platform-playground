import { describe, expect, it } from "vitest";
import type { CardDoc, CardEl } from "@/lib/gift-card-design";
import { DEFAULT_STUDIO_SIZES, VERTICAL_SAFE, cleanSizes } from "@/lib/creative-studio";
import { adaptDoc, autoLayoutMode, blankDoc } from "@/lib/creative-studio-drafts";
import { checkSummary, isLogoEl, isSampleText, pricesIn, runChecks, withLogo, withPrice, type CheckContext } from "@/lib/creative-studio-check";

const SQ = { key: "shopee", label: "Shopee 1:1", w: 1080, h: 1080 };
const TT = { key: "tiktok", label: "TikTok 9:16", w: 1080, h: 1920, safe: VERTICAL_SAFE };
const WEB = { key: "web", label: "เว็บ", w: 1920, h: 600 };
const LOGO = "brands/x/logo.png";

const text = (id: string, t: string, x: number, y: number, w: number, h: number, font = "Kanit"): CardEl =>
  ({ id, kind: "text", x, y, w, h, rot: 0, opacity: 1, text: t, role: null, style: { font, size: 20, bold: false, italic: false, color: "#fff", align: "center", lineHeight: 1.2, letterSpacing: 0 } });
const image = (id: string, src: string, x: number, y: number, w: number, h: number): CardEl => ({ id, kind: "image", x, y, w, h, rot: 0, opacity: 1, src, fit: "contain" });
const shape = (id: string, x: number, y: number, w: number, h: number): CardEl => ({ id, kind: "shape", x, y, w, h, rot: 0, opacity: 1, shape: "rect", fill: "#f2b84b", radius: 2 });

/** แบนเนอร์จัตุรัส: รูปสินค้าบน · หัวข้อ · ป้ายราคา (กล่อง+ตัวเลข) · โลโก้มุมขวาบน · พื้นเต็ม */
function banner(): CardDoc {
  const d = blankDoc(SQ); // 135×135
  return { ...d, els: [
    shape("bg", 0, 0, 135, 135),
    image("prod", "r2:p/belt.png", 10, 10, 115, 65),
    text("head", "เข็มขัดหนังแท้ ลด 40%", 10, 82, 115, 16),
    shape("pill", 40, 104, 55, 14), text("price", "฿590", 40, 104, 55, 14),
    image("logo", `r2:${LOGO}`, 112, 3, 18, 6),
  ] };
}
const inside = (e: CardEl, d: CardDoc) => e.x >= -0.01 && e.y >= -0.01 && e.x + e.w <= d.w + 0.01 && e.y + e.h <= d.h + 0.01;

describe("ชุดขนาดแพลตฟอร์ม + เขตปลอดภัย", () => {
  it("ค่าเริ่มต้นมี Shopee · Lazada · TikTok · IG post · IG story และเขตปลอดภัยของแนวตั้งรอดการตรวจ", () => {
    const labels = DEFAULT_STUDIO_SIZES.map((s) => s.label).join(" ");
    for (const w of ["Shopee", "Lazada", "TikTok", "IG post", "IG story"]) expect(labels).toContain(w);
    const r = cleanSizes(DEFAULT_STUDIO_SIZES);
    expect(r.ok && r.sizes.find((s) => s.key === "tiktok")?.safe).toEqual(VERTICAL_SAFE);
  });
  it("เขตปลอดภัยเพี้ยน → ตัดให้อยู่ 0–0.45 · ทุกด้าน 0 = ไม่มี", () => {
    const r = cleanSizes([{ key: "a", label: "A", w: 500, h: 500, safe: { t: 2, r: -1, b: "x", l: 0.1 } }, { key: "b", label: "B", w: 500, h: 500, safe: { t: 0, r: 0, b: 0, l: 0 } }]);
    expect(r.ok && r.sizes[0].safe).toEqual({ t: 0.45, r: 0, b: 0, l: 0.1 });
    expect(r.ok && r.sizes[1].safe).toBeUndefined();
  });
});

describe("จัดใหม่ตามขนาด (adaptDoc รอบ 6)", () => {
  it("auto: จัตุรัส→แนวตั้ง = บน-ล่าง · →แนวนอน = ซ้าย-ขวา · ใกล้กัน = ย่อตามเดิม", () => {
    expect(autoLayoutMode(banner(), TT)).toBe("stack");
    expect(autoLayoutMode(banner(), WEB)).toBe("side");
    expect(autoLayoutMode(banner(), { w: 1080, h: 1350 })).toBe("scale");
  });
  for (const [name, size, mode] of [["TikTok บน-ล่าง", TT, "stack"], ["เว็บ ซ้าย-ขวา", WEB, "side"], ["เว็บ ย่อตามเดิม", WEB, "scale"], ["TikTok ซ้าย-ขวา", TT, "side"]] as const) {
    it(`${name}: ไม่ยืดรูป · ทุกชิ้นอยู่ในผืนผ้าใบ · ลำดับชั้นเดิม · ป้ายราคายังซ้อนตัวเลข`, () => {
      const src = banner();
      const out = adaptDoc(src, size, mode);
      expect(out.els.map((e) => e.kind)).toEqual(src.els.map((e) => e.kind));
      src.els.forEach((e, i) => {
        const o = out.els[i];
        if (i === 0) return; // พื้นเต็ม = ขยายเต็มผืนผ้าใบ
        expect(o.w / o.h).toBeCloseTo(e.w / e.h, 1);
        expect(inside(o, out)).toBe(true);
      });
      const pill = out.els[3], price = out.els[4];
      expect(price.x).toBeCloseTo(pill.x, 1); expect(price.y).toBeCloseTo(pill.y, 1);
      expect(out.els[0]).toMatchObject({ x: 0, y: 0, w: out.w, h: out.h });
    });
  }
  it("TikTok: หัวข้อ/ราคา อยู่นอกเขตที่แอปบัง · รูปอยู่บนข้อความ · โลโก้ยังอยู่มุมขวาบน", () => {
    const out = adaptDoc(banner(), TT);
    const [, prod, head, , price, logo] = out.els;
    for (const e of [head, price]) {
      expect(e.y).toBeGreaterThanOrEqual(out.h * VERTICAL_SAFE.t - 0.01);
      expect(e.y + e.h).toBeLessThanOrEqual(out.h * (1 - VERTICAL_SAFE.b) + 0.01);
      expect(e.x + e.w).toBeLessThanOrEqual(out.w * (1 - VERTICAL_SAFE.r) + 0.01);
    }
    expect(prod.y + prod.h).toBeLessThanOrEqual(head.y + 0.01);
    expect(logo.x).toBeGreaterThan(out.w / 2); expect(logo.y).toBeLessThan(out.h / 4);
    expect(logo.y).toBeGreaterThanOrEqual(out.h * VERTICAL_SAFE.t - 0.01);
  });
  it("เว็บ ซ้าย-ขวา: รูปกับข้อความไม่ทับกัน", () => {
    const out = adaptDoc(banner(), WEB, "side");
    const [, prod, head] = out.els;
    expect(prod.x + prod.w <= head.x + 0.01 || head.x + head.w <= prod.x + 0.01).toBe(true);
  });
  it("ทุกชิ้นได้ id ใหม่ · พื้นรูปเต็ม = ตัดขอบ (cover)", () => {
    const src = { ...banner(), els: [image("bgimg", "r2:bg.jpg", 0, 0, 135, 135), ...banner().els.slice(1)] };
    const out = adaptDoc(src, TT);
    expect(out.els.every((e, i) => e.id !== src.els[i].id)).toBe(true);
    expect(out.els[0].fit).toBe("cover");
  });
});

const ctx = (p: Partial<CheckContext> = {}): CheckContext => ({ brandName: "LOUIS", logoKey: LOGO, prices: [{ code: "BELT-012", list: 690, fake: 990 }], fonts: [], ...p });

describe("ตรวจก่อนส่ง (runChecks)", () => {
  it("ผ่านครบเมื่อมีโลโก้ ราคาตรง ไม่มีข้อความตัวอย่าง", () => {
    const d = banner(); d.els[4] = { ...d.els[4], text: "฿690" };
    const items = runChecks({ shopee: d }, [SQ], ctx());
    expect(items.map((i) => i.key)).toEqual(["logo", "font_unknown", "font_blocked", "price", "sample"]);
    expect(checkSummary(items).ok).toBe(5);
  });
  it("ไม่มีโลโก้ = ต้องแก้ + ปุ่มใส่โลโก้ · แบรนด์ไม่มีโลโก้ = เตือน", () => {
    const d = { ...banner(), els: banner().els.filter((e) => e.id !== "logo") };
    expect(runChecks({ shopee: d }, [SQ], ctx())[0]).toMatchObject({ level: "block", fix: { kind: "logo", sizeKeys: ["shopee"] } });
    expect(runChecks({ shopee: d }, [SQ], ctx({ logoKey: null }))[0].level).toBe("warn");
    expect(isLogoEl(image("w", "r2:assets/louis-logo-white.png", 0, 0, 5, 5), LOGO)).toBe(true);
  });
  it("ราคาเก่า = เตือน + แก้เป็นราคาใกล้สุด · ราคาก่อนลด (fake) ถือว่าถูก · ไม่ผูกสินค้า = ข้าม", () => {
    const items = runChecks({ shopee: banner() }, [SQ], ctx());
    expect(items[3]).toMatchObject({ level: "warn", fix: { kind: "price", from: 590, to: 690 } });
    const d = banner(); d.els[4] = { ...d.els[4], text: "จาก 990 บาท เหลือ ฿690" };
    expect(runChecks({ shopee: d }, [SQ], ctx())[3].level).toBe("ok");
    expect(runChecks({ shopee: banner() }, [SQ], ctx({ prices: [] }))[3].level).toBe("ok");
  });
  it("ข้อความตัวอย่าง + ฟอนต์ห้ามใช้ขาย = ต้องแก้ · ฟอนต์ไม่ระบุสิทธิ์ = เตือน", () => {
    const d = banner();
    d.els.push(text("ph", "วางรูปสินค้า", 0, 0, 20, 5), text("f1", "โปร", 0, 120, 30, 8, "upload:bad"), text("f2", "ใหม่", 50, 120, 30, 8, "upload:unk"));
    const items = runChecks({ shopee: d }, [SQ], ctx({ fonts: [{ id: "bad", name: "SuperFont", license: "no_commercial" }, { id: "unk", name: "Maybe", license: "unknown" }] }));
    expect(items[4]).toMatchObject({ level: "block", fix: { kind: "focus", spot: { sizeKey: "shopee", elId: "ph" } } });
    expect(items[2].level).toBe("block"); expect(items[2].label).toContain("SuperFont");
    expect(items[1].level).toBe("warn"); expect(items[1].label).toContain("Maybe");
  });
  it("อ่านราคา/ข้อความตัวอย่าง", () => {
    expect(pricesIn("ลดเหลือ ฿1,290 จาก 1590.- ส่งฟรี 3 ชิ้น 40%")).toEqual([1290, 1590]);
    expect(pricesIn("590 บาท THB 99")).toEqual([590, 99]);
    expect(isSampleText(" วางรูปสินค้า ")).toBe(true);
    expect(isSampleText("Lorem ipsum dolor")).toBe(true);
    expect(isSampleText("เข็มขัดหนังแท้")).toBe(false);
  });
  it("แก้ให้: ใส่โลโก้ในเขตปลอดภัย · เปลี่ยนราคาคงรูปแบบ", () => {
    const d = blankDoc(TT);
    const withL = withLogo(d, TT, LOGO, 3);
    const l = withL.els[0];
    expect(l.src).toBe(`r2:${LOGO}`);
    expect(l.y).toBeGreaterThanOrEqual(d.h * VERTICAL_SAFE.t - 0.01);
    expect(l.x + l.w).toBeLessThanOrEqual(d.w * (1 - VERTICAL_SAFE.r) + 0.01);
    const src = banner(); src.els[4] = { ...src.els[4], text: "฿590 · 590.- · 1,590 บาท" };
    expect(withPrice({ a: src }, 590, 690).a.els[4].text).toBe("฿690 · 690.- · 1,590 บาท");
  });
});
