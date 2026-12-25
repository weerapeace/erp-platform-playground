import { describe, it, expect } from "vitest";
import { afterCostLines, afterShipOut, applyBeforeSwaps, caseSwaps, externalSteps, reconcileOut, resolveOrderSwaps, stampSwapDetails, swapPhaseOf, type SwapItem, type SwapRecord } from "@/lib/order-swap";
import { planReturns, planShipDeductions, planSwapMoves, type ShipOrder } from "@/lib/online-stock-ledger";
import { cleanCommandDetails, type CommandDetail } from "@/lib/order-ops";
import { swapExtraItems, swapItemRows, type OrderSwaps } from "@/lib/order-swap-server";

const item = (o: Partial<SwapItem> = {}): SwapItem => ({ id: "i1", sku_id: "A", shop_code: "A-01D/1", sku_code: "A-01", qty: 1, ...o });
const rec = (o: Partial<SwapRecord> = {}): SwapRecord => ({ source: "instruction", id: "r1", phase: "before", to_id: "B", to_code: "B-02", item_id: null, hint: "A-01D/1", qty: null, reason: null, by: null, at: null, ext_done: false, shipped_at: null, returned_at: null, trial: false, ...o });
const repair = (o: Partial<SwapRecord> = {}) => rec({ source: "repair", id: "c1", phase: "after", qty: 1, ...o });
const read = (l: { id?: string; sku: string; qty: number }) => ({ id: l.id ?? null, sku_id: l.sku, qty: l.qty });
const make = (l: { id?: string; sku: string; qty: number }, qty: number, s: { to_id: string | null } | null) => ({ ...l, qty, sku: s ? s.to_id! : l.sku });
const FROM = "2026-12-01T00:00:00Z";

describe("resolveOrderSwaps", () => {
  it("ก่อนส่ง: แทนทั้งบรรทัด", () => {
    expect(resolveOrderSwaps([item({ qty: 2 })], [rec()])[0]).toMatchObject({ phase: "before", from_id: "A", to_id: "B", qty: 2, problem: null, same: false });
  });
  it("เลือก SKU เดิม = ไม่มีผล", () => expect(resolveOrderSwaps([item()], [rec({ to_id: "A" })])[0].same).toBe(true));
  it("หลายชิ้นในใบ + ไม่รู้ว่าชิ้นไหน = ไม่เดา", () => {
    expect(resolveOrderSwaps([item(), item({ id: "i2", shop_code: "X", sku_code: "X" })], [rec({ hint: null })])[0]).toMatchObject({ problem: "no_line", item_id: null });
  });
  it("ร้านส่งรายการใหม่ (id เปลี่ยน) → ยังหาเจอจากรหัส", () => {
    expect(resolveOrderSwaps([item({ id: "new" }), item({ id: "i2", shop_code: "X", sku_code: "X" })], [rec({ item_id: "old" })])[0]).toMatchObject({ item_id: "new", problem: null });
  });
  it("หลังส่ง: คำสั่งพิเศษ + งานซ่อม ตัวเดียวกัน = เรื่องเดียว", () => {
    const s = resolveOrderSwaps([item()], [rec({ phase: "after" }), repair()]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ key: "repair:c1", problem: null, qty: 1 });
  });
  it("งานคืนบอกคนละตัวกับงานซ่อม = ขัดกัน (เคสจริง 261213R0NAC1MK)", () => {
    const s = resolveOrderSwaps([item()], [rec({ phase: "after" }), repair(), rec({ source: "return", id: "c2", phase: "after", to_id: "A", to_code: "A-01", qty: 1 })]);
    expect(s).toHaveLength(1);
    expect(s[0].problem).toBe("conflict");
    expect(s[0].records).toHaveLength(3);
  });
  it("สั่ง 2 ชิ้น เปลี่ยนคนละตัวได้ · เกินจำนวน = ขัดกัน", () => {
    expect(resolveOrderSwaps([item({ qty: 2 })], [rec({ qty: 1 }), rec({ id: "r2", to_id: "C", to_code: "C", qty: 1 })]).map((x) => x.problem)).toEqual([null, null]);
    expect(resolveOrderSwaps([item()], [rec({ qty: 1 }), rec({ id: "r2", to_id: "C", to_code: "C", qty: 1 })])[0].problem).toBe("conflict");
  });
  it("เปลี่ยนก่อนส่งแล้วเปลี่ยนอีกหลังส่ง → ของเดิมของรอบสอง = ตัวที่ส่งจริงรอบแรก", () => {
    expect(resolveOrderSwaps([item()], [rec(), repair({ to_id: "C", to_code: "C" })]).find((s) => s.phase === "after")).toMatchObject({ from_id: "B", to_id: "C" });
  });
});

