import { describe, expect, it } from "vitest";
import { countMoves, countTasks, layoutStatuses, overdueDays, parseMove, shownStatuses, type TwStatus, type TwTransition } from "@/lib/task-workflow";
import { CHAIN_TEMPLATES, chainProblems, cleanChains, isMoveDoc, type ChainRule } from "@/lib/automation-chain";
import { isStepRef } from "@/lib/flow-steps";
import { STEP_DOC } from "@/lib/flow-step-about";

const S = (key: string, sort: number, p: Partial<TwStatus> = {}): TwStatus => ({ key, label: key, label_en: null, color: null, sort_order: sort, is_terminal: false, is_approval_gate: false, is_active: true, ...p });
const STS = [S("backlog", 10), S("in_progress", 30), S("need_review", 40), S("revision", 50), S("approved", 60), S("done", 90, { is_terminal: true }), S("cancelled", 110, { is_terminal: true })];
const TR = (from_key: string, to_key: string, kind = "normal"): TwTransition => ({ from_key, to_key, label: null, kind });
const TRS = [TR("backlog", "in_progress"), TR("in_progress", "need_review"), TR("need_review", "approved", "approve"), TR("need_review", "revision", "revise"), TR("revision", "in_progress"), TR("approved", "done"), TR("backlog", "cancelled"), TR("in_progress", "cancelled")];

describe("task-workflow", () => {
  it("overdue only when open and due before today", () => {
    expect(overdueDays("2026-12-10", "2026-12-14", false)).toBe(4);
    expect(overdueDays("2026-12-14", "2026-12-14", false)).toBe(0);
    expect(overdueDays("2026-12-01", "2026-12-14", true)).toBe(0);
    expect(overdueDays(null, "2026-12-14", false)).toBe(0);
  });
  it("counts per status + overdue", () => {
    const c = countTasks([{ status: "in_progress", due_date: "2026-12-01" }, { status: "in_progress", due_date: null }, { status: "done", due_date: "2026-01-01" }], STS, "2026-12-14");
    expect(c.in_progress).toEqual({ n: 2, overdue: 1 });
    expect(c.done).toEqual({ n: 1, overdue: 0 });
  });
  it("parses both audit formats", () => {
    expect(parseMove("status:backlog→in_progress", null)).toEqual({ from: "backlog", to: "in_progress" });
    expect(parseMove("task_approve", { changes: [{ field: "status", old: "need_review", new: "approved" }] })).toEqual({ from: "need_review", to: "approved" });
    expect(parseMove("task_approve", { changes: ["approval_status", "status", "progress_percent"] })).toEqual({ from: "need_review", to: "approved" });
    expect(parseMove("task_approve", { changes: ["approval_status"] })).toBeNull();
    expect(parseMove("task_update", { changes: [{ field: "status", old: "a", new: "b" }] })).toBeNull();
    expect(countMoves([{ action: "status:a→b", metadata: null }, { action: "status:a→b", metadata: null }, { action: "status:b→c", metadata: null }])[0]).toEqual({ from: "a", to: "b", n: 2 });
  });
  it("hides inactive statuses unless they still hold tasks", () => {
    const all = [...STS, S("blocked", 70, { is_active: false }), S("published", 80, { is_active: false })];
    expect(shownStatuses(all, { blocked: { n: 2, overdue: 0 } }).map((s) => s.key)).toContain("blocked");
    expect(shownStatuses(all, {}).map((s) => s.key)).not.toContain("published");
  });
  it("puts revision and cancelled on the side row", () => {
    const L = layoutStatuses(STS, TRS);
    const row = (k: string) => L.find((x) => x.key === k)?.row;
    expect(row("revision")).toBe(1); expect(row("cancelled")).toBe(1); expect(row("done")).toBe(0);
    expect(new Set(L.filter((x) => x.row === 1).map((x) => x.col)).size).toBe(2);
  });
});

describe("task automation", () => {
  it("task is a rule step", () => { expect(isStepRef("task")).toBe(true); expect(STEP_DOC.task).toBe("task"); expect(isMoveDoc("task")).toBe(true); expect(isMoveDoc("so")).toBe(false); });
  const base = (p: Partial<ChainRule>): ChainRule => ({ id: "c_move1", title: "", on: true, when: [{ doc: "task", kind: "status", to: "approved" }], if: { join: "and", items: [] }, then: [], ...p });
  it("keeps a valid move action and drops a bad status", () => {
    const [r] = cleanChains([base({ then: [{ id: "a1", type: "move", mode: "confirm", status: "done" }, { id: "a2", type: "move", mode: "auto", status: "BAD STATUS" } as never] })]);
    expect(r.then).toHaveLength(1);
    expect(chainProblems(r)).toEqual([]);
  });
  it("flags move on a non-task doc and moving to the trigger status", () => {
    expect(chainProblems(base({ when: [{ doc: "so", kind: "status", to: "done" }], then: [{ id: "a1", type: "move", mode: "confirm", status: "done" }] })).length).toBeGreaterThan(0);
    expect(chainProblems(base({ then: [{ id: "a1", type: "move", mode: "confirm", status: "approved" }] })).length).toBeGreaterThan(0);
  });
  it("task templates build valid rules", () => {
    const tpls = CHAIN_TEMPLATES.filter((x) => x.docs?.includes("task"));
    expect(tpls.map((x) => x.id)).toEqual(expect.arrayContaining(["task_review", "task_revision", "task_overdue_head", "task_approved_done"]));
    for (const x of tpls) {
      const r = { id: "c_tpl01", on: true, ...x.make("task") } as ChainRule;
      expect(cleanChains([r])).toHaveLength(1);
      expect(chainProblems(r), x.id).toEqual([]);
    }
  });
});
