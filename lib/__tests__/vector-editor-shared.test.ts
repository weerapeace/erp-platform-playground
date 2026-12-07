import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  cleanTags, extOf, isDuplicateOf, sniffProblem, sniffVectorKind, trashDaysLeft,
  vectorFileProblem, vectorKindOf, vectorOrderFolderName, VECTOR_MAX_BYTES, VECTOR_TRASH_DAYS,
} from "@/lib/vector-editor/shared";

const bytes = (s: string) => new TextEncoder().encode(s);
const sample = (f: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "docs/vector-editor/test-files", f)));

describe("vector-editor shared", () => {
  it("รู้ชนิดไฟล์จากนามสกุล", () => {
    expect(vectorKindOf("logo.SVG")).toBe("svg");
    expect(vectorKindOf("a.jpeg")).toBe("jpg");
    expect(vectorKindOf("a.ps")).toBe("eps");
    expect(vectorKindOf("a.cdr")).toBeNull();
    expect(extOf("a.b.AI")).toBe("ai");
  });

  it("ตรวจชนิด/ขนาดไฟล์", () => {
    expect(vectorFileProblem("x.cdr", 10)).toMatch(/ไม่ใช่ชนิดที่รับ/);
    expect(vectorFileProblem("x.svg", 0)).toMatch(/ไฟล์ว่าง/);
    expect(vectorFileProblem("x.pdf", VECTOR_MAX_BYTES + 1)).toMatch(/200 MB/);
    expect(vectorFileProblem("x.pdf", 1000)).toBeNull();
  });

  it("ดูหัวไฟล์ได้ถูก", () => {
    expect(sniffVectorKind(bytes("%PDF-1.7\n"))).toBe("pdf");
    expect(sniffVectorKind(bytes("%!PS-Adobe-3.0 EPSF-3.0"))).toBe("ps");
    expect(sniffVectorKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe("png");
    expect(sniffVectorKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(sniffVectorKind(new Uint8Array([0xc5, 0xd0, 0xd3, 0xc6]))).toBe("ps");
    expect(sniffVectorKind(bytes("hello"))).toBeNull();
    // ไฟล์ทดสอบที่สร้างเองใน repo
    expect(sniffVectorKind(sample("sample-logo.svg"))).toBe("svg");
    expect(sniffVectorKind(sample("sample-shapes.dxf"))).toBe("dxf");
  });

  it("นามสกุลไม่ตรงเนื้อไฟล์ = ห้ามอัป · AI รุ่นเก่า = เตือน", () => {
    expect(sniffProblem("logo.svg", "svg")).toBeNull();
    expect(sniffProblem("fake.pdf", "svg")?.level).toBe("error");
    expect(sniffProblem("old.ai", "ps")?.level).toBe("warn");
    expect(sniffProblem("new.ai", "pdf")).toBeNull();
    expect(sniffProblem("x.eps", null)?.level).toBe("warn");
  });

  it("ไฟล์ซ้ำ: sha256 ก่อน ไม่มีค่อยดูชื่อ+ขนาด", () => {
    expect(isDuplicateOf({ name: "a.svg", size: 10, sha256: "x" }, { name: "b.svg", size: 99, sha256: "x" })).toBe(true);
    expect(isDuplicateOf({ name: "a.svg", size: 10, sha256: "x" }, { name: "a.svg", size: 10, sha256: "y" })).toBe(false);
    expect(isDuplicateOf({ name: "A.svg ", size: 10 }, { name: "a.svg", size: 10 })).toBe(true);
    expect(isDuplicateOf({ name: "a.svg", size: 10 }, { name: "a.svg", size: null })).toBe(false);
  });

  it("วันที่เหลือในถังขยะ", () => {
    const now = Date.parse("2026-12-31T00:00:00Z");
    expect(trashDaysLeft(null, now)).toBe(VECTOR_TRASH_DAYS);
    expect(trashDaysLeft("2026-12-30T00:00:00Z", now)).toBe(VECTOR_TRASH_DAYS - 1);
    expect(trashDaysLeft("2026-10-01T00:00:00Z", now)).toBe(0);
  });

  it("แท็ก: ตัดช่องว่าง ไม่ซ้ำ ไม่เกิน 20", () => {
    expect(cleanTags(" โลโก้ , ปัก,โลโก้ ,, ")).toEqual(["โลโก้", "ปัก"]);
    expect(cleanTags(Array.from({ length: 30 }, (_, i) => `t${i}`))).toHaveLength(20);
    expect(cleanTags(null)).toEqual([]);
  });

  it("ชื่อโฟลเดอร์ออเดอร์ใน Drive ไม่มีอักขระต้องห้าม", () => {
    expect(vectorOrderFolderName("SO-001", "บ.ทดสอบ/จำกัด")).toBe("SO-001 บ.ทดสอบ จำกัด");
    expect(vectorOrderFolderName(null, null)).toBe("ไม่ผูกออเดอร์");
  });
});