describe("ก่อน/หลังส่ง", () => {
  it("ค่าที่ประทับไว้มาก่อน · ไม่มี = เทียบเวลาแพ็ก", () => {
    expect(swapPhaseOf("before", "2026-12-25", "2026-12-17")).toBe("before");
    expect(swapPhaseOf(undefined, "2026-12-25", "2026-12-17")).toBe("after");
    expect(swapPhaseOf(undefined, "2026-12-10", null)).toBe("before");
  });
  it("ส่งแล้วแก้การเปลี่ยนก่อนส่งไม่ได้ · ไม่เชื่อค่าก่อน/หลังจากหน้าจอ", () => {
    const old: Record<string, CommandDetail> = { "เปลี่ยนสินค้า": { sku_id: "B", phase: "before", item_id: "i1", ext_done: true } };
    expect(stampSwapDetails({ "เปลี่ยนสินค้า": { sku_id: "C" } }, old, "after").locked).toBe(true);
    expect(stampSwapDetails({}, old, "after").locked).toBe(true);
    expect(stampSwapDetails({ "เปลี่ยนสินค้า": { sku_id: "B", item_id: "i2" } }, old, "after").locked).toBe(true);
    expect(stampSwapDetails({ "เปลี่ยนสินค้า": { sku_id: "B", qty: 1 } }, old, "after").locked).toBe(false);
    expect(stampSwapDetails({ "เปลี่ยนสินค้า": { sku_id: "B" } }, old, "after")).toMatchObject({ locked: false, details: { "เปลี่ยนสินค้า": { phase: "before", item_id: "i1", ext_done: true } } });
    expect(stampSwapDetails({ "เปลี่ยนสินค้า": { sku_id: "C", phase: "after", ext_done: true } }, old, "before").details["เปลี่ยนสินค้า"]).toMatchObject({ phase: "before", ext_done: undefined });
  });
  it("ฟอร์มคำสั่งพิเศษบันทึกซ้ำแล้วข้อมูลเปลี่ยนสินค้าไม่หาย", () => {
    const d = { sku_id: "B", sku_code: "B-02", item_id: "i1", qty: 1, reason: "ลูกค้าขอ", ext_done: true, phase: "before" };
    expect(cleanCommandDetails({ "เปลี่ยนสินค้า": d }, ["เปลี่ยนสินค้า"])).toEqual({ "เปลี่ยนสินค้า": d });
  });
});

describe("ของที่ส่งจริง", () => {
  it("เปลี่ยน 1 จาก 3 ชิ้น = แยกบรรทัด จำนวนรวมเท่าเดิม", () => {
    expect(applyBeforeSwaps([{ id: "i1", sku: "A", qty: 3 }], resolveOrderSwaps([item({ qty: 3 })], [rec({ qty: 1 })]), read, make).map((x) => [x.sku, x.qty])).toEqual([["A", 2], ["B", 1]]);
  });
  it("ขัดกัน / หลังส่ง = ไม่แตะรายการ", () => {
    const rows = [{ id: "i1", sku: "A", qty: 1 }];
    expect(applyBeforeSwaps(rows, resolveOrderSwaps([item()], [repair()]), read, make)).toBe(rows);
    expect(applyBeforeSwaps(rows, resolveOrderSwaps([item()], [rec({ qty: 1 }), rec({ id: "r2", to_id: "C", to_code: "C", qty: 1 })]), read, make)).toBe(rows);
  });
});

