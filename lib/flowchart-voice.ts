/**
 * สั่งกระดานด้วยเสียง (กติกากลาง · pure ไม่มี React/เซิร์ฟเวอร์) — เจ้าของเลือกแบบ B + ข้อ 1-5 (2026-12-04)
 *
 * ทางเดิน:  กระดาน → summarizeBoard (ชื่อเล่น b1, b1.2) → POST /api/voice-assistant/board (AI ด่านกลาง ai.voice_assistant)
 *           → normalizeBoardOps (ตรวจทุกค่า · ชื่อเล่นต้องมีจริง) → applyBoardOps (ได้ฉากใหม่ + อะไรใหม่/แก้/ลบ/ย้าย)
 *           → กระดานโชว์เส้นประ (ยังไม่บันทึก) → คนกด "ใส่ลงกระดาน" = 1 ขั้นในประวัติ (Ctrl+Z ย้อนได้ทั้งรอบ)
 * คำสั่งที่รองรับ: เพิ่มกล่อง (พร้อมข้อ/ข้อย่อย) · เพิ่มข้อ · เชื่อมเส้น (กล่อง↔กล่อง / จากข้อ) · เปลี่ยนชื่อ · เปลี่ยนสี
 *                  ติ๊กข้อ · ลบกล่อง · ลบข้อ · ย้ายกล่อง · จัดเรียง
 * ใช้ที่: components/flowchart-board/voice-panel.tsx · app/api/voice-assistant/board · doc: docs/flowchart-board.md
 */
import {
  FLOW_COLORS, FLOW_KIND_META, edgesOfItem, itemHandleId, makeFlowNode, newFlowId, nextNodePos, snap,
  toggleTodo, type FlowColor, type FlowKind, type FlowScene, type FlowSceneEdge, type FlowSceneNode, type FlowSide, type FlowTodo,
} from "@/lib/flowchart";

// ── ขีดจำกัด (กันส่งของยาวเกินให้ AI · กัน AI ตอบยาวเกิน) ──
export const BOARD_VOICE_LIMITS = { nodes: 150, items: 30, label: 60, ops: 30, newItems: 40, text: 600 } as const;

/** ชนิดกล่องที่เสียงสร้างได้ (ชนิดที่ต้องเลือกจากหน้าต่าง เช่น ไฟล์/โฟลเดอร์/หน้าใน ERP/ไอคอน = ยังไม่รับ) */
export const VOICE_NODE_KINDS = ["step", "text", "start", "question", "note", "todo", "bullet", "zone"] as const;
export type VoiceNodeKind = (typeof VOICE_NODE_KINDS)[number];
const ITEM_KINDS = new Set<FlowKind>(["todo", "bullet"]);

/** desc = บรรทัดคำอธิบาย (ไม่มีช่องติ๊ก) — ใช้ตอนนำเข้า md */
export type VoiceItem = { text: string; lv?: 1 | 2; desc?: true };
export type BoardVoiceOp =
  | { op: "add_node"; ref: string; kind: VoiceNodeKind; label: string; color?: FlowColor; items?: VoiceItem[]; near?: string; side?: FlowSide; num?: true }
  | { op: "add_items"; node: string; items: VoiceItem[] }
  | { op: "connect"; from: string; to: string; label?: string }
  | { op: "rename"; node: string; label: string }
  | { op: "recolor"; node: string; color: FlowColor }
  | { op: "check"; item: string; done: boolean }
  | { op: "remove_item"; item: string }
  | { op: "delete"; node: string }
  | { op: "move"; node: string; near: string; side: FlowSide }
  | { op: "arrange"; dir: "row" | "column"; nodes?: string[] }
  /** จัดกล่องใหม่เป็นก้อนเดียว (ขวาของของเดิม / กลางจอถ้ากระดานว่าง) + ครอบกรอบโซน — ใช้ตอนนำเข้า md (ไม่เปิดให้ AI เสียง) */
  | { op: "group"; nodes: string[]; zones?: { label: string; color?: FlowColor; nodes: string[] }[] };

