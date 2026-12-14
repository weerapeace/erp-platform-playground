import { describe, expect, it } from "vitest";
import { cleanWfLayout, wfAutoCrew, wfOwnersOf, wfPlanTarget, wfToggleLink, EMPTY_WF_LAYOUT, WF_CREW_MAX } from "@/lib/workflow-canvas";
import { cleanPlanLinked, linkedHref, planTargetOf } from "@/lib/team-plan";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";

describe("workflow planning canvas — crew + links", () => {
  it("cleans crew (uuid only, lowercased, dedup) and links (known person + key)", () => {
    const lay = cleanWfLayout({
      crew: [{ id: A.toUpperCase(), name: "  ดาว ", x: 10, y: 20 }, { id: A, name: "dup", x: 0, y: 0 }, { id: "bad", name: "x", x: 0, y: 0 }, { id: B, x: -50, y: 99999 }],
      links: [{ p: A, k: "doing" }, { p: A, k: "doing" }, { p: B, k: "review", role: "backup" }, { p: "ghost", k: "doing" }, { p: A, k: "BAD KEY" }],
    });
    expect(lay.crew.map((c) => c.id)).toEqual([A, B]);
    expect(lay.crew[0].name).toBe("ดาว");
    expect(lay.crew[1].name).toBe("—");
    expect(lay.crew[1].x).toBe(-50);
    expect(lay.links).toEqual([{ p: A, k: "doing", role: "main" }, { p: B, k: "review", role: "backup" }]);
  });
  it("old saved layouts (no crew/links) still load", () => {
    const lay = cleanWfLayout({ pos: { doing: { x: 5, y: 5 } } });
    expect(lay.crew).toEqual([]); expect(lay.links).toEqual([]);
  });
  it("toggles a link on and off", () => {
    const on = wfToggleLink([], A, "doing");
    expect(on).toEqual([{ p: A, k: "doing", role: "main" }]);
    expect(wfToggleLink(on, A, "doing")).toEqual([]);
  });
  it("lists owners main first, backup after", () => {
    const lay = { crew: [{ id: A, name: "A", x: 0, y: 0 }, { id: B, name: "B", x: 0, y: 0 }], links: [{ p: A, k: "s", role: "backup" as const }, { p: B, k: "s", role: "main" as const }] };
    expect(wfOwnersOf(lay, "s").map((o) => `${o.name}:${o.role}`)).toEqual(["B:main", "A:backup"]);
    expect(wfOwnersOf(lay, "other")).toEqual([]);
  });
  it("auto-places people holding work and links their step, skipping ones already there", () => {
    const start = { ...EMPTY_WF_LAYOUT, crew: [{ id: A, name: "A", x: 1, y: 1 }] };
    const next = wfAutoCrew(start, { doing: [{ id: A, name: "A" }, { id: B.toUpperCase(), name: "B" }, { id: "not-uuid", name: "X" }] }, () => ({ x: 100, y: 50 }));
    expect(next.crew.map((c) => c.id)).toEqual([A, B]);
    expect(next.crew[0]).toEqual({ id: A, name: "A", x: 1, y: 1 });
    expect(next.links).toEqual([{ p: B, k: "doing", role: "main" }]);
    const full = { ...EMPTY_WF_LAYOUT, crew: Array.from({ length: WF_CREW_MAX }, (_, i) => ({ id: `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`, name: "x", x: 0, y: 0 })) };
    expect(wfAutoCrew(full, { doing: [{ id: B, name: "B" }] }, () => ({ x: 0, y: 0 })).crew.length).toBe(WF_CREW_MAX);
  });
});

describe("workflow planning canvas — plan items per step", () => {
  const ids = [wfPlanTarget("task"), wfPlanTarget("task", "doing"), wfPlanTarget("task", "review")];
  it("step id makes a link to the canvas", () => {
    expect(linkedHref({ kind: "workflow_step", id: "task:doing" })).toBe("/tasks/workflow?flow=task&step=doing");
    expect(linkedHref({ kind: "workflow_step", id: "task:" })).toBe("/tasks/workflow?flow=task");
    expect(cleanPlanLinked([{ kind: "workflow_step", id: "task:doing" }])).toHaveLength(1);
  });
  it("finds the step: linked first, then 'from' link, else none", () => {
    const mk = (linked: { kind: string; id: string }[], href: string | null) => ({ plan: { linked, source: href ? { href } : null } });
    expect(planTargetOf(mk([{ kind: "workflow_step", id: "task:review" }], "/tasks/workflow?flow=task&step=doing"), "workflow_step", ids)).toBe("task:review");
    expect(planTargetOf(mk([], "/tasks/workflow?flow=task&step=doing"), "workflow_step", ids)).toBe("task:doing");
    expect(planTargetOf(mk([], "/tasks/workflow?flow=task"), "workflow_step", ids)).toBe("task:");
    expect(planTargetOf(mk([{ kind: "workflow_step", id: "post:doing" }], null), "workflow_step", ids)).toBeNull();
    expect(planTargetOf(mk([{ kind: "sku", id: "x" }], "/master/skus"), "workflow_step", ids)).toBeNull();
  });
});

