import { describe, it, expect } from "vitest";
import { CUSTOMER_FILES_DEFAULTS as D, decideFile, normalizeCustomerFilesSettings, albumTitle, isNewJobText, thaiDate, fileSizeText, DEFAULT_GROUP_NOTE } from "@/lib/customer-files";

const base = { sizeBytes: 1024 * 1024, isImageMessage: false, fromStaff: false, groupHasOrder: false };

describe("decideFile — กติกาเก็บไฟล์จากลูกค้า", () => {
  it("ทีมเราส่ง = ไม่เก็บ", () => expect(decideFile(D, { ...base, ext: "ai", fromStaff: true }).keep).toBe(false));
  it("ไฟล์รันได้ = ไม่รับเสมอ", () => expect(decideFile({ ...D, allowed_exts: [...D.allowed_exts, "exe"] }, { ...base, ext: "exe" }).keep).toBe(false));
  it("ชนิดนอกรายการ = ไม่เก็บ", () => expect(decideFile(D, { ...base, ext: "docx" }).keep).toBe(false));
  it(".ai/.psd/.pdf → Drive", () => {
    for (const ext of ["ai", "psd", "pdf"]) expect(decideFile(D, { ...base, ext })).toMatchObject({ keep: true, storage: "drive" });
  });
  it("รูปธรรมดา: กลุ่มไม่ผูกออเดอร์ = ไม่เก็บ · ผูกแล้ว = เก็บในคลัง", () => {
    expect(decideFile(D, { ...base, ext: "jpg", isImageMessage: true }).keep).toBe(false);
    expect(decideFile(D, { ...base, ext: "jpg", isImageMessage: true, groupHasOrder: true })).toMatchObject({ keep: true, storage: "r2" });
  });
  it("รูปใหญ่เกินเกณฑ์ตัด → Drive", () => {
    expect(decideFile(D, { ...base, ext: "png", sizeBytes: 8 * 1024 * 1024, groupHasOrder: true })).toMatchObject({ keep: true, storage: "drive" });
  });
  it("ใหญ่เกินขีดสูงสุด = ไม่เก็บ", () => expect(decideFile(D, { ...base, ext: "ai", sizeBytes: 500 * 1024 * 1024 }).keep).toBe(false));
  it("ปิดระบบ = ไม่เก็บ", () => expect(decideFile({ ...D, enabled: false }, { ...base, ext: "ai" }).keep).toBe(false));
});

describe("normalizeCustomerFilesSettings", () => {
  it("ค่าว่าง = ค่าเริ่มต้น (ตัด 5 MB · รวบ 10 นาที)", () => {
    const s = normalizeCustomerFilesSettings(null);
    expect(s.drive_cutoff_mb).toBe(5); expect(s.burst_min).toBe(10); expect(s.image_rule).toBe("order");
  });
  it("ตัดไฟล์รันได้ออกจากรายการ + ทำตัวเล็ก + ตัดจุด", () => {
    expect(normalizeCustomerFilesSettings({ allowed_exts: [".AI", "exe", "pdf"] }).allowed_exts).toEqual(["ai", "pdf"]);
  });
  it("ค่าตัวเลขถูกจำกัดช่วง", () => expect(normalizeCustomerFilesSettings({ burst_min: 9999 }).burst_min).toBe(120));
  it("รหัสโฟลเดอร์แปลก = ว่าง", () => expect(normalizeCustomerFilesSettings({ drive_folder_id: "../x" }).drive_folder_id).toBe(""));
  it("ข้อความคำอธิบายกลุ่ม ว่าง = ค่าเริ่ม · ยาวเกิน = ตัด 300", () => { expect(normalizeCustomerFilesSettings({ group_note: "  " }).group_note).toBe(DEFAULT_GROUP_NOTE); expect(normalizeCustomerFilesSettings({ group_note: "ก".repeat(400) }).group_note).toHaveLength(300); });
});

describe("ชื่ออัลบั้ม / งานใหม่", () => {
  it("ชื่ออัตโนมัติ = ลูกค้า + วันที่ไทย", () => expect(albumTitle({ partner_name: "ร้าน A", started_at: "2026-12-05T20:00:00Z" })).toBe("ร้าน A 2026-12-06"));
  it("ไม่มีลูกค้า = ยังไม่ระบุลูกค้า", () => expect(albumTitle({ started_at: "2026-12-06T01:00:00Z" })).toBe("ยังไม่ระบุลูกค้า 2026-12-06"));
  it("ตั้งชื่อเองชนะ", () => expect(albumTitle({ title: "โลโก้ร้าน", partner_name: "A", started_at: "2026-12-06T01:00:00Z" })).toBe("โลโก้ร้าน"));
  it("งานใหม่ = เริ่มอัลบั้มใหม่", () => { expect(isNewJobText("งานใหม่ค่ะ")).toBe(true); expect(isNewJobText("ส่งงานใหม่")).toBe(false); });
  it("thaiDate/fileSizeText", () => { expect(thaiDate("bad")).toBe(""); expect(fileSizeText(0)).toBe(""); expect(fileSizeText(2 * 1024 * 1024)).toContain("MB"); });
});