/** สรุปกระดานที่ส่งให้ AI (ชื่อเล่นแทน id จริง · ไม่ส่งรูป/ตำแหน่ง) */
export type BoardSummaryNode = { ref: string; kind: string; label: string; color?: string; sel?: true; items?: { ref: string; text: string; done?: true; lv?: 1 | 2 }[] };
export type BoardSummary = { nodes: BoardSummaryNode[]; edges: { from: string; to: string }[] };
/** ชื่อเล่น → id จริง (เก็บฝั่งหน้าจอ ไม่ส่งออก) · ข้อ = "b3.2" → { node, item } */
export type BoardRefMap = { nodes: Record<string, string>; items: Record<string, { node: string; item: string }> };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const oneLine = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** กระดาน → สรุปให้ AI + ตารางชื่อเล่น (กล่องที่เลือกอยู่ติด sel = "กล่องนี้") */
export function summarizeBoard(scene: FlowScene, selected: Iterable<string> = []): { summary: BoardSummary; refs: BoardRefMap } {
  const sel = new Set(selected);
  const refs: BoardRefMap = { nodes: {}, items: {} };
  const byId = new Map<string, string>();
  const nodes: BoardSummaryNode[] = [];
  // กล่องที่เลือกขึ้นก่อน (ถูกตัดท้ายทีหลังถ้ากระดานใหญ่)
  const order = [...scene.nodes].sort((a, b) => Number(sel.has(b.id)) - Number(sel.has(a.id)));
  for (const n of order.slice(0, BOARD_VOICE_LIMITS.nodes)) {
    const ref = `b${nodes.length + 1}`;
    refs.nodes[ref] = n.id; byId.set(n.id, ref);
    const s: BoardSummaryNode = { ref, kind: n.type, label: clip(oneLine(n.data.label, 200), BOARD_VOICE_LIMITS.label) };
    if (n.data.color) s.color = n.data.color;
    if (sel.has(n.id)) s.sel = true;
    const items = (n.data.items ?? []).filter((i) => !i.desc && i.text.trim()).slice(0, BOARD_VOICE_LIMITS.items);
    if (ITEM_KINDS.has(n.type) && items.length) {
      s.items = items.map((it, i) => {
        const iref = `${ref}.${i + 1}`;
        refs.items[iref] = { node: n.id, item: it.id };
        return { ref: iref, text: clip(it.text.trim(), BOARD_VOICE_LIMITS.label), ...(it.done ? { done: true as const } : {}), ...(it.lv ? { lv: it.lv } : {}) };
      });
    }
    nodes.push(s);
  }
  const edges = scene.edges.flatMap((e) => {
    const a = byId.get(e.source), b = byId.get(e.target);
    return a && b ? [{ from: a, to: b }] : [];
  }).slice(0, 300);
  return { summary: { nodes, edges }, refs };
}

/** ตรวจสรุปที่หน้าจอส่งมา (ฝั่งเซิร์ฟเวอร์ — ไม่เชื่อค่าจากเบราว์เซอร์) */
export function cleanBoardSummary(raw: unknown): BoardSummary {
  const r = (raw && typeof raw === "object" ? raw : {}) as { nodes?: unknown; edges?: unknown };
  const nodes: BoardSummaryNode[] = [];
  for (const v of (Array.isArray(r.nodes) ? r.nodes : []).slice(0, BOARD_VOICE_LIMITS.nodes)) {
    const o = (v ?? {}) as Record<string, unknown>;
    const ref = oneLine(o.ref, 10);
    if (!/^b\d{1,4}$/.test(ref)) continue;
    const n: BoardSummaryNode = { ref, kind: oneLine(o.kind, 16), label: oneLine(o.label, BOARD_VOICE_LIMITS.label) };
    if ((FLOW_COLORS as readonly string[]).includes(String(o.color))) n.color = String(o.color);
    if (o.sel === true) n.sel = true;
    if (Array.isArray(o.items)) {
      n.items = o.items.slice(0, BOARD_VOICE_LIMITS.items).flatMap((x) => {
        const it = (x ?? {}) as Record<string, unknown>;
        const iref = oneLine(it.ref, 12);
        if (!iref.startsWith(ref + ".")) return [];
        return [{ ref: iref, text: oneLine(it.text, BOARD_VOICE_LIMITS.label), ...(it.done === true ? { done: true as const } : {}), ...(it.lv === 1 || it.lv === 2 ? { lv: it.lv } : {}) }];
      });
    }
    nodes.push(n);
  }
  const known = new Set(nodes.map((n) => n.ref));
  const edges = (Array.isArray(r.edges) ? r.edges : []).slice(0, 300).flatMap((x) => {
    const e = (x ?? {}) as Record<string, unknown>;
    const from = oneLine(e.from, 10), to = oneLine(e.to, 10);
    return known.has(from) && known.has(to) ? [{ from, to }] : [];
  });
  return { nodes, edges };
}

const COLOR_WORDS = "slate=เทา · violet=ม่วง · emerald=เขียว · blue=ฟ้า/น้ำเงิน · amber=เหลือง/ส้ม · rose=แดง/ชมพู · cyan=ฟ้าอมเขียว";

