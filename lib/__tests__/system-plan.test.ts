import { describe, expect, it } from "vitest";
import type { FlowScene } from "@/lib/flowchart";
import { applySystemOps, countStates, nodeState, plannedNodes, starterScene, summarizeSystemBoard, systemPlanDept, type PageInfo } from "@/lib/system-plan";

const scene: FlowScene = {
  kind: "flowchart", v: 1,
  nodes: [
    { id: "n-hub", type: "start", position: { x: 0, y: 0 }, width: 170, height: 64, data: { label: "แผนก QC", color: "violet" } },
    { id: "n-dash", type: "page", position: { x: 0, y: 200 }, width: 200, height: 70, data: { label: "แดชบอร์ด QC", href: "/master/qc-warehouse" } },
    { id: "n-idea", type: "step", position: { x: 300, y: 0 }, width: 170, height: 64, data: { label: "ของเสียตามช่าง", color: "amber" } },
  ],
  edges: [],
};
const PAGES: Record<string, PageInfo> = { "/master/qc-inspections": { href: "/master/qc-inspections", label: "บันทึกตรวจ QC", app: "qc", appName: "QC" } };
const pageOf = (h: string) => PAGES[h.split("?")[0]] ?? null;

describe("nodeState", () => {
  it("กล่องหน้า = มีแล้ว · เหลือง = ยังไม่มี · กล่องแผนก = อื่น", () => {
    expect(nodeState(scene.nodes[1])).toBe("have");
    expect(nodeState(scene.nodes[2])).toBe("planned");
    expect(nodeState(scene.nodes[0])).toBe("other");
    expect(countStates(scene.nodes)).toMatchObject({ have: 1, planned: 1, doing: 0, done: 0 });
    expect(plannedNodes(scene).map((n) => n.id)).toEqual(["n-idea"]);
  });
});

describe("applySystemOps", () => {
  it("add_page เจอหน้าจริง = กล่องหน้าเขียว (ลิงก์) · ไม่เจอ = เหลือง + badPages", () => {
    const r = applySystemOps(scene, [
      { op: "add_page", ref: "new1", page: "/master/qc-inspections", near: "b1", side: "b" },
      { op: "add_page", ref: "new2", page: "/master/qc-nope", label: "หน้าที่ยังไม่มี" },
    ], { by: "ผู้ช่วย", pageOf });
    const n1 = r.scene.nodes.find((n) => n.id === r.newRefs?.new1)!;
    const n2 = r.scene.nodes.find((n) => n.id === r.newRefs?.new2)!;
    expect(n1.type).toBe("page");
    expect(n1.data.href).toBe("/master/qc-inspections");
    expect(nodeState(n1)).toBe("have");
    expect(nodeState(n2)).toBe("planned");
    expect(r.badPages).toEqual(["/master/qc-nope"]);
  });

  it("add_node state=planned = เหลือง · set_state doing บนกล่องเดิม", () => {
    const { refs } = summarizeSystemBoard(scene);
    const ideaRef = Object.entries(refs).find(([, id]) => id === "n-idea")![0];
    const r = applySystemOps(scene, [
      { op: "add_node", ref: "new1", kind: "step", label: "รายงานของเสียรายเดือน", state: "planned" },
      { op: "set_state", node: ideaRef, state: "doing" },
    ], { by: "ผู้ช่วย", pageOf });
    expect(nodeState(r.scene.nodes.find((n) => n.id === r.newRefs?.new1)!)).toBe("planned");
    expect(nodeState(r.scene.nodes.find((n) => n.id === "n-idea")!)).toBe("doing");
    expect(r.stateChanged).toContain("n-idea");
  });

  it("set_state have + หน้าที่ไม่มีจริง = ไม่เปลี่ยน + แจ้ง", () => {
    const { refs } = summarizeSystemBoard(scene);
    const ideaRef = Object.entries(refs).find(([, id]) => id === "n-idea")![0];
    const r = applySystemOps(scene, [{ op: "set_state", node: ideaRef, state: "have", page: "/nope" }], { by: "x", pageOf });
    expect(nodeState(r.scene.nodes.find((n) => n.id === "n-idea")!)).toBe("planned");
    expect(r.badPages).toEqual(["/nope"]);
  });

  it("คำสั่งมั่วไม่ทำให้ผังพัง", () => {
    const r = applySystemOps(scene, [{ op: "explode" }, null, "x"], { by: "x", pageOf });
    expect(r.scene.nodes).toHaveLength(3);
  });
});

describe("starterScene", () => {
  it("QC: กล่องแผนก + หน้าในเมนูเป็นกล่องเขียว + ทางเข้า/ออก + ไอเดียเหลือง 1 กล่อง", () => {
    const qc = systemPlanDept("qc")!;
    const s = starterScene(qc, [{ href: "/master/qc-warehouse", label: "แดชบอร์ด QC" }, { href: "/master/qc-inspections", label: "บันทึกตรวจ" }]);
    const c = countStates(s.nodes);
    expect(s.nodes.filter((n) => n.type === "page")).toHaveLength(2);
    expect(c.planned).toBe(1);
    expect(c.have).toBeGreaterThan(2);
    expect(s.edges.length).toBeGreaterThan(0);
    expect(s.nodes.some((n) => n.type === "zone" && /ของเข้า QC/.test(n.data.label))).toBe(true);
  });
  it("แผนกอื่นไม่มีทางเข้า/ออก QC", () => {
    const s = starterScene(systemPlanDept("sales")!, []);
    expect(s.edges).toHaveLength(0);
    expect(s.nodes.some((n) => /QC/.test(n.data.label))).toBe(false);
  });
});
