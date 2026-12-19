import { describe, it, expect } from "vitest";
import { applyTplOp, liveTemplates, parseTemplates, type TplRow } from "@/lib/barcode-templates";
import type { PrintOpts } from "@/components/barcode-print/labels";

const o = { showQR: false } as unknown as PrintOpts;
const now = "2026-12-19T00:00:00Z";
const base: TplRow[] = [{ name: "A", opts: o, updated_at: "", updated_by: null }];

describe("barcode templates", () => {
  it("save adds and overwrites by name", () => {
    const r = applyTplOp(base, { op: "save", name: " B ", opts: o }, "me", now);
    expect(r.list.map((t) => t.name)).toEqual(["A", "B"]);
    const r2 = applyTplOp(r.list, { op: "save", name: "A", opts: { ...o, showQR: true } }, "me", now);
    expect(r2.list).toHaveLength(2); expect(r2.before?.name).toBe("A"); expect(r2.after?.opts.showQR).toBe(true);
  });
  it("rename refuses a clash with a live template", () => {
    const l = applyTplOp(base, { op: "save", name: "B", opts: o }, null, now).list;
    expect(applyTplOp(l, { op: "rename", name: "A", to: "B" }, null, now).error).toBeTruthy();
    expect(applyTplOp(l, { op: "rename", name: "A", to: "C" }, null, now).list.map((t) => t.name)).toEqual(["C", "B"]);
  });
  it("delete is soft and restore brings it back", () => {
    const d = applyTplOp(base, { op: "delete", name: "A" }, null, now);
    expect(liveTemplates(d.list)).toHaveLength(0); expect(d.list).toHaveLength(1);
    expect(liveTemplates(applyTplOp(d.list, { op: "restore", name: "A" }, null, now).list)).toHaveLength(1);
  });
  it("import only adds names not taken", () => {
    const r = applyTplOp(base, { op: "import", items: [{ name: "A", opts: o }, { name: "Z", opts: o }] }, null, now);
    expect(r.list.map((t) => t.name)).toEqual(["A", "Z"]);
  });
  it("parse drops junk and duplicates", () => {
    expect(parseTemplates([{ name: "A", opts: o }, { name: "A", opts: o }, { name: "", opts: o }, { name: "X" }, null]).map((t) => t.name)).toEqual(["A"]);
    expect(parseTemplates("nope")).toEqual([]);
  });
});
