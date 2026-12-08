import { describe, it, expect } from "vitest";
import { cleanLayout, ownerBoard, dueTimeline, WIDGET_TYPES } from "../tv-dashboard";
import type { StatusRow } from "../dept-status";

const row = (o: Partial<StatusRow>) => ({ id: "x", code: "C", title: "T", owner: null, daysOverdue: null, ...o }) as StatusRow;

describe("หน้าตากล่องแบบเลือกเอง (2026-12-08)", () => {
  it("เก็บค่าที่ถูกต้อง ทิ้งค่าที่ผิด", () => {
    const out = cleanLayout({ widgets: [{ id: "a", type: "kpi", x: 0, y: 0, w: 3, h: 3, bg: "#FFAA00", fg: "red", radius: "lg", edge: "thick", align: "center", hideTitle: true, icon: "i:star", numFont: "l" }] });
    const w = out.widgets[0];
    expect(w.bg).toBe("#ffaa00");
    expect(w.fg).toBeUndefined();
    expect(w.radius).toBe("lg");
    expect(w.edge).toBe("thick");
    expect(w.align).toBe("center");
    expect(w.hideTitle).toBe(true);
    expect(w.icon).toBe("i:star");
    expect(w.numFont).toBe("l");
  });
  it("ค่าแปลก ๆ ไม่ทำให้ layout พัง", () => {
    const w = cleanLayout({ widgets: [{ id: "a", type: "kpi", x: 0, y: 0, w: 3, h: 3, radius: {}, edge: 5, align: [], icon: "<script>", bg: 12 }] }).widgets[0];
    expect(w.radius).toBeUndefined(); expect(w.edge).toBeUndefined(); expect(w.align).toBeUndefined(); expect(w.icon).toBeUndefined(); expect(w.bg).toBeUndefined();
  });
});

describe("กล่องใหม่: งานในมือแต่ละคน / ไทม์ไลน์ / QR", () => {
  it("มีชนิดกล่องใหม่ครบ", () => { for (const t of ["board", "timeline", "qr"]) expect(WIDGET_TYPES).toContain(t); });
  it("ownerBoard เรียงคนงานเยอะสุดก่อน นับเลยกำหนด และรวมคนไม่ระบุ", () => {
    const b = ownerBoard([row({ owner: "ต้อม", daysOverdue: 2 }), row({ owner: "ต้อม" }), row({ owner: "นุ่น" }), row({ owner: " " })]);
    expect(b[0]).toEqual({ owner: "ต้อม", total: 2, overdue: 1 });
    expect(b.map((x) => x.owner)).toContain("ยังไม่ระบุ");
  });
  it("dueTimeline แบ่งช่วง ไม่นับงานไม่มีกำหนด และจำกัดรายการต่อช่อง", () => {
    const t = dueTimeline([row({ daysOverdue: 3 }), row({ daysOverdue: 0 }), row({ daysOverdue: -1 }), row({ daysOverdue: -5 }), row({ daysOverdue: -20 }), row({ daysOverdue: null }), row({ daysOverdue: 1 })], 1);
    expect(t.map((b) => b.n)).toEqual([2, 1, 1, 1, 1]);
    expect(t[0].items.length).toBe(1);
  });
});