/** คำสั่งระบบให้ AI (ตอบ JSON เท่านั้น) */
export function buildBoardVoicePrompt(): string {
  return [
    "คุณคือผู้ช่วยแก้กระดานแผนผัง (กล่องต่อเส้น) ของระบบหลังร้าน ผู้ใช้พูดภาษาไทย (อาจสะกดเพี้ยนตามเสียง) — แปลงคำพูดเป็นรายการคำสั่ง",
    "ได้ข้อมูล board = กล่องที่มีอยู่ (ref เช่น b3 · ข้อในกล่องรายการ ref เช่น b3.2 · sel=true คือกล่องที่ผู้ใช้เลือกอยู่) และเส้นที่ต่ออยู่",
    "ตอบ JSON เท่านั้น: {\"say\":\"สรุปสั้น ๆ ว่าจะทำอะไร (ไทย)\",\"ops\":[...]} · ไม่เข้าใจ/ทำไม่ได้ = ops ว่าง แล้วบอกเหตุผลใน say",
    "คำสั่ง (op):",
    "- add_node {ref:\"new1\",kind,label,color?,items?,near?,side?} สร้างกล่องใหม่ · ref ใหม่ใช้ new1,new2,… · kind: step=กล่องทั่วไป · todo=รายการงาน/เช็กลิสต์/checkbox · bullet=บุลเล็ต/หัวข้อเป็นข้อ ๆ · text=ข้อความไม่มีกรอบ · note=โน้ต · start=เริ่ม/จบ · question=คำถามใช่/ไม่ใช่ · zone=กรอบโซน",
    "  items = ข้อในกล่อง todo/bullet [{text, lv?}] · lv=1 ข้อย่อย · lv=2 ข้อย่อยชั้นสอง (อยู่ใต้ข้อก่อนหน้า) · near = ref กล่องที่จะวางข้าง ๆ · side r|l|t|b",
    "- add_items {node,items} เพิ่มข้อในกล่อง todo/bullet ที่มีอยู่ (หรือกล่องใหม่ new1)",
    "- connect {from,to,label?} ลากเส้นจาก→ไป · from/to เป็น ref กล่อง (b3/new1) หรือ ref ข้อ (b3.2 / new1.2 = ลำดับข้อของกล่องใหม่) · \"เชื่อม A กับ B\" = from A to B",
    "- rename {node,label} · recolor {node,color} สี: " + COLOR_WORDS,
    "- check {item,done} ติ๊กข้อ (done=false = เอาติ๊กออก) · remove_item {item} ลบข้อ",
    "- delete {node} ลบกล่อง (เฉพาะเมื่อผู้ใช้สั่งลบชัด ๆ) · move {node,near,side} ย้ายไปข้างกล่องอื่น",
    "- arrange {dir:\"row\"|\"column\", nodes?} จัดเรียงกล่องตามเส้น (row = ซ้ายไปขวา · column = บนลงล่าง · ไม่ใส่ nodes = ทั้งกระดาน)",
    "กติกา:",
    "- อ้างกล่องที่มีอยู่ด้วยชื่อที่ใกล้เคียงที่สุด (เทียบตามเสียงอ่าน) · \"กล่องนี้/อันนี้/ที่เลือก\" = กล่อง sel=true",
    "- ชื่อที่พูดถึงหาไม่เจอและไม่ได้สั่งสร้าง → อย่าเดา ใส่ ops ว่างแล้วถามใน say ว่าหมายถึงกล่องไหน (ยกตัวอย่างชื่อที่ใกล้เคียง)",
    "- \"เพิ่มกล่อง X แล้วเชื่อมกับ Y\" = add_node + connect · \"เพิ่ม checkbox/ข้อ … ในกล่อง Z\" = add_items (ถ้า Z ไม่ใช่ todo/bullet ให้สร้างกล่อง todo ใหม่ near Z แล้ว connect)",
    "- พูดหลายข้อคั่นด้วย \"กับ\", \",\", \"แล้วก็\" = แยกเป็นหลายข้อ · ตัดคำสั่งออกจากชื่อ (\"ใส่คำว่า\", \"ชื่อ\")",
    "- label สั้น กระชับ ตามที่พูด ไม่แต่งเพิ่ม · ห้ามใช้ ref ที่ไม่มีใน board หรือไม่ได้สร้าง",
  ].join("\n");
}

const isRefNode = (v: string) => /^(b\d{1,4}|new\d{1,3})$/.test(v);
const isRefItem = (v: string) => /^(b\d{1,4}|new\d{1,3})\.\d{1,3}$/.test(v);
const isSide = (v: unknown): v is FlowSide => v === "t" || v === "r" || v === "b" || v === "l";
const pickColor = (v: unknown): FlowColor | undefined => ((FLOW_COLORS as readonly string[]).includes(String(v)) ? (v as FlowColor) : undefined);
function cleanItems(raw: unknown): VoiceItem[] {
  return (Array.isArray(raw) ? raw : []).slice(0, BOARD_VOICE_LIMITS.newItems).flatMap((x) => {
    const o = typeof x === "string" ? { text: x } : ((x ?? {}) as Record<string, unknown>);
    const text = oneLine(o.text, 300);
    if (!text) return [];
    return [{ text, ...(o.lv === 1 || o.lv === 2 ? { lv: o.lv as 1 | 2 } : {}) }];
  });
}

