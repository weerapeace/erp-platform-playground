import { describe, expect, it } from "vitest";
import {
  canUndoMerge, defaultFieldPicks, findDuplicateSheets, joinText, nameSimilarity, resolveWinnerPatch, defaultListPicks,
} from "@/lib/design-sheet-merge";

const W = { id: "w", code: "DS-0412", name: "Tote แมว", detail: "ผ้าแคนวาส", note: "", deadline: "2026-12-20", drive_link: "https://d/1", parent_sku_code: "KCPB018", parent_sku_codes: ["KCPB018"], parent_sku_drafts: [], cost_extra: null, profit_splits: null };
const L = { id: "l", code: "DS-0427", name: "Tote แมว (คุณเอ)", detail: "หูยาว 60", note: "สีครีม", deadline: "2026-12-24", drive_link: null, parent_sku_code: null, parent_sku_codes: ["KCPB018", "KCPB021"], parent_sku_drafts: ["X1"], cost_extra: [{ label: "a", amount: 5 }], profit_splits: null };

describe("defaultFieldPicks", () => {
  it("ใบหลักว่าง → ใช้ใบรอง · ข้อความยาวทั้งคู่ต่างกัน → ทั้งคู่ · นอกนั้นใบหลัก", () => {
    const p = defaultFieldPicks(W, L);
    expect(p.note).toBe("loser");
    expect(p.detail).toBe("both");
    expect(p.name).toBe("winner");
    expect(p.deadline).toBe("winner");
    expect(p.cost).toBe("loser");
  });
});

describe("joinText", () => {
  it("ต่อข้อความพร้อมบอกที่มา · ซ้ำ/ว่าง ไม่ต่อ", () => {
    expect(joinText("a", "b", "DS-1")).toContain("DS-1");
    expect(joinText("a", "a", "DS-1")).toBe("a");
    expect(joinText("", "b", "DS-1")).toBe("b");
    expect(joinText("a", null, "DS-1")).toBe("a");
  });
});

describe("resolveWinnerPatch", () => {
  it("รวมรหัส Parent SKU + ร่าง · เลือกใบรอง = เอาค่าใบรอง", () => {
    const patch = resolveWinnerPatch(W, L, { fields: { deadline: "loser", detail: "both" }, lists: defaultListPicks() }, "DS-0427", true);
    expect(patch.deadline).toBe("2026-12-24");
    expect(String(patch.detail)).toContain("หูยาว 60");
    expect(patch.parent_sku_codes).toEqual(["KCPB018", "KCPB021"]);
    expect(patch.parent_sku_drafts).toEqual(["X1"]);
    expect(patch.name).toBeUndefined();
  });
  it("ไม่มีสิทธิ์ต้นทุน → ไม่แตะช่องต้นทุน · Parent เฉพาะใบหลัก → ไม่รวมรหัส", () => {
    const patch = resolveWinnerPatch(W, L, { fields: { cost: "loser" }, lists: { ...defaultListPicks(), parent_skus: "main" } }, "DS-0427", false);
    expect(patch.cost_extra).toBeUndefined();
    expect(patch.parent_sku_codes).toBeUndefined();
  });
  it("ทั้งคู่ กับช่องที่ไม่ใช่ข้อความยาว = ใช้ใบหลัก", () => {
    const patch = resolveWinnerPatch(W, L, { fields: { deadline: "both" }, lists: defaultListPicks() }, "DS-0427", true);
    expect(patch.deadline).toBeUndefined();
  });
});

describe("canUndoMerge", () => {
  it("ภายใน 30 วันและยังไม่ย้อน", () => {
    const now = Date.parse("2026-12-11T00:00:00Z");
    expect(canUndoMerge("2026-12-01T00:00:00Z", null, now)).toBe(true);
    expect(canUndoMerge("2026-11-01T00:00:00Z", null, now)).toBe(false);
    expect(canUndoMerge("2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z", now)).toBe(false);
  });
});

describe("findDuplicateSheets", () => {
  const rows = [
    { id: "1", code: "DS-1", name: "กระเป๋าผ้า Tote ลายแมว", brand_id: "b1" },
    { id: "2", code: "DS-2", name: "เข็มขัดหนัง", brand_id: "b1", parent_sku_codes: ["KCPB018"] },
    { id: "3", code: "DS-3", name: "กระเป๋าผ้า Tote ลายแมว", brand_id: "b2" },
    { id: "4", code: "DS-4", name: "หมวกแก๊ป", brand_id: "b1" },
  ];
  it("ชื่อคล้ายในแบรนด์เดียวกัน + ชื่อเหมือนต่างแบรนด์ + รหัสซ้ำ", () => {
    const hits = findDuplicateSheets({ name: "Tote ลายแมว", brand_id: "b1", parent_sku_codes: ["kcpb018"] }, rows);
    const ids = hits.map((h) => h.id);
    expect(ids).toContain("1");
    expect(ids).toContain("2");
    expect(ids).not.toContain("4");
    expect(ids).not.toContain("3");
  });
  it("ไม่นับตัวเอง", () => {
    expect(findDuplicateSheets({ name: "หมวกแก๊ป", brand_id: "b1", excludeId: "4" }, rows)).toHaveLength(0);
  });
  it("nameSimilarity", () => {
    expect(nameSimilarity("Tote แมว", "tote-แมว")).toBe(1);
    expect(nameSimilarity("abc", "xyz")).toBe(0);
  });
});