import { wfMoveFrame, wfNearestBox, wfInFrame, WF_LIMIT } from "@/lib/workflow-canvas";

describe("workflow planning canvas — infinite + cards + frames", () => {
  it("keeps negative / far positions (no edge) and clamps only at the limit", () => {
    const lay = cleanWfLayout({ pos: { a: { x: -500, y: 3000 } }, crew: [{ id: A, name: "A", x: -20, y: 99999 }] });
    expect(lay.pos.a).toEqual({ x: -500, y: 3000 });
    expect(lay.crew[0].y).toBe(WF_LIMIT);
  });
  it("cleans plan cards (uuid, dedup) and frames (size, color, title)", () => {
    const lay = cleanWfLayout({
      cards: [{ id: A.toUpperCase(), x: 1, y: 2 }, { id: A, x: 9, y: 9 }, { id: "nope", x: 0, y: 0 }],
      frames: [{ id: "f1", x: 0, y: 0, w: 10, h: 99999, title: "  ฝ่าย   กราฟิก ", color: "pink" }, { id: "f1", x: 0, y: 0, w: 300, h: 300 }],
    });
    expect(lay.cards).toEqual([{ id: A, x: 1, y: 2 }]);
    expect(lay.frames).toEqual([{ id: "f1", x: 0, y: 0, w: 160, h: 6000, title: "ฝ่าย กราฟิก", color: "slate" }]);
  });
  it("moves a frame with everything inside it, leaves the rest", () => {
    const lay = { ...EMPTY_WF_LAYOUT, pos: { a: { x: 10, y: 10 } }, crew: [{ id: A, name: "A", x: 20, y: 20 }, { id: B, name: "B", x: 900, y: 900 }],
      cards: [{ id: A, x: 30, y: 200 }], frames: [{ id: "f", x: 0, y: 0, w: 400, h: 400, title: "", color: "slate" as const }] };
    const next = wfMoveFrame(lay, "f", 100, 50, ["a", "b"], (k) => lay.pos[k as "a"] ?? { x: 2000, y: 2000 });
    expect(next.pos).toEqual({ a: { x: 110, y: 60 } });
    expect(next.crew.map((c) => [c.x, c.y])).toEqual([[120, 70], [900, 900]]);
    expect(next.cards[0]).toEqual({ id: A, x: 130, y: 250 });
    expect(next.frames[0]).toMatchObject({ x: 100, y: 50 });
    expect(wfInFrame(next.frames[0], 110, 60, 136, 82)).toBe(true);
  });
  it("finds the step a card was dropped near (or none)", () => {
    const pos = { doing: { x: 0, y: 0 }, review: { x: 600, y: 0 } };
    expect(wfNearestBox({ x: 10, y: 120 }, pos)).toBe("doing");
    expect(wfNearestBox({ x: 560, y: 10 }, pos)).toBe("review");
    expect(wfNearestBox({ x: 260, y: 600 }, pos)).toBeNull();
  });
});

describe("workflow canvas — rule pins (alerts / automation cards)", () => {
  it("keeps valid a:/c: pins, dedups, keeps the on-arrow flag", () => {
    const lay = cleanWfLayout({ pins: [{ id: "a:r1", x: 5, y: 6 }, { id: "a:r1", x: 9, y: 9 }, { id: "c:ch_2", x: -40, y: 0, edge: true }, { id: "x:bad", x: 0, y: 0 }, { id: "a:<script>", x: 0, y: 0 }] });
    expect(lay.pins).toEqual([{ id: "a:r1", x: 5, y: 6 }, { id: "c:ch_2", x: -40, y: 0, edge: true }]);
  });
  it("moves loose pins with their frame, not the ones sitting on an arrow", () => {
    const lay = { ...EMPTY_WF_LAYOUT, pins: [{ id: "a:r1", x: 20, y: 20 }, { id: "c:r2", x: 30, y: 30, edge: true as const }], frames: [{ id: "f", x: 0, y: 0, w: 400, h: 400, title: "", color: "slate" as const }] };
    const next = wfMoveFrame(lay, "f", 10, 10, [], () => ({ x: 9999, y: 9999 }));
    expect(next.pins).toEqual([{ id: "a:r1", x: 30, y: 30 }, { id: "c:r2", x: 30, y: 30, edge: true }]);
  });
});
