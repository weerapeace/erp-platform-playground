import { describe, expect, it } from "vitest";
import { DEFAULT_TEXT_STYLE, type CardDoc } from "../gift-card-design";
import { blankDoc, docFromRead } from "../creative-studio-drafts";
import { buildPsSpec, canPsAction, cleanFontList, cleanMachine, isStaleBuilding, psFileBase } from "../creative-studio-ps";

const SQ = { key: "sq", label: "โพสต์", w: 1080, h: 1080 };

describe("canPsAction — คิว Photoshop", () => {
  it("รับงานได้เฉพาะที่รออยู่ หรือค้างเกินเวลา", () => {
    expect(canPsAction("queued", "claim")).toEqual({ ok: true, to: "building" });
    expect(canPsAction("building", "claim").ok).toBe(false);
    expect(canPsAction("building", "claim", { staleBuilding: true }).ok).toBe(true);
    expect(canPsAction("done", "claim").ok).toBe(false);
  });
  it("เสร็จ/ส่ง PNG/ยกเลิก/ส่งใหม่", () => {
    expect(canPsAction("building", "done")).toEqual({ ok: true, to: "done" });
    expect(canPsAction("done", "done").ok).toBe(true);        // อัป PSD ใหม่หลังแก้ต่อ
    expect(canPsAction("queued", "done").ok).toBe(false);
    expect(canPsAction("building", "png").ok).toBe(false);    // ต้องบันทึก PSD ก่อน
    expect(canPsAction("done", "png").ok).toBe(true);
    expect(canPsAction("done", "cancel").ok).toBe(false);
    expect(canPsAction("failed", "requeue")).toEqual({ ok: true, to: "queued" });
    expect(canPsAction("queued", "requeue").ok).toBe(false);
  });
  it("งานค้าง = รับไปแล้วเกิน 20 นาที", () => {
    const now = Date.parse("2026-12-04T10:00:00Z");
    expect(isStaleBuilding("building", "2026-12-04T09:30:00Z", now)).toBe(true);
    expect(isStaleBuilding("building", "2026-12-04T09:50:00Z", now)).toBe(false);
    expect(isStaleBuilding("queued", "2026-12-04T09:00:00Z", now)).toBe(false);
  });
});

describe("ชื่อไฟล์ / ค่าจากแผง", () => {
  it("ชื่อไฟล์ไม่มีอักขระต้องห้าม", () => {
    expect(psFileBase('Louis: 12/12 "Sale"', 3, SQ)).toBe("Louis 12 12 Sale v3 1080x1080");
    expect(psFileBase(null, 1, SQ)).toBe("Studio v1 1080x1080");
  });
  it("ชื่อเครื่อง / รายชื่อฟอนต์", () => {
    expect(cleanMachine("DESKTOP-01 <script>")).toBe("DESKTOP-01 script");
    expect(cleanMachine("")).toBeNull();
    expect(cleanFontList(["Kanit", "Kanit", " ", "Prompt"])).toEqual(["Kanit", "Prompt"]);
    expect(cleanFontList("x")).toEqual([]);
  });
});

describe("buildPsSpec — แบบร่าง → เลเยอร์พิกเซล", () => {
  it("หน่วยแบบร่าง × 8 = พิกเซล · ข้อความ/กล่อง/เส้น", () => {
    const doc: CardDoc = {
      ...blankDoc(SQ, "#112233"),
      els: [
        { id: "a", kind: "shape", shape: "rect", x: 10, y: 10, w: 20, h: 5, rot: 0, opacity: 1, fill: "#FF0000", stroke: "", strokeW: 0, radius: 1 },
        { id: "b", kind: "shape", shape: "line", x: 0, y: 50, w: 100, h: 0, rot: 15, opacity: 0.5, fill: "", stroke: "#000000", strokeW: 0.5 },
        { id: "c", kind: "text", x: 10, y: 20, w: 100, h: 20, rot: 0, opacity: 1, text: "Louis\nMontini", role: null, style: { ...DEFAULT_TEXT_STYLE, font: "Kanit", size: 40, bold: true, letterSpacing: 1 } },
        { id: "d", kind: "text", x: 0, y: 0, w: 10, h: 10, rot: 0, opacity: 1, text: "x", role: null, style: { ...DEFAULT_TEXT_STYLE, font: "upload:abc", size: 10 } },
      ],
    };
    const sp = buildPsSpec(doc, SQ, "งาน v1 1080x1080");
    expect(sp.width).toBe(1080);
    expect(sp.bg.color).toBe("#112233");
    const [rect, line, text, up] = sp.layers;
    expect(rect).toMatchObject({ t: "shape", shape: "rect", x: 80, y: 80, w: 160, h: 40, fill: "#ff0000", radiusPx: 8 });
    expect(line).toMatchObject({ t: "shape", shape: "rect", w: 800, h: 4, y: 398, rot: 15, opacity: 50, fill: "#000000" });
    expect(text).toMatchObject({ t: "text", name: "Louis", font: { family: "Kanit", bold: true }, sizePx: 112.9 });
    if (text.t === "text") expect(text.tracking).toBe(Math.round((8 / 112.9) * 1000));
    expect(up).toMatchObject({ t: "text", font: { family: "Kanit" } });   // ฟอนต์อัปโหลด → ฟอนต์สำรอง
    expect(sp.fonts).toEqual(["Kanit"]);
  });
  it("กรอบวางรูปจากผังรูปตัวอย่าง = เลเยอร์กรอบ 1 ชิ้น (ข้อ 2)", () => {
    const doc = docFromRead({ zones: [{ t: "product", x: 0.1, y: 0.1, w: 0.5, h: 0.5, c: "" }], palette: [{ hex: "#ffffff", role: "bg" }], fonts: [], mood: "", notes: "" } as never, SQ);
    const sp = buildPsSpec(doc, SQ, "x");
    expect(sp.layers).toHaveLength(1);
    expect(sp.layers[0]).toMatchObject({ t: "frame", label: "วางรูปสินค้า", x: 108, y: 108, w: 540, h: 540 });
  });
  it("รูป r2 → ลิงก์ภายในขนาดพอดีชิ้น · ชื่อเลเยอร์ไม่ซ้ำ", () => {
    const doc: CardDoc = {
      ...blankDoc(SQ),
      els: [
        { id: "i1", kind: "image", x: 0, y: 0, w: 50, h: 50, rot: 0, opacity: 1, src: "r2:prod/a.jpg", fit: "cover" },
        { id: "i2", kind: "image", x: 0, y: 0, w: 50, h: 50, rot: 0, opacity: 1, src: "r2:prod/b.jpg", fit: "contain" },
      ],
    };
    const sp = buildPsSpec(doc, SQ, "x");
    expect(sp.layers[0]).toMatchObject({ t: "image", name: "รูป", url: "/api/r2-image?key=prod%2Fa.jpg&w=800", fit: "cover" });
    expect(sp.layers[1].name).toBe("รูป 2");
  });
});
