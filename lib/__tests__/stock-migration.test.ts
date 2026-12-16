import { describe, it, expect } from "vitest";
import { normalizeMigration, openingDefault, openingAlreadySet, mergeOpeningFile, brandRibbonPlan, normalizePromo, promoActive, promoDue, type OpeningRow, shopMatch, matchStreak, ribbonGates, planPcts, buildOpening, canUndoRibbon, ribbonCut, bkkDate, type DayMatch } from "@/lib/stock-migration";
import type { PlanLine } from "@/lib/online-stock-sync";

const line = (p: Partial<PlanLine>): PlanLine => ({
  shop: "shopee", code: "A", brand_id: "b", sku_id: "s1", sku_code: "A", shop_now: 5, erp: 5, pending: 0, buffer: 0, send: 5, floating: false, shared: 1, status: "same", ...p,
});

describe("normalizeMigration", () => {
  it("ทิ้งค่าผิดรูป เก็บค่าถูก", () => {
    const s = normalizeMigration({ brands: { x: { shadow_from: "2026-12-01T00:00:00Z", ribbons: { c: { cut_at: "2026-12-10T00:00:00Z", undo_until: "2026-12-17T00:00:00Z" }, bad: { cut_at: "nope" } }, old_app: { exported: "2026-12-02T00:00:00Z", readonly: 5 } } }, match: { x: [{ date: "2026-12-02", ch: { c: { pct: 96, same: 96, total: 100 } } }, { date: "bad" }] } });
    expect(s.brands.x.shadow_from).toBe("2026-12-01T00:00:00Z");
    expect(Object.keys(s.brands.x.ribbons)).toEqual(["c"]);
    expect(s.brands.x.ribbons.c.prev_mode).toBe("dry_run");
    expect(s.brands.x.old_app.readonly).toBeNull();
    expect(s.match.x).toHaveLength(1);
    expect(normalizeMigration(null)).toEqual({ brands: {}, match: {} });
  });
});

describe("shopMatch", () => {
  it("นับเฉพาะรหัสที่ส่งได้และรู้ยอดร้าน · ข้ามยอดลอย", () => {
    const m = shopMatch([line({}), line({ code: "B", send: 3, shop_now: 4 }), line({ code: "C", send: null }), line({ code: "D", shop_now: null }), line({ code: "E", floating: true, send: 9, shop_now: 1 })]);
    expect(m).toMatchObject({ same: 1, total: 2, pct: 50 });
    expect(m.diffs).toEqual([{ code: "B", sku_code: "A", ours: 3, shop: 4 }]);
  });
  it("ไม่มีรหัสให้เทียบ = null", () => { expect(shopMatch([]).pct).toBeNull(); });
});

describe("matchStreak", () => {
  const d = (date: string, pct: number | null): DayMatch => ({ date, ch: { c: { pct, same: 0, total: 1 } } });
  it("นับวันติดกันจากล่าสุด", () => { expect(matchStreak([d("2026-12-01", 99), d("2026-12-02", 90), d("2026-12-03", 96), d("2026-12-04", 97)], "c")).toBe(2); });
  it("ขาดวัน = ขาดช่วง", () => { expect(matchStreak([d("2026-12-01", 99), d("2026-12-03", 99)], "c")).toBe(1); });
  it("ร้านไม่มีข้อมูล = 0", () => { expect(matchStreak([d("2026-12-01", 99)], "zz")).toBe(0); });
});

describe("ribbonGates", () => {
  const ok = { matchedPct: 98, countedPct: 97, shadowFrom: "2026-12-01T00:00:00Z", streak: 3, exported: true, masterLive: true };
  it("ครบทุกข้อ = พร้อม", () => { expect(ribbonGates(ok).ready).toBe(true); });
  it("ขาดข้อเดียว = ไม่พร้อม", () => {
    for (const k of ["matchedPct", "countedPct", "shadowFrom", "streak", "exported", "masterLive"] as const) {
      const bad = { ...ok, [k]: k === "shadowFrom" ? null : typeof ok[k] === "number" ? 0 : false };
      expect(ribbonGates(bad).ready).toBe(false);
    }
  });
});

describe("planPcts", () => {
  it("สูตรเดียวกับเช็กลิสต์เดิม", () => {
    const r = planPcts([line({}), line({ status: "skip_unmatched" }), line({ status: "skip_no_erp" }), line({ status: "skip_ignored" })]);
    expect(r.matchedPct).toBe(66.7);
    expect(r.countedPct).toBe(50);
  });
});

