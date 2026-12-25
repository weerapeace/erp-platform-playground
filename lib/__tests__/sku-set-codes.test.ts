/** ลบชุด = ถอดรหัสร้าน · กู้คืน = ผูกกลับเฉพาะรหัสที่ยังว่าง (ไม่ทับคู่ที่คนอื่นจับใหม่) */
import { beforeEach, describe, expect, it, vi } from "vitest";
const saveMatches = vi.hoisted(() => vi.fn(async (_a: unknown, list: unknown[]) => ({ saved: list.length })));
vi.mock("@/lib/online-stock-match-server", () => ({ saveMatches: (a: unknown, l: unknown[]) => saveMatches(a, l) }));
import { rebindSetCodes, unbindSetCodes, type SetCode } from "@/lib/sku-set-codes-server";

type Row = { sku_id: string | null; is_active: boolean | null } | null;
const fakeAdmin = (rows: Record<string, Row>) => ({ from: () => {
  const f: Record<string, string> = {};
  const q = { select: () => q, eq: (c: string, v: string) => { f[c] = v; return q; }, maybeSingle: async () => ({ data: rows[`${f.platform}:${f.marketplace_sku}`] ?? null, error: null }) };
  return q;
} }) as never;
const codes: SetCode[] = [{ shop: "shopee", code: "A", brand_id: "b" }, { shop: "lazada", code: "A", brand_id: "b" }, { shop: "tiktok", code: "A", brand_id: "b" }, { shop: "line_shopping", code: "A", brand_id: "b" }];

describe("รหัสร้านของชุด", () => {
  beforeEach(() => { saveMatches.mockClear(); });
  it("ถอด = ส่ง sku_id ว่างทุกรหัส (ไม่ใช่ตั้งไม่ต้องจับคู่)", async () => {
    await unbindSetCodes(fakeAdmin({}), codes);
    expect(saveMatches.mock.calls[0][1]).toEqual(codes.map((c) => ({ ...c, sku_id: null })));
  });
  it("ผูกกลับเฉพาะที่ว่าง · ถูกจับคู่ใหม่/ตั้งไม่ต้องจับคู่ = ไม่ทับ", async () => {
    const r = await rebindSetCodes(fakeAdmin({ "shopee:A": { sku_id: null, is_active: true }, "lazada:A": { sku_id: "other", is_active: true }, "tiktok:A": { sku_id: null, is_active: false }, "line_shopping:A": { sku_id: "set", is_active: true } }), "set", codes);
    expect(r).toEqual({ bound: 1, taken: ["lazada:A", "tiktok:A"] });
    expect(saveMatches.mock.calls[0][1]).toEqual([{ ...codes[0], sku_id: "set", method: "manual" }]);
  });
  it("ไม่มีรหัสว่างเลย = ไม่เขียนอะไร", async () => {
    await rebindSetCodes(fakeAdmin({ "shopee:A": { sku_id: "x", is_active: true } }), "set", [codes[0]]);
    expect(saveMatches).not.toHaveBeenCalled();
  });
});
