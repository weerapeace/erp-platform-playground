/** 🎨 Creative Studio รอบ 10 — AI เขียนข้อความทั้งแบนเนอร์ (ล็อกกล่อง · พอดีกล่อง · ทุกขนาด · คลังข้อความ) */
import { describe, expect, it } from "vitest";
import {
  applyCopySet, cleanLibValues, copyBoxes, copySetsPrompt, fitChars, fitInfo, libToSet, parseCopySets, setToLib, slotOf, visibleLen,
} from "@/lib/creative-studio-copy";
import { cleanDoc, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import { docFromRead } from "@/lib/creative-studio-drafts";
import { normalizeResult } from "@/lib/creative-studio-refs";

const SQ = { w: 1080, h: 1080 };
const text = (id: string, txt: string, o: Partial<CardEl> = {}): CardEl => ({ id, kind: "text", x: 10, y: 10, w: 60, h: 12, rot: 0, opacity: 1, text: txt, role: null, style: { font: "Kanit", size: 20, bold: false, italic: false, underline: false, color: "#000", align: "left", valign: "top", lineHeight: 1.35, letterSpacing: 0 } as never, ...o });
const read = normalizeResult({ palette: [{ hex: "#111111", name: "" }], fonts: [], mood: "", notes: "",
  zones: [
    { t: "headline", x: 0.05, y: 0.05, w: 0.6, h: 0.15, c: "SALE" },
    { t: "price", x: 0.05, y: 0.4, w: 0.3, h: 0.08, c: "฿890" },
    { t: "cta", x: 0.05, y: 0.8, w: 0.3, h: 0.08, c: "ซื้อเลย" },
  ] });

describe("ช่องข้อความในแบบร่าง", () => {
  it("แบบร่างจากผลอ่านรูป จดชนิดช่องไว้ และผ่านการทำความสะอาด", () => {
    const doc = cleanDoc(docFromRead(read, SQ));
    const slots = doc.els.filter((e) => e.kind === "text").map((e) => e.slot);
    expect(slots).toEqual(["headline", "price", "cta"]);
  });
  it("แบบร่างเก่า (ไม่มี slot) เดาจากตัวใหญ่สุด/ราคา", () => {
    const doc = { w: 100, h: 100, bg: "#fff", els: [text("a", "หัวใหญ่", { style: { size: 40 } as never }), text("b", "ราคา ฿590"), text("c", "รายละเอียด")] } as unknown as CardDoc;
    expect(doc.els.map((e) => slotOf(e, doc))).toEqual(["headline", "price", "text"]);
  });
  it("ราคา = ล็อกไว้เป็นค่าเริ่ม · ทุกขนาดได้ key ไม่ซ้ำ", () => {
    const d1 = docFromRead(read, SQ), d2 = docFromRead(read, { w: 1080, h: 1920 });
    const boxes = copyBoxes({ a: d1, b: d2 }, [{ key: "a" }, { key: "b" }]);
    expect(boxes).toHaveLength(6);
    expect(new Set(boxes.map((b) => b.key)).size).toBe(6);
    expect(boxes.filter((b) => b.locked).map((b) => b.slot)).toEqual(["price", "price"]);
    expect(copyBoxes({ a: d1, b: d2 }, [{ key: "a" }, { key: "b" }], { sizeKey: "b" })).toHaveLength(3);
  });
});

describe("ความยาวพอดีกล่อง", () => {
  it("ไม่นับสระบน/ล่าง/วรรณยุกต์", () => { expect(visibleLen("ซื้อเลย")).toBe(5); });
  it("กล่องกว้างขึ้น = ใส่ได้มากขึ้น · เกิน = เตือน", () => {
    const small = fitChars(text("a", "", { w: 30 })), big = fitChars(text("a", "", { w: 90 }));
    expect(big).toBeGreaterThan(small);
    expect(fitInfo("x".repeat(small + 5), small, "text").level).toBe("long");
    expect(fitInfo("ok", small, "text").level).toBe("ok");
  });
});

describe("prompt + คำตอบ", () => {
  const boxes = copyBoxes({ a: docFromRead(read, SQ) }, [{ key: "a" }]);
  it("prompt มีกล่อง ล็อก จุดขาย ตัวอย่างที่ชอบ", () => {
    const p = copySetsPrompt({ boxes, sizes: [{ key: "a", label: "1:1", ...SQ }], lang: "th", tone: "sale", count: 5,
      products: [{ code: "LM-W012", name: "กระเป๋าสตางค์", highlights: "หนังแท้" }], liked: [{ headline: "ลดแรงสุดปี" }] });
    expect(p).toContain("LOCKED"); expect(p).toContain("หนังแท้"); expect(p).toContain("ลดแรงสุดปี"); expect(p).toContain("1080x1080");
  });
  it("อ่าน JSON · ทิ้ง key ที่ไม่ได้ขอ · ตัดชุดซ้ำ", () => {
    const raw = 'นี่คือ {"sets":[{"k1":"A","k3":"ซื้อ","zz":"x"},{"k1":"A","k3":"ซื้อ"},{"k1":"B"}]}';
    expect(parseCopySets(raw, ["k1", "k3"])).toEqual([{ k1: "A", k3: "ซื้อ" }, { k1: "B" }]);
    expect(parseCopySets("ไม่ใช่ json", ["k1"])).toEqual([]);
  });
  it("ใส่ชุดลงแบบร่าง: กล่องล็อกไม่เปลี่ยน", () => {
    const docs = { a: docFromRead(read, SQ) };
    const out = applyCopySet(docs, copyBoxes(docs, [{ key: "a" }]), { k1: "ใหม่", k2: "฿1", k3: "สั่งเลย" });
    expect(out.a.els.filter((e) => e.kind === "text").map((e) => e.text)).toEqual(["ใหม่", "฿890", "สั่งเลย"]);
    expect(docs.a.els.find((e) => e.kind === "text")?.text).toBe("SALE");
  });
});

describe("คลังข้อความ", () => {
  const boxes = copyBoxes({ a: docFromRead(read, SQ) }, [{ key: "a" }]);
  it("เก็บตามชนิดช่อง แล้วใช้กลับกับแบบร่างอื่นได้", () => {
    const v = setToLib(boxes, { k1: "หัวข้อ", k3: "ปุ่ม" });
    expect(v).toEqual({ headline: "หัวข้อ", price: "฿890", cta: "ปุ่ม" });
    expect(libToSet(boxes, v)).toEqual({ k1: "หัวข้อ", k3: "ปุ่ม" });
  });
  it("cleanLibValues ทิ้งชนิดแปลก/ว่าง", () => {
    expect(cleanLibValues({ headline: " A ", bogus: "x", cta: "" })).toEqual({ headline: "A" });
    expect(cleanLibValues({})).toBeNull();
  });
});