const ord = (over: Partial<ShipOrder> = {}): ShipOrder => ({ id: "o1", order_no: "O1", status: "shipped", source: "shopee_api", stock_deducted: false, ordered_at: "2026-12-05T00:00:00Z", packed_at: null, ...over });
const swapsMap = (records: SwapRecord[], items = [item()]): Map<string, OrderSwaps> => new Map([["o1", { order: { id: "o1", order_no: "O1", status: "shipped", packed_at: null, ordered_at: null, source: null, wh_flag: null, stock_deducted: false, brand_id: null }, items, swaps: resolveOrderSwaps(items, records) }]]);
const rows = [{ id: "i1", order_id: "o1", matched_sku_id: "A", qty: 1, sku_code: "A-01D/1" }];
const plan = (records: SwapRecord[], done = new Map<string, Set<string>>()) =>
  planShipDeductions([ord()], swapItemRows(rows, swapsMap(records)).map((r) => ({ order_id: r.order_id, sku_id: r.matched_sku_id, qty: Number(r.qty), code: r.sku_code })), new Set(), new Set(["A", "B", "C"]), FROM, new Set(), done);

describe("ตัดสต๊อก", () => {
  it("ก่อนส่ง: ตัดตัวใหม่ตัวเดียว ตัวเดิมไม่ถูกตัด", () => expect(plan([rec()]).lines.map((l) => [l.sku_id, l.qty])).toEqual([["B", 1]]));
  it("รันซ้ำไม่ตัดซ้ำ", () => expect(plan([rec()], new Map([["o1", new Set(["B"])]])).lines).toEqual([]));
  it("ตัดตัวเดิมไปแล้วค่อยมีการเปลี่ยน = ไม่ตัดเพิ่มเอง ให้คนตรวจ", () => {
    const p = plan([rec()], new Map([["o1", new Set(["A"])]]));
    expect(p.lines).toEqual([]); expect(p.skipped).toHaveLength(1);
  });
  it("ยกเลิกการเปลี่ยน = กลับไปตัดตัวเดิม", () => expect(plan([]).lines.map((l) => l.sku_id)).toEqual(["A"]));
  it("ร้านซิงก์รายการมาใหม่ (id ใหม่ ตัวเดิม) = ยังตัดตัวใหม่", () => {
    const fresh = [item({ id: "n1" })];
    expect(swapItemRows([{ ...rows[0], id: "n1" }], swapsMap([rec({ item_id: "i1" })], fresh))[0].matched_sku_id).toBe("B");
  });

  const swapCase = (r: SwapRecord) => { const s = resolveOrderSwaps([item()], [r])[0]; return { case_id: r.id, order_no: "O1", shipped_at: s.shipped_at, hold: !!s.problem, want: afterShipOut(s) }; };
  const SHIPPED = "2026-12-26T00:00:00Z", cnt = new Set(["A", "B", "C"]);
  it("หลังส่ง: ตัวเดิมตัดตามปกติ · ตัวใหม่ตัดเมื่อส่งรอบใหม่ ครั้งเดียว", () => {
    expect(plan([repair({ shipped_at: SHIPPED })]).lines.map((l) => l.sku_id)).toEqual(["A"]);
    expect(planSwapMoves([swapCase(repair())], new Map(), cnt, FROM).lines).toEqual([]);
    expect(planSwapMoves([swapCase(repair({ shipped_at: SHIPPED }))], new Map(), cnt, FROM).lines).toEqual([{ case_id: "c1", order_no: "O1", sku_id: "B", delta: 1 }]);
    expect(planSwapMoves([swapCase(repair({ shipped_at: SHIPPED }))], new Map([["c1", new Map([["B", 1]])]]), cnt, FROM).lines).toEqual([]);
  });
  it("แก้ตัวใหม่หลังตัดแล้ว = คืนตัวผิด ตัดตัวถูก · ย้อนสถานะส่ง = คืน", () => {
    const posted = new Map([["c1", new Map([["B", 1]])]]);
    expect(planSwapMoves([swapCase(repair({ to_id: "C", to_code: "C", shipped_at: SHIPPED }))], posted, cnt, FROM).lines.map((l) => [l.sku_id, l.delta])).toEqual([["C", 1], ["B", -1]]);
    expect(planSwapMoves([swapCase(repair())], posted, cnt, FROM).lines.map((l) => [l.sku_id, l.delta])).toEqual([["B", -1]]);
  });
  it("ส่งก่อนเปิดระบบ = ไม่ย้อนตัด · ขัดกัน/ยังไม่นับ/ทดลอง = ไม่ตัด", () => {
    expect(planSwapMoves([swapCase(repair({ shipped_at: "2026-11-01T00:00:00Z" }))], new Map(), cnt, FROM)).toEqual({ lines: [], skipped: [] });
    expect(planSwapMoves([{ ...swapCase(repair({ shipped_at: SHIPPED })), hold: true }], new Map(), cnt, FROM)).toMatchObject({ lines: [], skipped: [{ order_no: "O1" }] });
    expect(planSwapMoves([swapCase(repair({ shipped_at: SHIPPED }))], new Map(), new Set(["A"]), FROM)).toMatchObject({ lines: [], skipped: [{ order_no: "O1" }] });
    expect(planSwapMoves([swapCase(repair({ shipped_at: SHIPPED, trial: true }))], new Map(), cnt, FROM).lines).toEqual([]);
  });
  it("reconcileOut: ไม่มีส่วนต่าง = ไม่มีรายการ", () => expect(reconcileOut([{ sku_id: "B", qty: 1 }], new Map([["B", 1]]))).toEqual([]));
  it("คืนเพื่อเปลี่ยนสินค้า ไม่เข้าสต๊อกอัตโนมัติ", () => {
    const c = { id: "r", order_no: "O1", received_at: "2026-12-20T00:00:00Z", deleted_at: null, items: [{ sku_id: "A", sku_code: "A", ok: 1 }] };
    expect(planReturns([c], new Set(), FROM, () => null)).toHaveLength(1);
    expect(planReturns([{ ...c, manual_only: true }], new Set(), FROM, () => null)).toHaveLength(0);
  });
});

