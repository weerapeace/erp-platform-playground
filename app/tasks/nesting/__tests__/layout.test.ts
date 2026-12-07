import { describe, expect, it } from "vitest";
import { cleanLayout } from "@/app/api/nesting-jobs/shared";

describe("cleanLayout — ตำแหน่งชิ้นงานที่บันทึกกับงาน", () => {
  const ok = { snap: "{\"rest\":{}}", keys: ["a", "b"], sheets: [[{ inst: 0, tid: 0, rot: 90, x: 10.123, y: 5 }, { inst: 0, tid: 1, rot: 0, x: 0, y: 0 }]] };

  it("เก็บรูปแบบถูก + ปัด 0.01 mm", () => {
    const r = cleanLayout(ok);
    expect(r?.sheets[0][0]).toEqual({ inst: 0, tid: 0, rot: 90, x: 10.12, y: 5 });
    expect(r?.keys).toEqual(["a", "b"]);
  });

  it("ผิดรูป/ว่าง = ไม่เก็บ", () => {
    expect(cleanLayout(null)).toBeNull();
    expect(cleanLayout({ ...ok, snap: "" })).toBeNull();
    expect(cleanLayout({ ...ok, sheets: [] })).toBeNull();
    expect(cleanLayout({ ...ok, sheets: [[{ inst: -1, tid: 0, rot: 0, x: 0, y: 0 }]] })).toBeNull();
    expect(cleanLayout({ ...ok, sheets: [[{ inst: 0, tid: 0, rot: 0, x: "abc", y: 0 }]] })).toBeNull();
  });

  it("ใหญ่เกิน 20,000 ชิ้น = ไม่เก็บ", () => {
    const big = Array.from({ length: 20001 }, (_, i) => ({ inst: i, tid: 0, rot: 0, x: 0, y: 0 }));
    expect(cleanLayout({ ...ok, sheets: [big] })).toBeNull();
  });
});
