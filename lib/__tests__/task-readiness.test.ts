import { describe, expect, it } from "vitest";
import { cleanReadinessRules, matchTaskSkuCodes, readinessHint, readinessKeysFor, readinessModeFor, readinessOff, readinessSummary, taskReadiness, DEFAULT_READINESS, type ReadinessParent } from "../task-readiness";

const full: ReadinessParent = {
  id: "p1", code: "LY22", name: "LY22",
  introduction: null, description: "หนังแท้\nขนาด 20 ซม.", english_description: "Genuine leather\nSize 20 cm",
  size: { length: 20, height: 15, thickness: 8 }, parent_images: 3, description_images: 0,
  skus: [{ code: "LY22-BK", color_th: "ดำ", color_en: "Black", list_price: 590, fake_price: 990, images: 2 }],
  warranty: "1 ปี", weight_g: 400, category_id: "c1", platform_category_id: "pc1",
};

describe("taskReadiness", () => {
  it("ผ่านครบเมื่อข้อมูลครบ", () => {
    const items = taskReadiness([full], DEFAULT_READINESS, { platforms: ["shopee"], listed: { shopee: true } });
    expect(items.every((i) => i.ok)).toBe(true);
    expect(readinessSummary(items)).toEqual({ done: 9, total: 9, missing: 0 });
  });
  it("จับข้อที่ขาด + บอก Parent ที่ต้องแก้", () => {
    const p: ReadinessParent = { ...full, warranty: null, weight_g: null, skus: [{ ...full.skus[0], fake_price: null }], category_id: null, platform_category_id: null };
    const items = taskReadiness([p], DEFAULT_READINESS, { platforms: ["shopee", "line"], listed: { shopee: true, line: false } });
    const bad = items.filter((i) => !i.ok).map((i) => i.key).sort();
    expect(bad).toEqual(["category", "platform", "price", "size", "warranty"]);
    expect(items.find((i) => i.key === "warranty")?.parentIds).toEqual(["p1"]);
  });
  it("สถานะลงร้านยังไม่มา = pending ไม่นับ", () => {
    const items = taskReadiness([full], ["platform"], { platforms: ["shopee"], listed: null });
    expect(items[0].pending).toBe(true);
    expect(readinessSummary(items).total).toBe(0);
  });
  it("ไม่มี Parent = แจ้งยังไม่ผูก", () => {
    const items = taskReadiness([], ["desc"], {});
    expect(items[0].ok).toBe(false);
    expect(items[0].issues[0]).toContain("Parent");
  });
});

describe("rules", () => {
  it("ตั้งเฉพาะประเภท > ค่ากลาง > ค่าเริ่มต้น", () => {
    const r = cleanReadinessRules({ default: ["img", "bogus"], byType: { cover: ["img"], x: "bad" } });
    expect(r.default).toEqual(["img"]);
    expect(readinessKeysFor(r, "cover")).toEqual(["img"]);
    expect(readinessKeysFor(r, "misc")).toEqual(["img"]);
    expect(readinessKeysFor(null, "misc")).toEqual(DEFAULT_READINESS);
  });
});


describe("ตามประเภทงาน (เพิ่มสี / แก้ไขสี)", () => {
  const sku = (code: string, over: Partial<ReadinessParent["skus"][number]> = {}) => ({ code, color_th: "ดำ", color_en: "Black", list_price: 590, fake_price: 990, images: 2, ...over });
  const base: ReadinessParent = { ...full, code: "MGN161", skus: [sku("MGN161-01", { images: 0, list_price: null }), sku("MGN161-10"), sku("MGN161-10L"), sku("MGN161-100")] };

  it("วิธีเช็กเริ่มต้น: เพิ่มสี/แก้ไขสี มีชุดของตัวเอง · ตั้งเองชนะ", () => {
    expect(readinessModeFor(null, "opt_1")).toBe("add_color");
    expect(readinessModeFor(null, "opt_2")).toBe("edit_color");
    expect(readinessModeFor(null, "opt")).toBe("new");
    expect(readinessKeysFor(null, "opt_1")).toEqual(["img", "price", "color", "platform"]);
    expect(readinessKeysFor(null, "opt_2")).not.toContain("price");
    expect(readinessModeFor(cleanReadinessRules({ modeByType: { opt_1: "new", z: "bogus" } }), "opt_1")).toBe("new");
    expect(cleanReadinessRules({ modeByType: { z: "bogus" } }).modeByType).toEqual({});
  });

  it("หารหัส SKU จากชื่องาน + นับไซส์ย่อย · -10 ไม่โดน -100", () => {
    const all = base.skus.map((s) => s.code);
    expect(matchTaskSkuCodes(all, [], "MGN161-10 สีน้ำตาล")).toEqual({ codes: ["MGN161-10", "MGN161-10L"], source: "title" });
    expect(matchTaskSkuCodes(["KCPB014-01", "KCPB014-02", "KCPB014-03"], [], "KCPB014 - 02 ,  KCPB014 -03").codes).toEqual(["KCPB014-02", "KCPB014-03"]);
    expect(matchTaskSkuCodes(all, ["MGN161-01"], "MGN161-10").source).toBe("task");
    expect(matchTaskSkuCodes(all, [], "CVRB001").source).toBe("none");
  });

  it("เพิ่มสี: เช็กเฉพาะ SKU สีใหม่ (สีเดิมที่ขาดรูป/ราคาไม่นับ)", () => {
    const p: ReadinessParent = { ...base, scope: { mode: "add_color", targets: ["MGN161-10", "MGN161-10L"], source: "title" } };
    const items = taskReadiness([p], ["img", "price", "color"], {});
    expect(items.every((i) => i.ok)).toBe(true);
    const p2: ReadinessParent = { ...p, skus: p.skus.map((s) => (s.code === "MGN161-10L" ? { ...s, color_en: null } : s)) };
    expect(taskReadiness([p2], ["color"], {})[0].ok).toBe(false);
  });

  it("เพิ่มสี: ไม่เจอ SKU สีใหม่ = ข้อแดงบอกวิธีระบุ", () => {
    const p: ReadinessParent = { ...base, scope: { mode: "add_color", targets: [], source: "none" } };
    const it0 = taskReadiness([p], ["img"], {})[0];
    expect(it0.ok).toBe(false);
    expect(it0.issues[0]).toContain("ยังไม่ระบุ SKU สีใหม่");
  });

  it("แก้ไขสี: ดูประวัติเวอร์ชันหลังเปิดงาน", () => {
    const p: ReadinessParent = { ...base, scope: { mode: "edit_color", targets: ["MGN161-10", "MGN161-10L"], source: "title", history: { parentImg: true, desc: false, skuImg: ["MGN161-10"] } } };
    const items = taskReadiness([p], ["upd_parent_img", "upd_sku_img", "upd_desc"], {});
    expect(items.map((i) => [i.key, i.ok])).toEqual([["upd_parent_img", true], ["upd_sku_img", false], ["upd_desc", false]]);
    expect(items[1].issues[0]).toContain("MGN161-10L");
    const noHist: ReadinessParent = { ...base, scope: { mode: "edit_color", targets: [], source: "none" } };
    expect(taskReadiness([noHist], ["upd_desc"], {})[0].pending).toBe(true);
  });

  it("ข้อ ⓘ: เพิ่มสีอธิบายเฉพาะ SKU สีใหม่", () => {
    expect(readinessHint("img", "add_color")).toContain("สีใหม่");
    expect(readinessHint("img", "new")).toContain("Parent");
  });
});

