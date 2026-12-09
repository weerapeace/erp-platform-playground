import { describe, expect, it } from "vitest";
import { fitWithin, previewKindOf } from "@/lib/file-preview-kind";

describe("ชนิดไฟล์งานที่ต้องทำรูปพรีวิว", () => {
  it("PDF/AI = pdf · EPS/PS = eps · PSD = psd · รูปธรรมดา = null", () => {
    expect(previewKindOf("a.PDF")).toBe("pdf");
    expect(previewKindOf("logo.ai")).toBe("pdf");
    expect(previewKindOf("x.eps")).toBe("eps");
    expect(previewKindOf("x", "application/postscript")).toBe("eps");
    expect(previewKindOf("art.psd")).toBe("psd");
    expect(previewKindOf("p.jpg", "image/jpeg")).toBeNull();
    expect(previewKindOf("doc.docx")).toBeNull();
  });
});

describe("ย่อขนาดพรีวิว", () => {
  it("ด้านยาว ≤ 2400 · ไม่ขยายรูปเล็ก · ขนาดเสียคืน 0", () => {
    expect(fitWithin(4800, 2400)).toEqual({ width: 2400, height: 1200, scale: 0.5 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600, scale: 1 });
    expect(fitWithin(0, 100).width).toBe(0);
  });
});
