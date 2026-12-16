import { describe, it, expect } from "vitest";
import { binDurations, cleanTrialEvents, fmtDuration, scanTone, trialHealth, type TrialLog } from "@/lib/stock-count-trial";
import type { RoundLine } from "@/lib/stock-count-round";

const L = (p: Partial<RoundLine>): RoundLine => ({ product_id: "p1", product_sku: "SKU1", product_name: "x", system_qty: 0, counted_qty: null, ...p });
const at = (min: number) => new Date(Date.UTC(2026, 11, 16, 2, 0) + min * 60_000).toISOString();

describe("stock-count-trial", () => {
  it("scan rate + tone", () => {
    const h = trialHealth({ log: { scan_ok: 19, scan_miss: 1 }, lines: [], newItems: 0 });
    expect(h.scan.rate).toBe(95);
    expect(h.scan.tone).toBe("good");
    expect(scanTone(85)).toBe("warn");
    expect(scanTone(50)).toBe("bad");
    expect(scanTone(null)).toBeNull();
    expect(trialHealth({ log: null, lines: [], newItems: 0 }).scan.rate).toBeNull();
  });

  it("time per bin: next bin entry, skips breaks > 30 min, last bin to last event", () => {
    const log: TrialLog = { bins: [{ loc: "A-1", at: at(0) }, { loc: "A-2", at: at(2) }, { loc: "A-3", at: at(80) }], last_at: at(81) };
    const d = binDurations(log);
    expect(d.get("A-1")).toBe(2 * 60_000);
    expect(d.has("A-2")).toBe(false);          // 78 นาที = พัก
    expect(d.get("A-3")).toBe(60_000);
    const h = trialHealth({ log, lines: [], newItems: 0 });
    expect(h.time.bins).toBe(2);
    expect(h.time.avgSec).toBe(90);
    expect(h.time.slowest[0]).toEqual({ loc: "A-1", sec: 120 });
  });

  it("re-entering a bin adds up", () => {
    const d = binDurations({ bins: [{ loc: "a-1", at: at(0) }, { loc: "A-2", at: at(1) }, { loc: "A-1", at: at(2) }], last_at: at(5) });
    expect(d.get("A-1")).toBe(4 * 60_000);
  });

  it("misses grouped, off-map, skipped, missing bins, no barcode, new items", () => {
    const log: TrialLog = {
      scan_ok: 3, scan_miss: 3,
      scan_miss_list: [{ code: "zz9", loc: "A-1", at: at(0) }, { code: "ZZ9", loc: "A-2", at: at(1) }, { code: "Q1", loc: null, at: at(2) }],
      pick: 1, pick_list: [{ code: "SKU2", loc: "A-1", at: at(1) }],
    };
    const lines = [
      L({ product_id: "p1", product_sku: "SKU1", counted_qty: 3, location_code: "A-1" }),
      L({ product_id: "p2", product_sku: "SKU2", counted_qty: 1, location_code: null }),
      L({ product_id: "p3", product_sku: "SKU3", counted_qty: null, location_code: "A-9" }),
      L({ product_id: null, new_item_id: "n1", product_sku: "NEW-0001", counted_qty: 2, location_code: "A-1" }),
    ];
    const h = trialHealth({
      log, lines, newItems: 1,
      skipped: [{ code: "A-3", reason: "ของบัง", by: null, at: at(0) }],
      layoutBins: ["A-1", "A-2", "A-3", "A-4"],
      barcodes: new Map([["p1", "885123"], ["p2", null]]),
    });
    expect(h.scan.misses[0]).toEqual({ code: "zz9", times: 2, bins: ["A-1", "A-2"] });
    expect(h.notFound).toEqual({ newItems: 1, codes: 2 });
    expect(h.picks.items).toEqual([{ code: "SKU2", times: 1 }]);
    expect(h.offMap).toEqual({ lines: 1, skus: ["SKU2"] });
    expect(h.bins).toEqual({ total: 4, counted: 1, missing: ["A-2", "A-4"] });
    expect(h.noBarcode).toEqual(["SKU2"]);
    expect(h.counted).toEqual({ lines: 3, skus: 2 });
  });

  it("damaged/sample-only lines count as counted", () => {
    const h = trialHealth({ log: {}, lines: [L({ counted_qty: null, damaged_qty: 2, location_code: "B-1" })], newItems: 0 });
    expect(h.counted.lines).toBe(1);
    expect(h.bins.counted).toBe(1);
    expect(h.bins.total).toBeNull();
  });

  it("cleanTrialEvents drops junk and caps", () => {
    const ev = cleanTrialEvents([{ k: "scan_ok", code: " A1 ", loc: "X" }, { k: "hack" }, null, { k: "bin", at: "not a date" }, { k: "pick", at: at(1) }]);
    expect(ev).toEqual([{ k: "scan_ok", code: "A1", loc: "X" }, { k: "bin", code: null, loc: null }, { k: "pick", code: null, loc: null, at: at(1) }]);
    expect(cleanTrialEvents("x")).toEqual([]);
    expect(cleanTrialEvents(Array.from({ length: 300 }, () => ({ k: "scan_ok" }))).length).toBe(200);
  });

  it("fmtDuration", () => {
    expect(fmtDuration(65)).toBe("1 นาที 5 วินาที");
    expect(fmtDuration(9, true)).toBe("9 s");
    expect(fmtDuration(null)).toBe("—");
  });
});
