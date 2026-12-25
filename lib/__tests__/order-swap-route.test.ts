import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Row } from "./fake-db";

// ด่านบันทึก "เปลี่ยนสินค้าในออเดอร์" กับฐานข้อมูลจำลอง: สร้าง → แก้ → ยกเลิก → ย้อน · ก่อน/หลังส่ง · ข้อมูลขัดกัน · สิทธิ์
let tables: Record<string, Row[]>;
let canEdit = true;
const audits: Row[] = [];
vi.mock("@/lib/supabase-admin", () => ({ supabaseAdmin: () => fakeDb(tables) }));
vi.mock("@/lib/api-auth", () => ({
  apiCan: async (_r: Request, p: string) => canEdit || p === "platform_orders.view",
  guardApi: async (_r: Request, p: string) => (canEdit || p === "platform_orders.view" ? null : Response.json({ error: "no" }, { status: 403 })),
}));
vi.mock("@/lib/audit", async (orig) => ({ ...(await orig<typeof import("@/lib/audit")>()), writeAudit: async (_a: unknown, x: Row) => { audits.push(x); } }));
vi.mock("@/lib/order-ops-legacy-server", () => ({ opsTrialMode: async () => false }));
vi.mock("@/lib/order-ops-server", () => ({ whoAmI: async () => ({ id: null, name: "ทดสอบ" }), findPlatformOrder: async () => ({ platform: "Shopee", customer_name: "ลูกค้า" }) }));
vi.mock("@/lib/online-stock-ledger-server", () => ({ loadLedgerSettings: async () => ({ enabled: false }) }));
vi.mock("@/lib/online-stock-available-server", () => ({ getOnlineAvailable: async () => new Map() }));
vi.mock("@/lib/online-stock-sync-server", () => ({ loadExternalSync: async () => ({ br: { tool: "zort", off_at: null } }) }));

import { DELETE, GET, PATCH, POST } from "@/app/api/order-ops/swap/route";
import { loadOrderSwaps, swapItemRows } from "@/lib/order-swap-server";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const O = id(1), I = id(2), A = id(10), B = id(11), C = id(12);
const req = (method: string, body?: Row) => new Request(`http://localhost/api/order-ops/swap?order_id=${O}`, { method, ...(body ? { body: JSON.stringify({ order_id: O, ...body }) } : {}) });
const get = async () => (await GET(req("GET"))).json() as Promise<{ swaps: { to: { code: string }; phase: string; problem: string | null; ext_done: boolean; records: { source: string; id: string }[]; steps: unknown[] }[]; tool: string }>;
/** ของที่ออกจากคลังจริงของออเดอร์นี้ */
const shipping = async () => swapItemRows((tables.platform_order_items as { id: string; order_id: string; matched_sku_id: string; qty: number }[]).map((r) => ({ ...r })), await loadOrderSwaps(fakeDb(tables) as never)).map((r) => [r.matched_sku_id, Number(r.qty)]);

beforeEach(() => {
  canEdit = true; audits.length = 0;
  tables = {
    platform_orders: [{ id: O, order_no: "O1", external_order_id: "O1", status: "confirmed", packed_at: null, ordered_at: "2026-12-20T00:00:00Z", source: "shopee_api", stock_deducted: false, brand_id: "br", wh_flag: null }],
    platform_order_items: [{ id: I, order_id: O, sku_code: "A-01D/1", matched_sku_id: A, qty: 2 }],
    skus_v2: [{ id: A, code: "A-01" }, { id: B, code: "A-02" }, { id: C, code: "A-03" }],
    parent_skus_v2: [], order_instructions: [], after_sales_cases: [], erp_playground_stock_movements: [],
  };
});

