import { describe, expect, it } from "vitest";
import {
  buildCapturePrompt, canAppendImage, captureToPrefill, cleanCaptureOrderNo, confusableHits, engraveChangeAfterPrint,
  nameFlag, normalizeCaptureResult, normalizePlatform, type CaptureCommandDef,
} from "@/lib/chat-capture";

const defs: CaptureCommandDef[] = [
  { label: "ห่อของขวัญ", box: "choice", choices: [{ group: "กระดาษ", items: ["แดง", "ทอง"] }] },
  { label: "การ์ด", box: "card" },
  { label: "อื่นๆ", box: "text" },
];

describe("chat-capture: จัดรูปคำตอบ AI", () => {
  it("รับเฉพาะคำสั่งที่ร้านตั้ง + ตัวเลือกที่มีจริง", () => {
    const r = normalizeCaptureResult({
      order_no: " 2512150ABCD ", platform: "shopee",
      names: [{ text: "ณัฏฐ์ธิดา", unsure: ["ฏ", "z"] }, "Nattida"],
      commands: [
        { label: "ห่อของขวัญ", choice: { "กระดาษ": "แดง", "ริบบิ้น": "ฟ้า" } },
        { label: "การ์ด", message: "สุขสันต์วันเกิดนะ" },
        { label: "ส่งด่วน", text: "x" },
        { label: "การ์ด", message: "ซ้ำ" },
      ],
      changes: [{ what: "ชื่อสลัก", from: "ณัฐธิดา", to: "ณัฏฐ์ธิดา", times: 1 }],
    }, defs);
    expect(r.order_no).toBe("2512150ABCD");
    expect(r.platform).toBe("Shopee");
    expect(r.names).toEqual([{ text: "ณัฏฐ์ธิดา", unsure: ["ฏ"], item: null }, { text: "Nattida", unsure: [], item: null }]);
    expect(r.commands).toEqual([{ label: "ห่อของขวัญ", choice: { "กระดาษ": "แดง" } }, { label: "การ์ด", message: "สุขสันต์วันเกิดนะ" }]);
    expect(r.changes[0].to).toBe("ณัฏฐ์ธิดา");
  });
  it("คำตอบพัง = ค่าว่างปลอดภัย", () => {
    const r = normalizeCaptureResult("oops", defs);
    expect(r).toMatchObject({ order_no: null, names: [], commands: [], changes: [], unsure: [] });
  });
  it("เลขออเดอร์/ช่องทาง", () => {
    expect(cleanCaptureOrderNo("ออเดอร์: 2512 15ABC")).toBe("251215ABC");
    expect(cleanCaptureOrderNo("abc")).toBeNull();
    expect(normalizePlatform("TikTok Shop")).toBe("TikTok");
    expect(normalizePlatform("ไลน์")).toBe("LINE");
    expect(normalizePlatform("???")).toBeNull();
  });
  it("prompt บอกรายชื่อคำสั่งและตัวเลือก", () => {
    const p = buildCapturePrompt(defs);
    expect(p).toContain('"ห่อของขวัญ"');
    expect(p).toContain("กระดาษ: แดง / ทอง");
    expect(p).toContain("ข้อความล่าสุด");
  });
});

describe("chat-capture: ธงตัวอักษรอ่านพลาดง่าย (ข้อเสนอ 1)", () => {
  it("AI บอกไม่ชัด มาก่อน · ตัวคล้าย/วรรณยุกต์ติดธง", () => {
    const hits = confusableHits("ณัฏฐ์", ["ฏ"]);
    expect(hits.find((h) => h.char === "ฏ")?.reason).toBe("ai");
    expect(hits.find((h) => h.char === "ฐ")?.reason).toBe("similar");
    expect(hits.find((h) => h.char === "์")?.reason).toBe("mark");
  });
  it("อังกฤษล้วน = ไม่มีธง", () => {
    expect(confusableHits("Nattida")).toEqual([]);
    expect(nameFlag({ text: "Nattida", unsure: [], item: null })).toBe("none");
    expect(nameFlag({ text: "บุญ", unsure: [], item: null })).toBe("similar");
    expect(nameFlag({ text: "บุญ", unsure: ["ญ"], item: null })).toBe("ai");
  });
});

describe("chat-capture: เติมฟอร์ม + กติกา", () => {
  it("ผลอ่าน → ค่าในฟอร์ม (ชื่อแรกลงช่องสลัก ชื่ออื่นไปโน้ต)", () => {
    const r = normalizeCaptureResult({ order_no: "2512150ABCD", platform: "Shopee", names: ["มะลิ", "Rose"], commands: [{ label: "การ์ด", message: "รักนะ" }], summary: "ห่อแดง" }, defs);
    const pf = captureToPrefill(r, new Date(2026, 11, 15));
    expect(pf).toMatchObject({ order_no: "2512150ABCD", platform: "Shopee", engrave: true, engrave_text: "มะลิ", commands: ["การ์ด"], via_chat: true });
    expect(pf.command_details?.["การ์ด"]).toEqual({ message: "รักนะ" });
    expect(pf.chat_note).toBe("แคปแชท Shopee 15/12 · ห่อแดง · ชื่อสลักอื่น: Rose");
  });
  it("เตือนหยุดผลิตเฉพาะพิมพ์แล้ว + ชื่อเปลี่ยน", () => {
    expect(engraveChangeAfterPrint({ engrave_text: "มะลิ", printed: true }, "มะลิวัลย์")).toBe(true);
    expect(engraveChangeAfterPrint({ engrave_text: "มะลิ", printed: true }, "มะลิ")).toBe(false);
    expect(engraveChangeAfterPrint({ engrave_text: "มะลิ", printed: false }, "กุหลาบ")).toBe(false);
    expect(engraveChangeAfterPrint(null, "กุหลาบ")).toBe(false);
  });
  it("เพิ่มรูปลงชุดเดิมได้เฉพาะชุดที่ยังไม่บันทึก/ไม่ทิ้ง/ไม่เต็ม", () => {
    expect(canAppendImage({ status: "ready", images: [1] })).toBeNull();
    expect(canAppendImage({ status: "saved", images: [] })).toBeTruthy();
    expect(canAppendImage({ status: "new", images: [1, 2, 3, 4, 5, 6] })).toBeTruthy();
    expect(canAppendImage({ status: "ready", images: [], deleted_at: "x" })).toBeTruthy();
  });
});
