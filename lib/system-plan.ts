/**
 * 🧭 ผังวางแผนระบบ (กติกากลาง · pure ไม่มี React/เซิร์ฟเวอร์) — เจ้าของเลือก 2026-12-20 แบบ A + ข้อเสนอ 1-6
 *   "คุยในแชต (Claude / ChatGPT / เสียง) แล้วผังแผนกขึ้นบนหน้าเว็บสด ๆ · บอกด้วยว่าอันไหนมีแล้วในระบบ อันไหนยังไม่มี"
 *
 * กระดาน = ของกลาง FlowchartBoard (ฉาก kind "flowchart") เก็บที่ erp_canvas_sketches entity "system_plan" / <แผนก>
 *   แผนก = lib/dept-status DEPARTMENTS (ชุดเดียวกับหน้าสถานะแผนก + เครื่องมือ open_dashboard)
 * ความหมายสีของกล่อง (ป้ายบนหน้าเว็บอ่านจากที่นี่ที่เดียว):
 *   มีแล้ว   = กล่อง "หน้าใน ERP" (ลิงก์หน้าจริง) หรือกล่องสีเขียว (emerald)
 *   ยังไม่มี = กล่องสีเหลือง (amber) — ข้อเสนอ / สิ่งที่อยากทำ
 *   กำลังทำ / เสร็จ = สถานะงานของกล่อง (data.status) — "ทำเป็นงาน" แล้วขึ้นกำลังทำ
 * คำสั่งแก้ผัง = ภาษาคำสั่งเดียวกับ "สั่งกระดานด้วยเสียง" (lib/flowchart-voice) + 2 คำสั่งเพิ่ม: add_page · set_state
 * ใช้ที่: lib/system-plan-server · lib/mcp/erp-system-plan-tools-server · app/tasks/system-map · เทสต์ lib/__tests__/system-plan.test.ts
 * doc: docs/system-plan.md
 */
import { DEPARTMENTS, type DeptDef } from "@/lib/dept-status";
import { FLOW_KIND_META, makeFlowNode, nodeColor, snap, cleanDetail, isEdgeState, type FlowColor, type FlowEdgeState, type FlowScene, type FlowSceneEdge, type FlowSceneNode, type FlowSide } from "@/lib/flowchart";
import { applyBoardOps, arrangePositions, normalizeBoardOps, summarizeBoard, type BoardApplyResult, type BoardSummary } from "@/lib/flowchart-voice";
import { FLOW_EDGES } from "@/lib/flow-map";
import { QC_FLOW_PATHS } from "@/lib/qc-flow";

export const SYSTEM_PLAN_ENTITY = "system_plan";
/** ที่เก็บ "ก่อนแก้" ของการแก้จากแชต (ย้อนกลับ) — แถวเดียวต่อแผนก ใน erp_canvas_sketches */
export const SYSTEM_PLAN_UNDO_ENTITY = "system_plan_undo";
export const SYSTEM_PLAN_UNDO_MAX = 15;
export const SYSTEM_PLAN_PATH = "/tasks/system-map";

/** แผนกที่มีผัง (ไม่รวมกระดานงาน WIP ซึ่งเป็นรายการงาน ไม่ใช่ระบบ) */
export const SYSTEM_PLAN_DEPTS: DeptDef[] = DEPARTMENTS.filter((d) => d.key !== "production-wip");
/** ผังเริ่มต้นที่ Claude ร่างให้ก่อน (ข้อเสนอ 5) */
export const STARTER_DEPTS = ["qc", "production", "sales", "purchasing", "stock"] as const;
export const isSystemPlanDept = (v: unknown): v is string => typeof v === "string" && SYSTEM_PLAN_DEPTS.some((d) => d.key === v);
export const systemPlanDept = (k: string): DeptDef | undefined => SYSTEM_PLAN_DEPTS.find((d) => d.key === k);
export const systemPlanPath = (dept: string) => `${SYSTEM_PLAN_PATH}?dept=${encodeURIComponent(dept)}`;