describe("buildOpening", () => {
  it("ยอดร้านต้นทาง + รอส่ง · ร้านอื่นไม่ตรง = ขัดกัน · ไม่ใช้ค่ามากสุดอัตโนมัติ", () => {
    const rows = buildOpening("shopee", [
      { shop: "shopee", lines: [line({ sku_id: "s1", shop_now: 4, pending: 2 }), line({ sku_id: "s1", code: "A2", shop_now: 3, pending: 2 }), line({ sku_id: "s2", sku_code: "B", shop_now: 7, pending: 0 })] },
      { shop: "lazada", lines: [line({ shop: "lazada", sku_id: "s1", shop_now: 9, pending: 2 }), line({ shop: "lazada", sku_id: "s2", sku_code: "B", shop_now: 7 }), line({ shop: "lazada", sku_id: "s3", sku_code: "C", shop_now: 1 })] },
    ]);
    const s1 = rows.find((r) => r.sku_id === "s1")!;
    expect(s1.proposed).toBe(6);
    expect(s1.conflict).toBe(true);
    expect(rows.find((r) => r.sku_id === "s2")!.conflict).toBe(false);
    expect(rows.find((r) => r.sku_id === "s3")!.proposed).toBeNull();
    expect(rows[0].sku_id).toBe("s1"); // ต่างมากขึ้นก่อน
    expect(s1.gap).toBe(5);
  });
  it("LINE โชว์แต่ไม่นับว่าไม่ตรง", () => {
    const rows = buildOpening("shopee", [
      { shop: "shopee", lines: [line({ sku_id: "s1", shop_now: 4 })] },
      { shop: "line_shopping", lines: [line({ shop: "line_shopping", sku_id: "s1", shop_now: 100 })] },
    ]);
    expect(rows[0]).toMatchObject({ proposed: 4, conflict: false, gap: 0 });
    expect(rows[0].shops.line_shopping).toBe(100);
  });
  it("ยอด 90–100 บนร้านต้นทาง = สงสัยยอดลอย", () => {
    const rows = buildOpening("lazada", [{ shop: "lazada", lines: [line({ shop: "lazada", sku_id: "a", shop_now: 100 }), line({ shop: "lazada", sku_id: "b", shop_now: 12 })] }]);
    expect(rows.find((r) => r.sku_id === "a")!.suspect).toBe(true);
    expect(rows.find((r) => r.sku_id === "b")!.suspect).toBe(false);
  });
  it("ข้ามรหัสที่ตั้งไม่ต้องจับคู่", () => {
    expect(buildOpening("shopee", [{ shop: "shopee", lines: [line({ status: "skip_ignored" })] }])).toEqual([]);
  });
});

describe("ribbon undo", () => {
  const r = { cut_at: "2026-12-10T00:00:00Z", cut_by: null, undo_until: "2026-12-17T00:00:00Z", undone_at: null, undone_by: null, prev_mode: "dry_run" };
  it("ย้อนได้ภายในกำหนด", () => {
    expect(canUndoRibbon(r, Date.parse("2026-12-16T00:00:00Z"))).toBe(true);
    expect(canUndoRibbon(r, Date.parse("2026-12-18T00:00:00Z"))).toBe(false);
    expect(canUndoRibbon({ ...r, undone_at: "2026-12-11T00:00:00Z" }, Date.parse("2026-12-12T00:00:00Z"))).toBe(false);
    expect(ribbonCut(r)).toBe(true);
    expect(ribbonCut(undefined)).toBe(false);
  });
});

describe("bkkDate", () => {
  it("เวลาไทย", () => { expect(bkkDate(new Date("2026-12-14T18:00:00Z"))).toBe("2026-12-15"); });
});

// ───── รอบ 2 (2026-12-16): ไม่ทับ · เติมจากไฟล์ · ตัดริบบิ้นทั้งแบรนด์ · โหมดโปร ─────
const orow = (p: Partial<OpeningRow>): OpeningRow => ({ sku_id: "s1", sku_code: "A", pending: 0, current: null, shops: {}, proposed: 5, conflict: false, gap: 0, suspect: false, ...p });

describe("openingDefault (ข้อ 3 ไม่ทับ / ข้อ 5 ตั้งใหม่ทั้งหมด)", () => {
  it("ยังไม่มียอด = ตั้งตามที่เสนอ", () => { expect(openingDefault(orow({}), false)).toBe(5); });
  it("มียอดแล้ว = ไม่ทับ เว้นเปิดตั้งใหม่ทั้งหมด", () => {
    expect(openingDefault(orow({ current: 3 }), false)).toBeNull();
    expect(openingDefault(orow({ current: 0 }), false)).toBeNull();
    expect(openingDefault(orow({ current: 3 }), true)).toBe(5);
  });
  it("ยอดติดลบ (ตัดตามออเดอร์ก่อนตั้งต้น) = ยังไม่นับว่าตั้งแล้ว", () => {
    expect(openingAlreadySet({ current: -2 })).toBe(false);
    expect(openingDefault(orow({ current: -2 }), false)).toBe(5);
  });
  it("ยอดลอย = ไม่ตั้ง (แม้ตั้งใหม่ทั้งหมด)", () => { expect(openingDefault(orow({ suspect: true }), true)).toBeNull(); });
});

