import { describe, expect, it } from "vitest";
import { pwColorCopy, pwColorLeft, pwColorLines, pwColorPaste, pwColorSplitEven, pwCountsForWage, pwOverIds } from "../piecework-dispatch";

const cols = ["R", "G", "B", "Y", "P"].map((c) => ({ mo_no: `MO-${c}`, need: 100, before: 0 }));
const colorOf = { "MO-R": "แดง", "MO-G": "เขียว", "MO-B": "ฟ้า", "MO-Y": "เหลือง", "MO-P": "ชมพู" };

describe("piecework colour split", () => {
  it("owner example: A red 50 green 50 · B blue 25 red 75 → red done, green 50 left", () => {
    const grid = { A: { "MO-R": 50, "MO-G": 50 }, B: { "MO-B": 25, "MO-R": 75 } };
    const left = pwColorLeft(cols, grid);
    expect(left["MO-R"]).toBe(-25);
    expect(left["MO-G"]).toBe(50);
    expect(left["MO-B"]).toBe(75);
  });
  it("split evenly fills the remainder only", () => {
    const g = pwColorSplitEven(cols.slice(0, 1), { A: { "MO-R": 10 } }, ["A", "B", "C"]);
    expect(g.A["MO-R"] + g.B["MO-R"] + g.C["MO-R"]).toBe(100);
    expect(g.A["MO-R"]).toBe(10 + 30);
  });
  it("copy/paste matches by colour name across products", () => {
    const pat = pwColorCopy({ A: { "MO-R": 50 }, B: { "MO-G": 20 } }, colorOf, ["A", "B"]);
    const other = [{ mo_no: "X-G", need: 80, before: 0 }, { mo_no: "X-R", need: 80, before: 0 }];
    const { grid, matched } = pwColorPaste(pat, other, { "X-G": "เขียว", "X-R": "แดง" });
    expect(matched).toBe(2);
    expect(grid.A["X-R"]).toBe(50);
    expect(grid.B["X-G"]).toBe(20);
  });
  it("lines: one per order × person, skips zeros", () => {
    let i = 0;
    const ls = pwColorLines({ A: { "MO-R": 5, "MO-G": 0 } }, { job_id: "j", job_name: "ยัดนุ่น", rate: 0.25 }, { "MO-R": 1 }, { A: "นาย A" }, () => String(i++));
    expect(ls).toHaveLength(1);
    expect(ls[0]).toMatchObject({ mo_no: "MO-R", qty: 5, assignee_id: "A", assignee_name: "นาย A", rate: 0.25 });
  });
  it("wages: only returned + priced + active", () => {
    expect(pwCountsForWage({ status: "done", needs_rate: false })).toBe(true);
    expect(pwCountsForWage({ status: "done", needs_rate: true })).toBe(false);
    expect(pwCountsForWage({ status: "awaiting_confirm" })).toBe(false);
    expect(pwCountsForWage({ status: "done", is_active: false })).toBe(false);
  });
  it("over check flags only awaiting rows of over-dispatched jobs", () => {
    const rows = [
      { id: "1", mo_no: "M", job_id: "j", job_name: "x", total_qty: 15, qty_per: 1, status: "pending" },
      { id: "2", mo_no: "M", job_id: "j", job_name: "x", total_qty: 10, qty_per: 1, status: "awaiting_confirm" },
      { id: "3", mo_no: "M", job_id: "k", job_name: "y", total_qty: 5, qty_per: 1, status: "awaiting_confirm" },
    ];
    expect([...pwOverIds(rows, { M: 20 })]).toEqual(["2"]);
  });
});
