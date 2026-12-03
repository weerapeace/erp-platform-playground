import { describe, it, expect } from "vitest";
import { buildSyncPlan, summarizePlan, linesToSend, normalizeFloatRules, setParentFloat, normalizeExternalSync, externalStillSyncing, liveAllowedFor, externalLabel, type PlanInputCode, type PlanInputSku , migrationChecklist } from "@/lib/online-stock-sync";

const ch = { brand_id: "b1", shop: "shopee" as const, buffer_qty: 2 };
const sku = (id: string, erp: number | null, pending = 0, parent: string | null = "p-" + id): PlanInputSku => ({ sku_id: id, code: id.toUpperCase(), parent_id: parent, erp, pending });
const code = (c: string, sku_id: string | null, stock: number | null, via: PlanInputCode["via"] = sku_id ? "code" : "none", shop: PlanInputCode["shop"] = "shopee", brand = "b1"): PlanInputCode => ({ shop, code: c, brand_id: brand, stock, sku_id, via });

describe("buildSyncPlan", () => {
  const skus = new Map([["a", sku("a", 40)], ["b", sku("b", 3, 1)], ["c", sku("c", null)], ["d", sku("d", 10, 0, "p-float")]]);
  const lines = buildSyncPlan([
    code("A", "a", 458), code("B", "b", 0), code("C", "c", 25), code("X", null, 7), code("IG", null, 5, "ignored"),
    code("D", "d", 0), code("A-L", "a", 1), code("A", "a", 9, "code", "lazada"), code("A", "a", 9, "code", "shopee", "b2"),
  ], skus, ch, { parents: { "p-float": 20 } });
  const by = (c: string) => lines.find((l) => l.code === c)!;
  it("เฉพาะร้าน+แบรนด์ของช่องนี้", () => expect(lines).toHaveLength(7));
  it("ยอดส่ง = ในระบบ − รอส่ง − เผื่อ (A แชร์กับ A-L แบ่งครึ่ง 38 → 19)", () => { expect(by("A")).toMatchObject({ send: 19, status: "down" }); expect(by("B")).toMatchObject({ send: 0, status: "same" }); });
  it("ยังไม่มียอดในระบบ = ไม่ส่ง (กันขึ้น 0 ทั้งร้าน)", () => expect(by("C")).toMatchObject({ send: null, status: "skip_no_erp" }));
  it("ยังไม่จับคู่ / ไม่ต้องจับคู่ = ไม่ส่ง", () => { expect(by("X").status).toBe("skip_unmatched"); expect(by("IG").status).toBe("skip_ignored"); });
  it("ยอดลอยรายรุ่น = ส่งยอดลอย", () => expect(by("D")).toMatchObject({ send: 20, floating: true, status: "up" }));
  it("หลายรหัสชี้ SKU เดียว = แชร์ยอด", () => { expect(by("A").shared).toBe(2); expect(by("A-L").shared).toBe(2); expect(by("B").shared).toBe(1); });
  it("ไม่ติดลบ", () => expect(buildSyncPlan([code("Z", "z", 5)], new Map([["z", sku("z", 1, 3)]]), ch, { parents: {} })[0].send).toBe(0));
  it("สรุป + รายการที่จะส่ง", () => {
    const s = summarizePlan(lines);
    expect(s).toMatchObject({ total: 7, skip_no_erp: 1, skip_unmatched: 1, skip_ignored: 1, floating: 1, shared: 2 });
    expect(linesToSend(lines).map((l) => l.code).sort()).toEqual(["A", "A-L", "D"]);
    expect(by("A-L").send).toBe(19);
  });
  it("ร้านไม่บอกยอด (null) = ถือว่าเพิ่มขึ้น", () => expect(buildSyncPlan([code("Q", "a", null)], skus, ch, { parents: {} })[0].status).toBe("up"));
});

