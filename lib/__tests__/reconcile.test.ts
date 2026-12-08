import { describe, it, expect } from "vitest";
import {
  statementRowsFromGrid, normalizeAiStatementRows, statementFingerprints, guessAccountByDigits,
  reconcileRows, reconcileSummary, rowActions, checkStatementRows,
  type StatementLine, type SystemRecord, type ReconDecision,
} from "@/lib/reconcile";

const ACC = "acc-1";
const line = (id: string, date: string, desc: string, inn: number, out: number, balance: number | null, no = 0): StatementLine =>
  ({ id, date, description: desc, money_in: inn, money_out: out, balance, line_no: no });
const rec = (ref: string, amount: number, date: string, party: string, accountId: string | null = null, extra: Partial<SystemRecord> = {}): SystemRecord =>
  ({ ref, source: "purchase_order", title: ref.toUpperCase(), party, verb: "บันทึกจ่าย", amount, date, accountId, companyId: null, href: null, ...extra });
const dec = (p: Partial<ReconDecision>): ReconDecision => ({
  id: "d1", statement_line_id: null, system_ref: null, system_label: "", status: null, override_amount: null, note: "",
  resolution: null, other_account_id: null, match_id: null, resolved_by: null, resolved_at: null, ...p,
});

describe("อ่านสเตทเมนต์", () => {
  it("หาแถวหัวตารางหลังหัวกระดาษ + รวมคอลัมน์รายละเอียด", () => {
    const grid = [
      ["ธนาคารกสิกรไทย", "เลขที่บัญชี 123-4-56789-0"],
      ["วันที่", "เวลา", "รายการ", "ถอนเงิน", "ฝากเงิน", "ยอดคงเหลือ", "รายละเอียด"],
      ["02/12/2569", "10:00", "หักบัญชีอัตโนมัติ", "64,445.00", "", "1,000,000.00", "ธนาคารเกียรตินาคินภัทร"],
      ["04/12/2569", "11:00", "รับโอน", "", "530,000", "1,530,000.00", "เซ็นทรัลทำ"],
      ["", "", "รวม", "64,445", "530,000", "", ""],
    ];
    const r = statementRowsFromGrid(grid);
    expect(r.mapped).toBe(true);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toEqual({ date: "2026-12-02", description: "หักบัญชีอัตโนมัติ · ธนาคารเกียรตินาคินภัทร", money_in: 0, money_out: 64445, balance: 1000000 });
    expect(r.rows[1].money_in).toBe(530000);
  });
  it("คอลัมน์จำนวนเงินเดียว (ติดลบ = เงินออก)", () => {
    const r = statementRowsFromGrid([["Date", "Description", "Amount", "Balance"], ["2026-12-07", "Fee", "-35", "99"]]);
    expect(r.rows[0]).toMatchObject({ money_out: 35, money_in: 0, balance: 99 });
  });
  it("ไม่มีหัว = ตำแหน่งแบบ OD", () => {
    const r = statementRowsFromGrid([["2026-12-05", "โอนออก", "", "4,142", "10"]]);
    expect(r.mapped).toBe(false);
    expect(r.rows[0]).toMatchObject({ money_out: 4142, balance: 10 });
  });
  it("ผล AI ทิ้งแถวเพี้ยน", () => {
    expect(normalizeAiStatementRows([{ date: "x" }, { date: "2026-12-01", money_out: "1,000" }, { date: "2026-12-01", money_in: 0, money_out: 0 }])).toHaveLength(1);
  });
  it("รหัสกันซ้ำ — บรรทัดเหมือนกันในไฟล์เดียวนับลำดับ", () => {
    const rows = [{ date: "2026-12-07", description: "ค่าธรรมเนียม", money_in: 0, money_out: 35, balance: null }, { date: "2026-12-07", description: "ค่าธรรมเนียม", money_in: 0, money_out: 35, balance: null }];
    const fp = statementFingerprints(rows);
    expect(fp[0]).not.toBe(fp[1]);
    expect(statementFingerprints(rows)).toEqual(fp);
  });
  it("เดาบัญชีจากเลขท้าย", () => {
    const accs = [{ id: "a", account_no: "123-4-51234-0" }, { id: "b", account_no: "999-9-95678-1" }];
    expect(guessAccountByDigits("statement 1234512340.pdf", accs)).toBe("a");
    expect(guessAccountByDigits("ไม่มีเลข", accs)).toBeNull();
  });
  it("ยอดคงเหลือไม่ต่อกัน = เตือน", () => {
    const f = checkStatementRows([{ date: "2026-12-01", description: "", money_in: 0, money_out: 10, balance: 90 }, { date: "2026-12-02", description: "", money_in: 0, money_out: 10, balance: 50 }], "2026-12-08");
    expect(f[1]).toContain("balance_jump");
  });
});