describe("ก่อนส่ง", () => {
  it("บันทึก 1 จาก 2 ชิ้น → ส่ง A 1 + B 1 · รายการจากร้านไม่ถูกแก้ · ลงประวัติ", async () => {
    expect((await POST(req("POST", { item_id: I, to_sku_id: B, qty: 1, reason: "ขอสีกรม" }))).status).toBe(200);
    expect(await shipping()).toEqual([[A, 1], [B, 1]]);
    expect(tables.platform_order_items).toEqual([{ id: I, order_id: O, sku_code: "A-01D/1", matched_sku_id: A, qty: 2 }]);
    expect((await get()).swaps[0]).toMatchObject({ phase: "before", to: { code: "A-02" }, problem: null });
    expect(audits).toHaveLength(1);
  });
  it("มีคำสั่งพิเศษห่อของขวัญอยู่แล้ว → เพิ่มในใบเดิม · ยกเลิกแล้วการห่อยังอยู่ · ย้อนกลับได้", async () => {
    tables.order_instructions.push({ id: id(20), platform_order_id: O, order_no: "O1", sku: "A-01D/1", piece_no: null, commands: ["ห่อของขวัญ"], command_details: { "ห่อของขวัญ": { note: "x" } }, status: "done", deleted_at: null, updated_at: "2026-12-20T00:00:00Z", created_at: "2026-12-20T00:00:00Z" });
    await POST(req("POST", { item_id: I, to_sku_id: B, qty: 2 }));
    expect(tables.order_instructions).toHaveLength(1);
    expect(tables.order_instructions[0]).toMatchObject({ commands: ["ห่อของขวัญ", "เปลี่ยนสินค้า"], status: "todo" });
    expect(await shipping()).toEqual([[B, 2]]);
    expect((await DELETE(req("DELETE", { records: [{ source: "instruction", id: id(20) }] }))).status).toBe(200);
    expect(tables.order_instructions[0]).toMatchObject({ commands: ["ห่อของขวัญ"], deleted_at: null });
    expect(await shipping()).toEqual([[A, 2]]);
    await PATCH(req("PATCH", { sets: [{ source: "instruction", id: id(20), to_sku_id: B, qty: 2, item_id: I }] }));
    expect(await shipping()).toEqual([[B, 2]]);
  });
  it("ใบที่เปิดจากการ์ด: ยกเลิก = ลงถังขยะ · ย้อน = กลับมา", async () => {
    await POST(req("POST", { item_id: I, to_sku_id: B, qty: 2 }));
    const rid = id(30); tables.order_instructions[0].id = rid;
    await DELETE(req("DELETE", { records: [{ source: "instruction", id: rid }] }));
    expect(tables.order_instructions[0].deleted_at).toBeTruthy();
    expect(await shipping()).toEqual([[A, 2]]);
    await PATCH(req("PATCH", { sets: [{ source: "instruction", id: rid, to_sku_id: B, qty: 2, item_id: I }] }));
    expect(await shipping()).toEqual([[B, 2]]);
  });
  it("ติ๊กแก้ ZORT แล้ว · เลือกตัวอื่น = ติ๊กหาย (ต้องไปแก้อีกรอบ)", async () => {
    await POST(req("POST", { item_id: I, to_sku_id: B, qty: 2 }));
    const rid = id(30); tables.order_instructions[0].id = rid;
    await PATCH(req("PATCH", { external: { source: "instruction", id: rid, done: true } }));
    let g = await get(); expect(g.swaps[0].ext_done).toBe(true); expect(g.tool).toBe("zort");
    await PATCH(req("PATCH", { sets: [{ source: "instruction", id: rid, to_sku_id: C }] }));
    g = await get(); expect(g.swaps[0]).toMatchObject({ ext_done: false, to: { code: "A-03" } });
  });
  it("ส่งไปแล้ว = แก้/ลบการเปลี่ยนก่อนส่งไม่ได้ · ตัดสต๊อกแล้ว = เปลี่ยนไม่ได้", async () => {
    await POST(req("POST", { item_id: I, to_sku_id: B, qty: 2 }));
    const rid = id(30); tables.order_instructions[0].id = rid;
    tables.platform_orders[0].status = "shipped";
    expect((await PATCH(req("PATCH", { sets: [{ source: "instruction", id: rid, to_sku_id: C }] }))).status).toBe(409);
    expect((await DELETE(req("DELETE", { records: [{ source: "instruction", id: rid }] }))).status).toBe(409);
    expect(await shipping()).toEqual([[B, 2]]);
    Object.assign(tables.platform_orders[0], { status: "confirmed", stock_deducted: true });
    expect((await PATCH(req("PATCH", { sets: [{ source: "instruction", id: rid, to_sku_id: C }] }))).status).toBe(409);
  });
  it("กันกรอกผิด: ตัวเดิม · เกินจำนวน · ซ้ำ · ยกเลิกแล้ว · คลัง Shopee · ใบของออเดอร์อื่น", async () => {
    expect((await POST(req("POST", { item_id: I, to_sku_id: A }))).status).toBe(400);
    expect((await POST(req("POST", { item_id: I, to_sku_id: B, qty: 3 }))).status).toBe(400);
    await POST(req("POST", { item_id: I, to_sku_id: B, qty: 1 }));
    expect((await POST(req("POST", { item_id: I, to_sku_id: C, qty: 1 }))).status).toBe(409);
    tables.order_instructions.push({ id: id(40), platform_order_id: id(99), order_no: "O9", commands: [], command_details: {}, deleted_at: null });
    expect((await PATCH(req("PATCH", { sets: [{ source: "instruction", id: id(40), to_sku_id: B }] }))).status).toBe(404);
    tables.order_instructions = []; tables.platform_orders[0].wh_flag = "fulfilled_by_shopee";
    expect((await POST(req("POST", { item_id: I, to_sku_id: B, qty: 1 }))).status).toBe(400);
    tables.platform_orders[0].status = "cancelled";
    expect((await POST(req("POST", { item_id: I, to_sku_id: B, qty: 1 }))).status).toBe(400);
  });
});

