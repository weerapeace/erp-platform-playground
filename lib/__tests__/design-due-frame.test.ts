import { describe, expect, it } from "vitest";
import { dueFrame } from "@/lib/design-due-frame";

const T = "2026-12-10";

describe("dueFrame — กรอบวันนัดบนการ์ดใบงาน", () => {
  it("ยังไม่ตั้งวัน = ส้ม (เฉพาะ 3 สถานะ)", () => {
    for (const status of ["design", "revising", "quoted"]) expect(dueFrame({ status, deadline: null }, false, T)).toEqual({ kind: "nodate" });
  });
  it("เลยวัน = แดง พร้อมจำนวนวัน · วันนี้ = ยังไม่เลย", () => {
    expect(dueFrame({ status: "revising", deadline: "2026-12-07" }, false, T)).toEqual({ kind: "overdue", days: 3 });
    expect(dueFrame({ status: "revising", deadline: "2026-11-30T00:00:00+00:00" }, false, T)).toEqual({ kind: "overdue", days: 10 });
    expect(dueFrame({ status: "design", deadline: T }, false, T)).toBeNull();
    expect(dueFrame({ status: "quoted", deadline: "2026-12-16" }, false, T)).toBeNull();
  });
  it("สถานะอื่น / งานแบรนด์เรา = ไม่มีกรอบ", () => {
    for (const status of ["sent_customer", "approved", "sku_created", "cancelled", "state_8", "state_9"]) expect(dueFrame({ status, deadline: null }, false, T)).toBeNull();
    expect(dueFrame({ status: "design", deadline: null }, true, T)).toBeNull();
    expect(dueFrame({ status: "revising", deadline: "2026-12-01" }, true, T)).toBeNull();
  });
});

describe("sortByDueFrame — เลยวันก่อน แล้วยังไม่นัด", () => {
  it("เลยนานสุดก่อน → ยังไม่นัด → ที่เหลือคงลำดับเดิม", async () => {
    const { sortByDueFrame } = await import("@/lib/design-due-frame");
    const rows = [
      { id: "ok1", status: "design", deadline: "2026-12-20" },
      { id: "nd1", status: "design", deadline: null },
      { id: "late2", status: "revising", deadline: "2026-12-08" },
      { id: "ok2", status: "sent_customer", deadline: null },
      { id: "late9", status: "revising", deadline: "2026-12-01" },
      { id: "nd2", status: "quoted", deadline: null },
    ];
    expect(sortByDueFrame(rows, (r) => dueFrame(r, false, T)).map((r) => r.id)).toEqual(["late9", "late2", "nd1", "nd2", "ok1", "ok2"]);
  });
});
