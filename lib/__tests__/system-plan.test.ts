import { describe, expect, it } from "vitest";
import { EMPTY_FLOW_SCENE, mergeFlowScenes, parseFlowScene, shownFlowLabel, type FlowScene } from "@/lib/flowchart";
import { LINE_COLORS, PAGE_MATCH_MIN, applySystemOps, countStates, flowInfoForLabel, nodeState, pageMatchScore, plannedNodes, resolveSystemPlanDept, starterScene, summarizeSystemBoard, systemPlanDept, type PageInfo } from "@/lib/system-plan";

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
    expect(s.nodes.filter((n) => n.type === "page" && n.data.href?.startsWith("/master/qc-inspections"))).toHaveLength(1);
    const green = s.nodes.filter((n) => nodeState(n) === "have");
    expect(green.every((n) => n.type === "page" && !!n.data.href)).toBe(true);   // เขียว = เปิดหน้าได้ทุกกล่อง
    expect(s.nodes.some((n) => /^1. /.test(n.data.label))).toBe(true);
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
  it("จัดการงาน / คอนเทนต์: key เดิม · หน้า Task Manager ขึ้นก่อน", () => {
    const d = systemPlanDept("content")!;
    expect(d.label).toBe("จัดการงาน / คอนเทนต์");
    expect(d.en).toBe("Tasks / Content");
    const s = starterScene(d, [{ href: "/tasks/plan", label: "แผนงาน" }, { href: "/tasks", label: "งานทั้งหมด (Task Manager)" }]);
    const pages = s.nodes.filter((n) => n.type === "page");
    expect(pages[0].data.href).toBe("/tasks");
  });
  it("เครื่องมือกลาง & แอปพนักงาน: 2 กรอบ · ทุกกล่องเขียวเปิดหน้าจริงได้ + มีคำอธิบาย · 2 ภาษา · ไม่ทับกัน", () => {
    const d = systemPlanDept("tools")!;
    expect(d).toBeTruthy();
    const s = starterScene(d, []);
    const zones = s.nodes.filter((n) => n.type === "zone");
    expect(zones.map((z) => z.data.label)).toEqual(["เครื่องมือสั่งงาน / แจ้งเตือน", "แอปที่พนักงานใช้หน้างาน (ใครใช้ ที่ไหน)"]);
    const pages = s.nodes.filter((n) => n.type === "page");
    expect(pages.map((n) => n.data.href)).toEqual(expect.arrayContaining(["/admin/line", "/admin/discord", "/admin/mcp", "/master/ai-office", "/admin/paid-services", "/admin/email-reports", "/admin/platform-email", "/packing", "/scan", "/parts-scan"]));
    expect(pages.every((n) => nodeState(n) === "have" && !!n.data.detail)).toBe(true);
    const boxes = s.nodes.filter((n) => n.type !== "zone");
    const hit = (p: typeof boxes[number], q: typeof boxes[number]) => p.position.x < q.position.x + q.width && q.position.x < p.position.x + p.width && p.position.y < q.position.y + q.height && q.position.y < p.position.y + p.height;
    expect(boxes.some((p, i) => boxes.some((q, j) => i < j && hit(p, q)))).toBe(false);
    // กรอบที่ 2 อยู่ใต้กรอบแรกทั้งกรอบ
    expect(zones[1].position.y).toBeGreaterThanOrEqual(zones[0].position.y + zones[0].height);
    const en = (th: string, e: string) => e;
    expect(s.nodes.some((n) => n.type === "zone" && shownFlowLabel(n.data, en) === "Command & notification tools")).toBe(true);
    expect(shownFlowLabel(s.nodes.find((n) => n.data.href === "/packing")!.data, en)).toBe("Packing (packing app)");
  });
});

