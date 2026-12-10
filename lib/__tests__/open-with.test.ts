import { describe, expect, it } from "vitest";
import { OPEN_WITH_APPS, canOpenWithAny, cleanOriginHref, openWithActionsFor, openWithAllowedFor, sourceKeyOf } from "@/lib/open-with";

const all = () => true;

describe("open-with registry", () => {
  it("Vector Editor เปิด ai/pdf/eps/svg/dxf/psd ได้ (รับชื่อไฟล์ + ตัวพิมพ์ใหญ่)", () => {
    for (const n of ["logo.ai", "a.PDF", "x.eps", "y.svg", "pattern.DXF", "mock.psd", "psd"]) {
      const a = openWithActionsFor(n, { can: all });
      expect(a.map((x) => x.app.key)).toEqual(["vector"]);
      expect(a[0].disabledReason).toBeNull();
    }
  });
  it("ชนิดอื่นไม่มีปุ่ม", () => {
    for (const n of ["photo.jpg", "doc.docx", "sheet.xlsx", "noext", "", "a.zip"]) expect(openWithActionsFor(n, { can: all })).toEqual([]);
    expect(canOpenWithAny("photo.png")).toBe(false);
    expect(canOpenWithAny("art.ai")).toBe(true);
  });
  it("ไม่มีสิทธิ์ vector.edit = ไม่โชว์ปุ่ม", () => {
    expect(openWithActionsFor("a.ai", { can: (p) => p === "vector.view" })).toEqual([]);
    expect(openWithActionsFor("a.ai", { can: (p) => p === "vector.edit" })).toHaveLength(1);
  });
  it("ไฟล์ใหญ่เกิน/ว่าง = โชว์แต่กดไม่ได้ พร้อมเหตุผล", () => {
    const big = openWithActionsFor("a.pdf", { size: 201 * 1024 * 1024, can: all });
    expect(big[0].disabledReason).toMatch(/ใหญ่เกิน 200 MB/);
    expect(openWithActionsFor("a.pdf", { size: 0, can: all })[0].disabledReason).toMatch(/ไฟล์ว่าง/);
    expect(openWithActionsFor("a.pdf", { size: 5_000_000, can: all })[0].disabledReason).toBeNull();
    expect(openWithActionsFor("a.pdf", { size: null, can: all })[0].disabledReason).toBeNull();
  });
  it("ทุกแอปในทะเบียนมีสิทธิ์และนามสกุล", () => {
    for (const a of OPEN_WITH_APPS) { expect(a.permission).toBeTruthy(); expect(a.exts.length).toBeGreaterThan(0); }
  });
});

describe("sourceKeyOf", () => {
  it("drive id → drive:<id>", () => {
    expect(sourceKeyOf({ type: "drive", driveFileId: "1AbC_def-GHIjklmnop" })).toBe("drive:1AbC_def-GHIjklmnop");
    expect(sourceKeyOf({ type: "drive", driveFileId: "bad id!" })).toBeNull();
    expect(sourceKeyOf({ type: "drive", driveFileId: "" })).toBeNull();
  });
  it("url ต้องมี key แบบ <ชนิด>:<ค่า>", () => {
    expect(sourceKeyOf({ type: "url", url: "/x", key: "record-file:123" })).toBe("record-file:123");
    expect(sourceKeyOf({ type: "url", url: "/x", key: "r2:assets/a b.ai" })).toBe("r2:assets/a b.ai");
    expect(sourceKeyOf({ type: "url", url: "/x", key: "noprefix" })).toBeNull();
    expect(sourceKeyOf({ type: "url", url: "/x", key: "x".repeat(500) })).toBeNull();
  });
});

describe("openWithAllowedFor", () => {
  it("เอกสารลับไม่โชว์ปุ่ม", () => {
    for (const e of ["payroll-employees", "statement_files", "payment_matches", "debt_cards"]) expect(openWithAllowedFor(e)).toBe(false);
    for (const e of ["purchase_orders_v2", "erp_playground_quote", "billing_notes"]) expect(openWithAllowedFor(e)).toBe(false);
    for (const e of ["erp_playground_so", "partners_v2", "fabric_lay_patterns", "sku_swatches", null]) expect(openWithAllowedFor(e)).toBe(true);
  });
});

describe("cleanOriginHref", () => {
  it("รับเฉพาะ path ภายใน", () => {
    expect(cleanOriginHref("/sales/so?id=1")).toBe("/sales/so?id=1");
    expect(cleanOriginHref("https://evil.com")).toBeNull();
    expect(cleanOriginHref("//evil.com")).toBeNull();
    expect(cleanOriginHref("javascript:alert(1)")).toBeNull();
    expect(cleanOriginHref(null)).toBeNull();
  });
});

describe("Vector Editor รับ PSD (เซสชัน 1b)", () => {
  it("นามสกุล + หัวไฟล์ 8BPS", async () => {
    const { vectorKindOf, sniffVectorKind, sniffProblem, vectorFileProblem } = await import("@/lib/vector-editor/shared");
    expect(vectorKindOf("mock.PSD")).toBe("psd");
    const head = new Uint8Array([0x38, 0x42, 0x50, 0x53, 0, 1]);
    expect(sniffVectorKind(head)).toBe("psd");
    expect(sniffProblem("mock.psd", "psd")).toBeNull();
    expect(sniffProblem("mock.psd", "pdf")?.level).toBe("error");
    expect(vectorFileProblem("mock.psd", 1000)).toBeNull();
  });
});
