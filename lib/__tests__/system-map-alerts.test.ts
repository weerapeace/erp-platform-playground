import { describe, expect, it } from "vitest";
import { cleanFlowSteps, MAP_STEP, type FlowRule } from "@/lib/flow-steps";
import { EV_DOCS } from "@/lib/doc-events";
import { boxLines, docOfHref, docStep, guessBoxEvent, guessLineEvent, mapAlertState, mapAlertsByEdge, mapAlertsByNode, ruleChannels, actsOf } from "@/lib/system-map-alerts";
import type { FlowScene } from "@/lib/flowchart";

const rule = (p: Partial<FlowRule>): FlowRule => ({
  id: "rule1234", step: "mo", title: "x", auto: { when: { key: "doc_event" }, acts: [{ key: "notify_app" }], status: "live" }, to: { users: [], emails: [] },
  ev: { doc: "mo", kind: "create" }, ...p,
});

describe("system map alerts", () => {
  it("state: live only when on and watching a document event", () => {
    expect(mapAlertState(rule({}))).toBe("live");
    expect(mapAlertState(rule({ ev: undefined }))).toBe("plan");
    expect(mapAlertState(rule({ auto: { acts: [], status: "plan" } }))).toBe("plan");
    expect(mapAlertState(rule({ auto: { acts: [], status: "off" } }))).toBe("off");
  });

  it("groups rules by line of one department, skipping the trash", () => {
    const rs = [rule({ id: "aaaa1", map: { dept: "qc", edge: "e1" } }), rule({ id: "aaaa2", map: { dept: "qc", edge: "e1" } }), rule({ id: "aaaa3", map: { dept: "sales", edge: "e1" } }), rule({ id: "aaaa4", map: { dept: "qc", edge: "e2" }, deleted_at: new Date().toISOString() })];
    const m = mapAlertsByEdge(rs, "qc");
    expect(m.get("e1")?.map((r) => r.id)).toEqual(["aaaa1", "aaaa2"]);
    expect(m.has("e2")).toBe(false);
  });

  it("document → rule step; documents without a workflow step go to the map group", () => {
    expect(docStep("mo")).toBe("mo");
    expect(docStep("iv")).toBe("bill");
    expect(docStep("lv")).toBe(MAP_STEP);
  });

  it("the rule store keeps the line link and the map step", () => {
    const s = cleanFlowSteps({ rules: [rule({ step: MAP_STEP, map: { dept: "hr", edge: "xy-1" } }), rule({ id: "bad00001", map: { dept: "HR!!", edge: "" } as never })] });
    expect(s.rules[0].step).toBe(MAP_STEP);
    expect(s.rules[0].map).toEqual({ dept: "hr", edge: "xy-1" });
    expect(s.rules[1].map).toBeUndefined();
  });

  it("guesses the document from the boxes' pages and a status from the label", () => {
    expect(docOfHref(`${EV_DOCS.qt.href}?x=1`)).toBe("qt");
    const scene = {
      nodes: [
        { id: "a", type: "step", position: { x: 0, y: 0 }, data: { label: "ขาย" } },
        { id: "b", type: "page", position: { x: 0, y: 0 }, data: { label: "ใบเสนอราคา ส่งแล้ว", href: EV_DOCS.qt.href } },
      ],
      edges: [{ id: "e", source: "a", target: "b", sourceHandle: null, targetHandle: null, label: "" }],
    } as unknown as FlowScene;
    const g = guessLineEvent(scene, "e", "sales");
    expect(g.ev).toEqual({ doc: "qt", kind: "status", to: "sent" });
    expect(g.title).toBe("ขาย → ใบเสนอราคา ส่งแล้ว");
    const none = guessLineEvent({ nodes: scene.nodes.map((n) => ({ ...n, data: { label: "x" } })), edges: scene.edges } as unknown as FlowScene, "e", "production");
    expect(EV_DOCS[none.ev.doc].dept).toBe("production");
  });

  it("box alerts: map ref keeps edge or node, grouped apart from line alerts", () => {
    const sc = cleanFlowSteps({ kind: "flow_steps", v: 1, chains: [], rules: [
      rule({ id: "bbbb1", map: { dept: "qc", node: "n1" } }), rule({ id: "bbbb2", map: { dept: "qc", edge: "e1" } }),
      rule({ id: "bbbb3", map: { dept: "qc", edge: "bad id!" } as never }),
    ] });
    expect(sc.rules.find((r) => r.id === "bbbb1")?.map).toEqual({ dept: "qc", node: "n1" });
    expect(sc.rules.find((r) => r.id === "bbbb3")?.map).toBeUndefined();
    expect(mapAlertsByNode(sc.rules, "qc").get("n1")?.map((r) => r.id)).toEqual(["bbbb1"]);
    expect(mapAlertsByEdge(sc.rules, "qc").has("n1")).toBe(false);
    expect(mapAlertsByEdge(sc.rules, "qc").get("e1")?.map((r) => r.id)).toEqual(["bbbb2"]);
  });

  it("box: lists lines in/out (not person lines) and guesses the event from the box page + label", () => {
    const scene = {
      nodes: [
        { id: "a", type: "step", position: { x: 0, y: 0 }, data: { label: "ขาย" } },
        { id: "b", type: "page", position: { x: 0, y: 0 }, data: { label: "ใบเสนอราคา ส่งแล้ว", href: EV_DOCS.qt.href } },
        { id: "c", type: "step", position: { x: 0, y: 0 }, data: { label: "ลูกค้าตอบ" } },
        { id: "p", type: "person", position: { x: 0, y: 0 }, data: { label: "สมชาย" } },
      ],
      edges: [
        { id: "e1", source: "a", target: "b", sourceHandle: null, targetHandle: null, label: "" },
        { id: "e2", source: "b", target: "c", sourceHandle: null, targetHandle: null, label: "" },
        { id: "e3", source: "p", target: "b", sourceHandle: null, targetHandle: null, label: "" },
      ],
    } as unknown as FlowScene;
    expect(boxLines(scene, "b")).toEqual([{ edge: "e1", dir: "in", other: "ขาย" }, { edge: "e2", dir: "out", other: "ลูกค้าตอบ" }]);
    expect(guessBoxEvent(scene, "b", "sales")).toEqual({ ev: { doc: "qt", kind: "status", to: "sent" }, title: "ใบเสนอราคา ส่งแล้ว" });
    expect(EV_DOCS[guessBoxEvent(scene, "a", "production").ev.doc].dept).toBe("production");
  });

  it("channels round-trip", () => {
    expect(ruleChannels({ auto: { acts: actsOf(["discord", "app"]), status: "live" } })).toEqual(["app", "discord"]);
  });
});