describe("ผังเริ่มต้นไม่ซ้อน 2 ชุด (บั๊ก 2026-12-20: แผนกคอนเทนต์ได้ 46 กล่อง ไทย+อังกฤษ)", () => {
  const pages = [{ href: "/tasks", label: "งานทั้งหมด (Task Manager)" }, { href: "/tasks/plan", label: "แผนงาน" }];
  it("สร้าง 2 ครั้ง = id ชุดเดียวกัน (ตายตัวต่อแผนก) · เส้นชี้ id ใหม่ถูก", () => {
    for (const key of ["qc", "content", "tools"]) {
      const d = systemPlanDept(key)!;
      const a = starterScene(d, pages), b = starterScene(d, pages);
      expect(a.nodes.map((n) => n.id)).toEqual(b.nodes.map((n) => n.id));
      expect(a.nodes.every((n) => n.id.startsWith(`s-${key}-`))).toBe(true);
      expect(new Set(a.nodes.map((n) => n.id)).size).toBe(a.nodes.length);
      const ids = new Set(a.nodes.map((n) => n.id));
      expect(a.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
    }
  });
  it("2 หน้าต่างบันทึกผังเริ่มต้นชนกัน → รวมงานแล้วยังมีชุดเดียว", () => {
    const d = systemPlanDept("content")!;
    const mine = starterScene(d, pages), theirs = starterScene(d, pages);
    theirs.nodes[0].data.label = "แผนก จัดการงาน (แก้แล้ว)";   // อีกฝั่งแก้ชื่อไปแล้ว 1 กล่อง
    const merged = mergeFlowScenes(EMPTY_FLOW_SCENE, mine, theirs);
    expect(merged.nodes).toHaveLength(mine.nodes.length);
    expect(merged.edges).toHaveLength(mine.edges.length);
  });
  it("เก็บชื่อไทยเสมอ + คำแปลอังกฤษ · แสดงตามภาษาคนดู · แก้ชื่อแล้วเห็นที่พิมพ์ · บันทึก/โหลดแล้วคำแปลยังอยู่", () => {
    const s = starterScene(systemPlanDept("content")!, pages);
    const hub = s.nodes[0];
    expect(hub.data.label).toMatch(/^แผนก /);
    expect(hub.data.tr?.en).toMatch(/department$/);
    const th = (a: string) => a, en = (_a: string, b: string) => b;
    expect(shownFlowLabel(hub.data, th)).toBe(hub.data.label);
    expect(shownFlowLabel(hub.data, en)).toBe(hub.data.tr!.en);
    expect(shownFlowLabel({ ...hub.data, label: "ชื่อใหม่" }, en)).toBe("ชื่อใหม่");
    expect(s.nodes.filter((n) => /[a-z]{4,} (department|idea)/i.test(n.data.label))).toHaveLength(0);   // ไม่มีชื่ออังกฤษเก็บเป็นชื่อหลัก
    const back = parseFlowScene(JSON.parse(JSON.stringify(s)))!;
    expect(back.nodes[0].data.tr).toEqual(hub.data.tr);
    expect(back.nodes.map((n) => n.id)).toEqual(s.nodes.map((n) => n.id));
  });
});

describe("resolveSystemPlanDept (คำพูด → แผนกของผัง)", () => {
  it("จัดการงาน / tasks / WIP → content · เครื่องมือกลาง / tools / แอปพนักงาน → tools", () => {
    for (const w of ["จัดการงาน", "tasks", "WIP", "งาน wip", "content", "คอนเทนต์"]) expect(resolveSystemPlanDept(w)?.key, w).toBe("content");
    for (const w of ["เครื่องมือกลาง", "tools", "แอปพนักงาน", "ผังแอปพนักงานหน่อย"]) expect(resolveSystemPlanDept(w)?.key, w).toBe("tools");
    expect(resolveSystemPlanDept("พนักงาน")?.key).toBe("hr");
    expect(resolveSystemPlanDept("qc")?.key).toBe("qc");
    expect(resolveSystemPlanDept("อะไรก็ไม่รู้")).toBeUndefined();
  });
});

describe("กล่องชุดใหม่ไม่ทับของเดิม", () => {
  const overlap = (a: { position: { x: number; y: number }; width: number; height: number }, b: typeof a) =>
    a.position.x < b.position.x + b.width && b.position.x < a.position.x + a.width && a.position.y < b.position.y + b.height && b.position.y < a.position.y + a.height;
  it("เพิ่ม 4 กล่องต่อเส้นกัน → วางเป็นก้อนใต้ของเดิม ไม่ทับกันเลย", () => {
    const { refs } = summarizeSystemBoard(scene);
    const hubRef = Object.entries(refs).find(([, id]) => id === "n-hub")![0];
    const r = applySystemOps(scene, [
      { op: "add_node", ref: "new1", kind: "step", label: "A", near: hubRef, side: "r" },
      { op: "add_node", ref: "new2", kind: "todo", label: "B", items: [{ text: "x" }, { text: "y" }], near: "new1", side: "b" },
      { op: "add_node", ref: "new3", kind: "step", label: "C", near: "new2", side: "b" },
      { op: "add_page", ref: "new4", page: "/master/qc-warehouse", near: "new3", side: "b" },
      { op: "connect", from: "new1", to: "new2" }, { op: "connect", from: "new2", to: "new3" }, { op: "connect", from: "new3", to: "new4" },
    ], { by: "x", pageOf });
    const ns = r.scene.nodes;
    expect(ns).toHaveLength(7);
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) expect(overlap(ns[i], ns[j]), `${ns[i].data.label} × ${ns[j].data.label}`).toBe(false);
    const oldBottom = Math.max(...scene.nodes.map((n) => n.position.y + n.height));
    for (const id of r.added) expect(ns.find((n) => n.id === id)!.position.y).toBeGreaterThan(oldBottom);
  });
  it("เพิ่มกล่องเดียว = วางข้างกล่องที่บอกตามเดิม", () => {
    const { refs } = summarizeSystemBoard(scene);
    const hubRef = Object.entries(refs).find(([, id]) => id === "n-hub")![0];
    const r = applySystemOps(scene, [{ op: "add_node", ref: "new1", kind: "step", label: "A", near: hubRef, side: "l" }], { by: "x", pageOf });
    const n = r.scene.nodes.find((x) => x.id === r.added[0])!;
    expect(n.position.x).toBeLessThan(0);
  });
});