// ── สถานะของกล่อง ──
export type NodeState = "have" | "planned" | "doing" | "done" | "other";
export const HAVE_COLOR: FlowColor = "emerald";
export const PLANNED_COLOR: FlowColor = "amber";
export const STATE_META: Record<Exclude<NodeState, "other">, { th: string; en: string }> = {
  have: { th: "มีแล้วในระบบ", en: "Already in the ERP" },
  planned: { th: "ยังไม่มี / ข้อเสนอ", en: "Not built yet / idea" },
  doing: { th: "กำลังทำ", en: "In progress" },
  done: { th: "ทำเสร็จแล้ว", en: "Done" },
};
const NO_STATE_KINDS = new Set(["zone", "text", "note", "start"]);

export function nodeState(n: Pick<FlowSceneNode, "type" | "data">): NodeState {
  if (NO_STATE_KINDS.has(n.type)) return "other";
  if (n.data.status === "done") return "done";
  if (n.data.status === "doing") return "doing";
  if (n.type === "page" && n.data.href) return "have";
  const c = nodeColor(n.type, n.data);
  if (c === HAVE_COLOR && n.type !== "page") return "have";
  if (c === PLANNED_COLOR) return "planned";
  return "other";
}

export function countStates(nodes: Pick<FlowSceneNode, "type" | "data">[]): Record<Exclude<NodeState, "other">, number> {
  const out = { have: 0, planned: 0, doing: 0, done: 0 };
  for (const n of nodes) { const s = nodeState(n); if (s !== "other") out[s]++; }
  return out;
}

/** หน้าใน ERP ที่ตรวจแล้วว่ามีจริง (จากเมนูกลาง) */
export type PageInfo = { href: string; label: string; app?: string; appName?: string; icon?: string | null };

/** เปลี่ยนกล่องให้เป็นสถานะที่ต้องการ (แก้ในตัว) — have + page = เปลี่ยนเป็นกล่อง "หน้าใน ERP" ลิงก์หน้าจริง */
export function setNodeState(n: FlowSceneNode, state: Exclude<NodeState, "other">, page?: PageInfo | null): void {
  if (state === "have" && page) {
    const keepLabel = n.data.label?.trim();
    n.type = "page";
    n.width = Math.max(n.width, FLOW_KIND_META.page.w); n.height = Math.max(n.height, FLOW_KIND_META.page.h);
    n.data = { label: keepLabel || page.label, href: page.href, ...(page.app ? { app: page.app } : {}), ...(page.appName ? { appName: page.appName } : {}), ...(page.icon ? { icon: page.icon } : {}) };
    return;
  }
  if (state === "have" || state === "planned") {
    delete n.data.status; delete n.data.fill; delete n.data.stroke;
    if (n.type !== "page") n.data.color = state === "have" ? HAVE_COLOR : PLANNED_COLOR;
    return;
  }
  n.data.status = state;
}

// ── คำสั่งแก้ผัง (คำสั่งเสียงเดิม + 2 คำสั่งของผังระบบ) ──
export type SystemOpExtra =
  | { op: "add_page"; ref: string; page: string; label?: string; near?: string; side?: FlowSide }
  | { op: "set_state"; node: string; state: Exclude<NodeState, "other">; page?: string }
  | { op: "color_line"; from: string; to: string; color: LineColor }
  | { op: "set_detail"; node?: string; from?: string; to?: string; detail?: string; state?: FlowEdgeState };
export const SYSTEM_OP_LIMIT = 40;

// ── สีเส้น (เจ้าของสั่ง 2026-12-20 "เส้นพันกันเละ อยากให้คนละสี") — เส้นที่วาดในคำสั่งเดียวกัน = สายเดียวกัน = สีเดียวกัน ──
export const LINE_COLORS = { blue: "#2563eb", emerald: "#059669", violet: "#7c3aed", rose: "#e11d48", amber: "#d97706", cyan: "#0891b2", pink: "#db2777", slate: "#475569" } as const;
export type LineColor = keyof typeof LINE_COLORS;
export const isLineColor = (v: unknown): v is LineColor => typeof v === "string" && Object.prototype.hasOwnProperty.call(LINE_COLORS, v);
/** สีถัดไปที่ผังยังใช้น้อยสุด (เรียงตามลำดับ) — สายใหม่ไม่ซ้ำสีสายเดิม */
export function nextLineColor(edges: FlowSceneEdge[]): string {
  const used = new Map<string, number>();
  for (const e of edges) if (e.color) used.set(e.color.toLowerCase(), (used.get(e.color.toLowerCase()) ?? 0) + 1);
  const list = Object.values(LINE_COLORS) as string[];
  return list.reduce((best, c) => ((used.get(c) ?? 0) < (used.get(best) ?? 0) ? c : best), list[0]);
}

