import { describe, it, expect } from "vitest";
import { cleanDraft, cleanCompanyCode } from "@/lib/staff-apps";

describe("บริษัทตั้งต้นของแอป", () => {
  it("รับรหัสบริษัทที่ถูกรูป ทำเป็นตัวพิมพ์ใหญ่", () => {
    expect(cleanCompanyCode(" louis ")).toBe("LOUIS");
    expect(cleanCompanyCode("ISG")).toBe("ISG");
  });
  it("ตัดค่าผิดรูปทิ้ง", () => {
    expect(cleanCompanyCode("a b")).toBe("");
    expect(cleanCompanyCode("x".repeat(21))).toBe("");
    expect(cleanCompanyCode(null)).toBe("");
  });
  it("cleanDraft เก็บ company · ว่าง = ไม่มีช่องนี้", () => {
    expect(cleanDraft({ label: "แพ็ค", sections: [], menus: [], company: "LOUIS" }).company).toBe("LOUIS");
    expect("company" in cleanDraft({ label: "แพ็ค", sections: [], menus: [], company: "" })).toBe(false);
  });
});