/** ตรวจคำตอบ AI: ref ต้องมีจริงในสรุป (หรือเป็นกล่องใหม่ที่สร้างก่อนหน้าในรายการ) · ค่าแปลกตัดทิ้ง */
export function normalizeBoardOps(raw: unknown, summary: BoardSummary): { say: string; ops: BoardVoiceOp[]; dropped: number } {
  const r = (raw && typeof raw === "object" ? raw : {}) as { say?: unknown; ops?: unknown };
  const nodeRefs = new Set(summary.nodes.map((n) => n.ref));
  const itemRefs = new Set(summary.nodes.flatMap((n) => (n.items ?? []).map((i) => i.ref)));
  const kindOf = new Map<string, string>(summary.nodes.map((n) => [n.ref, n.kind]));
  const newItemCount = new Map<string, number>();
  const ops: BoardVoiceOp[] = [];
  let dropped = 0;
  const hasNode = (v: string) => nodeRefs.has(v);
  const hasItem = (v: string) => {
    if (itemRefs.has(v)) return true;
    const [n, i] = v.split(".");
    return n.startsWith("new") && nodeRefs.has(n) && Number(i) >= 1 && Number(i) <= (newItemCount.get(n) ?? 0);
  };
  for (const v of (Array.isArray(r.ops) ? r.ops : []).slice(0, BOARD_VOICE_LIMITS.ops)) {
    const o = (v ?? {}) as Record<string, unknown>;
    const s = (k: string, n = 10) => oneLine(o[k], n);
    let op: BoardVoiceOp | null = null;
    switch (o.op) {
      case "add_node": {
        const ref = s("ref");
        const kind = (VOICE_NODE_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as VoiceNodeKind) : "step";
        if (!/^new\d{1,3}$/.test(ref) || nodeRefs.has(ref)) break;
        const label = oneLine(o.label, 200);
        const items = ITEM_KINDS.has(kind) ? cleanItems(o.items) : [];
        const near = s("near");
        op = { op: "add_node", ref, kind, label, ...(pickColor(o.color) ? { color: pickColor(o.color) } : {}), ...(items.length ? { items } : {}),
          ...(near && hasNode(near) ? { near, side: isSide(o.side) ? o.side : "r" } : {}) };
        nodeRefs.add(ref); kindOf.set(ref, kind); newItemCount.set(ref, items.length);
        break;
      }
      case "add_items": {
        const node = s("node"); const items = cleanItems(o.items);
        if (!hasNode(node) || !items.length || !ITEM_KINDS.has(kindOf.get(node) as FlowKind)) break;
        op = { op: "add_items", node, items };
        if (node.startsWith("new")) newItemCount.set(node, (newItemCount.get(node) ?? 0) + items.length);
        break;
      }
      case "connect": {
        const from = s("from", 12), to = s("to", 12);
        const ok = (x: string) => (isRefNode(x) && hasNode(x)) || (isRefItem(x) && hasItem(x));
        if (!ok(from) || !ok(to) || from === to) break;
        const label = oneLine(o.label, 40);
        op = { op: "connect", from, to, ...(label ? { label } : {}) };
        break;
      }
      case "rename": { const node = s("node"); const label = oneLine(o.label, 200); if (hasNode(node) && label) op = { op: "rename", node, label }; break; }
      case "recolor": { const node = s("node"); const color = pickColor(o.color); if (hasNode(node) && color) op = { op: "recolor", node, color }; break; }
      case "check": { const item = s("item", 12); if (isRefItem(item) && hasItem(item)) op = { op: "check", item, done: o.done !== false }; break; }
      case "remove_item": { const item = s("item", 12); if (isRefItem(item) && itemRefs.has(item)) op = { op: "remove_item", item }; break; }
      case "delete": { const node = s("node"); if (nodeRefs.has(node) && !node.startsWith("new")) op = { op: "delete", node }; break; }
      case "move": { const node = s("node"), near = s("near"); if (hasNode(node) && hasNode(near) && node !== near) op = { op: "move", node, near, side: isSide(o.side) ? o.side : "r" }; break; }
      case "arrange": {
        const list = (Array.isArray(o.nodes) ? o.nodes : []).map((x) => oneLine(x, 10)).filter((x) => hasNode(x));
        op = { op: "arrange", dir: o.dir === "column" ? "column" : "row", ...(list.length ? { nodes: list } : {}) };
        break;
      }
    }
    if (op) ops.push(op); else dropped++;
  }
  const say = oneLine(r.say, 300) || (ops.length ? "ตรวจดูก่อนใส่ลงกระดานนะครับ" : "ยังไม่เข้าใจคำสั่ง ลองพูดใหม่อีกครั้ง");
  return { say, ops, dropped };
}

// ── คำอธิบายภาษาคน (แผง "ระบบจะ…") ──
const COLOR_TH: Record<FlowColor, string> = { slate: "เทา", violet: "ม่วง", emerald: "เขียว", blue: "ฟ้า", amber: "เหลือง", rose: "แดง", cyan: "ฟ้าอมเขียว" };
const SIDE_TH: Record<FlowSide, string> = { r: "ทางขวาของ", l: "ทางซ้ายของ", t: "เหนือ", b: "ใต้" };

