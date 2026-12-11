import { describe, expect, it } from "vitest";
import { computeDocPath, type DocPathFacts } from "@/lib/so-doc-path";
import { mergeHintGroups, mergeWindows } from "@/lib/so-merge-hints";

const F = (over: Partial<DocPathFacts> = {}): DocPathFacts => ({
  order_id: "o1", status: "confirmed", merged_into_no: null, due_date: "2026-12-20", today: "2026-12-11", payment_status: "unbilled",
  quotes: [], lines: 2, lines_with_mo: 0, mos: [], mos_done: 0, mat_mos: 0, mat_waiting: 0, mat_eta: null,
  ordered: 10, shipped: 0, invoices: [], bills: [], ...over,
});
const states = (f: DocPathFacts) => computeDocPath(f).stages.map((s) => s.state);
const mo = (id: string) => ({ id, no: `MO-${id}`, href: null });

describe("เส้นทางเอกสารใบสั่งขาย (lib/so-doc-path)", () => {
  it("ใบใหม่ ไม่มาจากใบเสนอราคา → ข้าม · สั่งขายเสร็จ · สั่งผลิตกำลังทำ · ที่เหลือยังไม่ถึง", () => {
    const p = computeDocPath(F());
    expect(p.stages.map((s) => s.state)).toEqual(["skip", "done", "now", "todo", "todo", "todo"]);
    expect(p.stuck).toBe("mo");
  });
  it("เลยกำหนดส่ง → ขั้นที่ค้างเป็นติดปัญหา", () => {
    expect(states(F({ due_date: "2026-12-01" }))[2]).toBe("problem");
  });
  it("เปิดผลิตครบ + รอวัตถุดิบ → ค้างวัตถุดิบ · ของเข้าหลังกำหนดส่ง = ติดปัญหา", () => {
    const f = F({ quotes: [{ id: "q", no: "QT-1", href: null }], lines_with_mo: 2, mos: [mo("1"), mo("2")], mat_mos: 2, mat_waiting: 1 });
    expect(states(f)).toEqual(["done", "done", "done", "now", "todo", "todo"]);
    expect(computeDocPath(f).stuck).toBe("material");
    expect(states({ ...f, mat_eta: "2026-12-25" })[3]).toBe("problem");
  });
  it("ส่งครบ + ออกใบขาย ยังไม่วางบิล → ค้างวางบิล · วางบิลแล้ว = ครบทุกขั้น", () => {
    const f = F({ lines_with_mo: 2, mos: [mo("1")], shipped: 10, invoices: [{ id: "i", no: "IV-1", href: null }] });
    expect(computeDocPath(f).stuck).toBe("bill");
    expect(states(f)[5]).toBe("now");
    const billed = computeDocPath({ ...f, bills: [{ id: "b", no: "BN-1", href: null }] });
    expect(billed.stuck).toBe("done");
    expect(billed.stages[5].state).toBe("done");
  });
  it("ส่งจากสต็อก (ไม่มีใบสั่งผลิต) → สั่งผลิต/วัตถุดิบ เสร็จ", () => {
    expect(states(F({ status: "shipped", shipped: 10 })).slice(2, 5)).toEqual(["done", "done", "done"]);
  });
  it("ส่งบางส่วน (ขั้นหลังที่เริ่มแล้ว) = กำลังทำ ไม่ใช่เทา", () => {
    const f = F({ lines_with_mo: 1, mos: [mo("1")], shipped: 4 });
    expect(states(f)).toEqual(["skip", "done", "now", "done", "now", "todo"]);
  });
  it("ใบที่ถูกรวม → ติดปัญหาที่ขั้นสั่งขาย บอกใบหลัก · stuck = cancelled", () => {
    const p = computeDocPath(F({ status: "cancelled", merged_into_no: "SO-001" }));
    expect(p.stages[1].state).toBe("problem");
    expect(p.stages[1].note).toContain("SO-001");
    expect(p.stuck).toBe("cancelled");
  });
});

describe("ใบที่น่ารวม (lib/so-merge-hints)", () => {
  const o = (no: string, date: string, cust = "c1", company = "A") => ({ order_no: no, order_date: date, customer_id: cust, company_id: company });
  it("ห่างกันไม่เกิน 30 วัน = สายเดียวกัน · เกิน = แยกสาย", () => {
    const w = mergeWindows([o("3", "2026-10-10"), o("1", "2026-08-15"), o("2", "2026-09-17"), o("4", "2026-11-05")]);
    expect(w.map((g) => g.map((x) => x.order_no))).toEqual([["1"], ["2", "3", "4"]]);
  });
  it("คนละสาขา (customer_id) หรือคนละบริษัท ไม่รวมกัน · กลุ่มต้อง ≥ 2 ใบ · เรียงเลขใบ (ใบแรก = ใบหลัก)", () => {
    const g = mergeHintGroups([o("SO-5", "2026-11-28"), o("SO-2", "2026-11-05"), o("SO-9", "2026-11-06", "c2"), o("SO-7", "2026-11-07", "c1", "B")]);
    expect(g.map((x) => x.map((y) => y.order_no))).toEqual([["SO-2", "SO-5"]]);
  });
});
