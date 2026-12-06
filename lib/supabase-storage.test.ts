import { describe, expect, it } from "vitest";
import { extractSbRefs, fromTrashPath, monthlyGrowth, refsKnown, sbAreaInfo, sbFileKind, toTrashPath, topFolder } from "./supabase-storage";

describe("supabase-storage", () => {
  it("ถังขยะ: ย้ายไป-กลับได้ path เดิม", () => {
    const t = toTrashPath("supplier_bills/2026-12/a.jpg", 1765000000000);
    expect(t).toBe("trash/1765000000000/supplier_bills/2026-12/a.jpg");
    expect(fromTrashPath(t)).toEqual({ original: "supplier_bills/2026-12/a.jpg", trashedAt: 1765000000000 });
    expect(fromTrashPath("supplier_bills/a.jpg")).toBeNull();
  });

  it("รู้ว่าใช้ที่ไหนเฉพาะโฟลเดอร์ที่ลงทะเบียน", () => {
    expect(refsKnown("erp-files", "supplier_bills/2026-12/a.jpg")).toBe(true);
    expect(refsKnown("erp-files", "new_category/a.jpg")).toBe(false);
    expect(refsKnown("invoices", "abc/x.pdf")).toBe(true);
    expect(refsKnown("print-uploads", "x.png")).toBe(false);
    expect(refsKnown("unknown-bucket", "x.png")).toBe(false);
  });

  it("แกะ ref sb: จากข้อความและ JSON", () => {
    expect(extractSbRefs("sb:erp-files/china_pay/2026-11/1.jpg")).toEqual([{ bucket: "erp-files", path: "china_pay/2026-11/1.jpg" }]);
    expect(extractSbRefs([{ ref: "sb:erp-files/a/b.png" }, "sb:invoices/x.pdf"])).toEqual([
      { bucket: "erp-files", path: "a/b.png" }, { bucket: "invoices", path: "x.pdf" },
    ]);
    expect(extractSbRefs("products/abc.webp")).toEqual([]);
    expect(extractSbRefs(null)).toEqual([]);
  });

  it("ชนิดไฟล์ + โฟลเดอร์ชั้นแรก + ป้ายพื้นที่", () => {
    expect(sbFileKind("shop_models/a.glb", "application/octet-stream")).toBe("design");
    expect(sbFileKind("x/bill.jpg", "image/jpeg")).toBe("image");
    expect(sbFileKind("x/inv.pdf", null)).toBe("document");
    expect(topFolder("a/b/c.jpg")).toBe("a");
    expect(topFolder("c.jpg")).toBe("");
    expect(sbAreaInfo("erp-files").th).toContain("เอกสารงาน");
    expect(sbAreaInfo("new-bucket").th).toBe("new-bucket");
  });

  it("กราฟเติบโตรายเดือน", () => {
    expect(monthlyGrowth([
      { created_at: "2026-11-30T20:00:00Z", size: 10 }, { created_at: "2026-11-01T00:00:00Z", size: 5 },
      { created_at: "2026-07-20T00:00:00Z", size: 1 }, { created_at: null, size: 99 },
    ])).toEqual([{ month: "2026-07", files: 1, bytes: 1 }, { month: "2026-11", files: 2, bytes: 15 }]);
  });
});
