import { describe, expect, it } from "vitest";
import { classifyNote } from "@/lib/gift-card-design";
import { noteGiftWants } from "@/lib/order-buyer-note";
import { packSpecialItems } from "@/lib/packing";

const W = { card: false, wrap: true }, C = { card: true, wrap: false }, B = { card: true, wrap: true }, N = { card: false, wrap: false };

describe("noteGiftWants — ขอการ์ด หรือ ขอห่อ (หมายเหตุจริง)", () => {
  it.each([
    "I would like to ask you to use a gift wrap", "รบกวนห่อให้ได้มั้ยคะ", "ห่อของขวัญวันคริสมาส", "รบกวนช่วยห่อของขวัญหน่อยนะคะ",
    "ห่อกระดาษสีน้ำตาลห่อเป็นของขวัญให้ด้วยนะคะ", "สลักชื่อ Chayanon\nห่อของขวัญด้วยค่ะ", "กรุณาห่อเป็นของขวัญวันเกิดให้ทีนะคะ ขอบคุณมากค่ะ 🙏🏻",
    "รบกวนผูกริบบิ้นเป็นของขวัญวันเกิดได้ไหมคะ", "please wrap it as a birthday gift", "ห่อของขวัญ ไม่ต้องใส่การ์ดค่ะ", "gift wrap, no card",
  ])("ห่ออย่างเดียว: %s", (n) => expect(noteGiftWants(n)).toEqual(W));
  it.each(["เขียนการ์ด Happy Birthday ให้ด้วย", "HBD เพื่อนรัก", "ฝากการ์ดวันเกิดด้วยค่ะ", "ไม่ต้องห่อ ขอการ์ดอย่างเดียว"])("การ์ดอย่างเดียว: %s", (n) => expect(noteGiftWants(n)).toEqual(C));
  it.each([
    "รบกวนห่อของขวัญเขียนการ์ด Happy Birthday ให้ด้วยนะคะ", "รบกวนห่อกล่องของขวัญและเขียนการ์ดให้ด้วยนะคะ ว่า For my special love ค่ะ",
    "รบกวนทางร้านห่อเป็นของขวัญพร้อมเขียนโน้ตว่า \n“Congrats นะคะคุณเปรม จากเข็ม”", "จัดเซ็ท+ห่อ+การ์ด สุขสันต์วันเกิดนะคะ",
  ])("ทั้งคู่: %s", (n) => expect(noteGiftWants(n)).toEqual(B));
  it.each(["เป็นของขวัญค่ะ", "ของขวัญ ขอกล่องขอถุงใส่ด้วยนะคะ", "กล่องของขวัญ ไม่ใส่การ์ดค่ะ", "ชื่อที่จะพิมพ์ค่ะ : Giftkannii", "ฝากป้อมยาม", "", null])("ไม่ชัด/ไม่ได้ขอ = ไม่เดา: %s", (n) => expect(noteGiftWants(n)).toEqual(N));
  it("ชื่อที่ขึ้นต้นด้วย Gift ไม่ใช่ขอของขวัญ", () => {
    expect(classifyNote("ชื่อที่จะพิมพ์ค่ะ : Giftkannii")).toEqual({ card: false, engrave: true });
    expect(classifyNote("this is a gift").card).toBe(true);
    expect(classifyNote("use a gift wrap").card).toBe(true);
  });
});

describe("หน้าแพ็ก — ลูกค้าขอห่ออย่างเดียว", () => {
  const wrapIns = { id: "a", commands: ["ห่อ"], engrave: false, engrave_text: null, status: "todo" };
  it("ยังไม่มีคำสั่ง = ล็อกด้วยงานห่อ ไม่ใช่การ์ด", () =>
    expect(packSpecialItems([], [], true, "th", true)).toEqual([{ kind: "wrap", label: "ลูกค้าขอห่อของขวัญ", text: null, todo: true, need: true, keys: ["card-wanted"] }]));
  it("มีคำสั่งห่อแล้ว = งานเดียว (ยังต้องติ๊ก) · คำสั่งทดลอง/สลักอย่างเดียว ไม่นับ", () => {
    expect(packSpecialItems([wrapIns], [], true, "th", true).map((i) => [i.kind, i.need])).toEqual([["wrap", true]]);
    expect(packSpecialItems([{ ...wrapIns, is_trial: true }], [], true, "th", true).filter((i) => i.need)).toHaveLength(1);
    expect(packSpecialItems([{ ...wrapIns, commands: [], engrave: true, engrave_text: "A" }], [], true, "th", true).map((i) => i.kind)).toEqual(["engrave", "wrap"]);
  });
  it("ขอการ์ดด้วย = เหมือนเดิม", () => expect(packSpecialItems([wrapIns], [], true).map((i) => i.kind)).toEqual(["wrap", "card"]));
});
