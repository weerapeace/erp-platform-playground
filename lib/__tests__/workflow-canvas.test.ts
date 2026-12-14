import { describe, expect, it } from "vitest";
import { cleanWfLayout, wfBounds, wfDefaultIcon, wfDefaultPos, wfEdges, wfPeopleAt, WF_NOTE_MAX } from "@/lib/workflow-canvas";

describe("workflow canvas layout", () => {
  it("cleans bad input", () => {
    const l = cleanWfLayout({ pos: { doing: { x: 10.4, y: -5 }, "BAD KEY": { x: 1, y: 1 }, x: { x: "a", y: 1 } }, icons: { doing: "i:hammer", r: "javascript:x" }, notes: [{ id: "n1", x: 5, y: 5, text: "hi", color: "pink" }, { x: 1 }] });
    expect(l.pos).toEqual({ doing: { x: 10, y: -5 } });
    expect(l.icons).toEqual({ doing: "i:hammer" });
    expect(l.notes).toEqual([{ id: "n1", x: 5, y: 5, text: "hi", color: "amber" }]);
    expect(cleanWfLayout(null)).toEqual({ pos: {}, icons: {}, notes: [], crew: [], links: [], cards: [], frames: [], pins: [] });
    expect(cleanWfLayout({ notes: Array.from({ length: 99 }, (_, i) => ({ id: `n${i}`, x: 1, y: 1 })) }).notes.length).toBe(WF_NOTE_MAX);
  });
  it("default positions + bounds", () => {
    const p = wfDefaultPos([{ key: "a", row: 0, col: 0 }, { key: "b", row: 1, col: 2 }]);
    expect(p.b).toEqual({ x: 460, y: 230 });
    const b = wfBounds(p, []);
    expect(b.x).toBeLessThan(60); expect(b.w).toBeGreaterThan(400);
  });
  it("people stand at the box with most work", () => {
    const r = wfPeopleAt({ doing: [{ id: "m", n: 3 }, { id: "k", n: 1 }], review: [{ id: "m", n: 1 }, { id: "k", n: 4 }] }, ["doing", "review"]);
    expect(r.doing.map((x) => x.id)).toEqual(["m"]);
    expect(r.review.map((x) => x.id)).toEqual(["k"]);
  });
  it("edges skip unused cancel lines, keep real skips", () => {
    const e = wfEdges({ statuses: [{ key: "a", is_terminal: false }, { key: "b", is_terminal: false }, { key: "cancelled", is_terminal: true }],
      transitions: [{ from_key: "a", to_key: "b" }, { from_key: "a", to_key: "cancelled" }], moves: [{ from: "b", to: "a", n: 2 }] });
    expect(e).toEqual([{ a: "a", b: "b", n: 0, allowed: true }, { a: "b", b: "a", n: 2, allowed: false }]);
  });
  it("default icons", () => {
    expect(wfDefaultIcon("need_review", false)).toBe("i:eye");
    expect(wfDefaultIcon("cancelled", true)).toBe("i:ban");
    expect(wfDefaultIcon("done", true)).toBe("i:confetti");
  });
});
