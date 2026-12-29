import { describe, expect, it } from "vitest";
import { applyOverrides, bestLine, coverDays, fullSince, promoResult, readOverrides, suggestPromo, viewRows, type PromoRow } from "@/lib/marketing/promo-picks";
import { parentOfItem } from "@/lib/marketing/promo-picks-server";
import { buildMassPlanPrompt, newProductSlotPosts, type MassPlanBrief } from "@/lib/marketing/mass-plan";
import { readDraftData } from "@/lib/marketing/mass-drafts";
import { emptyTrial, handleTrialRequest } from "@/lib/content-trial";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const f = (m1: number, m3: number, stock: number | null, label: string | null = null, prev30 = 0) => ({ label, sold: { m1, m3, m6: m3 }, prev30, stock });
const role = (...a: Parameters<typeof f>) => suggestPromo(f(...a), 20).role;

describe("คำแนะนำ", () => {
  it("ของหมด/ใกล้หมดมาก่อนเสมอ แม้ขายดี", () => {
    expect(role(90, 200, 0)).toBe("hold"); expect(role(90, 200, 40)).toBe("hold"); expect(role(90, 200, 400)).toBe("ads");
    expect(role(5, 9, 100, "Out Of Stock")).toBe("hold");
    expect(suggestPromo(f(30, 60, 5, "Clearance Products"), 20).th).toContain("ไม่ต้องดัน");
  });
  it("ป้าย + ขายช้า + ไม่รู้สต็อก", () => {
    expect(role(2, 5, 60, "NEW IN (ทำ Content ได้)")).toBe("storefront"); expect(role(5, 9, 60, "ขายเรื่อยๆ รอหมด")).toBe("clearance");
    expect(role(30, 60, null)).toBe("storefront"); expect(role(0, 0, 50)).toBe("clearance"); expect(role(1, 2, 90)).toBe("clearance");
    expect(role(5, 12, 20)).toBe("post"); expect(role(5, 12, 60)).toBe("clearance"); expect(role(0, 0, null)).toBe("hold"); expect(role(5, 9, 60, "Hero Products")).toBe("storefront");
  });
  it("เกณฑ์ขายดีและของพอกี่วัน", () => {
    expect(bestLine([100, 50, 30, 20, 10, 5, 4, 3, 2, 1, 0])).toBe(50); expect(bestLine([])).toBe(10); expect(bestLine([3, 2])).toBe(10);
    expect(coverDays(30, 30)).toBe(30); expect(coverDays(30, 0)).toBeNull(); expect(coverDays(null, 5)).toBeNull();
  });
});

it("มุมมอง: ขายดี / ขายไม่ออก / ตามวิธีที่คนเลือก", () => {
  const r = (code: string, m1: number, stock: number, override: PromoRow["override"] = null): PromoRow => ({ id: code, code, name: "", image_key: null, brand_id: null, last_promo: null, next_promo: null, result: null, override, override_by: null, cover: coverDays(stock, m1), suggest: { role: "post", th: "", en: "" }, ...f(m1, m1, stock) });
  const rows = [r("A", 40, 500), r("B", 12, 500), r("C", 0, 80), r("D", 0, 0), r("E", 1, 200, "ads")];
  expect(viewRows(rows, "best", "m1").map((x) => x.code)).toEqual(["A"]);
  expect(viewRows(rows, "slow", "m1").map((x) => x.code)).toEqual(["C"]);
  expect(viewRows(rows, "ads", "m1").map((x) => x.code)).toEqual(["E"]);
});

it("ยอดต่อรุ่น: จับคู่ไว้ → รหัสตรง → ตัดไซซ์ · ไม่รู้ = null", () => {
  const ix = { bySku: new Map([["s1", A]]), byCode: new Map([["TTM131-01", B], ["PK38", A]]) };
  const it0 = { matched_sku_id: null, matched_parent_sku_id: null, sku_code: null };
  expect(parentOfItem({ ...it0, matched_sku_id: "s1" }, ix)).toBe(A); expect(parentOfItem({ ...it0, matched_parent_sku_id: B }, ix)).toBe(B);
  expect(parentOfItem({ ...it0, sku_code: "ttm131-01D" }, ix)).toBe(B); expect(parentOfItem({ ...it0, sku_code: "PK38" }, ix)).toBe(A);
  expect(parentOfItem({ ...it0, sku_code: "ZZZ" }, ix)).toBeNull(); expect(parentOfItem(it0, ix)).toBeNull();
});