export type SystemApplyResult = BoardApplyResult & { notes: string[]; badPages: string[]; stateChanged: string[]; lineRecolored?: number; detailChanged?: number };

/** เส้นนี้มีจริงหรือยัง: ตั้งไว้ = ตามนั้น · ไม่ได้ตั้ง = ปลายข้างใดยังไม่มี (เหลือง) → ยังไม่มี · ทั้งคู่มีแล้ว → มีแล้ว */
export function lineState(e: FlowSceneEdge, nodes: FlowSceneNode[]): FlowEdgeState {
  if (e.state) return e.state;
  const st = (id: string) => { const n = nodes.find((x) => x.id === id); return n ? nodeState(n) : "other"; };
  return st(e.source) === "planned" || st(e.target) === "planned" ? "planned" : "have";
}

/** กล่องที่มาจากผังงานกลาง (lib/flow-map) — หาจากชื่อกล่อง (ตัดเลขนำหน้า "1. " และวงเล็บท้าย) → คำอธิบายของทางนั้น */
export function flowInfoForLabel(label: string): { key: string; title: string; detail: string; warn?: string } | null {
  const clean = (v: string) => v.replace(/^\s*\d+\.\s*/, "").replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
  const want = clean(label);
  if (!want) return null;
  for (const [key, e] of Object.entries(FLOW_EDGES)) {
    const names = [e.title, e.label?.th, e.label?.en].filter(Boolean).map((x) => clean(String(x)));
    if (names.includes(want)) return { key, title: e.title, detail: e.detail ?? "", ...(e.warn ? { warn: e.warn } : {}) };
  }
  return null;
}

const str = (v: unknown, n = 200) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/**
 * ใช้คำสั่งกับผัง: แปลง add_page → add_node ก่อน (ให้กระดานหาที่วางเอง) → normalizeBoardOps ตรวจทุกค่า
 * → applyBoardOps → แต่งกล่องหน้าใน ERP + set_state ทีหลัง · add_node มี state ได้ (have / planned)
 * pageOf = ตรวจลิงก์หน้าจริง (ฝั่งเซิร์ฟเวอร์ส่งตัวค้นเมนูเข้ามา) · หน้าที่หาไม่เจอ = กล่องเหลือง "ยังไม่มี" + จดใน badPages
 */