describe("ต้นทุน + โปรแกรมสต๊อกภายนอก", () => {
  it("หลังส่ง: บวกตัวใหม่เมื่อส่ง · หักตัวเดิมเมื่อกลับเข้าสต๊อก · ราคาขายไม่เปลี่ยน", () => {
    const s = resolveOrderSwaps([item()], [repair({ shipped_at: "x" }), rec({ source: "return", id: "c2", phase: "after", qty: 1, returned_at: "y" })]);
    expect(afterCostLines(s)).toEqual([{ sku_id: "B", qty: 1 }, { sku_id: "A", qty: -1 }]);
    expect(swapExtraItems(["o1"], swapsMap([repair({ shipped_at: "x" })])).map((x) => x.price)).toEqual([0]);
    expect(afterCostLines(resolveOrderSwaps([item()], [repair()]))).toEqual([]);
  });
  it("รายการที่ต้องแก้ใน ZORT/BigSeller", () => {
    expect(externalSteps(resolveOrderSwaps([item()], [rec()])[0]).map((x) => [x.code, x.delta])).toEqual([["A-01", 1], ["B-02", -1]]);
    expect(externalSteps(resolveOrderSwaps([item()], [rec({ to_id: "A" })])[0])).toEqual([]);
  });
  it("งานซ่อมธรรมดา / ยกเลิก / คืนเงิน ไม่นับเป็นการเปลี่ยน", () => {
    const c = { kind: "repair", status: "repairing", resolution: "ซ่อม", return_type: null };
    expect(caseSwaps(c)).toBe(false);
    expect(caseSwaps({ ...c, resolution: "เปลี่ยนไซส์หรือสี" })).toBe(true);
    expect(caseSwaps({ ...c, resolution: "เปลี่ยนไซส์หรือสี", status: "cancelled" })).toBe(false);
    expect(caseSwaps({ kind: "return", status: "checked", resolution: null, return_type: "คืนเงิน" })).toBe(false);
  });
});