export function describeBoardOps(ops: BoardVoiceOp[], summary: BoardSummary): string[] {
  const names = new Map<string, string>(summary.nodes.map((n) => [n.ref, n.label || FLOW_KIND_META[n.kind as FlowKind]?.th || "กล่อง"]));
  const itemText = new Map<string, string>(summary.nodes.flatMap((n) => (n.items ?? []).map((i) => [i.ref, i.text] as [string, string])));
  const newItems = new Map<string, VoiceItem[]>();
  const q = (s: string) => `"${s}"`;
  const nm = (ref: string) => q(names.get(ref) ?? ref);
  const it = (ref: string) => {
    const [n, i] = ref.split(".");
    const t = itemText.get(ref) ?? newItems.get(n)?.[Number(i) - 1]?.text ?? `ข้อ ${i}`;
    return `ข้อ ${q(t)} (ใน ${nm(n)})`;
  };
  const end = (ref: string) => (ref.includes(".") ? it(ref) : nm(ref));
  return ops.map((op) => {
    switch (op.op) {
      case "add_node": {
        names.set(op.ref, op.label || FLOW_KIND_META[op.kind].th);
        if (op.items) newItems.set(op.ref, [...op.items]);
        const kind = FLOW_KIND_META[op.kind].th;
        const items = op.items?.length ? ` · ${op.items.length} ข้อ: ${op.items.map((i) => (i.lv ? "↳ " : "") + i.text).join(" · ")}` : "";
        return `+ ${kind}ใหม่ ${q(op.label || kind)}${op.color ? ` สี${COLOR_TH[op.color]}` : ""}${op.near ? ` (${SIDE_TH[op.side ?? "r"]} ${nm(op.near)})` : ""}${items}`;
      }
      case "add_items":
        if (op.node.startsWith("new")) newItems.set(op.node, [...(newItems.get(op.node) ?? []), ...op.items]);
        return `+ ${op.items.length} ข้อใน ${nm(op.node)}: ${op.items.map((i) => (i.lv ? "↳ " : "") + i.text).join(" · ")}`;
      case "connect": return `เส้น: ${end(op.from)} → ${end(op.to)}${op.label ? ` (ป้าย ${q(op.label)})` : ""}`;
      case "rename": { const old = nm(op.node); names.set(op.node, op.label); return `เปลี่ยนชื่อ ${old} → ${q(op.label)}`; }
      case "recolor": return `เปลี่ยนสี ${nm(op.node)} เป็นสี${COLOR_TH[op.color]}`;
      case "check": return `${op.done ? "ติ๊ก ✓" : "เอาติ๊กออก"} ${it(op.item)}`;
      case "remove_item": return `ลบ ${it(op.item)}`;
      case "delete": return `ลบกล่อง ${nm(op.node)} (และเส้นที่ต่ออยู่)`;
      case "move": return `ย้าย ${nm(op.node)} ไป${SIDE_TH[op.side]} ${nm(op.near)}`;
      case "arrange": return `จัดเรียง${op.nodes ? ` ${op.nodes.length} กล่อง` : "ทั้งกระดาน"} ${op.dir === "row" ? "ซ้าย → ขวา ตามเส้น" : "บน → ล่าง ตามเส้น"}`;
      case "group": return `จัดกล่องใหม่ ${op.nodes.length} กล่องเป็นก้อนเดียว${op.zones?.length ? ` · ครอบกรอบโซน ${op.zones.length} กรอบ: ${op.zones.map((z) => q(z.label)).join(" · ")}` : ""}`;
    }
  });
}

// ── ใส่คำสั่งลงฉาก (pure) ──
export type BoardApplyResult = {
  scene: FlowScene;
  added: string[];     // กล่องใหม่ (id จริง)
  changed: string[];   // กล่องเดิมที่เนื้อหาเปลี่ยน
  removed: string[];   // กล่องที่ลบ
  moved: string[];     // กล่องเดิมที่ย้ายที่
  newEdges: string[];  // เส้นใหม่
  skipped: number;     // คำสั่งที่ทำไม่ได้ (เช่น กล่องถูกลบไประหว่างรอ)
  /** ชื่อเล่นกล่องใหม่ → id จริง (new1 → n-…) — ให้ผู้เรียกแต่งกล่องใหม่ต่อได้ (ผังวางแผนระบบ lib/system-plan) */
  newRefs?: Record<string, string>;
};

type Rect = { x: number; y: number; w: number; h: number };
const rectOf = (n: FlowSceneNode): Rect => ({ x: n.position.x, y: n.position.y, w: n.width, h: n.height });
/** ความสูงกล่องรายการตามจำนวนข้อ (กล่องจริงขยายเองอีกทีถ้าข้อความยาว) */
const itemBoxHeight = (kind: FlowKind, count: number) => Math.max(FLOW_KIND_META[kind].h, 56 + count * 26);