describe("mergeOpeningFile (ข้อ 2 เติมจากไฟล์)", () => {
  it("เติมเฉพาะตัวที่ต้นทางไม่มี + บวกรอส่ง · ตัวที่มีแล้วไม่แตะ แต่จดยอดไฟล์", () => {
    const out = mergeOpeningFile([orow({ sku_id: "a", proposed: 4 }), orow({ sku_id: "b", proposed: null, pending: 2 })], [
      { sku_id: "a", sku_code: "A", qty: 9, current: null }, { sku_id: "b", sku_code: "B", qty: 3, current: null }, { sku_id: "c", sku_code: "C", qty: -1, current: 7 },
    ]);
    const by = Object.fromEntries(out.map((r) => [r.sku_id, r]));
    expect(by.a.proposed).toBe(4); expect(by.a.file_qty).toBe(9); expect(by.a.from).toBeUndefined();
    expect(by.b.proposed).toBe(5); expect(by.b.from).toBe("file");
    expect(by.c.proposed).toBe(0); expect(by.c.current).toBe(7); expect(by.c.from).toBe("file");
  });
});

describe("brandRibbonPlan (แบบ A ปุ่มเดียวทั้งแบรนด์)", () => {
  const ch = (id: string, p: { supported?: boolean; ready?: boolean; cut?: boolean } = {}) => ({ id, label: id, supported: true, ready: true, cut: false, gates: [], ...p });
  it("พร้อมครบ = กดได้ · LINE ไม่รวม", () => {
    const p = brandRibbonPlan([ch("shopee"), ch("lazada"), ch("line", { supported: false, ready: false })]);
    expect(p.ready).toBe(true); expect(p.targets.map((c) => c.id)).toEqual(["shopee", "lazada"]); expect(p.unsupported.map((c) => c.id)).toEqual(["line"]);
  });
  it("ร้านเดียวไม่พร้อม = กดไม่ได้ทั้งแบรนด์", () => {
    const p = brandRibbonPlan([ch("shopee"), ch("lazada", { ready: false })]);
    expect(p.ready).toBe(false); expect(p.blocked.map((c) => c.id)).toEqual(["lazada"]);
  });
  it("ตัดครบแล้ว = ไม่มีเป้า", () => {
    const p = brandRibbonPlan([ch("shopee", { cut: true })]);
    expect(p.ready).toBe(false); expect(p.targets).toHaveLength(0); expect(p.already).toHaveLength(1);
  });
});

describe("โหมดโปร (ข้อ 8)", () => {
  const now = Date.parse("2026-12-16T10:00:00Z");
  it("หมดเวลา = ปิดเอง", () => {
    expect(promoActive(normalizePromo({ until: "2026-12-16T09:00:00Z" }), now)).toBe(false);
    expect(promoActive(normalizePromo({ until: "2026-12-16T12:00:00Z" }), now)).toBe(true);
    expect(promoActive(normalizePromo(null), now)).toBe(false);
  });
  it("ดึงทุก ~5 นาที", () => {
    const on = { until: "2026-12-16T12:00:00Z", by: null };
    expect(promoDue(normalizePromo({ ...on, last_pull: null }), now)).toBe(true);
    expect(promoDue(normalizePromo({ ...on, last_pull: "2026-12-16T09:58:00Z" }), now)).toBe(false);
    expect(promoDue(normalizePromo({ ...on, last_pull: "2026-12-16T09:55:10Z" }), now)).toBe(true);
  });
});

describe("normalizeMigration รอบ 2", () => {
  it("เก็บชุดตั้งยอดก่อนหน้า + ค่ากันไว้เดิมของริบบิ้น", () => {
    const s = normalizeMigration({ brands: { x: { opening_prev: [{ batch: "b1", at: "2026-12-01T00:00:00Z" }, { nope: 1 }], ribbons: { c: { cut_at: "2026-12-10T00:00:00Z", undo_until: "2026-12-17T00:00:00Z", prev_buffer: 2, brand_cut: true } } } } });
    expect(s.brands.x.opening_prev).toEqual([{ batch: "b1", at: "2026-12-01T00:00:00Z", source: null }]);
    expect(s.brands.x.ribbons.c.prev_buffer).toBe(2); expect(s.brands.x.ribbons.c.brand_cut).toBe(true);
  });
});
