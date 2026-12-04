import { describe, it, expect } from "vitest";
import { CARD_MAX_MM, CARD_MIN_MM } from "@/lib/gift-card-design";
import {
  adaptDoc, blankDoc, canSetDraftStatus, cleanDocs, cleanDraftSizes, docFromRead, lightness, nextVersionNo, studioScale, unitSize,
} from "@/lib/creative-studio-drafts";

const SQ = { key: "square", label: "1:1", w: 1080, h: 1080 };
const STORY = { key: "ig_story", label: "Story", w: 1080, h: 1920 };
const BANNER = { key: "web", label: "Banner", w: 1920, h: 600 };

describe("หน่วยพิกเซล ↔ ตัวออกแบบ", () => {
  it("ขนาดยอดนิยมใช้ 8 px ต่อหน่วย · อยู่ในช่วงตัวออกแบบ", () => {
    for (const s of [SQ, STORY, BANNER, { w: 1080, h: 1350 }]) {
      expect(studioScale(s)).toBe(8);
      const u = unitSize(s);
      expect(Math.round(u.w * 8)).toBe(s.w);
      expect(Math.round(u.h * 8)).toBe(s.h);
      expect(Math.max(u.w, u.h)).toBeLessThanOrEqual(CARD_MAX_MM);
      expect(Math.min(u.w, u.h)).toBeGreaterThanOrEqual(CARD_MIN_MM);
    }
  });
  it("รูปใหญ่มาก → หน่วยใหญ่ขึ้น ไม่เกิน 300", () => {
    const s = { w: 4000, h: 4000 };
    expect(Math.max(unitSize(s).w, unitSize(s).h)).toBeLessThanOrEqual(CARD_MAX_MM);
  });
});

describe("งานหลายขนาด", () => {
  it("cleanDocs: ขนาดที่ไม่มีงาน = ผืนผ้าใบเปล่า · ขนาดที่ไม่อยู่ในรายการถูกตัด · ผืนผ้าใบตรงขนาดเสมอ", () => {
    const d = cleanDocs({ square: { ...blankDoc(SQ), w: 50, els: [] }, ghost: blankDoc(SQ) }, [SQ, STORY]);
    expect(Object.keys(d)).toEqual(["square", "ig_story"]);
    expect(d.square.w).toBe(135);
    expect(d.ig_story.h).toBe(240);
  });
  it("adaptDoc: ชิ้นไม่บิด · จุดกลางอยู่สัดส่วนเดิม · อยู่ในกรอบ", () => {
    const src = { ...blankDoc(SQ), els: [{ id: "a", kind: "shape" as const, x: 10, y: 10, w: 40, h: 20, rot: 0, opacity: 1, shape: "rect" as const }] };
    const out = adaptDoc(src, BANNER);
    const e = out.els[0];
    expect(out.w).toBe(240); expect(out.h).toBe(75);
    expect(e.w / e.h).toBeCloseTo(2, 1);
    expect(e.x).toBeGreaterThanOrEqual(0); expect(e.y).toBeGreaterThanOrEqual(0);
    expect(e.x + e.w).toBeLessThanOrEqual(out.w + 0.01); expect(e.y + e.h).toBeLessThanOrEqual(out.h + 0.01);
    expect(e.id).not.toBe("a");
  });
  it("cleanDraftSizes: ไม่เกิน 6 ขนาด", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ key: `s${i}`, label: `S${i}`, w: 1000 + i, h: 1000 }));
    expect(cleanDraftSizes(many).ok).toBe(false);
    expect(cleanDraftSizes([SQ]).ok).toBe(true);
  });
});

describe("เริ่มจากผังรูปตัวอย่าง", () => {
  const read = {
    palette: [{ hex: "#1f2a44", name: "กรม" }, { hex: "#f5c26b", name: "ทอง" }, { hex: "#d85a30", name: "ส้ม" }],
    zones: [
      { t: "headline" as const, x: 0.05, y: 0.05, w: 0.5, h: 0.15, c: "12.12" },
      { t: "product" as const, x: 0.55, y: 0.2, w: 0.4, h: 0.6, c: "" },
      { t: "cta" as const, x: 0.05, y: 0.85, w: 0.3, h: 0.08, c: "ช้อปเลย" },
    ],
    fonts: [{ name: "Kanit", role: "หัวข้อ" }, { name: "NotInList", role: "" }], mood: "", notes: "",
  };
  it("สีพื้น = สีแรก · ข้อความสีตัดกับพื้น · ฟอนต์จากคลังเท่านั้น · กล่องอยู่ในกรอบ", () => {
    const d = docFromRead(read, SQ);
    expect(d.bg.color).toBe("#1f2a44");
    const head = d.els.find((e) => e.kind === "text" && e.text === "12.12")!;
    expect(head.style!.font).toBe("Kanit");
    expect(Math.abs(lightness(head.style!.color) - lightness("#1f2a44"))).toBeGreaterThan(0.4);
    expect(d.els.some((e) => e.kind === "text" && e.text === "วางรูปสินค้า")).toBe(true);
    expect(d.els.some((e) => e.kind === "shape" && e.fill === "#d85a30")).toBe(true);
    for (const e of d.els) { expect(e.x + e.w).toBeLessThanOrEqual(d.w + 0.01); expect(e.y + e.h).toBeLessThanOrEqual(d.h + 0.01); }
  });
  it("ไม่มีผลอ่าน = ผืนผ้าใบเปล่า", () => {
    expect(docFromRead(null, SQ).els).toEqual([]);
  });
});

describe("สถานะ / เลขเวอร์ชัน", () => {
  it("อนุมัติ/ส่งกลับแก้ ต้องสิทธิ์อนุมัติ · ส่งตรวจทำได้เอง", () => {
    expect(canSetDraftStatus("draft", "review", { approve: false }).ok).toBe(true);
    expect(canSetDraftStatus("review", "approved", { approve: false }).ok).toBe(false);
    expect(canSetDraftStatus("approved", "draft", { approve: false }).ok).toBe(false);
    expect(canSetDraftStatus("review", "approved", { approve: true }).ok).toBe(true);
  });
  it("เลขเวอร์ชันถัดไป", () => {
    expect(nextVersionNo([])).toBe(1);
    expect(nextVersionNo([1, 3, 2])).toBe(4);
  });
});
