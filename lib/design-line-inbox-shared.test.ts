import { describe, it, expect } from "vitest";
import { sanitizeDesignAi, splitNewJobKeyword, decideDesignReply, cleanAttachOptions, cleanConvertOptions, fileReplyLines, fileSizeLabel } from "./design-line-inbox-shared";

const brands = [
  { id: "b1", name: "Pixie Dustie" },
  { id: "b2", name: "Louis Montini" },
  { id: "b3", name: "Nekomeow" },
];
const TODAY = "2026-11-03";

describe("design-line-inbox · ตรวจคำตอบ AI งานออกแบบจากไลน์", () => {
  it("แบรนด์ต้องตรงรายชื่อจริง (ไม่สนตัวพิมพ์เล็ก/ใหญ่ · สะกดบางส่วนก็ได้)", () => {
    expect(sanitizeDesignAi({ brand: "pixie dustie" }, brands, TODAY).brand_id).toBe("b1");
    expect(sanitizeDesignAi({ brand: "Louis Montini Thailand" }, brands, TODAY).brand_id).toBe("b2");
    expect(sanitizeDesignAi({ brand: "Gucci" }, brands, TODAY).brand_id).toBeNull();
    const withShort = [...brands, { id: "b4", name: "Findig" }, { id: "b5", name: "IG International" }];
    expect(sanitizeDesignAi({ brand: "IG" }, withShort, TODAY).brand_id).toBeNull();          // สั้นเกิน เดาไม่ได้
    expect(sanitizeDesignAi({ brand: "ig international" }, withShort, TODAY).brand_id).toBe("b5");
    expect(sanitizeDesignAi({ brand: null }, brands, TODAY).brand_id).toBeNull();
  });

  it("วันส่ง: ปี พ.ศ. แปลงเป็น ค.ศ. · ย้อนหลังนาน/ไกลเกิน = ไม่ใส่", () => {
    expect(sanitizeDesignAi({ deadline: "2026-11-15" }, brands, TODAY).deadline).toBe("2026-11-15");
    expect(sanitizeDesignAi({ deadline: "2569-11-15" }, brands, TODAY).deadline).toBe("2026-11-15");
    expect(sanitizeDesignAi({ deadline: "2023-11-15" }, brands, TODAY).deadline).toBeNull();
    expect(sanitizeDesignAi({ deadline: "2030-01-01" }, brands, TODAY).deadline).toBeNull();
    expect(sanitizeDesignAi({ deadline: "15 พ.ย." }, brands, TODAY).deadline).toBeNull();
  });

  it("ชื่องาน ตัดช่องว่างซ้ำ + จำกัดความยาว · is_job ต้องเป็น boolean จริง", () => {
    const r = sanitizeDesignAi({ name: "  กระเป๋า   ผ้าลายแมว ", is_job: true }, brands, TODAY);
    expect(r.name).toBe("กระเป๋า ผ้าลายแมว");
    expect(r.is_job).toBe(true);
    expect(sanitizeDesignAi({ name: "x".repeat(200) }, brands, TODAY).name?.length).toBe(80);
    expect(sanitizeDesignAi({ is_job: "yes" }, brands, TODAY).is_job).toBeNull();
    expect(sanitizeDesignAi({ name: "" }, brands, TODAY).name).toBeNull();
  });

  it("ขึ้นต้น \"งานใหม่\" = เริ่มงานใหม่ + ตัดคำนำออก · อยู่กลางประโยคไม่นับ", () => {
    expect(splitNewJobKeyword("งานใหม่ ป้ายห้อยกระเป๋า")).toEqual({ forceNew: true, text: "ป้ายห้อยกระเป๋า" });
    expect(splitNewJobKeyword("งานใหม่กระเป๋าผ้า")).toEqual({ forceNew: true, text: "กระเป๋าผ้า" });
    expect(splitNewJobKeyword("#งานใหม่: กระเป๋า\nส่งศุกร์")).toEqual({ forceNew: true, text: "กระเป๋า\nส่งศุกร์" });
    expect(splitNewJobKeyword("  งานใหม่  ")).toEqual({ forceNew: true, text: "" });
    expect(splitNewJobKeyword("New job - tote bag")).toEqual({ forceNew: true, text: "tote bag" });
    expect(splitNewJobKeyword("ขอแก้งานใหม่ที่ส่งไป")).toEqual({ forceNew: false, text: "ขอแก้งานใหม่ที่ส่งไป" });
    expect(splitNewJobKeyword(null)).toEqual({ forceNew: false, text: "" });
  });

  it("บอทตอบ: ครั้งแรกเสมอ · รูปเพิ่ม/ข้อความแรกมาทีหลัง = ตอบอีก · ข้อความเพิ่มเติมเฉย ๆ = เงียบ", () => {
    const base = { replied_at: null, replied_images: null, replied_text: false, image_count: 4, has_text: true };
    expect(decideDesignReply(base)).toEqual({ reply: true, first: true, added: 4 });
    const after = { ...base, replied_at: "2026-11-03T12:00:00Z", replied_images: 4, replied_text: true };
    expect(decideDesignReply(after).reply).toBe(false);                                          // "ขอบคุณ" ตามมา
    expect(decideDesignReply({ ...after, image_count: 6 })).toEqual({ reply: true, first: false, added: 2 });
    expect(decideDesignReply({ ...after, replied_text: false }).reply).toBe(true);               // ส่งรูปก่อน ข้อความตามมา
  });
});

