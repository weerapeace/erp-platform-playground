import { describe, expect, it } from "vitest";
import { autoFoldedCols, effectiveFoldedCols, toggleFold } from "../board-auto-fold";

const cols = [{ key: "a", count: 3 }, { key: "b", count: 0 }, { key: "c", count: 0 }];

describe("board-auto-fold", () => {
  it("พับคอลัมน์ว่างให้อัตโนมัติ + เคารพที่พับเอง", () => {
    expect([...effectiveFoldedCols(cols, [], [])].sort()).toEqual(["b", "c"]);
    expect([...effectiveFoldedCols(cols, ["a"], [])].sort()).toEqual(["a", "b", "c"]);
  });
  it("คอลัมน์ว่างที่กางเองไว้ ไม่พับกลับ", () => {
    expect([...effectiveFoldedCols(cols, [], ["b"])]).toEqual(["c"]);
    expect([...autoFoldedCols(cols, ["c"], ["b"])]).toEqual([]);
  });
  it("วางงานลงคอลัมน์ว่าง (มีงานแล้ว) = กางเอง", () => {
    expect(effectiveFoldedCols([{ key: "b", count: 1 }], [], []).size).toBe(0);
  });
  it("กดกางคอลัมน์ว่าง → จำว่ากางเอง · กดพับอีกที → กลับเป็นพับเอง", () => {
    const s1 = toggleFold({ key: "b", count: 0 }, [], []);
    expect(s1).toEqual({ folded: [], opened: ["b"] });
    const s2 = toggleFold({ key: "b", count: 0 }, s1.folded, s1.opened);
    expect(s2).toEqual({ folded: ["b"], opened: [] });
  });
  it("กางคอลัมน์ที่มีงานซึ่งพับเอง → ไม่จำ opened", () => {
    expect(toggleFold({ key: "a", count: 2 }, ["a"], [])).toEqual({ folded: [], opened: [] });
  });
});