describe("งานอื่น ๆ = ไม่เช็กความพร้อม", () => {
  it("ค่าเริ่มต้น other = ไม่มีข้อเลย แม้เคยติ๊กข้อไว้ · เปลี่ยนวิธีเช็กกลับได้", () => {
    expect(readinessOff(null, "other")).toBe(true);
    expect(readinessKeysFor(null, "other")).toEqual([]);
    expect(readinessKeysFor(cleanReadinessRules({ byType: { other: ["img"] } }), "other")).toEqual([]);
    const back = cleanReadinessRules({ modeByType: { other: "new" } });
    expect(readinessOff(back, "other")).toBe(false);
    expect(readinessKeysFor(back, "other")).toEqual(DEFAULT_READINESS);
    expect(readinessOff(cleanReadinessRules({ modeByType: { opt: "none" } }), "opt")).toBe(true);
  });
});

describe("ข้ามข้อความพร้อม (2026-12-14)", () => {
  const p: ReadinessParent = { ...full, scope: { mode: "edit_color", targets: [], source: "none", since: "2026-12-12T03:30:00Z", history: { parentImg: true, desc: false, skuImg: [] } } };
  it("ข้อที่ข้าม = ผ่าน + มีป้ายข้าม · ข้อที่ผ่านเองไม่ติดป้าย", () => {
    const at = "2026-12-14T01:00:00Z";
    const items = taskReadiness([{ ...p, skips: { upd_desc: { by: "เอ", at }, upd_parent_img: { by: "เอ", at } } }], ["upd_parent_img", "upd_sku_img", "upd_desc"], {});
    const by = Object.fromEntries(items.map((i) => [i.key, i]));
    expect(by.upd_desc.ok).toBe(true);
    expect(by.upd_desc.skipped?.by).toBe("เอ");
    expect(by.upd_desc.issues).toEqual([]);
    expect(by.upd_parent_img.skipped).toBeUndefined();   // ผ่านเองอยู่แล้ว
    expect(by.upd_sku_img.ok).toBe(false);
    expect(readinessSummary(items)).toEqual({ done: 2, total: 3, missing: 1 });
  });
  it("ข้ามได้ทุกวิธีเช็ก (สินค้าใหม่ด้วย) และข้ามข้อที่ยังรอผลได้", () => {
    const items = taskReadiness([{ ...full, warranty: null }], ["warranty", "platform"], { platforms: ["shopee"], listed: null, skips: { warranty: { by: null, at: "x" }, platform: { by: null, at: "x" } } });
    expect(items.every((i) => i.ok && !i.pending && i.skipped)).toBe(true);
  });
  it("ชื่อใหม่ + ⓘ บอกช่องที่เทียบและเวลาเปิดงาน", () => {
    expect(taskReadiness([p], ["upd_desc"], {})[0].label).toBe("แก้คำบรรยายแล้ว");
    const h = readinessHint("upd_desc", "edit_color", "2026-12-12T03:30:00Z");
    expect(h).toContain("Description");
    expect(h).toContain("Introduction");
    expect(h).toContain("เปิดงานเมื่อ");
  });
});