describe("หลังส่ง", () => {
  beforeEach(() => { Object.assign(tables.platform_orders[0], { status: "shipped", packed_at: "2026-12-21T00:00:00Z" }); });
  it("เปิดเป็นงานซ่อม/เปลี่ยน · ตัวเดิมที่ส่งไปแล้วไม่ถูกแก้ย้อนหลัง · ยกเลิก/ย้อนได้", async () => {
    await POST(req("POST", { item_id: I, to_sku_id: B, qty: 1 }));
    expect(tables.after_sales_cases[0]).toMatchObject({ kind: "repair", replacement_sku: "A-02", status: "waiting_customer", qty: 1 });
    expect(await shipping()).toEqual([[A, 2]]);
    const rid = id(30); tables.after_sales_cases[0].id = rid;
    await DELETE(req("DELETE", { records: [{ source: "repair", id: rid }] }));
    expect(tables.after_sales_cases[0]).toMatchObject({ replacement_sku: null }); expect((await get()).swaps).toEqual([]);
    await PATCH(req("PATCH", { sets: [{ source: "repair", id: rid, to_sku_id: B, qty: 1 }] }));
    expect(tables.after_sales_cases[0]).toMatchObject({ replacement_sku: "A-02", deleted_at: null });
    tables.after_sales_cases[0].status = "shipped_back";
    expect((await DELETE(req("DELETE", { records: [{ source: "repair", id: rid }] }))).status).toBe(409);
  });
  it("งานซ่อมกับงานคืนบอกคนละตัว → ขัดกัน → แก้ครั้งเดียวตรงกันทุกใบ", async () => {
    const base = { platform_order_id: O, order_no: "O1", sku: "A-01D/1", qty: 1, deleted_at: null, created_at: "2026-12-24T00:00:00Z" };
    tables.after_sales_cases = [
      { ...base, id: id(30), kind: "repair", status: "ready_to_ship", resolution: "เปลี่ยนไซส์หรือสี", replacement_sku: "A-02" },
      { ...base, id: id(31), kind: "return", status: "checked", return_type: "เปลี่ยนสินค้า", replacement_sku: "A-01" },
    ];
    const g = await get();
    expect(g.swaps).toHaveLength(1); expect(g.swaps[0].problem).toBe("conflict"); expect(g.swaps[0].steps).toEqual([]);
    await PATCH(req("PATCH", { sets: g.swaps[0].records.map((r) => ({ source: r.source, id: r.id, to_sku_id: B })) }));
    expect((await get()).swaps[0]).toMatchObject({ problem: null, to: { code: "A-02" } });
  });
});

it("ไม่มีสิทธิ์แก้ = ดูได้อย่างเดียว", async () => {
  canEdit = false;
  expect((await GET(req("GET"))).status).toBe(200);
  for (const [f, m] of [[POST, "POST"], [PATCH, "PATCH"], [DELETE, "DELETE"]] as const) expect((await f(req(m, { item_id: I, to_sku_id: B }))).status).toBe(403);
  expect(tables.order_instructions).toEqual([]);
});
