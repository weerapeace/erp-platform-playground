import { describe, it, expect } from "vitest";
import { resolveDept, daysOverdue, sortRows, stageProgress, groupRows, dueText, type StatusRow } from "@/lib/dept-status";
import { safeInternalPath } from "@/lib/screen-open";

const row = (id: string, d: number | null, extra: Partial<StatusRow> = {}): StatusRow => ({
  id, code: id, title: id, owner: null, status: "ออกแบบ", statusKey: "design", tone: "neutral", due: null, daysOverdue: d, progress: null, href: "/", ...extra,
});

describe("dept-status", () => {
  it("แปลงคำพูดเป็นแผนก", () => {
    expect(resolveDept("เช็คงานแผนกออกแบบให้หน่อย")?.key).toBe("design");
    expect(resolveDept("เช็คสถานะผลิตให้หน่อย")?.key).toBe("production");
    expect(resolveDept("production")?.key).toBe("production");
    expect(resolveDept("งานทีมโปรดักชัน")?.key).toBe("production-wip");
    expect(resolveDept("สต๊อก")?.key).toBe("stock");
    expect(resolveDept("อะไรก็ไม่รู้")).toBeUndefined();
  });
  it("นับวันเลยกำหนดตามวันไทย", () => {
    expect(daysOverdue("2026-12-01", "2026-12-06")).toBe(5);
    expect(daysOverdue("2026-12-06", "2026-12-06")).toBe(0);
    expect(daysOverdue("2026-12-08", "2026-12-06")).toBe(-2);
    expect(daysOverdue(null, "2026-12-06")).toBeNull();
  });
  it("เรียงเลยกำหนดก่อน ไม่มีกำหนดไว้ท้าย", () => {
    expect(sortRows([row("a", null), row("b", -3), row("c", 9), row("d", 1)]).map((r) => r.id)).toEqual(["c", "d", "b", "a"]);
  });
  it("คืบหน้าจากขั้นสถานะ", () => {
    const open = ["design", "revising", "quoted", "sent_customer", "approved"];
    const term = [{ key: "sku_created", done: true }, { key: "cancelled", done: false }];
    expect(stageProgress("design", open, term)).toBe(15);
    expect(stageProgress("approved", open, term)).toBe(85);
    expect(stageProgress("sku_created", open, term)).toBe(100);
    expect(stageProgress("cancelled", open, term)).toBeNull();
  });
  it("จัดกลุ่มตามคน — ไม่มีคน = ยังไม่ระบุ", () => {
    const g = groupRows([row("a", 2, { owner: "มิ้นท์" }), row("b", null), row("c", null, { owner: "มิ้นท์" })], "owner");
    expect(g[0].label).toBe("มิ้นท์");
    expect(g.find((x) => x.label === "ยังไม่ระบุ")?.rows.length).toBe(1);
  });
  it("ข้อความกำหนด", () => {
    expect(dueText({ daysOverdue: 3 })).toBe("เลย 3 วัน");
    expect(dueText({ daysOverdue: null })).toBe("ไม่มีกำหนด");
  });
  it("เปิดจอได้เฉพาะหน้าภายใน ERP", () => {
    expect(safeInternalPath("/status/design")).toBe("/status/design");
    expect(safeInternalPath("https://evil.com")).toBeNull();
    expect(safeInternalPath("//evil.com")).toBeNull();
    expect(safeInternalPath("/api/x")).toBeNull();
  });
});

import { bulkDueRequest } from "@/lib/dept-status";
import { joinOwners, moProgress } from "@/lib/dept-status-sources-server";

describe("Part C — ผลิต", () => {
  it("bulkDueRequest: id ใน path (ค่าเริ่มต้น PATCH) และ id ใน body + ค่าเพิ่ม", () => {
    const a = bulkDueRequest({ api: "/api/design-sheets/{id}", field: "deadline" }, "x1", "2026-12-10");
    expect(a.url).toBe("/api/design-sheets/x1");
    expect(a.init.method).toBe("PATCH");
    expect(JSON.parse(a.init.body)).toEqual({ deadline: "2026-12-10" });
    const b = bulkDueRequest({ api: "/api/mo/set-due-date", method: "POST", idInBody: true, field: "internal_due_date", extra: { cascade: false } }, "m9", null);
    expect(b.url).toBe("/api/mo/set-due-date");
    expect(b.init.method).toBe("POST");
    expect(JSON.parse(b.init.body)).toEqual({ cascade: false, internal_due_date: null, id: "m9" });
    // ใบสั่งขาย: API รับเป็นรายการ
    const c = bulkDueRequest({ api: "/api/so-orders/due", method: "POST", field: "due_date", items: { key: "items", idField: "order_id" } }, "s1", "2026-12-20");
    expect(JSON.parse(c.init.body)).toEqual({ items: [{ order_id: "s1", due_date: "2026-12-20" }] });
  });
  it("moProgress: นับขั้นที่ติ๊ก/ข้าม", () => {
    expect(moProgress({})).toBe(5);
    expect(moProgress({ materials_issued: true, prep_done: true })).toBe(50);
    expect(moProgress({ materials_issued: true, prep_done: true, cut_done: true, skipped_stages: { finished: true } })).toBe(100);
  });
  it("joinOwners: ตัดซ้ำ + ย่อเกิน 2 คน", () => {
    expect(joinOwners([])).toBeNull();
    expect(joinOwners(["A", "A", " "])).toBe("A");
    expect(joinOwners(["A", "B", "C", "D"])).toBe("A, B +2");
  });
});

