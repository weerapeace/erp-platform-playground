import { describe, expect, it } from "vitest";
import { cleanWfLayout, wfBounds, wfDefaultIcon, wfDefaultPos, wfEdges, wfPageAutoLinks, wfPeopleAt, WF_NOTE_MAX } from "@/lib/workflow-canvas";

describe("workflow canvas layout", () => {
  it("cleans bad input", () => {
    const l = cleanWfLayout({ pos: { doing: { x: 10.4, y: -5 }, "BAD KEY": { x: 1, y: 1 }, x: { x: "a", y: 1 } }, icons: { doing: "i:hammer", r: "javascript:x" }, notes: [{ id: "n1", x: 5, y: 5, text: "hi", color: "pink" }, { x: 1 }] });
    expect(l.pos).toEqual({ doing: { x: 10, y: -5 } });
    expect(l.icons).toEqual({ doing: "i:hammer" });
    expect(l.notes).toEqual([{ id: "n1", x: 5, y: 5, text: "hi", color: "amber" }]);
    expect(cleanWfLayout(null)).toEqual({ pos: {}, icons: {}, notes: [], crew: [], links: [], cards: [], frames: [], pins: [], pages: [], plinks: [], poff: [], flow: { kind: "flowchart", v: 1, nodes: [], edges: [] }, ink: [], fx: {}, est: {}, edef: {} });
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

describe("เธเธฒเธฃเนเธ”เธซเธเนเธฒเนเธ ERP", () => {
  it("เน€เธเนเธเธเธฒเธฃเนเธ”เธซเธเนเธฒ + เน€เธชเนเธ ยท เธ•เธฑเธ”เธฅเธดเธเธเนเธเธญเธเธฃเธฐเธเธ/เน€เธชเนเธเธเนเธฒเธ", () => {
    const lay = cleanWfLayout({
      pages: [{ id: "p1", href: "/tasks", label: "  เธเธฒเธ  ", x: 1, y: 2 }, { id: "p2", href: "https://evil.com", label: "x", x: 0, y: 0 }, { id: "p3", href: "/quotations?x=1", label: "", x: 0, y: 0 }],
      plinks: [{ a: "page:p1", b: "draft" }, { a: "draft", b: "page:p1" }, { a: "page:p2", b: "draft" }, { a: "draft", b: "done" }, { a: "page:p1", b: "page:p3", label: "เธชเนเธเธ•เนเธญ" }],
      poff: ["p1>draft", "zz>draft"],
    });
    expect(lay.pages.map((g) => [g.id, g.label])).toEqual([["p1", "เธเธฒเธ"], ["p3", "/quotations?x=1"]]);
    expect(lay.plinks).toEqual([{ a: "page:p1", b: "draft" }, { a: "page:p1", b: "page:p3", label: "เธชเนเธเธ•เนเธญ" }]);
    expect(lay.poff).toEqual(["p1>draft"]);
  });
  it("เน€เธชเนเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธด: เธ•เธฃเธเธเธฑเธเธ•เธฒเธก path ยท เน€เธเธดเธ 3 เธเธฑเนเธ = เน€เธชเนเธเน€เธ”เธตเธขเธง + เธเธณเธเธงเธ ยท เธเนเธญเธเนเธ”เน", () => {
    const pages = [{ id: "a", href: "/quotations/" }, { id: "b", href: "/tasks?x=1" }];
    const nodes = [{ key: "qt", pages: ["/quotations"] }, ...["s1", "s2", "s3", "s4"].map((key) => ({ key, pages: ["/tasks"] }))];
    expect(wfPageAutoLinks(pages, nodes)).toEqual([
      { page: "a", key: "qt", more: 0, all: ["qt"] },
      { page: "b", key: "s1", more: 3, all: ["s1", "s2", "s3", "s4"] },
    ]);
    expect(wfPageAutoLinks(pages, nodes, ["a>qt"]).map((x) => x.page)).toEqual(["b"]);
  });
});
