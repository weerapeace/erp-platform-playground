import { describe, expect, it } from "vitest";
import { DEFAULT_ACTION_KINDS, actionData, actionView, applyActionKinds, insertOnEdge } from "@/lib/action-kinds";
import { cleanFileKinds, readFileKindSet, stillIconValue } from "@/lib/file-kinds";
import { flowSceneToHtml } from "@/components/flowchart-board/export-html";
import { flowSceneToHtml } from "@/components/flowchart-board/export-html";
import { actionNodeSize, isIconValue, makeFlowNode, parseFlowScene, type FlowScene, type FlowSceneNode } from "@/lib/flowchart";
import { erpIconDef } from "@/lib/erp-icons";
import { LOTTIE_OSS } from "@/lib/lottie-oss";

const th = (a: string) => a;
const en = (_: string, b: string) => b;
const retouch = DEFAULT_ACTION_KINDS[0];
const node = (id: string, x: number, y = 0, w = 100, h = 60): FlowSceneNode => ({ id, type: "step", position: { x, y }, width: w, height: h, data: { label: id } });
const edge = (id: string, source: string, target: string, x: object = {}) => ({ id, source, target, sourceHandle: "r", targetHandle: "l", label: "", ...x });
const scene = (nodes: FlowSceneNode[], edges: FlowScene["edges"] = []): FlowScene => ({ kind: "flowchart", v: 1, nodes, edges });

describe("กล่องงาน", () => {
  it("ชุดเริ่มต้นใช้ได้ทุกตัว + ไอคอนมีจริง ทั้งตัวขยับและตัวนิ่ง", () => {
    expect(cleanFileKinds(DEFAULT_ACTION_KINDS, DEFAULT_ACTION_KINDS)).toEqual(DEFAULT_ACTION_KINDS);
    expect(readFileKindSet(null, DEFAULT_ACTION_KINDS).kinds.map((k) => k.key)).toContain("other");
    const lt = new Set(LOTTIE_OSS.map((x) => x.key));
    for (const k of DEFAULT_ACTION_KINDS) {
      expect(isIconValue(k.icon)).toBe(true);
      expect(lt.has(k.icon.replace("a:lt-", "").split("#")[0]), k.icon).toBe(true);
      const still = stillIconValue(k.icon, (x) => !!erpIconDef(x));
      expect(still.startsWith("i:file-text"), k.icon).toBe(false);
    }
  });
  it("เก็บ-โหลดกลับครบ · ค่าแปลกถูกตัด", () => {
    const n = makeFlowNode("action", { x: 0, y: 0 }, th, actionData(retouch, "ไดคัท"));
    const s = parseFlowScene(JSON.parse(JSON.stringify(scene([n]))))!;
    expect(s.nodes[0]).toMatchObject({ type: "action", data: { act: "retouch", kindLabel: "แต่งรูป", label: "ไดคัท", icon: retouch.icon } });
    expect(parseFlowScene(scene([{ ...n, data: { label: "x", act: "A B<" } }]))!.nodes[0].data).toEqual({ label: "x" });
  });
  it("เปลี่ยนชื่องานในชุด → กล่องตาม · ชื่อที่ตั้งเองคงไว้ · งานหาย = สำเนา", () => {
    const d = { label: "ไดคัท", act: "retouch", kindLabel: "แต่งรูป", icon: retouch.icon };
    expect(actionView(d, [{ ...retouch, name: "รีทัช" }], th)).toEqual({ title: "รีทัช", own: "ไดคัท", icon: retouch.icon });
    expect(actionView(d, DEFAULT_ACTION_KINDS, en).title).toBe("Retouch");
    expect(actionView(d, [], th).title).toBe("แต่งรูป");
  });
  it("บันทึกเป็นรูป: ชื่อใหม่ไม่กลายเป็นชื่อที่ตั้งเอง · ไม่มีโค้ดหลุด", () => {
    const n = makeFlowNode("action", { x: 0, y: 0 }, th, actionData(retouch));
    const one = flowSceneToHtml(applyActionKinds(scene([n]), [{ ...retouch, name: "รีทัช" }], th)).html;
    expect(one).toContain("รีทัช"); expect(one).not.toContain("แต่งรูป");
    const own = { ...n, data: { ...n.data, label: "<b>ลอง" } };
    const two = flowSceneToHtml(applyActionKinds(scene([own]), DEFAULT_ACTION_KINDS, th)).html;
    expect(two).toContain("แต่งรูป"); expect(two).toContain("&lt;b&gt;ลอง");
  });
  it("กว้างตามข้อความแต่ไม่เกินเพดาน", () => {
    expect(actionNodeSize("สั้น").w).toBe(180);
    expect(actionNodeSize("ก".repeat(90)).w).toBe(320);
  });
});

