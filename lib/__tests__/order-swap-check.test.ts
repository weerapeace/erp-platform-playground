import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Row } from "./fake-db";

// ถามตอนบันทึก: ตัวใหม่ไม่ตรงกับใบอื่น (เคสจริง 261213R0NAC1MK) — กติกา + API เช็ก + แก้ทุกใบ + ย้อน
let tables: Record<string, Row[]>;
let allow = true;
vi.mock("@/lib/supabase-admin", () => ({ supabaseAdmin: () => fakeDb(tables) }));
vi.mock("@/lib/api-auth", () => ({ apiCan: async () => allow, guardApi: async () => (allow ? null : Response.json({ error: "no" }, { status: 403 })) }));
vi.mock("@/lib/audit", async (orig) => ({ ...(await orig<typeof import("@/lib/audit")>()), writeAudit: async () => {} }));
vi.mock("@/lib/order-ops-legacy-server", () => ({ opsTrialMode: async () => false }));
vi.mock("@/lib/order-ops-server", () => ({ whoAmI: async () => ({ id: null, name: "ทดสอบ" }), findPlatformOrder: async () => null }));
vi.mock("@/lib/online-stock-ledger-server", () => ({ loadLedgerSettings: async () => ({ enabled: false }) }));
vi.mock("@/lib/online-stock-available-server", () => ({ getOnlineAvailable: async () => new Map() }));
vi.mock("@/lib/online-stock-sync-server", () => ({ loadExternalSync: async () => ({}) }));

import { GET } from "@/app/api/order-ops/swap/check/route";
import { PATCH } from "@/app/api/order-ops/swap/route";
import { swapPicker } from "@/lib/order-swap";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const O = id(1), I = id(2), A = id(10), B = id(11), RET = id(20), REP = id(21), INS = id(22);
type Out = { to: { id: string } | null; others: { source: string; id: string; to_id: string; to_code: string; by: string; color: string; fixable: boolean }[]; suggest: { to_code: string; source: string } | null };
const ask = async (q: Record<string, string>) => (await GET(new Request(`http://localhost/api/order-ops/swap/check?${new URLSearchParams({ order_id: O, sku: "A-01D/1", ...q })}`))).json() as Promise<Out>;
const caseRow = (rid: string, kind: string, to: string | null, x: Row = {}): Row => ({ id: rid, kind, platform_order_id: O, order_no: "O1", sku: "A-01D/1", qty: 1, resolution: kind === "repair" ? "เปลี่ยนไซส์หรือสี" : null, return_type: kind === "return" ? "เปลี่ยนสินค้า" : null, status: "ready", replacement_sku: to, deleted_at: null, is_trial: false, created_at: "2026-12-25T01:21:07Z", created_by_name: "Baimon", updated_at: null, ...x });

beforeEach(() => {
  allow = true;
  tables = {
    platform_orders: [{ id: O, order_no: "O1", external_order_id: "O1", status: "shipped", packed_at: "2026-12-14T00:00:00Z", source: "shopee_api", stock_deducted: false }],
    platform_order_items: [{ id: I, order_id: O, sku_code: "A-01D/1", matched_sku_id: A, qty: 1 }],
    skus_v2: [{ id: A, code: "A-01", color_th: "ดำ" }, { id: B, code: "A-02", color_th: "กรมท่า" }],
    parent_skus_v2: [], order_instructions: [], after_sales_cases: [caseRow(RET, "return", "A-01")],
    audit_logs: [{ entity_id: RET, created_at: "2026-12-25T10:05:14Z", metadata: { actor: "Mint", changes: [{ field: "replacement_sku", old: null, new: "A-01" }] } }],
  };
});

