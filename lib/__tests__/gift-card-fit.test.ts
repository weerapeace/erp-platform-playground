import { describe, expect, it } from "vitest";
import { cleanDoc, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import { FIT_MIN_PT, fitDocWith, fitStateOf, lockManualSize, messageBaseSize, unlockSize } from "@/lib/gift-card-fit";

/** ตัววัดจำลอง: ตัวอักษร × ขนาด ต้องไม่เกิน 1000 */
const fits = (e: CardEl, size: number) => (e.text ?? "").length * size <= 1000;
const mk = (text: string, size = 24, more: Partial<CardEl> = {}) => cleanDoc({ w: 148, h: 105, bg: { color: "#ffffff" }, els: [
  { id: "a", kind: "text", x: 0, y: 0, w: 50, h: 10, text: "x".repeat(500), style: { font: "Charm", size: 30 } },
  { id: "m", kind: "text", x: 10, y: 10, w: 100, h: 50, role: "message", text, style: { font: "Charm", size }, ...more },
] });
const msg = (d: CardDoc) => d.els.find((e) => e.id === "m")!;
const setText = (d: CardDoc, text: string): CardDoc => ({ ...d, els: d.els.map((e) => (e.id === "m" ? { ...e, text } : e)) });

describe("ข้อความการ์ดพอดีช่อง", () => {
  it("สั้น = ตัวเดิมเป๊ะ (หน้าไม่ขึ้นว่ายังไม่บันทึก)", () => {
    const d = mk("x".repeat(20));
    expect(fitDocWith(d, fits)).toBe(d);
    expect(fitStateOf(d, fits)?.state).toBe("ok");
  });
  it("ยาว = ย่อเป็นขนาดใหญ่สุดที่พอดี · ไม่แตะชิ้นอื่น · ทำซ้ำได้ผลเดิม · สั้นลงแล้วขยายกลับ", () => {
    const f = fitDocWith(mk("x".repeat(60)), fits);
    expect(msg(f).style!.size).toBe(16);
    expect(msg(f).fitFrom).toBe(24);
    expect(f.els[0].style!.size).toBe(30);
    expect(fitDocWith(f, fits)).toBe(f);
    expect(fitStateOf(f, fits)).toEqual({ state: "shrunk", size: 16, from: 24, atMin: false });
    const back = fitDocWith(setText(f, "x"), fits);
    expect(msg(back).style!.size).toBe(24);
    expect("fitFrom" in msg(back)).toBe(false);
  });
  it("ยาวมาก = หยุดที่ขนาดเล็กสุดและบอกว่ายังล้น · แม่แบบเล็กกว่าขั้นต่ำอยู่แล้วไม่ถูกขยาย", () => {
    const f = fitDocWith(mk("x".repeat(400)), fits);
    expect(msg(f).style!.size).toBe(FIT_MIN_PT);
    expect(fitStateOf(f, fits)).toMatchObject({ state: "over", atMin: true });
    const tiny = mk("x".repeat(400), 8);
    expect(fitDocWith(tiny, fits)).toBe(tiny);
  });
  it("คนปรับขนาดเอง = ไม่ย่อทับ เตือนอย่างเดียว · กดปุ่มแล้วย่อจากขนาดนั้น", () => {
    const f = fitDocWith(mk("x".repeat(60)), fits);
    const bigger = { ...f, els: f.els.map((e) => (e.id === "m" ? { ...e, style: { ...e.style!, size: 20 } } : e)) };
    const locked = lockManualSize(f, bigger);
    expect(msg(locked)).toMatchObject({ sizeLock: true, style: { size: 20 } });
    expect(fitDocWith(locked, fits)).toBe(locked);
    expect(fitStateOf(locked, fits)?.state).toBe("over");
    const fixed = fitDocWith(unlockSize(locked), fits);
    expect(msg(fixed).style!.size).toBe(16);
    expect(messageBaseSize(fixed)).toBe(20);
  });
  it("บันทึกแล้วโหลดกลับ (cleanDoc) ยังจำขนาดตั้งต้น/ล็อก · ค่าเพี้ยนถูกทิ้ง", () => {
    const f = fitDocWith(mk("x".repeat(60)), fits);
    expect(msg(cleanDoc(JSON.parse(JSON.stringify(f)))).fitFrom).toBe(24);
    expect(msg(mk("a", 24, { sizeLock: true })).sizeLock).toBe(true);
    expect(msg(mk("a", 24, { fitFrom: 10 })).fitFrom).toBeUndefined();
  });
  it("ไม่มีข้อความลูกค้า = ไม่มีสถานะ", () => expect(fitStateOf(mk(""), fits)).toBeNull());
});
