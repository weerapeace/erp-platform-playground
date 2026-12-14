import { describe, it, expect } from "vitest";
import { isUploadKind, uploadKindOptions } from "../asset-upload-kind";
import { BIG_UPLOAD_FOLDERS, LIBRARY_FULL_FOLDER } from "../media-upload-limits";

const t = (th: string, en: string) => `${th}|${en}`;

describe("คลังไฟล์ — ประเภทไฟล์ที่ถามตอนอัป (2026-12-14)", () => {
  it("เปลี่ยนเองได้เฉพาะ รูปทั่วไป / Artwork / ไฟล์พิมพ์", () => {
    expect(["upload", "artwork", "print"].every(isUploadKind)).toBe(true);
    expect(isUploadKind("odoo_product")).toBe(false);
    expect(isUploadKind("content")).toBe(false);
  });
  it("มีป้ายครบ 3 แบบ ทั้งไทยและอังกฤษ", () => {
    const o = uploadKindOptions(t);
    expect(o.map((x) => x.kind)).toEqual(["upload", "artwork", "print"]);
    for (const x of o) { expect(x.what).toContain("|"); expect(x.icon).toBeTruthy(); }
  });
  it("ไฟล์จริงขนาดเต็มส่งตรงเข้า R2 ได้ (โฟลเดอร์ library-full)", () => {
    expect(BIG_UPLOAD_FOLDERS).toContain(LIBRARY_FULL_FOLDER);
  });
});