export function applySystemOps(
  scene: FlowScene, rawOps: unknown, opts: { by: string; pageOf: (href: string) => PageInfo | null; t?: (th: string, en: string) => string },
): SystemApplyResult {
  const { summary, refs } = summarizeBoard(scene);
  const list = (Array.isArray(rawOps) ? rawOps : []).slice(0, SYSTEM_OP_LIMIT);
  const pageRefs = new Map<string, string>();         // new3 → /master/qc-warehouse
  const stateRefs = new Map<string, Exclude<NodeState, "other">>();   // ref ใหม่ที่ขอสถานะตอนสร้าง
  const later: Extract<SystemOpExtra, { op: "set_state" }>[] = [];
  const boardOps: unknown[] = [];
  const lineColors: { from: string; to: string; color?: string; detail?: string; state?: FlowEdgeState }[] = [];   // connect มีสี/รายละเอียด · color_line · set_detail เส้น
  const boxDetails: { ref: string; detail: string }[] = [];   // add_node detail · set_detail กล่อง
  for (const v of list) {
    const o = (v ?? {}) as Record<string, unknown>;
    if (o.op === "color_line") {
      const from = str(o.from, 10), to = str(o.to, 10);
      if (from && to && isLineColor(o.color)) lineColors.push({ from, to, color: LINE_COLORS[o.color] });
      continue;
    }
    if (o.op === "set_detail") {
      const detail = typeof o.detail === "string" ? cleanDetail(o.detail) : undefined;
      if (o.node) { if (detail !== undefined) boxDetails.push({ ref: str(o.node, 10), detail }); continue; }
      const from = str(o.from, 10), to = str(o.to, 10);
      if (from && to && (detail !== undefined || isEdgeState(o.state))) lineColors.push({ from, to, ...(detail !== undefined ? { detail } : {}), ...(isEdgeState(o.state) ? { state: o.state } : {}) });
      continue;
    }
    if (o.op === "connect" && (isLineColor(o.color) || cleanDetail(o.detail) || isEdgeState(o.state)))
      lineColors.push({ from: str(o.from, 10), to: str(o.to, 10), ...(isLineColor(o.color) ? { color: LINE_COLORS[o.color] } : {}), ...(cleanDetail(o.detail) ? { detail: cleanDetail(o.detail) } : {}), ...(isEdgeState(o.state) ? { state: o.state } : {}) });
    if (o.op === "add_node" && cleanDetail(o.detail)) boxDetails.push({ ref: str(o.ref, 10), detail: cleanDetail(o.detail) });
    if (o.op === "add_page") {
      const ref = str(o.ref, 10), page = str(o.page, 300);
      if (!ref || !page) continue;
      pageRefs.set(ref, page);
      boardOps.push({ op: "add_node", ref, kind: "step", label: str(o.label) || page, near: o.near, side: o.side });
      continue;
    }
    if (o.op === "set_state") {
      const state = o.state;
      if (state !== "have" && state !== "planned" && state !== "doing" && state !== "done") continue;
      later.push({ op: "set_state", node: str(o.node, 10), state, ...(str(o.page, 300) ? { page: str(o.page, 300) } : {}) });
      continue;
    }
    if (o.op === "add_node" && (o.state === "have" || o.state === "planned")) stateRefs.set(str(o.ref, 10), o.state);
    boardOps.push(o);
  }
  const norm = normalizeBoardOps({ ops: boardOps }, summary);
  // ตำแหน่งกลาง (กระดานว่าง) — ใต้ของเดิม
  const center = scene.nodes.length
    ? { x: snap(Math.max(...scene.nodes.map((n) => n.position.x + n.width)) + 200), y: snap(Math.min(...scene.nodes.map((n) => n.position.y)) + 200) }
    : { x: 0, y: 0 };
  const r = applyBoardOps(scene, norm.ops, refs, { by: opts.by, center, t: opts.t });
  const notes: string[] = [], badPages: string[] = [], stateChanged: string[] = [];
  const nodes = r.scene.nodes;
  const byRef = (ref: string): FlowSceneNode | undefined => {
    const id = refs.nodes[ref] ?? r.newRefs?.[ref];
    return id ? nodes.find((n) => n.id === id) : undefined;
  };
  for (const [ref, href] of pageRefs) {
    const n = byRef(ref); if (!n) continue;
    const info = opts.pageOf(href);
    if (info) setNodeState(n, "have", info);
    else { setNodeState(n, "planned"); badPages.push(href); }
  }
  for (const [ref, st] of stateRefs) { const n = byRef(ref); if (n && !pageRefs.has(ref)) setNodeState(n, st); }
  for (const s of later) {
    const n = byRef(s.node);
    if (!n) { notes.push(`skip set_state ${s.node} (no such box)`); continue; }
    if (s.state === "have" && s.page) {
      const info = opts.pageOf(s.page);
      if (!info) { badPages.push(s.page); notes.push(`${s.node}: page ${s.page} not found in the ERP menu — left as is`); continue; }
      setNodeState(n, "have", info);
    } else setNodeState(n, s.state);
    stateChanged.push(n.id);
    if (!r.added.includes(n.id) && !r.changed.includes(n.id)) r.changed.push(n.id);
  }
  if (norm.dropped) notes.push(`${norm.dropped} command(s) were not understood and skipped`);
  placeNewBlock(nodes, r.scene.edges, r.added);
  // สีเส้น: ที่สั่งสีมา → ใส่ตามนั้น · เส้นใหม่ที่ไม่ได้สั่งสี → สีเดียวกันทั้งชุด (สีที่ผังใช้น้อยสุด)
  const edges = r.scene.edges;
  const idOf = (ref: string) => refs.nodes[ref] ?? r.newRefs?.[ref] ?? null;
  const colored = new Set<string>();
  let detailChanged = 0;
  for (const lc of lineColors) {
    const a = idOf(lc.from), b = idOf(lc.to);
    if (!a || !b) { notes.push(`skip line ${lc.from}→${lc.to} (no such box)`); continue; }
    const hit = edges.filter((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a));
    if (!hit.length) { notes.push(`no line between ${lc.from} and ${lc.to}`); continue; }
    for (const e of hit) {
      if (lc.color) { e.color = lc.color; colored.add(e.id); }
      if (lc.detail !== undefined) { if (lc.detail) e.detail = lc.detail; else delete e.detail; }
      if (lc.state) e.state = lc.state;
      if ((lc.detail !== undefined || lc.state) && !r.newEdges.includes(e.id)) detailChanged++;
    }
  }
  for (const bd of boxDetails) {
    const n = byRef(bd.ref);
    if (!n) { notes.push(`skip detail ${bd.ref} (no such box)`); continue; }
    if (bd.detail) n.data.detail = bd.detail; else delete n.data.detail;
    if (!r.added.includes(n.id)) { detailChanged++; if (!r.changed.includes(n.id)) r.changed.push(n.id); }
  }
  // เส้นใหม่ที่ไม่ได้บอกว่ามีจริงไหม → ตามปลายเส้น (ปลายเหลือง = ยังไม่มี = เส้นประ)
  for (const e of edges) if (r.newEdges.includes(e.id) && !e.state) e.state = lineState(e, nodes);
  const plain = edges.filter((e) => r.newEdges.includes(e.id) && !colored.has(e.id));
  if (plain.length) { const c = nextLineColor(edges.filter((e) => !plain.includes(e))); for (const e of plain) e.color = c; }
  const lineRecolored = [...colored].filter((id) => !r.newEdges.includes(id)).length;
  return { ...r, scene: { ...r.scene, nodes, edges }, notes, badPages, stateChanged, lineRecolored, detailChanged, skipped: r.skipped + norm.dropped };
}

