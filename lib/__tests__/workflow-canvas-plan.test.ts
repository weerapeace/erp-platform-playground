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
    expect(lay.crew[1].x).toBe(0);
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
