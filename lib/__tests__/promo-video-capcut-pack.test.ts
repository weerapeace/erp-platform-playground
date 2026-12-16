import { describe, expect, it } from "vitest";
import { packReadme, productFileName, sceneAlone, sceneFileName, scaledSize, withoutText } from "@/lib/promo-video/capcut-pack";
import type { PromoScene } from "@/lib/promo-video/render";

const sc = (over: Partial<PromoScene> = {}): PromoScene => ({
  engine: "pop", items: [{ name: "A", code: "PIX-01", img: null, transparent: true }], texts: { title: "SALE", price: "฿990", cta: "ซื้อเลย" },
  options: {} as PromoScene["options"], font: "x", ...over,
});

describe("ชุดสำหรับ CapCut", () => {
  it("HD = 1080 ด้านสั้น และเป็นเลขคู่", () => {
    expect(scaledSize(720, 1280, "hd")).toEqual([1080, 1920]);
    expect(scaledSize(864, 1080, "hd")).toEqual([1296, 1620]);
    expect(scaledSize(720, 1280, "std")).toEqual([720, 1280]);
  });
  it("คลิปไม่มีตัวหนังสือ: ล้างข้อความ + เอาชิ้นข้อความ/ป้ายออก แต่ชิ้นรูปอยู่", () => {
    const els = [{ id: "1", kind: "text" }, { id: "2", kind: "sticker" }, { id: "3", kind: "badge" }] as unknown as PromoScene["elements"];
    const [o] = withoutText([sc({ elements: els })]);
    expect(Object.values(o.texts).every((v) => v === "")).toBe(true);
    expect(o.elements?.map((e) => e.id)).toEqual(["2"]);
  });
  it("ฉากเดี่ยวไม่มีรอยต่อจากฉากก่อน", () => {
    const s = sc({ fx: { transition: { key: "wipe" } } as unknown as PromoScene["fx"] });
    expect(sceneAlone(s)[0].fx?.transition).toBeNull();
    expect(sceneAlone(sc())[0].fx).toBeUndefined();
  });
  it("ชื่อไฟล์", () => {
    expect(sceneFileName(0, "mp4")).toBe("scene-01.mp4");
    expect(productFileName("PIX 18/02", 2)).toBe("03-PIX-18-02.png");
  });
  it("ไฟล์อ่านก่อนบอกเวลาฉาก + ข้อความ", () => {
    const r = packReadme("งาน", [sc(), sc()], [{ start: 0, end: 3 }, { start: 3, end: 7.5 }], ["full.mp4"]);
    expect(r).toContain("02. 3.00–7.50");
    expect(r).toContain("title: SALE");
    expect(r).toContain("full.mp4");
  });
});