export function applyBoardOps(
  scene: FlowScene, ops: BoardVoiceOp[], refs: BoardRefMap,
  opts: { by: string; center: { x: number; y: number }; t?: (th: string, en: string) => string; at?: string },
): BoardApplyResult {
  const t = opts.t ?? ((th: string) => th);
  const at = opts.at ?? new Date().toISOString();
  let nodes: FlowSceneNode[] = scene.nodes.map((n) => ({ ...n, data: { ...n.data, ...(n.data.items ? { items: [...n.data.items] } : {}) } }));
  let edges: FlowSceneEdge[] = [...scene.edges];
  const nodeId = new Map<string, string>(Object.entries(refs.nodes));
  const itemId = new Map<string, { node: string; item: string }>(Object.entries(refs.items));
  const added: string[] = [], changed = new Set<string>(), removed = new Set<string>(), moved = new Set<string>(), newEdges: string[] = [];
  let skipped = 0;
  const find = (ref: string) => { const id = nodeId.get(ref); return id ? nodes.find((n) => n.id === id) ?? null : null; };
  const others = (skip: string) => nodes.filter((n) => n.id !== skip && n.type !== "zone").map(rectOf);
  const touch = (id: string) => { if (!added.includes(id)) changed.add(id); };
  const mkItems = (list: VoiceItem[]): FlowTodo[] => list.map((v, i) => ({ id: newFlowId("n").replace(/^n-/, "i") + i, text: v.text, ...(v.lv ? { lv: v.lv } : {}), ...(v.desc ? { desc: true as const } : {}) }));
  const regItems = (ref: string, node: FlowSceneNode) => {
    (node.data.items ?? []).forEach((it, i) => { const k = `${ref}.${i + 1}`; if (!itemId.has(k)) itemId.set(k, { node: node.id, item: it.id }); });
  };
  /** ปลายเส้น → id กล่อง + จุดต่อ (ข้อ = จุดของข้อ · กล่อง = null ให้กระดานเลือกด้านเอง) */
  const endOf = (ref: string, asSource: boolean): { node: string; handle: string | null } | null => {
    if (ref.includes(".")) { const it = itemId.get(ref); return it && nodes.some((n) => n.id === it.node) ? { node: it.node, handle: itemHandleId(it.item, asSource ? "r" : "l") } : null; }
    const n = find(ref); return n ? { node: n.id, handle: null } : null;
  };

  // วางกล่องใหม่: ข้างกล่อง near → ข้างกล่องที่จะต่อเส้นด้วย → กลางจอ (ไม่ทับกล่องอื่น)
  const firstPartner = (ref: string): { ref: string; side: FlowSide } | null => {
    for (const op of ops) {
      if (op.op !== "connect") continue;
      const f = op.from.split(".")[0], to = op.to.split(".")[0];
      if (to === ref && f !== ref && nodeId.has(f)) return { ref: f, side: "r" };
      if (f === ref && to !== ref && nodeId.has(to)) return { ref: to, side: "l" };
    }
    return null;
  };

  for (const op of ops) {
    switch (op.op) {
      case "add_node": {
        const items = op.items?.length ? mkItems(op.items) : [];
        const node = makeFlowNode(op.kind, { x: 0, y: 0 }, t, { label: op.label || undefined, ...(op.color ? { color: op.color } : {}), ...(ITEM_KINDS.has(op.kind) ? { items } : {}), ...(op.num && op.kind === "bullet" ? { num: true } : {}) });
        if (op.kind === "note") node.height = noteHeight(op.label);
        if (ITEM_KINDS.has(op.kind)) node.height = itemBoxHeight(op.kind, items.length);
        if (op.kind === "zone") { node.width = 520; node.height = 320; }
        const near = op.near ? find(op.near) : null;
        const partner = near ? { n: near, side: op.side ?? "r" } : (() => { const p = firstPartner(op.ref); const pn = p ? find(p.ref) : null; return pn ? { n: pn, side: p!.side } : null; })();
        const size = { w: node.width, h: node.height };
        node.position = partner
          ? nextNodePos(rectOf(partner.n), partner.side, size, others(""))
          : nextNodePos({ x: opts.center.x - size.w / 2 - 80 - size.w, y: opts.center.y - size.h / 2, w: size.w, h: size.h }, "r", size, others(""));
        nodes.push(node); nodeId.set(op.ref, node.id); added.push(node.id); regItems(op.ref, node);
        break;
      }
      case "add_items": {
        const n = find(op.node);
        if (!n || !ITEM_KINDS.has(n.type)) { skipped++; break; }
        n.data.items = [...(n.data.items ?? []), ...mkItems(op.items)];
        n.height = Math.max(n.height, itemBoxHeight(n.type, n.data.items.length));
        regItems(op.node, n);
        touch(n.id);
        break;
      }
      case "connect": {
        const a = endOf(op.from, true), b = endOf(op.to, false);
        if (!a || !b || a.node === b.node) { skipped++; break; }
        const dup = edges.some((e) => e.source === a.node && e.target === b.node && (e.sourceHandle ?? null) === a.handle && (e.targetHandle ?? null) === b.handle);
        if (dup) break;
        const e: FlowSceneEdge = { id: newFlowId("e"), source: a.node, target: b.node, sourceHandle: a.handle ?? "r", targetHandle: b.handle ?? "l", label: op.label ?? "" };
        edges.push(e); newEdges.push(e.id);
        break;
      }
      case "rename": { const n = find(op.node); if (!n) { skipped++; break; } n.data.label = op.label; touch(n.id); break; }
      case "recolor": { const n = find(op.node); if (!n) { skipped++; break; } n.data.color = op.color; delete n.data.fill; delete n.data.stroke; touch(n.id); break; }
      case "check": {
        const it = itemId.get(op.item); const n = it ? nodes.find((x) => x.id === it.node) : null;
        if (!it || !n?.data.items) { skipped++; break; }
        n.data.items = toggleTodo(n.data.items, it.item, op.done, opts.by, at);
        touch(n.id);
        break;
      }
      case "remove_item": {
        const it = itemId.get(op.item); const n = it ? nodes.find((x) => x.id === it.node) : null;
        if (!it || !n?.data.items) { skipped++; break; }
        n.data.items = n.data.items.filter((x) => x.id !== it.item);
        const gone = new Set(edgesOfItem(edges, n.id, it.item).map((e) => e.id));
        edges = edges.filter((e) => !gone.has(e.id));
        touch(n.id);
        break;
      }
      case "delete": {
        const n = find(op.node); if (!n) { skipped++; break; }
        nodes = nodes.filter((x) => x.id !== n.id);
        edges = edges.filter((e) => e.source !== n.id && e.target !== n.id);
        removed.add(n.id); changed.delete(n.id); moved.delete(n.id);
        break;
      }
      case "move": {
        const n = find(op.node), near = find(op.near); if (!n || !near) { skipped++; break; }
        n.position = nextNodePos(rectOf(near), op.side, { w: n.width, h: n.height }, others(n.id));
        if (!added.includes(n.id)) moved.add(n.id);
        break;
      }
      case "arrange": {
        const scope = op.nodes?.length ? op.nodes.map(find).filter((x): x is FlowSceneNode => !!x) : nodes.filter((n) => n.type !== "zone");
        const pos = arrangePositions(scope.map((n) => ({ id: n.id, w: n.width, h: n.height, x: n.position.x, y: n.position.y })), edges, op.dir);
        for (const n of nodes) { const p = pos.get(n.id); if (p && (p.x !== n.position.x || p.y !== n.position.y)) { n.position = p; if (!added.includes(n.id)) moved.add(n.id); } }
        break;
      }
      case "group": {
        const r = groupLayout(nodes, edges, op, find, opts.center, t);
        for (const z of r.zones) { nodes.push(z); added.push(z.id); }
        break;
      }
    }
  }
  const newRefs: Record<string, string> = {};
  for (const op of ops) if (op.op === "add_node") { const id = nodeId.get(op.ref); if (id && nodes.some((n) => n.id === id)) newRefs[op.ref] = id; }
  return { scene: { ...scene, nodes, edges }, added, changed: [...changed].filter((id) => !removed.has(id)), removed: [...removed], moved: [...moved].filter((id) => !removed.has(id)), newEdges, skipped, newRefs };
}

