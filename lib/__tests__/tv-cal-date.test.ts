import { describe, expect, it } from "vitest";
import { cleanLayout, rowsForCalDate } from "@/lib/tv-dashboard";
import type { StatusRow } from "@/lib/dept-status";

const row = (id: string, calKind?: "customer" | "worker"): StatusRow => ({
  id, code: id, title: id, owner: null, status: "", statusKey: "", tone: "neutral", due: "2026-12-20", daysOverdue: 0, progress: null, href: "/", calKind,
});

describe("ปฏิทินทีวี เลือกวัน (calDate)", () => {
  it("ข้อมูลไม่มี calKind = ใช้ทุกแถว", () => {
    expect(rowsForCalDate([row("a"), row("b")], {}).length).toBe(2);
  });
  it("ค่าเริ่ม = นัดส่งลูกค้า", () => {
    expect(rowsForCalDate([row("c", "customer"), row("w", "worker")], {}).map((r) => r.id)).toEqual(["c"]);
  });
  it("เลือกช่างนัดส่ง", () => {
    expect(rowsForCalDate([row("c", "customer"), row("w", "worker")], { calDate: "worker" }).map((r) => r.id)).toEqual(["w"]);
  });
  it("cleanLayout เก็บ calDate ไว้ · ค่าแปลก = ทิ้ง", () => {
    const l = cleanLayout({ widgets: [{ id: "x", type: "calendar", x: 0, y: 0, w: 8, h: 4, calDate: "worker" }, { id: "y", type: "calendar", x: 8, y: 0, w: 8, h: 4, calDate: "zzz" }] });
    expect(l.widgets[0].calDate).toBe("worker");
    expect(l.widgets[1].calDate).toBeUndefined();
  });
});
