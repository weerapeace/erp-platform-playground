import { describe, expect, it } from "vitest";
import {
  EMPTY_DRAFT, NO_DEPT, cleanLayout, draftOps, draftSize, groupByZone, headOf, matchCard, moveInOrder, nodeColumns, orderZones, packRows,
  stageHead, stageMakeHead, stageMove, type BoardCard, type BoardZone,
} from "../payroll-board";

const card = (id: string, dept: string): BoardCard => ({
  id, employee_code: id.toUpperCase(), nickname: id, full_name: `${id} full`, contract_type: "permanent", contract_type_th: "ประจำ",
  employment_status: "active", department_id: dept, position_id: "", position_name: "", base_salary: 10000,
  is_supervisor: false, head_of_department: null, supervisor_id: null, supervisor_name: "", recurring_count: 0, warning_count: 0,
  photo_key: null, avatar_config: null, gender: null,
});
const zones: BoardZone[] = [
  { key: "a", name: "A", muted: false, manager_employee_id: "e1" },
  { key: "b", name: "B", muted: false, manager_employee_id: null },
  { key: NO_DEPT, name: "none", muted: true, manager_employee_id: null },
];
const cards = [card("e1", "a"), card("e2", "a"), card("e3", "b"), card("e4", "")];

describe("payroll board draft", () => {
  it("groups by server department, unknown department goes to NO_DEPT", () => {
    const g = groupByZone([...cards, card("e5", "gone")], zones, EMPTY_DRAFT);
    expect(g.a.map((c) => c.id)).toEqual(["e1", "e2"]);
    expect(g[NO_DEPT].map((c) => c.id)).toEqual(["e4", "e5"]);
  });

  it("staging a move and moving back clears the draft", () => {
    let d = stageMove(EMPTY_DRAFT, cards[1], "b", zones);
    expect(d.moves).toEqual({ e2: "b" });
    expect(draftSize(draftOps(d, cards, zones))).toBe(1);
    d = stageMove(d, cards[1], "a", zones);
    expect(d.moves).toEqual({});
    expect(draftSize(draftOps(d, cards, zones))).toBe(0);
  });

  it("moving a department head out clears that head", () => {
    const d = stageMove(EMPTY_DRAFT, cards[0], "b", zones);
    expect(headOf(zones[0], d)).toBeNull();
    const ops = draftOps(d, cards, zones);
    expect(ops.moves).toEqual([{ employee_id: "e1", from: "a", to: "b" }]);
    expect(ops.heads).toEqual([{ department_id: "a", before: "e1", after: null }]);
  });

  it("drop on head slot moves the person in and makes them head", () => {
    const d = stageMakeHead(EMPTY_DRAFT, cards[3], "b", zones);
    expect(d.moves).toEqual({ e4: "b" });
    expect(headOf(zones[1], d)).toBe("e4");
    expect(stageMakeHead(EMPTY_DRAFT, cards[1], NO_DEPT, zones)).toBe(EMPTY_DRAFT);
  });

  it("setting the head back to the saved value removes it from the draft", () => {
    let d = stageHead(EMPTY_DRAFT, zones[0], "e2");
    expect(draftOps(d, cards, zones).heads).toEqual([{ department_id: "a", before: "e1", after: "e2" }]);
    d = stageHead(d, zones[0], "e1");
    expect(d.heads).toEqual({});
  });
});

describe("payroll board layout", () => {
  it("orders zones by saved order, new ones after, NO_DEPT first when unsorted", () => {
    expect(orderZones(zones, []).map((z) => z.key)).toEqual([NO_DEPT, "a", "b"]);
    expect(orderZones(zones, ["b", NO_DEPT]).map((z) => z.key)).toEqual(["b", NO_DEPT, "a"]);
  });

  it("moves a department before/after the target", () => {
    expect(moveInOrder(["a", "b", "c", "d"], "a", "c")).toEqual(["b", "c", "a", "d"]);
    expect(moveInOrder(["a", "b", "c", "d"], "d", "b")).toEqual(["a", "d", "b", "c"]);
    expect(moveInOrder(["a", "b"], "x", "a")).toEqual(["a", "b"]);
  });

  it("columns grow with headcount and rows wrap by width", () => {
    expect([0, 2, 3, 6, 7, 12, 13, 40].map(nodeColumns)).toEqual([2, 2, 3, 3, 4, 4, 5, 5]);
    expect(packRows([100, 100, 100, 100], 250, 10)).toEqual([[0, 1], [2, 3]]);
    expect(packRows([400, 100], 250, 10)).toEqual([[0], [1]]);
  });

  it("cleans stored layout values", () => {
    const v = cleanLayout({ dept_order: ["a", "a", 3, ""], canvas_pos: { a: { x: 10.4, y: 99999 }, b: { x: "1", y: 2 }, c: null } });
    expect(v.dept_order).toEqual(["a"]);
    expect(v.canvas_pos).toEqual({ a: { x: 10, y: 20000 } });
    expect(cleanLayout({})).toEqual({ dept_order: [], canvas_pos: {} });
  });

  it("search matches code, nickname and full name", () => {
    expect(matchCard(cards[0], "")).toBe(true);
    expect(matchCard(cards[0], "E1")).toBe(true);
    expect(matchCard(cards[0], "full")).toBe(true);
    expect(matchCard(cards[0], "zzz")).toBe(false);
  });
});