describe("จับคู่", () => {
  const lines = [
    line("l1", "2026-12-02", "หักบัญชีอัตโนมัติ ธนาคารเกียรตินาคินภัทร", 0, 64445, 935555, 1),
    line("l2", "2026-12-05", "โอนออก บริษัทกลางโอนเงินจีน", 0, 4142, 931413, 2),
    line("l3", "2026-12-06", "โอนออก หจก. ตัวอย่างการค้า", 0, 12300, 919113, 3),
    line("l4", "2026-12-07", "ค่าธรรมเนียมโอน", 0, 35, 919078, 4),
  ];
  const records = [
    rec("lp:1", -64445, "2026-12-03", "ธนาคารเกียรตินาคินภัทร"),
    rec("po:2", -4118, "2026-12-05", "บริษัทกลางโอนเงินจีน"),
    rec("pay:3", -505946, "2026-12-04", "เงินเดือน", ACC),
    rec("pay:4", -1000, "2026-12-04", "เงินเดือน", null),   // ไม่รู้บัญชี → ไม่กล่าวหา
  ];
  const rows = reconcileRows(lines, records, [], { accountId: ACC, from: "2026-12-01", to: "2026-12-08" });
  const by = (k: string) => rows.find((r) => r.key === k)!;

  it("4 ผล", () => {
    expect(by("line:l1").status).toBe("matched");
    expect(by("line:l2").status).toBe("amount_mismatch");
    expect(by("line:l2").reason).toContain("฿24");
    expect(by("line:l3").status).toBe("missing_in_system");
    expect(by("line:l4").status).toBe("missing_in_system");
    expect(by("sys:pay:3").status).toBe("missing_in_statement");
    expect(rows.find((r) => r.key === "sys:pay:4")).toBeUndefined();
  });
  it("ปุ่มตามชนิด", () => {
    expect(rowActions(by("line:l2"))).toEqual(["fix_amount", "release"]);
    expect(rowActions(by("line:l3"))).toEqual(["new_expense", "match_existing"]);
    expect(rowActions(by("line:l4"))).toEqual(["fee", "release"]);
    expect(rowActions({ ...by("sys:pay:3"), system: { ...by("sys:pay:3").system!, undo: true } })).toEqual(["undo_cut", "other_account"]);
  });
  it("สรุป: ยอดปลาย − ยอดตามระบบ = ส่วนต่างของแถว", () => {
    const s = reconcileSummary(rows, lines);
    expect(s.hasBalance).toBe(true);
    expect(s.statementEnd).toBe(919078);
    const rowDiff = rows.reduce((a, r) => a + r.diff, 0);
    expect(Math.round(s.diff * 100) / 100).toBe(Math.round(rowDiff * 100) / 100);
    expect(s.checked).toBe(1);
    expect(s.total).toBe(5);
  });
  it("การตัดสินของคนทับผลอัตโนมัติ", () => {
    const r2 = reconcileRows(lines, records, [
      dec({ id: "a", statement_line_id: "l4", resolution: "released" }),
      dec({ id: "b", statement_line_id: "l2", override_amount: 4142 }),
      dec({ id: "c", statement_line_id: "l3", system_ref: "pay:4" }),
    ], { accountId: ACC, from: "2026-12-01", to: "2026-12-08" });
    const g = (k: string) => r2.find((r) => r.key === k)!;
    expect(g("line:l2").status).toBe("matched");
    expect(g("line:l3").system?.ref).toBe("pay:4");
    expect(rowActions(g("line:l4"))).toEqual([]);
    const s = reconcileSummary(r2, lines);
    expect(s.checked).toBe(3);
  });
  it("หลักฐานที่สร้างจากบรรทัด ผูกตรง", () => {
    const r3 = reconcileRows(lines, [rec("pm:9", -12300, "2026-12-06", "x", ACC, { statementLineId: "l3" })], [], { accountId: ACC, from: "2026-12-01", to: "2026-12-08" });
    expect(r3.find((r) => r.key === "line:l3")!.status).toBe("matched");
  });
});