describe("pageMatchScore (ค้นหน้าในเมนู)", () => {
  it("ภาษาไทยไม่ต้องติดกันทุกตัว", () => {
    expect(pageMatchScore("รับสินค้าออนไลน์", "รับสินค้าเข้า (ออนไลน์)")).toBeGreaterThanOrEqual(PAGE_MATCH_MIN);
    expect(pageMatchScore("qc", "แผนก QC")).toBe(1);
    expect(pageMatchScore("สแกน", "สถานีสแกน")).toBe(1);
  });
  it("คำที่ไม่เกี่ยวไม่เจอ", () => {
    expect(pageMatchScore("เงินเดือน", "รับสินค้าเข้า (ออนไลน์)")).toBeLessThan(PAGE_MATCH_MIN);
    expect(pageMatchScore("รับสินค้าออนไลน์", "รับสินค้าเข้า")).toBeLessThan(PAGE_MATCH_MIN);
  });
});

describe("สีเส้น", () => {
  const { refs } = summarizeSystemBoard(scene);
  const ref = (id: string) => Object.entries(refs).find(([, v]) => v === id)![0];
  it("เส้นใหม่ในคำสั่งเดียวกัน = สีเดียวกัน · คำสั่งถัดไป = สีใหม่", () => {
    const r1 = applySystemOps(scene, [{ op: "connect", from: ref("n-hub"), to: ref("n-dash") }, { op: "connect", from: ref("n-hub"), to: ref("n-idea") }], { by: "x", pageOf });
    const c1 = r1.scene.edges.map((e) => e.color);
    expect(new Set(c1).size).toBe(1);
    const s2 = summarizeSystemBoard(r1.scene);
    const ref2 = (id: string) => Object.entries(s2.refs).find(([, v]) => v === id)![0];
    const r2 = applySystemOps(r1.scene, [{ op: "connect", from: ref2("n-dash"), to: ref2("n-idea") }], { by: "x", pageOf });
    const fresh = r2.scene.edges.find((e) => r2.newEdges.includes(e.id))!;
    expect(fresh.color).toBeTruthy();
    expect(fresh.color).not.toBe(c1[0]);
  });
  it("สั่งสีเอง + color_line เปลี่ยนสีเส้นเดิม", () => {
    const r1 = applySystemOps(scene, [{ op: "connect", from: ref("n-hub"), to: ref("n-dash"), color: "rose" }], { by: "x", pageOf });
    expect(r1.scene.edges[0].color).toBe(LINE_COLORS.rose);
    const s2 = summarizeSystemBoard(r1.scene);
    const ref2 = (id: string) => Object.entries(s2.refs).find(([, v]) => v === id)![0];
    const r2 = applySystemOps(r1.scene, [{ op: "color_line", from: ref2("n-dash"), to: ref2("n-hub"), color: "cyan" }], { by: "x", pageOf });
    expect(r2.scene.edges[0].color).toBe(LINE_COLORS.cyan);
    expect(r2.lineRecolored).toBe(1);
  });
});

