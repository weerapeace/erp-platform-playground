import { describe, it, expect } from "vitest";
import { pwClassifyScan, pwNextCode } from "@/lib/piecework-scan";

const ctx = {
  jobs: [{ id: "j1", code: "PJ-001" }, { id: "j2", code: "PJ-003" }],
  sets: [{ id: "s1", code: "PJS-001" }],
  people: [{ id: "p1", code: "ISG-019" }, { id: "p2", code: "LOUIS-2" }],
};

describe("pwClassifyScan", () => {
  it("แยกงาน / ชุดงาน / พนักงาน / ใบสั่งผลิต", () => {
    expect(pwClassifyScan("pj-003", ctx)).toEqual({ kind: "job", id: "j2", code: "PJ-003" });
    expect(pwClassifyScan(" PJS-001 ", ctx)).toEqual({ kind: "set", id: "s1", code: "PJS-001" });
    expect(pwClassifyScan("isg-019", ctx)).toEqual({ kind: "person", id: "p1", code: "ISG-019" });
    expect(pwClassifyScan("MO-2026-00012", ctx)).toEqual({ kind: "mo", code: "MO-2026-00012" });
  });
  it("ลิงก์ QR ใบสั่งงานเดิม = ใบสั่งผลิต", () => {
    expect(pwClassifyScan("https://x.app/s/MO-2026-00099", ctx).kind).toBe("mo");
  });
  it("รหัส PJ ที่ไม่มีในระบบ = ไม่รู้จัก (ไม่เดาเป็นใบ)", () => {
    expect(pwClassifyScan("PJ-999", ctx).kind).toBe("unknown");
    expect(pwClassifyScan("", ctx).kind).toBe("unknown");
  });
});

describe("pwNextCode", () => {
  it("ต่อเลขจากตัวมากสุด", () => {
    expect(pwNextCode(["PJ-001", "PJ-006", null, "X"], "PJ")).toBe("PJ-007");
    expect(pwNextCode([], "PJS")).toBe("PJS-001");
  });
});