it("ผลก่อน/หลัง: ช่วงเท่ากัน ไม่นับวันนี้ · ยังไม่ครบ 3 วัน = ไม่สรุป", () => {
  const d = new Map([["2026-12-09", 2], ["2026-12-10", 5], ["2026-12-13", 1], ["2026-12-14", 9], ["2026-12-05", 7]]);
  expect(promoResult(d, "2026-12-10", "2026-12-14")).toEqual({ date: "2026-12-10", days: 4, before: 2, after: 6 });
  expect(promoResult(d, "2026-12-12", "2026-12-14")).toBeNull();
});
it("วันที่ข้อมูลเริ่มเต็ม", () => {
  const m = (k: string, n: number) => Array.from({ length: n }, (_, i) => `${k}-${String(i + 2).padStart(2, "0")}`);
  expect(fullSince([...m("2026-07", 2), ...m("2026-08", 3), ...m("2026-09", 20), ...m("2026-10", 22), ...m("2026-11", 24)])).toBe("2026-09-02"); expect(fullSince([])).toBeNull();
});
it("เลือกวิธีเอง: ตั้ง ล้าง กันค่าแปลก", () => {
  const r = applyOverrides({}, [{ id: A, role: "ads" }], "ก", "t"); if ("error" in r) throw new Error();
  expect(readOverrides({ roles: { ...r.next, bad: { role: "ads" }, [B]: { role: "x" } } })).toEqual({ [A]: { role: "ads", by: "ก", at: "t" } });
  const c = applyOverrides(r.next, [{ id: A, role: null }], "ก", "t"); expect("next" in c && c.next).toEqual({});
  for (const x of [[], null, [{ id: "x", role: "ads" }], [{ id: A, role: "zz" }]]) expect("error" in applyOverrides({}, x, null, "t")).toBe(true);
});

it("ช่องสินค้าใหม่: กระจาย ไม่ซ้ำวัน ไม่ลงวันที่ข้าม · ดราฟต์เก่าไม่มีช่องนี้ก็เปิดได้", () => {
  const o = { start: "2026-12-01", end: "2026-12-10", platforms: ["facebook"], time: "19:00", title: "ใหม่", skipDays: new Set(["2026-12-02"]) };
  const p = newProductSlotPosts([{ date: "2026-12-03" }], { ...o, count: 3 });
  expect(p).toHaveLength(3); expect(new Set(p.map((x) => x.date)).size).toBe(3); expect(p.every((x) => x.newSlot && !o.skipDays.has(x.date))).toBe(true);
  expect(newProductSlotPosts([], { ...o, count: 20 })).toHaveLength(9); expect(newProductSlotPosts([], { ...o, count: 0 })).toEqual([]);
  expect(readDraftData({ v: 1, start: "2026-12-01", end: "2026-12-02" })?.newSlots).toBe(0);
});
it("prompt บอกวิธีโปรโมทต่อสินค้า", () => {
  const b = { brandName: "X", start: "2026-12-01", end: "2026-12-07", freq: {}, share: true, platforms: [{ code: "facebook", label: "FB", useCaption: true, useHashtags: true, note: null }], pillars: [], campaign: "", specialDays: [], products: [{ id: A, code: "K1", name: "ก", role: "ads" }, { id: B, code: "K2", name: "ข", role: "hold" }] } as unknown as MassPlanBrief;
  const s = JSON.stringify(buildMassPlanPrompt(b)); expect(s).toContain("เตรียมยิงโฆษณา"); expect(s).toMatch(/K2: ข(\\n|")/);
});

describe("โหมดทดลอง", () => {
  const get = async (u: string) => (u === "/api/brands" ? { data: [{ id: "b1", name: "LM" }] } : { data: [] });
  const st = emptyTrial();
  const call = (method: string, url: string, body: Record<string, unknown> = {}) => { const u = new URL(url, "http://x"); return handleTrialRequest({ method, path: u.pathname, query: u.searchParams, body }, st, { now: Date.parse("2026-12-29T05:00:00Z"), get }); };
  it("วิธีโปรโมท จำลองในเครื่อง", async () => {
    expect((await call("POST", "/api/content-calendar/promo-picks", { items: [{ id: A, role: "ads" }] })).pass).toBeFalsy();
    const g = await call("GET", "/api/content-calendar/promo-picks");
    expect((g.merge!({ data: { rows: [{ id: A, override: null }, { id: B, override: "hold" }] } }).data as { rows: { override: string }[] }).rows.map((x) => x.override)).toEqual(["ads", "hold"]);
    expect((await call("DELETE", "/api/content-calendar/promo-picks")).status).toBe(409);
  });
  it("ร่างหน้าร้าน: สร้าง แก้ ลบ กู้ · ของจริงแตะไม่ได้", async () => {
    const c = await call("POST", "/api/storefront-designs", { name: "ลอง", brand_id: "b1", blocks: [{ id: "k", kind: "featured_products", products: [{ parent_sku_id: A, code: "K1" }] }, { kind: "ไม่มีจริง" }] });
    const id = String(c.body!.id), one = `/api/storefront-designs/${id}`; expect(id).toMatch(/^trial-/);
    const list = async (q = "") => (await call("GET", `/api/storefront-designs${q}`)).merge!({ data: [{ id: "real" }] }).data as { id: string; block_count?: number; blocks?: unknown }[];
    expect((await list())[0]).toMatchObject({ id, block_count: 1 }); expect((await list())[0].blocks).toBeUndefined();
    await call("PATCH", one, { name: "ใหม่", id: "แฮก" });
    expect((await call("GET", one)).body!.data).toMatchObject({ id, name: "ใหม่", brand_label: "LM" });
    await call("DELETE", one); expect(await list()).toHaveLength(1); expect(await list("?trash=1")).toHaveLength(2);
    await call("PATCH", one, { restore: true }); expect(await list()).toHaveLength(2);
    for (const m of ["PATCH", "DELETE", "PUT", "POST"]) expect((await call(m, `/api/storefront-designs/${A}`, { name: "x" })).status).toBe(409);
  });
});
