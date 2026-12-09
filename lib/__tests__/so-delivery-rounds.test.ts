import { describe, expect, it } from "vitest";
import { addDays, lineAllocation, nearestDue, orderShipState, roundAmount, roundLinesError, roundStatus, splitEvenly, type OrderLine, type Round } from "../so-delivery-rounds";

const L: OrderLine[] = [
  { id: "a", sku: "POLO-M", product_name: "โปโล M", qty: 250, unit_price: 100, stage: 3 },
  { id: "b", sku: "POLO-L", product_name: "โปโล L", qty: 100, unit_price: 200, discount_type: "percent", discount_value: 10, stage: 1 },
];
const R = (id: string, lines: Round["lines"], extra: Partial<Round> = {}): Round => ({
  id, round_no: 1, due_date: null, note: null, shipped: false, shipped_at: null, invoice_so_id: null, status_override: null, payment_status: "unbilled", lines, ...extra,
});

describe("so-delivery-rounds", () => {
  it("คิดยอดคงเหลือต่อรายการ", () => {
    const a = lineAllocation(L, [R("1", [{ so_line_id: "a", qty: 120 }])]);
    expect(a[0]).toMatchObject({ planned: 120, left: 130 });
    expect(a[1]).toMatchObject({ planned: 0, left: 100 });
  });
  it("กันใส่เกินจำนวนสั่ง (ไม่นับรอบที่กำลังแก้)", () => {
    const rounds = [R("1", [{ so_line_id: "a", qty: 200 }])];
    expect(roundLinesError(L, rounds, null, [{ so_line_id: "a", qty: 60 }])).toMatch(/ไม่เกิน 50/);
    expect(roundLinesError(L, rounds, null, [{ so_line_id: "a", qty: 50 }])).toBeNull();
    expect(roundLinesError(L, rounds, "1", [{ so_line_id: "a", qty: 250 }])).toBeNull();
    expect(roundLinesError(L, rounds, null, [])).toMatch(/อย่างน้อย/);
    expect(roundLinesError(L, rounds, null, [{ so_line_id: "x", qty: 1 }])).toMatch(/ไม่อยู่/);
  });
  it("สถานะรอบ: ส่งแล้ว > กดเอง > คิดจากขั้นงาน", () => {
    expect(roundStatus(R("1", [{ so_line_id: "a", qty: 1 }]), L)).toBe("ready");
    expect(roundStatus(R("1", [{ so_line_id: "a", qty: 1 }, { so_line_id: "b", qty: 1 }]), L)).toBe("waiting");
    expect(roundStatus(R("1", [{ so_line_id: "b", qty: 1 }], { status_override: "ready" }), L)).toBe("ready");
    expect(roundStatus(R("1", [{ so_line_id: "b", qty: 1 }], { shipped: true, status_override: "waiting" }), L)).toBe("shipped");
  });
  it("สถานะรวม ส่งบางส่วน → ส่งครบ", () => {
    expect(orderShipState(L, [R("1", [{ so_line_id: "a", qty: 250 }])])).toBe("none");
    expect(orderShipState(L, [R("1", [{ so_line_id: "a", qty: 250 }], { shipped: true })])).toBe("partial");
    expect(orderShipState(L, [R("1", [{ so_line_id: "a", qty: 250 }, { so_line_id: "b", qty: 100 }], { shipped: true })])).toBe("full");
  });
  it("กำหนดส่งใบ = รอบค้างที่ใกล้สุด", () => {
    expect(nearestDue([R("1", [], { due_date: "2026-12-12", shipped: true }), R("2", [], { due_date: "2027-01-09" }), R("3", [], { due_date: "2026-12-19" })])).toBe("2026-12-19");
    expect(nearestDue([])).toBeNull();
  });
  it("ยอดเงินรอบ (ส่วนลด % ตามสัดส่วน)", () => {
    expect(roundAmount(R("1", [{ so_line_id: "a", qty: 100 }, { so_line_id: "b", qty: 50 }]), L)).toBe(10000 + 9000);
  });
  it("แบ่งเท่า ๆ เศษไปรอบท้าย + วันห่างกัน", () => {
    const p = splitEvenly(L, [], 3, "2026-12-29", 7);
    expect(p.map((x) => x.due_date)).toEqual(["2026-12-29", "2027-01-05", "2027-01-12"]);
    expect(p.map((x) => x.lines.find((l) => l.so_line_id === "a")?.qty)).toEqual([83, 83, 84]);
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
  });
});