describe("แทรกงานกลางเส้น", () => {
  const act = { id: "N", width: 180, height: 60 };
  it("ที่ไม่พอ = ดันกล่องปลายทางและตัวที่ตามหลัง · ต้นทางไม่ขยับ · ลูปกลับไม่ดันต้นทาง", () => {
    const s = scene([node("a", 0), node("b", 160), node("c", 320), node("z", 0, 400)], [edge("e1", "a", "b", { label: "ใช่", color: "#ff0000", shape: "curve", bend: { x: 1, y: 1 } }), edge("e2", "b", "c"), edge("e3", "c", "a")]);
    const r = insertOnEdge(s, "e1", act, { x: 0, y: 0 })!;
    expect(Object.keys(r.moved).sort()).toEqual(["b", "c"]);
    const gap = r.moved.b.x - 100;
    expect(gap).toBeGreaterThanOrEqual(180 + 100);
    expect(r.moved.c.x - 320).toBe(r.moved.b.x - 160);
    expect(r.center).toEqual({ x: 100 + gap / 2, y: 30 });
    expect(r.edges[0]).toMatchObject({ id: "e1", source: "a", target: "N", targetHandle: "l", label: "ใช่", color: "#ff0000", shape: "curve" });
    expect(r.edges[0].bend).toBeUndefined();
    expect(r.edges[1]).toMatchObject({ source: "N", sourceHandle: "r", target: "b", targetHandle: "l", label: "", color: "#ff0000", shape: "curve" });
  });
  it("ที่พอ = ไม่มีใครขยับ · แนวตั้ง/ย้อนซ้ายใช้ด้านถูก", () => {
    expect(insertOnEdge(scene([node("a", 0), node("b", 600)], [edge("e", "a", "b")]), "e", act, { x: 0, y: 0 })!.moved).toEqual({});
    const v = insertOnEdge(scene([node("a", 0), node("b", 0, 100)], [edge("e", "a", "b", { sourceHandle: "b", targetHandle: "t" })]), "e", act, { x: 0, y: 0 })!;
    expect(v.edges[0].targetHandle).toBe("t"); expect(v.edges[1].sourceHandle).toBe("b"); expect(v.moved.b.x).toBe(0);
    const l = insertOnEdge(scene([node("a", 200), node("b", 0)], [edge("e", "a", "b")]), "e", act, { x: 0, y: 0 })!;
    expect(l.moved.b.x).toBeLessThan(0); expect(l.center.x).toBeLessThan(200);
  });
  it("ปลายเส้นเป็นกล่องระบบ = วางตรงจุดที่กด · ไม่เจอเส้น = null", () => {
    const s = scene([node("a", 0)], [edge("e", "a", "sys:x")]);
    expect(insertOnEdge(s, "e", act, { x: 50, y: 70 })).toMatchObject({ center: { x: 50, y: 70 }, moved: {} });
    expect(insertOnEdge(s, "nope", act, { x: 0, y: 0 })).toBeNull();
  });

  it("พิมพ์/บันทึกรูป มีชื่องาน ชื่อใต้งาน และรูปทรงแคปซูล", () => {
    const n = makeFlowNode("action", { x: 0, y: 0 }, th, actionData(retouch, "ไดคัท"));
    const { html } = flowSceneToHtml({ nodes: [n], edges: [] } as unknown as FlowScene);
    expect(html).toContain("แต่งรูป"); expect(html).toContain("ไดคัท"); expect(html).toContain("999px");
  });
});
