import { describe, expect, it } from "vitest";
import { acceptsMessage, allEls, builtinTemplates, fillTemplate, roleTexts, type CardDoc } from "@/lib/gift-card-design";

const text = (id: string, role?: "message" | "from") => ({ id, kind: "text", x: 10, y: 10, w: 100, h: 30, rot: 0, opacity: 1, text: role ? "" : "Happy Birthday", role, style: { font: "Charm", size: 20 } });
const mk = (els: unknown[]) => ({ w: 148, h: 105, bg: { color: "#fff", image: null, fit: "cover" }, els }) as unknown as CardDoc;

describe("fillTemplate — ข้อความลูกค้าไม่ไปทับการ์ดสำเร็จรูป", () => {
  it("การ์ดสำเร็จรูป: ไม่เพิ่มช่องข้อความ แต่ช่อง จาก ที่มีอยู่ยังกรอกได้", () => {
    const out = fillTemplate(mk([text("a"), text("b", "from")]), { message: "ข้อความยาว ๆ", to: "แม่", from: "ลูก" });
    expect(allEls(out)).toHaveLength(2);
    expect(acceptsMessage(out)).toBe(false);
    expect(roleTexts(out)).toEqual({ message: "", to: "", from: "ลูก" });
    expect(out.els[0].text).toBe("Happy Birthday");
  });
  it("แม่แบบที่กรอกได้: ใส่ข้อความลงช่องเดิม", () => {
    const out = fillTemplate(mk([text("a"), text("m", "message")]), { message: "สวัสดี" });
    expect(allEls(out)).toHaveLength(2);
    expect(roleTexts(out).message).toBe("สวัสดี");
  });
  it("แม่แบบเริ่มต้นทุกใบ (รวมการ์ดพับ) จำนวนชิ้นไม่เพิ่ม · การ์ดเรียบกรอกได้ (หน้าพิมพ์ A5 ใช้เป็นตัวสำรอง)", () => {
    for (const b of builtinTemplates()) expect(allEls(fillTemplate(b.doc, { message: "x" }))).toHaveLength(allEls(b.doc).length);
    expect(acceptsMessage(builtinTemplates().find((x) => x.id === "builtin:plain")!.doc)).toBe(true);
  });
});