/** ความสูงโน้ตตามข้อความ (สูตรเดียวกับ textToFlowNode · ~30 ตัวอักษรต่อบรรทัด) */
function noteHeight(text: string): number {
  const rows = text.split("\n").reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / 30)), 0);
  return Math.min(480, Math.max(FLOW_KIND_META.note.h, snap(30 + rows * 17)));
}

const ZONE_PAD = 40, ZONE_TOP = 64, BLOCK_GAP = 80;
/**
 * จัดกล่องในคำสั่ง group: แต่ละโซนจัดเรียงตามเส้นในก้อนของตัวเอง (ลำดับตามที่เขียน) → ซ้อนลงล่าง
 * แล้วย้ายทั้งก้อนไปขวาของของเดิมบนกระดาน (หรือกลางจอถ้าว่าง) · คืนกรอบโซนใหม่ (ยังไม่ใส่ลงฉาก)
 */
function groupLayout(
  nodes: FlowSceneNode[], edges: FlowSceneEdge[], op: Extract<BoardVoiceOp, { op: "group" }>,
  find: (ref: string) => FlowSceneNode | null, center: { x: number; y: number }, t: (th: string, en: string) => string,
): { zones: FlowSceneNode[] } {
  const all = op.nodes.map(find).filter((x): x is FlowSceneNode => !!x);
  if (!all.length) return { zones: [] };
  const inGroup = new Set(all.map((n) => n.id));
  const zoned = new Set<string>();
  const blocks: { label?: string; color?: FlowColor; list: FlowSceneNode[] }[] = [];
  const loose: FlowSceneNode[] = [];
  for (const z of op.zones ?? []) {
    const list = z.nodes.map(find).filter((x): x is FlowSceneNode => !!x && inGroup.has(x.id) && !zoned.has(x.id));
    list.forEach((n) => zoned.add(n.id));
    if (list.length) blocks.push({ label: z.label, color: z.color, list });
  }
  for (const n of all) if (!zoned.has(n.id)) loose.push(n);
  if (loose.length) blocks.unshift({ list: loose });
  // จัดในแต่ละก้อน (ตำแหน่งสมมติ = ลำดับที่เขียน → เรียงตามลำดับเดิม)
  const placed: { label?: string; color?: FlowColor; list: FlowSceneNode[]; w: number; h: number; rel: Map<string, { x: number; y: number }> }[] = [];
  for (const b of blocks) {
    const pos = arrangePositions(b.list.map((n, i) => ({ id: n.id, w: n.width, h: n.height, x: i, y: i })), edges, "row");
    let w = 0, h = 0;
    for (const n of b.list) { const p = pos.get(n.id)!; w = Math.max(w, p.x + n.width); h = Math.max(h, p.y + n.height); }
    const pad = b.label != null;
    placed.push({ ...b, w: w + (pad ? ZONE_PAD * 2 : 0), h: h + (pad ? ZONE_TOP + ZONE_PAD : 0), rel: pos });
  }
  const totalW = Math.max(...placed.map((b) => b.w));
  const totalH = placed.reduce((s, b) => s + b.h, 0) + BLOCK_GAP * (placed.length - 1);
  const rest = nodes.filter((n) => !inGroup.has(n.id));
  const ox = snap(rest.length ? Math.max(...rest.map((n) => n.position.x + n.width)) + 160 : center.x - totalW / 2);
  const oy = snap(rest.length ? Math.min(...rest.map((n) => n.position.y)) : center.y - totalH / 2);
  const zones: FlowSceneNode[] = [];
  let y = oy;
  for (const b of placed) {
    const pad = b.label != null;
    for (const n of b.list) { const p = b.rel.get(n.id)!; n.position = { x: snap(ox + p.x + (pad ? ZONE_PAD : 0)), y: snap(y + p.y + (pad ? ZONE_TOP : 0)) }; }
    if (pad) {
      const z = makeFlowNode("zone", { x: 0, y: 0 }, t, { label: b.label || t("กรอบโซน", "Zone"), ...(b.color ? { color: b.color } : {}) });
      z.position = { x: ox, y: snap(y) }; z.width = snap(Math.max(b.w, 320)); z.height = snap(b.h);
      zones.push(z);
    }
    y += b.h + BLOCK_GAP;
  }
  return { zones };
}

