import { describe, expect, it } from "vitest";
import { assertCustomerSafe } from "@/lib/customer-portal";
import {
  askBillText, billState, chatBaseFor, daysBetween, dueLabel, fmtThaiDate, sortBills, summarize, thaiToday, type PortalBill,
} from "@/lib/customer-portal/bills-shared";
import { toPortalBill } from "@/lib/customer-portal/bills-server";

const bill = (p: Partial<PortalBill>): PortalBill => ({
  id: "x", bill_number: "B", bill_date: null, due_date: null, amount_due: 100, grand_total: 100, wht_amount: 0,
  state: "open", days_left: null, paid_date: null, ...p,
});

describe("portal bills rules", () => {
  it("thaiToday uses Bangkok time (UTC 20:00 = next day in Thailand)", () => {
    expect(thaiToday(new Date("2026-11-30T20:00:00Z"))).toBe("2026-12-01");
    expect(thaiToday(new Date("2026-12-01T16:59:00Z"))).toBe("2026-12-01");
  });

  it("daysBetween counts calendar days across month end", () => {
    expect(daysBetween("2026-11-30", "2026-12-01")).toBe(1);
    expect(daysBetween("2026-12-03", "2026-11-17")).toBe(-16);
    expect(daysBetween("2026-12-03", null)).toBeNull();
  });

  it("state + label", () => {
    expect(billState(-1, false)).toBe("overdue");
    expect(billState(0, false)).toBe("soon");
    expect(billState(7, false)).toBe("soon");
    expect(billState(8, false)).toBe("open");
    expect(billState(null, true)).toBe("paid");
    expect(dueLabel({ state: "overdue", days_left: -12 })).toBe("เลย 12 วัน");
    expect(dueLabel({ state: "soon", days_left: 0 })).toBe("ครบกำหนดวันนี้");
    expect(dueLabel({ state: "open", days_left: 20 })).toBe("อีก 20 วัน");
  });

  it("sort: overdue (longest first) → soon → open", () => {
    const s = sortBills([
      bill({ bill_number: "open", state: "open", days_left: 30 }),
      bill({ bill_number: "od2", state: "overdue", days_left: -2 }),
      bill({ bill_number: "soon", state: "soon", days_left: 3 }),
      bill({ bill_number: "od9", state: "overdue", days_left: -9 }),
    ]);
    expect(s.map((b) => b.bill_number)).toEqual(["od9", "od2", "soon", "open"]);
  });

  it("summary totals", () => {
    expect(summarize([bill({ amount_due: 100.1, state: "overdue" }), bill({ amount_due: 50.2 })]))
      .toEqual({ total_due: 150.3, overdue_due: 100.1, overdue_count: 1 });
  });

  it("toPortalBill drops note/internal fields and is customer-safe", () => {
    const b = toPortalBill({
      id: "1", bill_number: "20261108", status: "issued", bill_date: "2026-11-08", due_date: "2026-11-30",
      grand_total: "1070", total_wht: "30", amount_due: "1040", note: "ภายใน", created_by: "staff",
    }, "2026-12-03");
    expect(b).toMatchObject({ amount_due: 1040, wht_amount: 30, state: "overdue", days_left: -3 });
    expect(Object.keys(b)).not.toContain("note");
    expect(() => assertCustomerSafe({ open: [b], paid: [] }, "bills")).not.toThrow();
  });

  it("paid bill: no amount due, paid date in Thai time", () => {
    const b = toPortalBill({ id: "2", bill_number: "P", status: "paid", grand_total: 500, total_wht: 0, amount_due: 0, paid_at: "2026-11-30T18:00:00Z" }, "2026-12-03");
    expect(b).toMatchObject({ state: "paid", amount_due: 0, paid_date: "2026-12-01", days_left: null });
  });

  it("chat link + thai date", () => {
    expect(chatBaseFor("")).toBeNull();
    expect(chatBaseFor("abc123")).toBe("https://line.me/R/oaMessage/%40abc123/?");
    expect(askBillText("20261108")).toContain("20261108");
    expect(fmtThaiDate("2026-11-08")).toBe("8 พ.ย. 69");
    expect(fmtThaiDate(null)).toBe("-");
  });
});