describe("รายละเอียดเส้น/กล่อง (การ์ด ทำงานยังไง)", () => {
  it("connect มี detail/state · เส้นใหม่ไม่บอก state = ตามปลายเส้น · set_detail แก้ทีหลังได้", () => {
    const base = starterScene(systemPlanDept("qc")!, []);
    const pageOf = () => null;
    const r1 = applySystemOps(base, [
      { op: "add_node", ref: "new1", kind: "step", label: "หน้า X", state: "planned", detail: "ยังไม่มี ต้องทำหน้าใหม่" },
      { op: "add_node", ref: "new2", kind: "step", label: "หน้า Y", state: "have" },
      { op: "connect", from: "new1", to: "new2", label: "ไป", detail: "สแกนแล้วไป Y" },
    ], { by: "t", pageOf });
    const n1 = r1.scene.nodes.find((n) => n.id === r1.newRefs!.new1)!;
    expect(n1.data.detail).toBe("ยังไม่มี ต้องทำหน้าใหม่");
    const e = r1.scene.edges.find((x) => r1.newEdges.includes(x.id))!;
    expect(e.detail).toBe("สแกนแล้วไป Y");
    expect(e.state).toBe("planned");   // ปลายข้างหนึ่งยังไม่มี
    const s2 = summarizeSystemBoard(r1.scene);
    const ref = (id: string) => Object.entries(s2.refs).find(([, v]) => v === id)![0];
    const r2 = applySystemOps(r1.scene, [
      { op: "set_detail", from: ref(e.source), to: ref(e.target), state: "have" },
      { op: "set_detail", node: ref(n1.id), detail: "" },
    ], { by: "t", pageOf });
    expect(r2.scene.edges.find((x) => x.id === e.id)!.state).toBe("have");
    expect(r2.scene.nodes.find((n) => n.id === n1.id)!.data.detail).toBeUndefined();
    expect(r2.detailChanged).toBe(2);
    // เก็บผ่าน parse ได้ (บันทึกแล้วไม่หาย)
    const again = parseFlowScene({ ...r2.scene, kind: "flowchart" })!;
    expect(again.edges.find((x) => x.id === e.id)!.state).toBe("have");
    expect(again.edges.find((x) => x.id === e.id)!.detail).toBe("สแกนแล้วไป Y");
  });
  it("กล่องจากผังงานกลาง → หาคำอธิบายได้จากชื่อ (ตัดเลขนำหน้า/วงเล็บท้าย)", () => {
    expect(flowInfoForLabel("3. รับเข้าออนไลน์ผ่าน QC (พนักงานกรอกทาง LINE)")?.key).toBe("XQ1");
    expect(flowInfoForLabel("กล่องที่ไม่มีในผังงาน")).toBeNull();
    const s = starterScene(systemPlanDept("qc")!, []);
    expect(s.nodes.some((n) => !!n.data.detail)).toBe(true);
  });
});