const BLOCK_GAP_Y = 160;
/**
 * กล่องใหม่ตั้งแต่ 2 กล่องในคำสั่งเดียว → จัดเป็นก้อน (เรียงตามเส้น ซ้าย→ขวา) แล้ววางใต้ของเดิมทั้งหมด
 * กันกล่องไปแทรกช่องว่างระหว่างเส้น/กรอบโซนแล้วทับกัน (เจ้าของสั่ง 2026-12-20) · กล่องเดียว = ให้กระดานหาที่ข้างกล่องเดิมตามปกติ
 * มีกรอบโซนในก้อน = คงตำแหน่งในก้อนตามที่กระดานวาง แค่ย้ายทั้งก้อน (กล่องยังอยู่ในกรอบ)
 */
export function placeNewBlock(nodes: FlowSceneNode[], edges: FlowSceneEdge[], added: string[]): void {
  const addedSet = new Set(added);
  const block = nodes.filter((n) => addedSet.has(n.id));
  const old = nodes.filter((n) => !addedSet.has(n.id));
  if (block.length < 2 || !old.length) return;
  if (!block.some((n) => n.type === "zone")) {
    const order = new Map(added.map((id, i) => [id, i]));
    const pos = arrangePositions(block.map((n) => ({ id: n.id, w: n.width, h: n.height, x: order.get(n.id) ?? 0, y: order.get(n.id) ?? 0 })), edges, "row");
    for (const n of block) { const p = pos.get(n.id); if (p) n.position = p; }
  }
  const bx = Math.min(...block.map((n) => n.position.x)), by = Math.min(...block.map((n) => n.position.y));
  const ox = snap(Math.min(...old.map((n) => n.position.x)));
  const oy = snap(Math.max(...old.map((n) => n.position.y + n.height)) + BLOCK_GAP_Y);
  for (const n of block) n.position = { x: snap(n.position.x - bx + ox), y: snap(n.position.y - by + oy) };
}

/** สรุปผังให้ AI อ่าน: ชื่อเล่น b1… + สถานะ + ลิงก์หน้าจริง (เส้น = ชื่อเล่น) */
export function summarizeSystemBoard(scene: FlowScene): { summary: BoardSummary; states: Record<string, { state: NodeState; href?: string }>; refs: Record<string, string> } {
  const { summary, refs } = summarizeBoard(scene);
  const states: Record<string, { state: NodeState; href?: string }> = {};
  for (const s of summary.nodes) {
    const n = scene.nodes.find((x) => x.id === refs.nodes[s.ref]);
    if (n) states[s.ref] = { state: nodeState(n), ...(n.type === "page" && n.data.href ? { href: n.data.href } : {}) };
  }
  return { summary, states, refs: refs.nodes };
}

