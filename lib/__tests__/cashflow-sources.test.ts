import { describe, expect, it } from "vitest";
import type { CashflowEvent } from "../cashflow";
import {
  BASE_SOURCES, applySourceMap, buildSourceRows, cleanSourceMap, renewalDatesBetween, resolveSource,
  shopOrderSources, sortSourceRows, sourceRequestMarkdown,
} from "../cashflow-sources";

const ev = (source: string, direction: "in" | "out", amount: number): CashflowEvent => ({
  id: `${source}:${amount}`, date: "2026-12-10", direction, source: source as CashflowEvent["source"], certainty: "expected",
  ref: "", party: "", amount, dateConfident: true,
});

describe("resolveSource", () => {
  const legacy = { normal: "out" as const, legacy: true };
  const fresh = { normal: "out" as const, legacy: false };
  it("แหล่งเดิมยังไม่เลือก = นับตามปกติ", () => expect(resolveSource(legacy, undefined).effective).toBe("out"));
  it("แหล่งใหม่ยังไม่เลือก = ไม่นับ", () => expect(resolveSource(fresh, undefined)).toMatchObject({ effective: null, state: "unchosen" }));
  it("ผิดทิศยังไม่ยืนยัน = ไม่นับ", () => expect(resolveSource(legacy, { dir: "in" })).toMatchObject({ effective: null, state: "wrong_pending", wrongDir: true }));
  it("ผิดทิศยืนยันแล้ว = นับทิศที่เลือก", () => expect(resolveSource(legacy, { dir: "in", confirmed: true }).effective).toBe("in"));
  it("ไม่นับ", () => expect(resolveSource(legacy, { dir: "off" }).state).toBe("off"));
});

describe("applySourceMap", () => {
  const events = [ev("purchase_order", "out", 100), ev("sales_order", "in", 500), ev("subscription", "out", 30), ev("manual", "in", 7)];
  it("ไม่มีที่เลือก: แหล่งเดิมนับ · Subscription นับเป็นเงินออกเป็นค่าเริ่มต้น", () => {
    expect(applySourceMap(events, BASE_SOURCES, {}).map((e) => e.source)).toEqual(["purchase_order", "sales_order", "subscription", "manual"]);
  });
  it("ใครเลือก Subscription = ไม่นับ ไว้แล้ว ยังไม่นับเหมือนเดิม", () => {
    expect(applySourceMap(events, BASE_SOURCES, { subscription: { dir: "off" } }).some((e) => e.source === "subscription")).toBe(false);
  });
  it("PO → เข้า ยังไม่ยืนยัน = ตัดทิ้ง · ยืนยันแล้ว = กลับทิศ", () => {
    expect(applySourceMap(events, BASE_SOURCES, { purchase_order: { dir: "in" } }).some((e) => e.source === "purchase_order")).toBe(false);
    const po = applySourceMap(events, BASE_SOURCES, { purchase_order: { dir: "in", confirmed: true } }).find((e) => e.source === "purchase_order");
    expect(po?.direction).toBe("in");
  });
  it("เลือก Subscription = ออก → นับ · รายการรับประจำคงทิศเดิม", () => {
    const out = applySourceMap(events, BASE_SOURCES, { subscription: { dir: "out" } });
    expect(out.find((e) => e.source === "subscription")?.direction).toBe("out");
    expect(out.find((e) => e.source === "manual")?.direction).toBe("in");
  });
  it("แหล่งที่ไม่อยู่ในทะเบียน = ไม่นับ", () => expect(applySourceMap([ev("ghost", "in", 1)], BASE_SOURCES, {})).toEqual([]));
});

describe("rows + sort", () => {
  const defs = [...BASE_SOURCES, ...shopOrderSources([{ id: "dc3b0dc8-02cf-4f06-8b73-124098c07407", name: "หลุยส์ มอนตินี่" }])];
  const rows = buildSourceRows(defs, {}, [ev("purchase_order", "out", 100), ev("purchase_order", "out", 50)]);
  it("รวมยอดดิบต่อแหล่ง", () => expect(rows.find((r) => r.id === "purchase_order")).toMatchObject({ amount: 150, count: 2 }));
  it("ตามระบบ: แหล่งใหม่ขึ้นก่อน (Subscription นับเป็นเงินออกตั้งแต่แรกแล้ว เหลือก้อนร้านค้าที่ยังไม่เลือก)", () => {
    const s = sortSourceRows(rows, "system");
    const unchosen = s.filter((r) => r.state === "unchosen").length;
    expect(unchosen).toBeGreaterThan(0);
    expect(s.slice(0, unchosen).every((r) => r.state === "unchosen")).toBe(true);
    expect(rows.find((r) => r.id === "subscription")?.state).toBe("counted");
  });
  it("ตามประเภท: เข้า → ออก → ยังไม่เลือก", () => {
    const s = sortSourceRows(rows, "type");
    expect(s[0].effective).toBe("in");
    expect(s[s.length - 1].state).toBe("unchosen");
  });
});

describe("renewalDatesBetween", () => {
  it("รายเดือน วันที่ 31 → เดือนสั้นใช้วันสุดท้าย", () => {
    expect(renewalDatesBetween("2025-01-31", "monthly", "2026-01-15", "2026-03-31")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
  });
  it("รายปี", () => expect(renewalDatesBetween("2024-06-05", "yearly", "2026-01-01", "2027-12-31")).toEqual(["2026-06-05", "2027-06-05"]));
  it("ซื้อขาด / ไม่มีวัน = ไม่มีรอบ", () => {
    expect(renewalDatesBetween("2026-01-01", "one-time", "2026-01-01", "2026-12-31")).toEqual([]);
    expect(renewalDatesBetween(null, "monthly", "2026-01-01", "2026-12-31")).toEqual([]);
  });
});

describe("misc", () => {
  it("cleanSourceMap ทิ้งค่าผิด", () => expect(cleanSourceMap({ a: { dir: "x" }, b: { dir: "in", confirmed: true } })).toEqual({ b: { dir: "in", confirmed: true, by: null, at: null } }));
  it("MD มีชื่อและทิศ", () => expect(sourceRequestMarkdown({ name: "ค่าขนส่ง", dir: "out", note: "" })).toContain("เงินออก"));
});