describe("แชร์ยอดไซซ์", () => {
  const skus = new Map([["m", sku("m", 7)]]);
  const codes = [code("M-L", "m", 0), code("M-M", "m", 0), code("M-S", "m", 0)];
  it("ค่าเริ่ม = แบ่งเท่ากัน เศษให้รหัสแรกตามลำดับ (7−เผื่อ 2 = 5 → 2/2/1)", () => {
    const l = buildSyncPlan(codes, skus, ch, { parents: {} });
    expect(l.map((x) => [x.code, x.send])).toEqual([["M-L", 2], ["M-M", 2], ["M-S", 1]]);
  });
  it("ส่งเต็มทุกรหัส", () => {
    const l = buildSyncPlan(codes, skus, { ...ch, share_mode: "full" }, { parents: {} });
    expect(l.every((x) => x.send === 5)).toBe(true);
  });
  it("ยอดลอยไม่แบ่ง", () => {
    const l = buildSyncPlan(codes, new Map([["m", sku("m", 7, 0, "pf")]]), ch, { parents: { pf: 9 } });
    expect(l.every((x) => x.send === 9)).toBe(true);
  });
});

describe("โปรแกรมซิงก์ภายนอกรายแบรนด์", () => {
  const ext = normalizeExternalSync({
    lm: { tool: "zort", off_at: null }, ig: { tool: "bigseller", off_at: "2026-12-05T00:00:00Z", off_by: "x" },
    nn: { tool: "none", off_at: "2026-12-05T00:00:00Z" }, bad: { tool: "shopify" },
  });
  it("ผิดรูปถูกทิ้ง · ไม่มี = ไม่มี off_at", () => { expect(ext.bad).toBeUndefined(); expect(ext.nn.off_at).toBeNull(); });
  it("ยังซิงก์อยู่ = ล็อก · ไม่รู้ = ถือว่ายังซิงก์ (ปลอดภัยไว้ก่อน)", () => {
    expect(externalStillSyncing(ext, "lm")).toBe(true); expect(externalStillSyncing(ext, "unknown")).toBe(true);
    expect(externalStillSyncing(ext, "ig")).toBe(false); expect(externalStillSyncing(ext, "nn")).toBe(false);
  });
  it("ส่งจริงต้องสวิตช์ใหญ่ + ปิดซิงก์ภายนอกแล้ว", () => {
    expect(liveAllowedFor(true, ext, "ig")).toBe(true); expect(liveAllowedFor(false, ext, "ig")).toBe(false); expect(liveAllowedFor(true, ext, "lm")).toBe(false);
  });
  it("ข้อความ", () => { expect(externalLabel(ext, "lm")).toBe("Zort ยังซิงก์อยู่"); expect(externalLabel(ext, "ig")).toBe("ปิดซิงก์ใน BigSeller แล้ว"); });
});

describe("ยอดลอย", () => {
  it("ค่าผิดรูปถูกทิ้ง · ตั้ง/ล้างได้", () => {
    expect(normalizeFloatRules({ parents: { p1: 20, p2: -1, p3: "x" } })).toEqual({ parents: { p1: 20 } });
    expect(setParentFloat({ parents: { p1: 20 } }, "p1", null)).toEqual({ parents: {} });
    expect(setParentFloat({ parents: {} }, "p2", 5.7)).toEqual({ parents: { p2: 5 } });
  });
});

describe("migrationChecklist", () => {
  const base = { total: 100, up: 0, down: 0, same: 0, to_zero: 0, skip_no_erp: 0, skip_unmatched: 0, skip_ignored: 0, shared: 0, floating: 0 };
  it("ครบทุกข้อ = พร้อม", () => {
    expect(migrationChecklist(base, 97, true, "Zort").ready).toBe(true);
  });
  it("จับคู่ไม่ครบ / ไม่มียอด / ยังไม่เทียบ / ยังไม่ปิดโปรแกรมเดิม = ไม่พร้อม", () => {
    const r = migrationChecklist({ ...base, skip_unmatched: 10, skip_no_erp: 30, skip_ignored: 0 }, null, false, "Zort");
    expect(r.ready).toBe(false);
    expect(r.items.find((i) => i.key === "matched")).toMatchObject({ ok: false, detail: "90%" });
    expect(r.items.find((i) => i.key === "counted")).toMatchObject({ ok: false });
    expect(r.items.find((i) => i.key === "compare")?.detail).toBe("ยังไม่เคยเทียบ");
  });
});
