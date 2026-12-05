import { describe, expect, it } from "vitest";
import { cleanVolume, draftTitle, findExisting, parseBookPhotoJson, parseBookPhotoText } from "@/lib/book-photo";
import { coverTitleAccepts, safeExternalUrl } from "@/lib/book-cover-search";

describe("โยนรูปให้ AI — ตัวอ่านผล", () => {
  it("แยกชุด/เล่ม · ตัด 'เล่ม N' ออกจากชื่อชุด · กรอบเป็นสัดส่วน", () => {
    const d = parseBookPhotoJson({ books: [
      { photo: 0, title: "กู้บัลลังก์มังกรแดง เล่ม 34", series: "กู้บัลลังก์มังกรแดง เล่ม 34", volume: "เล่ม 34", author: "", kind: "cover", confidence: 0.92, box: [0.1, 0.05, 0.5, 0.9] },
    ] });
    expect(d).toHaveLength(1);
    expect(d[0].series).toBe("กู้บัลลังก์มังกรแดง");
    expect(d[0].volume).toBe("34");
    expect(d[0].box).toEqual([0.1, 0.05, 0.5, 0.9]);
  });
  it("กรอบแบบเปอร์เซ็นต์แปลงเป็นสัดส่วน · กรอบพิกเซล/เพี้ยน = ไม่มีกรอบ · ความมั่นใจ 0-1", () => {
    const d = parseBookPhotoJson({ books: [
      { title: "A", box: [10, 20, 30, 40], confidence: 85 },
      { title: "B", box: [100, 200, 800, 1200] },
      { title: "C", box: [0.1, 0.1] },
    ] });
    expect(d[0].box).toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(d[0].confidence).toBeCloseTo(0.85);
    expect(d[1].box).toBeNull();
    expect(d[2].box).toBeNull();
  });
  it("แถวไม่มีชื่อ+ชุด ตัดทิ้ง · photo นอกช่วง = 0", () => {
    const d = parseBookPhotoJson({ books: [{ title: "", series: "" }, { title: "X", photo: 9 }] }, 2);
    expect(d).toHaveLength(1);
    expect(d[0].photo).toBe(0);
  });
  it("วางคำตอบจาก ChatGPT ที่ห่อ ```json ได้ · อ่านไม่ออก = ข้อความ error", () => {
    const ok = parseBookPhotoText("นี่คือผลครับ\n```json\n{\"books\":[{\"photo\":1,\"series\":\"ซาตาโนฟานี\",\"volume\":\"28\"}]}\n```", 2);
    expect(ok.ok && ok.drafts[0].photo).toBe(1);
    expect(parseBookPhotoText("ขอโทษครับ อ่านไม่ได้").ok).toBe(false);
  });
  it("cleanVolume", () => {
    expect(cleanVolume("Vol.12")).toBe("12");
    expect(cleanVolume("25.5")).toBe("25.5");
    expect(cleanVolume("Official Book")).toBe("Official Book");
  });
});

describe("ชื่อที่บันทึก + หาเล่มเดิม", () => {
  const books = [
    { id: "1", title: "สารภาพรักกับคุณคางุยะซะดีๆ เล่ม 12", series: "สารภาพรักกับคุณคางุยะซะดีๆ", volume: "12", status: "wishlist" },
    { id: "2", title: "ดาบพิฆาตอสูร เล่ม 3", series: "ดาบพิฆาตอสูร", volume: "3", status: "owned" },
  ];
  it("ชุด+เล่ม = '<ชุด> เล่ม N' แบบเดียวกับเพิ่มทั้งชุด", () => {
    expect(draftTitle({ title: "x", series: "ซาตาโนฟานี", volume: "28" })).toBe("ซาตาโนฟานี เล่ม 28");
    expect(draftTitle({ title: "นิยายเล่มเดียว", series: "", volume: "" })).toBe("นิยายเล่มเดียว");
  });
  it("เจอเล่มเดิมจากชื่อ (ต่างช่องว่าง) หรือชุด+เล่ม · เลขเล่มต่าง = ไม่ใช่", () => {
    expect(findExisting({ title: "", series: "สารภาพรักกับคุณคางุยะ ซะดีๆ", volume: "12" }, books)?.id).toBe("1");
    expect(findExisting({ title: "ดาบพิฆาตอสูร 3", series: "ดาบพิฆาตอสูร", volume: "3" }, books)?.id).toBe("2");
    expect(findExisting({ title: "", series: "ดาบพิฆาตอสูร", volume: "13" }, books)).toBeNull();
  });
});

describe("หาปก — ตรวจว่าตรงก่อนใช้ + กันลิงก์อันตราย", () => {
  it("ชื่อต้องมีชื่อที่หา + เลขเล่มแบบมีขอบเขต (1 ≠ 16)", () => {
    expect(coverTitleAccepts("กู้บัลลังก์มังกรแดง เล่ม 16", ["กู้บัลลังก์มังกรแดง"], "1")).toBe(false);
    expect(coverTitleAccepts("กู้บัลลังก์มังกรแดง เล่ม 1 (Mg)", ["กู้บัลลังก์มังกรแดง"], "1")).toBe(true);
    expect(coverTitleAccepts("หนังสือ SEO สำหรับมือใหม่", ["กู้บัลลังก์มังกรแดง"], "")).toBe(false);
  });
  it("รับเฉพาะ https โดเมนภายนอก", () => {
    expect(safeExternalUrl("https://www.naiin.com/product/detail/1")).not.toBeNull();
    expect(safeExternalUrl("http://www.naiin.com/x")).toBeNull();
    expect(safeExternalUrl("https://localhost/x")).toBeNull();
    expect(safeExternalUrl("https://169.254.169.254/latest")).toBeNull();
    expect(safeExternalUrl("https://[::1]/x")).toBeNull();
    expect(safeExternalUrl("https://intranet/x")).toBeNull();
  });
});