/**
 * จัดเรียงตามเส้น (layer ตามทางยาวสุดจากต้นทาง) — row: ชั้น = คอลัมน์ ซ้าย→ขวา · column: ชั้น = แถว บน→ล่าง
 * ไม่มีเส้นเลย = เรียงเป็นตาราง 5 ต่อแถว · จุดเริ่ม = มุมซ้ายบนเดิมของกลุ่ม (ไม่กระโดดไปที่อื่น) · วนกลับ (cycle) ไม่ค้าง
 */
export function arrangePositions(
  boxes: { id: string; w: number; h: number; x: number; y: number }[], edges: { source: string; target: string }[], dir: "row" | "column",
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (!boxes.length) return out;
  const ids = new Set(boxes.map((b) => b.id));
  const ox = snap(Math.min(...boxes.map((b) => b.x))), oy = snap(Math.min(...boxes.map((b) => b.y)));
  const inner = edges.filter((e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target);
  const GAP_MAIN = 80, GAP_CROSS = 40;
  if (!inner.length) {
    const per = 5;
    const sorted = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
    const cw = Math.max(...boxes.map((b) => b.w)) + GAP_MAIN, ch = Math.max(...boxes.map((b) => b.h)) + GAP_CROSS;
    sorted.forEach((b, i) => {
      const a = i % per, c = Math.floor(i / per);
      out.set(b.id, dir === "row" ? { x: snap(ox + a * cw), y: snap(oy + c * ch) } : { x: snap(ox + c * cw), y: snap(oy + a * ch) });
    });
    return out;
  }
  // ชั้น = ทางยาวสุดจากต้นทาง (วนซ้ำจำกัดรอบ กันเส้นวน)
  const rank = new Map<string, number>(boxes.map((b) => [b.id, 0]));
  for (let pass = 0; pass < boxes.length; pass++) {
    let moved = false;
    for (const e of inner) {
      const r = (rank.get(e.source) ?? 0) + 1;
      if (r > (rank.get(e.target) ?? 0) && r < boxes.length) { rank.set(e.target, r); moved = true; }
    }
    if (!moved) break;
  }
  const layers = new Map<number, typeof boxes>();
  for (const b of [...boxes].sort((a, b) => (dir === "row" ? a.y - b.y : a.x - b.x))) {
    const r = rank.get(b.id) ?? 0;
    layers.set(r, [...(layers.get(r) ?? []), b]);
  }
  let main = dir === "row" ? ox : oy;
  for (const r of [...layers.keys()].sort((a, b) => a - b)) {
    const list = layers.get(r)!;
    let cross = dir === "row" ? oy : ox;
    const size = Math.max(...list.map((b) => (dir === "row" ? b.w : b.h)));
    for (const b of list) {
      out.set(b.id, dir === "row" ? { x: snap(main), y: snap(cross) } : { x: snap(cross), y: snap(main) });
      cross += (dir === "row" ? b.h : b.w) + GAP_CROSS;
    }
    main += size + GAP_MAIN;
  }
  return out;
}

/** คำสั่งนี้มีลบหรือย้ายของเดิมไหม (แผงขึ้นคำเตือนสีส้ม) */
export const boardOpsRisky = (ops: BoardVoiceOp[]) => ops.some((o) => o.op === "delete" || o.op === "remove_item" || o.op === "move" || o.op === "arrange");
/** สรุปรวมใช้ในแจ้งผล */
export function boardResultLine(r: Pick<BoardApplyResult, "added" | "changed" | "removed" | "moved" | "newEdges">): string {
  const parts = [
    r.added.length ? `เพิ่ม ${r.added.length} กล่อง` : "",
    r.newEdges.length ? `เชื่อม ${r.newEdges.length} เส้น` : "",
    r.changed.length ? `แก้ ${r.changed.length} กล่อง` : "",
    r.moved.length ? `ย้าย ${r.moved.length} กล่อง` : "",
    r.removed.length ? `ลบ ${r.removed.length} กล่อง` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "ไม่มีอะไรเปลี่ยน";
}