describe("เช็กก่อนบันทึก", () => {
  it("งานซ่อมใส่คนละสีกับงานรับคืน → บอกใบที่ไม่ตรง + คนที่ใส่จริง (ไม่ใช่คนเปิดใบ)", async () => {
    const r = await ask({ source: "repair", to: "A-02" });
    expect(r.to).toMatchObject({ id: B, color: "กรมท่า" });
    expect(r.others).toEqual([{ source: "return", id: RET, to_id: A, to_code: "A-01", color: "ดำ", by: "Mint", at: "2026-12-25T10:05:14Z", fixable: true }]);
  });
  it("สีเดียวกัน / แก้ใบตัวเอง = ไม่ถาม", async () => {
    expect((await ask({ source: "repair", to: "A-01" })).others).toEqual([]);
    expect((await ask({ source: "return", id: RET, to: "A-02" })).others).toEqual([]);
  });
  it("คำสั่งพิเศษกับงานรับคืน = ถามทั้งสองทาง", async () => {
    expect((await ask({ source: "instruction", to: "A-02" })).others.map((o) => o.id)).toEqual([RET]);
    tables.order_instructions.push({ id: INS, platform_order_id: O, order_no: "O1", sku: "A-01D/1", commands: ["เปลี่ยนสินค้า"], command_details: { เปลี่ยนสินค้า: { sku_id: A, sku_code: "A-01", phase: "after" } }, is_trial: false, deleted_at: null, created_at: "2026-12-25T13:58:00Z", created_by_name: "Patty" });
    expect((await ask({ source: "return", id: RET, to: "A-02" })).others.map((o) => [o.id, o.by])).toEqual([[INS, "Patty"]]);
  });
  it("ส่งตัวใหม่ออกไปแล้ว = บอกแต่ไม่แก้ให้ · ยกเลิกแล้ว = ไม่นับ", async () => {
    tables.after_sales_cases = [caseRow(REP, "repair", "A-01", { status: "shipped_back", shipped_back_at: "2026-12-26T00:00:00Z" })];
    expect((await ask({ source: "return", to: "A-02" })).others).toMatchObject([{ id: REP, fixable: false }]);
    tables.after_sales_cases = [caseRow(REP, "repair", "A-01", { status: "cancelled" })];
    expect((await ask({ source: "return", to: "A-02" })).others).toEqual([]);
  });
  it("ก่อนส่ง สั่ง 2 ชิ้นเปลี่ยนคนละตัว = ไม่ขัด · รวมเกินที่สั่ง = ถาม", async () => {
    Object.assign(tables.platform_orders[0], { status: "confirmed", packed_at: null }); tables.platform_order_items[0].qty = 2; tables.after_sales_cases = [];
    tables.order_instructions.push({ id: INS, platform_order_id: O, order_no: "O1", sku: "A-01D/1", commands: ["เปลี่ยนสินค้า"], command_details: { เปลี่ยนสินค้า: { sku_id: A, sku_code: "A-01", qty: 1, phase: "before" } }, is_trial: false, deleted_at: null, created_at: "2026-12-25T13:58:00Z", created_by_name: "Patty" });
    expect((await ask({ source: "instruction", to: "A-02", qty: "1" })).others).toEqual([]);
    expect((await ask({ source: "instruction", to: "A-02", qty: "2" })).others.map((o) => o.fixable)).toEqual([true]);
  });
  it("เติมให้ใบใหม่: ใบเดียวบอกไว้ = เติม · บอกคนละตัว = ไม่เดา", async () => {
    expect((await ask({ source: "repair" })).suggest).toMatchObject({ to_code: "A-01", source: "return" });
    tables.after_sales_cases.push(caseRow(REP, "repair", "A-02"));
    expect((await ask({ source: "instruction" })).suggest).toBeNull();
  });
  it("หาออเดอร์ด้วยเลขได้ · ไม่เจอออเดอร์ = ไม่ถาม · ไม่มีสิทธิ์ = ไม่ให้ดู", async () => {
    expect((await ask({ order_id: "", order_no: "O1", source: "repair", to: "A-02" })).others).toHaveLength(1);
    expect((await ask({ order_id: "", order_no: "ZZZZ", source: "repair", to: "A-02" })).others).toEqual([]);
    allow = false;
    expect((await GET(new Request("http://localhost/api/order-ops/swap/check?source=repair"))).status).toBe(403);
  });
  it("แก้ทุกใบ แล้วย้อนกลับ", async () => {
    tables.after_sales_cases.push(caseRow(REP, "repair", "A-02"));
    const put = (sku: string) => PATCH(new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify({ order_id: O, sets: [{ source: "return", id: RET, to_sku_id: sku }] }) }));
    expect((await put(B)).status).toBe(200);
    expect(tables.after_sales_cases[0].replacement_sku).toBe("A-02");
    expect((await ask({ source: "repair", id: REP, to: "A-02" })).others).toEqual([]);
    await put(A);
    expect(tables.after_sales_cases[0].replacement_sku).toBe("A-01");
  });
  it("swapPicker: เอาครั้งล่าสุดที่ใส่รหัสนี้ ไม่เอาการแก้เรื่องอื่น", () => {
    expect(swapPicker("A-02", [{ at: "3", meta: { actor: "X", changes: [{ field: "detail", old: "", new: "A-02" }] } }, { at: "2", meta: { actor: "Patty", changes: [{ field: "command_details", old: {}, new: { a: { sku_code: "A-02" } } }] } }])).toEqual({ by: "Patty", at: "2" });
    expect(swapPicker("A-02", [])).toBeNull();
  });
});
