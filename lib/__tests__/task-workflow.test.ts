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

import { ALBUM_FLOW, POST_FLOW, PT_FLOW, TW_STEP, countMovesWith, parsePostMove, parsePtMove, twItemHref } from "@/lib/task-workflow";
import { EV_DOCS, evStatusLabel } from "@/lib/doc-events";
import { PATTERN_STATUSES } from "@/lib/pattern-tickets";
import { CONTENT_STATUS_META } from "@/lib/creative-tasks";
import { ALBUM_STAGES } from "@/lib/content-album-status";

describe("workflow tabs (content + pattern)", () => {
  it("flow statuses match each module's own rules", () => {
    expect(PT_FLOW.statuses.map((s) => s.key).sort()).toEqual(PATTERN_STATUSES.map((s) => s.key).sort());
    expect(EV_DOCS.pt.statuses.slice().sort()).toEqual(PATTERN_STATUSES.map((s) => s.key).sort());
    expect(POST_FLOW.statuses.map((s) => s.key).sort()).toEqual(Object.keys(CONTENT_STATUS_META).sort());
    expect(EV_DOCS.post.statuses.slice().sort()).toEqual(Object.keys(CONTENT_STATUS_META).sort());
    expect(ALBUM_FLOW.statuses.map((s) => s.key).sort()).toEqual([...ALBUM_STAGES].sort());
    for (const f of [POST_FLOW, ALBUM_FLOW, PT_FLOW]) { const k = new Set(f.statuses.map((s) => s.key)); for (const tr of f.transitions) { expect(k.has(tr.from_key)).toBe(true); expect(k.has(tr.to_key)).toBe(true); } }
  });
  it("per-doc status names", () => {
    expect(evStatusLabel("ready", undefined, "post")).toBe("พร้อมโพสต์");
    expect(evStatusLabel("review", undefined, "pt")).toBe("รออนุมัติ");
    expect(evStatusLabel("ready")).not.toBe("พร้อมโพสต์");
  });
  it("parses pattern + post moves", () => {
    expect(parsePtMove("pattern.submit", { from: "doing", to: "review" })).toEqual({ from: "doing", to: "review" });
    expect(parsePtMove("pattern.checklist", { done: 1 })).toBeNull();
    expect(parsePostMove("update", { changes: [{ field: "status", old: "draft", new: "cancelled" }] })).toEqual({ from: "draft", to: "cancelled" });
    expect(parsePostMove("update", { changes: [{ field: "title", old: "a", new: "b" }] })).toBeNull();
    expect(countMovesWith([{ action: "pattern.claim", metadata: { from: "new", to: "doing" } }], parsePtMove)).toEqual([{ from: "new", to: "doing", n: 1 }]);
  });
  it("links + steps", () => {
    expect(TW_STEP.album).toBeNull();
    expect(isStepRef("post")).toBe(true); expect(isStepRef("pt")).toBe(true);
    expect(twItemHref("pt", "x")).toBe("/design/pattern-tickets?id=x");
    expect(twItemHref("task", "x")).toBeNull();
  });
  it("pattern + post templates build valid rules", () => {
    for (const d of ["pt", "post"] as const) {
      const tpls = CHAIN_TEMPLATES.filter((x) => x.docs?.includes(d));
      expect(tpls.length).toBeGreaterThan(0);
      for (const x of tpls) { const r = { id: "c_tpl02", on: true, ...x.make(d) } as ChainRule; expect(cleanChains([r])).toHaveLength(1); expect(chainProblems(r), x.id).toEqual([]); }
    }
  });
});

import { anyReviewFlow, cleanReviewFlow, reviewFlowFor } from "@/lib/task-review-flow";
import { PRODUCT_TASK_TYPES } from "@/lib/automation-chain";
describe("review flow per task type", () => {
  it("cleans + merges per-type overrides", () => {
    const f = cleanReviewFlow({ channel: "discord", remind_hours: 24, by_type: { opt_2: { channel: "app" }, opt_1: { remind_hours: 999 }, "bad key!": { channel: "app" }, photo_shoot: { auto_move: true } } });
    expect(f.by_type).toEqual({ opt_2: { channel: "app" }, photo_shoot: { auto_move: true } });
    expect(reviewFlowFor(f, "opt_2")).toEqual({ channel: "app", remind_hours: 24, auto_move: false });
    expect(reviewFlowFor(f, "opt")).toEqual({ channel: "discord", remind_hours: 24, auto_move: false });
    expect(anyReviewFlow(f, (x) => x.auto_move)).toBe(true);
    expect(cleanReviewFlow({ channel: "app" }).by_type).toBeUndefined();
  });
  it("approved → done template skips product tasks", () => {
    const x = CHAIN_TEMPLATES.find((y) => y.id === "task_approved_done")!;
    const m = x.make("task");
    expect(m.if.items).toEqual(PRODUCT_TASK_TYPES.map((v) => ({ type: "field", col: "task_type", op: "neq", value: v })));
    expect(chainProblems({ id: "c_tpl03", on: true, ...m } as ChainRule)).toEqual([]);
  });
});
