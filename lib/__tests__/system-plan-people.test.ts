import { describe, expect, it } from "vitest";
import { parseFlowScene, toFlowScene, type FlowScene } from "@/lib/flowchart";
import { applyPeopleOps, ownersOf, planPeople, unownedNodes } from "@/lib/system-plan-people";
import { applySystemOps } from "@/lib/system-plan";

const U1 = "11111111-1111-4111-8111-111111111111";
const E1 = "22222222-2222-4222-8222-222222222222";
const E2 = "33333333-3333-4333-8333-333333333333";

function base(): FlowScene {
  return parseFlowScene({
    kind: "flowchart", v: 1,
    nodes: [
      { id: "a", type: "step", position: { x: 0, y: 0 }, width: 170, height: 64, data: { label: "รับของ", color: "emerald" } },
      { id: "b", type: "page", position: { x: 300, y: 0 }, width: 220, height: 80, data: { label: "หน้า QC", href: "/master/qc-warehouse" } },
      { id: "z", type: "zone", position: { x: -50, y: -80 }, width: 700, height: 300, data: { label: "โซน" } },
      { id: "p1", type: "person", position: { x: -200, y: 0 }, width: 80, height: 112, data: { label: "สมชาย", eid: E1 } },
    ],
    edges: [{ id: "e1", source: "p1", target: "a", sourceHandle: "r", targetHandle: "l", label: "", role: "backup" }],
  })!;
}

describe("person nodes in the scene", () => {
  it("keeps person ids and line roles through parse / toFlowScene", () => {
    const s = base();
    expect(s.nodes.find((n) => n.id === "p1")?.data.eid).toBe(E1);
    expect(s.edges[0].role).toBe("backup");
    const again = toFlowScene(s.nodes.map((n) => ({ ...n })), s.edges.map((e) => ({ ...e, data: { role: e.role } })));
    expect(again.edges[0].role).toBe("backup");
  });
  it("drops a person without a valid id and a bad role", () => {
    const s = parseFlowScene({ kind: "flowchart", v: 1, nodes: [{ id: "x", type: "person", position: { x: 0, y: 0 }, data: { label: "?", uid: "nope" } }, { id: "a", type: "step", position: { x: 0, y: 0 }, data: { label: "a" } }],
      edges: [{ id: "e", source: "a", target: "a", label: "", role: "boss" }] })!;
    expect(s.nodes.map((n) => n.id)).toEqual(["a"]);
    expect(s.edges[0]?.role).toBeUndefined();
  });
  it("lists people, owners and unowned boxes (not zones)", () => {
    const s = base();
    expect(planPeople(s)).toEqual([{ id: "p1", eid: E1, name: "สมชาย", boxes: [{ id: "a", label: "รับของ", role: "backup" }] }]);
    expect(ownersOf(s, "a")).toEqual([{ id: "p1", name: "สมชาย", role: "backup" }]);
    expect(unownedNodes(s).map((n) => n.id)).toEqual(["b"]);
  });
});

describe("people ops", () => {
  const refs: Record<string, string> = { b1: "a", b2: "b", b4: "p1" };
  it("adds, assigns (default main), changes role, unassigns and removes", () => {
    const s = base();
    const r = applyPeopleOps(s, [
      { op: "add_person", ref: "new1", who: { eid: E2, uid: U1, name: "มานี" }, near: "b2" },
      { op: "assign", person: "new1", node: "b2" },
      { op: "assign", person: "สมชาย", node: "b1", role: "main" },
    ], (x) => refs[x] ?? null);
    expect(r.added).toHaveLength(1);
    const mani = s.nodes.find((n) => n.id === r.added[0])!;
    expect(mani.data).toMatchObject({ label: "มานี", eid: E2, uid: U1 });
    expect(mani.position.x).toBeLessThan(300);   // วางทางซ้ายของกล่อง b2
    expect(ownersOf(s, "b")).toEqual([{ id: mani.id, name: "มานี", role: "main" }]);
    expect(ownersOf(s, "a")[0].role).toBe("main");
    const r2 = applyPeopleOps(s, [{ op: "unassign", person: "b4", node: "b1" }, { op: "remove_person", person: "มานี" }], (x) => refs[x] ?? null);
    expect(r2.removed).toEqual([mani.id]);
    expect(s.edges).toHaveLength(0);
    expect(planPeople(s).map((p) => p.name)).toEqual(["สมชาย"]);
  });
  it("does not add the same employee twice and skips unknown people", () => {
    const s = base();
    const r = applyPeopleOps(s, [{ op: "add_person", ref: "new1", who: { eid: E1, name: "สมชาย" } }, { op: "add_person", ref: "new2", who: { name: "ไม่มีตัว" } }, { op: "assign", person: "ใครก็ไม่รู้", node: "b1" }], (x) => refs[x] ?? null);
    expect(r.added).toEqual([]);
    expect(r.newRefs.new1).toBe("p1");
    expect(r.notes.length).toBe(3);
  });
  it("runs through applySystemOps with boxes made in the same call", () => {
    const r = applySystemOps(base(), [
      { op: "add_node", ref: "new1", kind: "step", label: "กล่องใหม่", state: "planned" },
      { op: "add_person", ref: "new2", who: { eid: E2, name: "มานี" } },
      { op: "assign", person: "new2", node: "new1", role: "backup" },
    ], { by: "test", pageOf: () => null });
    const box = r.scene.nodes.find((n) => n.data.label === "กล่องใหม่")!;
    expect(ownersOf(r.scene, box.id)).toEqual([expect.objectContaining({ name: "มานี", role: "backup" })]);
    expect(r.added).toHaveLength(2);
    expect(r.notes.some((n) => /not understood/.test(n))).toBe(false);
  });
});