import { readinessStatus } from "@/lib/dept-status-sources-server";
describe("Part C — ความพร้อมวัตถุดิบ", () => {
  it("readinessStatus: ติดของหลักมาก่อนรอของ/กำลังเตรียม", () => {
    expect(readinessStatus({ state: "ready", blocked: false }).key).toBe("ready");
    expect(readinessStatus({ state: "no_bom", blocked: false }).key).toBe("no_bom");
    expect(readinessStatus({ state: "waiting", blocked: true }).key).toBe("blocked");
    expect(readinessStatus({ state: "waiting", blocked: false }).key).toBe("waiting");
    expect(readinessStatus({ state: "preparing", blocked: false }).key).toBe("preparing");
  });
});

import { matchStatusPage } from "@/lib/dept-status-server";
describe("list_page_items — เลือกหน้าจากคำ", () => {
  const pages = [
    { href: "/master/manufacturing-orders", label: "Manufacturing Orders", aliases: ["mo", "ใบสั่งผลิต"] },
    { href: "/master/work-board", label: "บอร์ดจ่ายงาน", aliases: ["work board", "wo", "จ่ายงาน"] },
    { href: "/master/material-readiness", label: "ความพร้อมวัตถุดิบ", aliases: ["วัตถุดิบ", "ของขาด"] },
  ];
  it("ตรงทั้งคำ / path / คำที่อยู่ในชื่อ", () => {
    expect(matchStatusPage(pages, "MO")?.href).toBe("/master/manufacturing-orders");
    expect(matchStatusPage(pages, "/master/work-board/")?.href).toBe("/master/work-board");
    expect(matchStatusPage(pages, "งานที่จ่ายงานไป")?.href).toBe("/master/work-board");
    expect(matchStatusPage(pages, "ความพร้อม")?.href).toBe("/master/material-readiness");
    expect(matchStatusPage(pages, "promotion")).toBeNull();
  });
});

import { workflowProgress } from "@/lib/dept-status";
describe("workflowProgress", () => {
  const st = [
    { state_key: "design", is_terminal: false }, { state_key: "quoted", is_terminal: false }, { state_key: "approved", is_terminal: false },
    { state_key: "sku_created", is_terminal: true }, { state_key: "cancelled", is_terminal: true },
  ];
  it("ขั้นแรก 15 · ขั้นสุดท้าย 85 · จบดี 100 · ยกเลิก null", () => {
    expect(workflowProgress("design", st)).toBe(15);
    expect(workflowProgress("approved", st)).toBe(85);
    expect(workflowProgress("sku_created", st)).toBe(100);
    expect(workflowProgress("cancelled", st)).toBeNull();
    expect(workflowProgress(null, st)).toBeNull();
  });
});

import { ageDays } from "@/lib/dept-status-sources-server";
describe("จัดซื้อ — ageDays", () => {
  it("นับวันตามเวลาไทย", () => {
    expect(ageDays("2026-12-01T18:00:00Z", "2026-12-06")).toBe(4);   // 02-12 เวลาไทย
    expect(ageDays("2026-12-06T01:00:00Z", "2026-12-06")).toBe(0);
    expect(ageDays(null)).toBeNull();
  });
});

describe("list_page_items — คำยาวสุดชนะ", () => {
  const pages = [
    { href: "/inventory", label: "คลังสินค้า/Stock", aliases: ["stock", "สต๊อก", "ติดลบ"] },
    { href: "/inventory/count", label: "นับสต๊อก", aliases: ["stock count", "นับสต๊อก", "ตรวจนับ"] },
  ];
  it("นับสต๊อกค้าง → หน้านับ · สต๊อกติดลบ → หน้าคลัง", () => {
    expect(matchStatusPage(pages, "นับสต๊อกค้าง")?.href).toBe("/inventory/count");
    expect(matchStatusPage(pages, "สต๊อกติดลบตัวไหน")?.href).toBe("/inventory");
    expect(matchStatusPage(pages, "stock count")?.href).toBe("/inventory/count");
  });
});