/** กล่องที่ยังไม่มี (เหลือง) — รายการ "ทำเป็นงาน" ข้างผัง */
export const plannedNodes = (scene: FlowScene): FlowSceneNode[] => scene.nodes.filter((n) => nodeState(n) === "planned");

// ── ผังเริ่มต้น (ข้อเสนอ 5) — จากเมนูจริงของแผนก + ทางเข้า–ออก QC จากทะเบียนผังกลาง ──
type StarterPage = { href: string; label: string; app?: string; appName?: string; icon?: string | null };
const PAGE_W = FLOW_KIND_META.page.w, PAGE_H = FLOW_KIND_META.page.h, GAP = 40, COLS = 3;

function zoneAround(label: string, color: FlowColor, inner: FlowSceneNode[], t: (th: string, en: string) => string): FlowSceneNode {
  const x0 = Math.min(...inner.map((n) => n.position.x)) - 40, y0 = Math.min(...inner.map((n) => n.position.y)) - 64;
  const x1 = Math.max(...inner.map((n) => n.position.x + n.width)) + 40, y1 = Math.max(...inner.map((n) => n.position.y + n.height)) + 40;
  const z = makeFlowNode("zone", { x: 0, y: 0 }, t, { label, color });
  z.position = { x: snap(x0), y: snap(y0) }; z.width = snap(x1 - x0); z.height = snap(y1 - y0);
  return z;
}

/**
 * ผังเริ่มต้นของแผนก: กล่องชื่อแผนกตรงกลาง · กรอบ "มีแล้วในระบบ" = หน้าในเมนูของแผนก (กล่องหน้าใน ERP ลิงก์จริง)
 * QC เพิ่มกรอบ "ของเข้า QC" / "ของออก QC" (ชื่อทางจากทะเบียน lib/flow-map ตัวเดียวกับการ์ดบนแดชบอร์ด QC) + กล่องข้อเสนอว่าง 1 กล่อง
 */