describe("design-line-inbox · รวมเข้าใบงานที่มีแล้ว", () => {
  it("วันนัดรวมเข้า deadline (2026-12-10): appointment เป็น null เสมอ · ผลเก่าที่มีแต่วันนัด ใช้เป็น deadline", () => {
    const r = sanitizeDesignAi({ deadline: "2026-11-20", appointment: "2569-11-10" }, brands, TODAY);
    expect(r.deadline).toBe("2026-11-20");
    expect(r.appointment).toBeNull();
    expect(sanitizeDesignAi({ appointment: "2569-11-10" }, brands, TODAY).deadline).toBe("2026-11-10");
    expect(sanitizeDesignAi({ appointment: "2020-01-01" }, brands, TODAY).deadline).toBeNull();
  });
  it("ตัวเลือกจากหน้าจอ: ปลายทางรายรูปครบตามจำนวนรูป · ค่าแปลก = ไฟล์แนบ · วันที่ผิดรูปแบบ = ไม่แตะ", () => {
    const o = cleanAttachOptions({ image_dest: ["comment", "x"], comment_text: "  ส่งลูกค้า  ", deadline: "2026-11-20", appointment_date: "20/11" }, 3);
    expect(o.image_dest).toEqual(["comment", "attach", "attach"]);
    expect(o.comment_text).toBe("ส่งลูกค้า");
    expect(o.deadline).toBe("2026-11-20");
    expect(o.appointment_date).toBeNull();
    expect(cleanAttachOptions(null, 0)).toEqual({ image_dest: [], comment_text: null, deadline: null, appointment_date: null, file_ids: null });
    // ไฟล์งาน: ไม่ส่งมา = ทุกไฟล์ (null) · ส่ง [] = ไม่เอาไฟล์ · id แปลก ๆ ถูกตัดทิ้ง
    expect(cleanAttachOptions({ file_ids: [] }, 0).file_ids).toEqual([]);
    expect(cleanAttachOptions({ file_ids: ["x", "11111111-1111-4111-8111-111111111111"] }, 0).file_ids).toEqual(["11111111-1111-4111-8111-111111111111"]);
  });
});

describe("design-line-inbox · ไฟล์งานจากไลน์", () => {
  it("ขนาดไฟล์อ่านง่าย", () => {
    expect(fileSizeLabel(0)).toBe("");
    expect(fileSizeLabel(500)).toBe("1 KB");
    expect(fileSizeLabel(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(fileSizeLabel(250 * 1024 * 1024)).toBe("250 MB");
    expect(fileSizeLabel(2 * 1024 * 1024 * 1024)).toBe("2.0 GB");
  });
  it("บรรทัดตอบกลับ: รับแล้ว + ใหญ่เกิน + พลาด", () => {
    expect(fileReplyLines([], [])).toEqual([]);
    expect(fileReplyLines(["a.ai", "b.pdf", "c.psd", "d.eps"], [])).toEqual(["ไฟล์ 4: a.ai, b.pdf, c.psd +1"]);
    const l = fileReplyLines(["a.ai"], [{ name: "big.psd", reason: "too_big" }, { name: "x.pdf", reason: "failed" }]);
    expect(l[0]).toBe("ไฟล์ 1: a.ai");
    expect(l[1]).toContain("big.psd ใหญ่เกิน");
    expect(l[1]).toContain("วางในหน้า");
    expect(l[2]).toContain("รับ x.pdf ไม่สำเร็จ");
  });
  it("ไฟล์นับรวมกับรูปตอนตัดสินใจตอบ", () => {
    const after = { replied_at: "2026-12-10T00:00:00Z", replied_images: 2, replied_text: true, image_count: 2, has_text: true };
    expect(decideDesignReply({ ...after, image_count: 3 })).toEqual({ reply: true, first: false, added: 1 });   // ไฟล์ตามมา 1
  });
});

describe("design-line-inbox · เปิดใบงานใหม่ เลือกรูป/ข้อความเป็น Comment ลูกค้า", () => {
  it("ปลายทางรายรูปครบตามจำนวนรูป · ค่าแปลก = รูปงาน", () => {
    expect(cleanConvertOptions({ image_dest: ["comment", "x"], comment_text: "  ขอโลโก้ใหญ่ขึ้น " }, 3))
      .toEqual({ image_dest: ["comment", "attach", "attach"], comment_text: "ขอโลโก้ใหญ่ขึ้น" });
  });
  it("ไม่มีข้อความ = null · ข้อมูลเสีย = แบบเดิมทั้งหมด", () => {
    expect(cleanConvertOptions(null, 2)).toEqual({ image_dest: ["attach", "attach"], comment_text: null });
  });
});
