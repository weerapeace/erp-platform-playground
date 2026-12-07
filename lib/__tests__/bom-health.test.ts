import { describe, expect, it } from "vitest";
import { KIND_META, cleanIgnoreReason, filterIssues, fixHref, healthTotals, issueDetail, sortIssues, validIssueKey, type BomHealthIssue } from "@/lib/bom-health";

const mk = (o: Partial<BomHealthIssue>): BomHealthIssue => ({
  issue_key: `${o.kind ?? "qty_zero"}:${Math.random()}`, kind: "qty_zero", severity: "error", line_id: "l1", bom_code: "BOM-A", bom_id: "b1",
  product_sku: "A-01", product_name: "กระเป๋า", parent_id: "p1", component_sku: "ZIP-1", component_name: "ซิป", qty: 0, uom: "หลา", ignored: null, ...o,
});

describe("bom-health (ตรวจสุขภาพ BOM)", () => {
  it("ระดับของแต่ละชนิดตรงกับ view (error 4 · warning 3)", () => {
    expect(Object.values(KIND_META).filter((m) => m.severity === "error")).toHaveLength(4);
    expect(KIND_META.family_missing.severity).toBe("warning");
  });

  it("นับแยก error/warning และไม่นับที่ยกเว้น", () => {
    const t = healthTotals([
      mk({ kind: "qty_zero" }), mk({ kind: "orphan" }),
      mk({ kind: "duplicate", severity: "warning" }),
      mk({ kind: "duplicate", severity: "warning", ignored: { reason: "ตั้งใจ", by: null, at: "" } }),
    ]);
    expect(t).toMatchObject({ error: 2, warning: 1, ignored: 1 });
    expect(t.byKind.duplicate).toBe(1);
  });

  it("กรอง: ระดับ / ชนิด / ค้นหา / แท็บยกเว้น", () => {
    const rows = [mk({ kind: "qty_zero" }), mk({ kind: "drift", severity: "warning", component_sku: "PU-CR" }), mk({ kind: "orphan", ignored: { reason: "x", by: null, at: "" } })];
    expect(filterIssues(rows, { severity: "warning" })).toHaveLength(1);
    expect(filterIssues(rows, { kind: "qty_zero" })).toHaveLength(1);
    expect(filterIssues(rows, { q: "pu-cr" })).toHaveLength(1);
    expect(filterIssues(rows, { showIgnored: true }).map((r) => r.kind)).toEqual(["orphan"]);
  });

  it("เรียงต้องแก้ก่อน แล้วตามชนิด", () => {
    const s = sortIssues([mk({ kind: "family_missing", severity: "warning" }), mk({ kind: "inactive" }), mk({ kind: "qty_zero" })]);
    expect(s.map((r) => r.kind)).toEqual(["qty_zero", "inactive", "family_missing"]);
  });

  it("ลิงก์ไปแก้ตามชนิด", () => {
    expect(fixHref(mk({ kind: "qty_zero", bom_id: "b9" }))).toBe("/master/bom?bom=b9");
    expect(fixHref(mk({ kind: "orphan" }))).toBe("/master/bom/sku-sync");
    expect(fixHref(mk({ kind: "family_missing", severity: "warning", product_sku: "A 02" }))).toBe("/master/bom-headers?open=A%2002");
    expect(fixHref(mk({ kind: "duplicate", bom_id: null }))).toBeNull();
  });

  it("คำอธิบาย + ตรวจค่า", () => {
    expect(issueDetail(mk({ kind: "qty_zero" }))).toBe("ZIP-1 ซิป · จำนวนเป็น 0");
    expect(issueDetail(mk({ kind: "family_missing", component_sku: null }))).toBe("สีนี้ยังไม่มีสูตร");
    expect(cleanIgnoreReason("  ")).toBeNull();
    expect(cleanIgnoreReason(" ซ้ำ   ตั้งใจ ")).toBe("ซ้ำ ตั้งใจ");
    expect(validIssueKey("duplicate:abc")).toEqual({ key: "duplicate:abc", kind: "duplicate" });
    expect(validIssueKey("hack:abc")).toBeNull();
    expect(validIssueKey("qty_zero:")).toBeNull();
  });
});