export function starterScene(dept: DeptDef, pages: StarterPage[], t: (th: string, en: string) => string = (th) => th): FlowScene {
  const nodes: FlowSceneNode[] = [];
  const edges: FlowSceneEdge[] = [];
  const hub = makeFlowNode("start", { x: 0, y: 0 }, t, { label: t(`แผนก ${dept.label}`, `${dept.en} department`), color: "violet" });
  hub.position = { x: 0, y: 0 };
  nodes.push(hub);
  // หน้าในเมนู (สูงสุด 24 หน้า) — ใต้กล่องแผนก
  const list = pages.slice(0, 24);
  const pageNodes = list.map((p, i) => {
    const n = makeFlowNode("page", { x: 0, y: 0 }, t, { label: p.label, href: p.href, ...(p.app ? { app: p.app } : {}), ...(p.appName ? { appName: p.appName } : {}), ...(p.icon ? { icon: p.icon } : {}) });
    const totalW = Math.min(list.length, COLS) * PAGE_W + (Math.min(list.length, COLS) - 1) * GAP;
    n.position = { x: snap(hub.position.x + hub.width / 2 - totalW / 2 + (i % COLS) * (PAGE_W + GAP)), y: snap(240 + Math.floor(i / COLS) * (PAGE_H + GAP)) };
    return n;
  });
  if (pageNodes.length) {
    nodes.push(zoneAround(t("มีแล้วในระบบ (หน้าในเมนู)", "Already in the ERP (menu pages)"), HAVE_COLOR, pageNodes, t), ...pageNodes);
  }
  if (dept.key === "qc") {
    const box = (label: string, x: number, y: number, color: FlowColor) => {
      const n = makeFlowNode("step", { x: 0, y: 0 }, t, { label, color });
      n.position = { x: snap(x), y: snap(y) }; return n;
    };
    const ins = QC_FLOW_PATHS.filter((p) => p.dir === "in"), outs = QC_FLOW_PATHS.filter((p) => p.dir === "out");
    const lbl = (edge: string) => { const l = FLOW_EDGES[edge]?.label; return l ? t(l.th, l.en) : edge; };
    // กล่องเขียวต้องกดเปิดหน้าจริงได้เสมอ (เจ้าของสั่ง 2026-12-20) · เลขนำหน้า = นับได้ว่ามีกี่ทาง
    const pathPage = (p: (typeof QC_FLOW_PATHS)[number]): PageInfo => (p.go.to === "online" ? { href: "/master/online-receive", label: t("รับสินค้าเข้า (ออนไลน์)", "Online receive") } : { href: "/master/qc-warehouse", label: t("แผนก QC", "QC department") });
    const asPage = (n: FlowSceneNode, p: (typeof QC_FLOW_PATHS)[number]) => { setNodeState(n, "have", pathPage(p)); const d = cleanDetail(FLOW_EDGES[p.edge]?.detail); if (d) n.data.detail = d; return n; };
    const inNodes = ins.map((p, i) => asPage(box(`${i + 1}. ${lbl(p.edge)}`, -560, -200 + i * 100, HAVE_COLOR), p));
    const outNodes = outs.map((p, i) => asPage(box(`${i + 1}. ${lbl(p.edge)}`, 560, -200 + i * 100, HAVE_COLOR), p));
    nodes.push(zoneAround(t(`ของเข้า QC · ${ins.length} ทาง`, `Into QC · ${ins.length} ways`), "blue", inNodes, t), ...inNodes, zoneAround(t(`ของออก QC · ${outs.length} ทาง`, `Out of QC · ${outs.length} ways`), "blue", outNodes, t), ...outNodes);
    for (const n of inNodes) edges.push({ id: `e-in-${n.id}`, source: n.id, target: hub.id, sourceHandle: "r", targetHandle: "l", label: "", color: LINE_COLORS.blue, state: "have" });
    for (const n of outNodes) edges.push({ id: `e-out-${n.id}`, source: hub.id, target: n.id, sourceHandle: "r", targetHandle: "l", label: "", color: LINE_COLORS.emerald, state: "have" });
  }
  // กล่องตัวอย่าง "ยังไม่มี" — ให้เห็นความหมายสีเหลือง (ลบได้)
  const idea = makeFlowNode("step", { x: 0, y: 0 }, t, { label: t("ไอเดียใหม่ (ยังไม่มี) — คุยกับผู้ช่วยให้เพิ่มได้", "New idea (not built) — ask the assistant to add more"), color: PLANNED_COLOR });
  idea.position = { x: snap(hub.position.x), y: snap(hub.position.y - 200) };
  nodes.push(idea);
  return { kind: "flowchart", v: 1, nodes, edges };
}

// ── จอเปลี่ยนสด: ผู้ช่วยแก้ผัง → ส่งสัญญาณไปแท็บ ERP ของผู้ใช้ (ห้อง screen:<user> ตัวเดียวกับ "เปิดหน้าบนจอ") — ค่าอยู่ lib/board-live (ไฟล์เล็ก) ──
export { BOARD_CHANGED_DOM, BOARD_CHANGED_EVENT, type BoardChangedPayload } from "@/lib/board-live";

// ── ค้นหน้าในเมนูแบบไม่ต้องตรงทุกตัว (ภาษาไทยไม่มีเว้นวรรค: "รับสินค้าออนไลน์" ต้องเจอ "รับสินค้าเข้า (ออนไลน์)") ──
const squash = (s: string) => s.toLowerCase().replace(/[\s()·\-_/[\]]+/g, "");
const bigrams = (s: string): Set<string> => { const out = new Set<string>(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };
/** คะแนน 0..1 · ตรงทั้งคำ = 1 · ไม่งั้นวัดจากคู่ตัวอักษรของคำค้นที่อยู่ในข้อความ (≥ 0.6 ถือว่าเจอ) */
export function pageMatchScore(query: string, text: string): number {
  const q = squash(query), h = squash(text);
  if (!q) return 1;
  if (h.includes(q)) return 1;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => h.includes(squash(w)))) return 0.95;
  const qb = bigrams(q); if (!qb.size) return 0;
  const hb = bigrams(h);
  let hit = 0; for (const b of qb) if (hb.has(b)) hit++;
  return hit / qb.size;
}
export const PAGE_MATCH_MIN = 0.6;

/** ชื่อสีเส้นจาก #hex (สีที่ตั้งเองนอกชุด = คืน hex เดิม) */
export const lineColorName = (hex: string): string => (Object.entries(LINE_COLORS).find(([, v]) => v === hex.toLowerCase())?.[0]) ?? hex;