describe("payroll board canvas defaults", () => {
  it("places frames left to right and wraps rows without overlap", async () => {
    const { defaultCanvasPos, estimateNodeHeight, nodeWidth } = await import("../payroll-board");
    const items = [{ key: "a", members: 9, headSlot: true }, { key: "b", members: 2, headSlot: true }, { key: "c", members: 13, headSlot: true }];
    const pos = defaultCanvasPos(items, 700, { x: 0, y: 0 }, 40);
    expect(pos.a).toEqual({ x: 0, y: 0 });
    expect(pos.b).toEqual({ x: nodeWidth(9) + 40, y: 0 });
    expect(pos.c.x).toBe(0);
    expect(pos.c.y).toBe(Math.max(estimateNodeHeight(9, true), estimateNodeHeight(2, true)) + 40);
  });
});

describe("payroll board prune", () => {
  it("drops draft entries that already match the server or point to missing rows", async () => {
    const { pruneDraft } = await import("../payroll-board");
    const d = { moves: { e2: "b", e3: "b", gone: "a", e1: "zzz" }, heads: { a: "e1", b: "e9", [NO_DEPT]: "e1" } };
    const p = pruneDraft(d, cards, zones);
    expect(p.moves).toEqual({ e2: "b" });
    expect(p.heads).toEqual({});
    const keep = { moves: { e2: "b" }, heads: { b: "e2" } };
    expect(pruneDraft(keep, cards, zones)).toBe(keep);
  });
});

describe("payroll board work stage box", () => {
  it("small board: fit stays at actual size, board top-aligned and centred with the toolbox gutter kept clear", async () => {
    const { boardStageBox } = await import("../payroll-board");
    const b = boardStageBox({ w: 500, h: 300 }, { w: 1000, h: 600 }, 200);
    expect(b.fit).toBe(1);
    expect(b).toMatchObject({ w: 1000, h: 600, x: 350, y: 0 });
  });

  it("wide board: gutter is exactly gutterPx on screen at fit", async () => {
    const { boardStageBox } = await import("../payroll-board");
    const b = boardStageBox({ w: 1600, h: 400 }, { w: 1000, h: 600 }, 200);
    expect(b.fit).toBeCloseTo(0.5, 6);
    expect(b.x * b.fit).toBeCloseTo(200, 6);
    expect(b.w * b.fit).toBeCloseTo(1000, 6);
    expect(b.y).toBe(0);
    expect(b.h * b.fit).toBeCloseTo(600, 6);
  });

  it("tall board: limited by height, centred horizontally, never narrower than the gutter", async () => {
    const { boardStageBox } = await import("../payroll-board");
    const b = boardStageBox({ w: 500, h: 1200 }, { w: 1000, h: 600 }, 200);
    expect(b.fit).toBeCloseTo(0.5, 6);
    expect(b.y).toBe(0);
    expect(b.x * b.fit).toBeGreaterThanOrEqual(200);
    expect(b.x + 500).toBeLessThanOrEqual(b.w + 1e-6);
  });

  it("WorkStage fit of the box equals the board fit (no zoom feedback)", async () => {
    const { boardStageBox } = await import("../payroll-board");
    const { fitScale } = await import("../work-stage");
    for (const nat of [{ w: 500, h: 300 }, { w: 2600, h: 900 }, { w: 900, h: 3400 }]) {
      const b = boardStageBox(nat, { w: 1376, h: 676 }, 198);
      expect(fitScale({ w: 1400, h: 700 }, { w: b.w, h: b.h }, 12)).toBeCloseTo(b.fit, 6);
    }
  });

  it("unknown viewport / unmeasured board fall back safely", async () => {
    const { boardStageBox } = await import("../payroll-board");
    expect(boardStageBox({ w: 800, h: 400 }, { w: -24, h: -24 }, 100)).toEqual({ w: 900, h: 400, x: 100, y: 0, fit: 1 });
    expect(boardStageBox({ w: 0, h: 0 }, { w: 1000, h: 600 }, 100)).toEqual({ w: 1000, h: 600, x: 0, y: 0, fit: 1 });
  });

  it("collapsed (summary) board keeps the last full size so fit does not bounce", async () => {
    const { boardFitSize } = await import("../payroll-board");
    expect(boardFitSize({ w: 1200, h: 900 }, true, { w: 1200, h: 3000 })).toEqual({ w: 1200, h: 3000 });
    expect(boardFitSize({ w: 1300, h: 900 }, true, { w: 1200, h: 3000 })).toEqual({ w: 1300, h: 3000 });
    expect(boardFitSize({ w: 1200, h: 900 }, true, undefined)).toEqual({ w: 1200, h: 900 });
    expect(boardFitSize({ w: 1200, h: 2500 }, false, { w: 1200, h: 3000 })).toEqual({ w: 1200, h: 2500 });
  });
});
