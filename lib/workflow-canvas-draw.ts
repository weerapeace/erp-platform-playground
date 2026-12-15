/**
 * ✏️ ชั้นวาดของแคนวาสวางแผน Workflow (เจ้าของเลือก 2026-12-15 แบบ A + ข้อ 1,3,4,5)
 *   แถบบนแบบกระดานวาด: กล่อง · ข้อความ · เริ่ม/จบ · คำถาม ใช่/ไม่ใช่ · ที่เก็บ · ไฟล์ · โฟลเดอร์ · รายการงาน · บุลเล็ต
 *   · ไอคอนแอป · รูปทรง · ลูกศร (ตรง/โค้ง/หักมุม) · ปากกาวาดเส้นอิสระ · ค้นหาบนแคนวาส · นำเข้า md · สั่งด้วยเสียง
 *   ของที่วาง = FlowScene ชุดเดียวกับกระดานวาดกลาง (lib/flowchart) เก็บใน WfLayout.flow
 *     → ใช้ตัวสร้างกล่อง makeFlowNode · ตัวสั่งด้วยเสียง/นำเข้า md (lib/flowchart-voice · lib/flowchart-markdown) ได้ตรง ๆ ไม่ต้องเขียนใหม่
 *   ลูกศรต่อเข้ากล่องสถานะ/โน้ต/การ์ดหน้า ได้ด้วยปลายเส้น "sys:<key>" · "sys:note:<id>" · "sys:page:<id>" (SYS_PREFIX ของกระดานกลาง)
 *   เส้นปากกา = WfLayout.ink (จุดแบบแบน x,y,x,y…)
 * ล้วน ๆ (ไม่มี React/DB) — เทสต์: lib/__tests__/workflow-canvas-draw.test.ts
 */
import { EMPTY_FLOW_SCENE, parseFlowScene, sysId, SYS_PREFIX, type FlowScene, type FlowSceneEdge } from "@/lib/flowchart";
import { isHexColor } from "@/lib/flowchart-rich";
import type { WfPoint } from "@/lib/workflow-canvas";

export const WF_FLOW_MAX_NODES = 300;
export const WF_FLOW_MAX_EDGES = 400;
export const WF_INK_MAX = 200;
export const WF_INK_MAX_PTS = 600;
const LIMIT = 10000;

/** เส้นปากกา: pts = [x0,y0,x1,y1,…] พิกัดแคนวาส · color = #rrggbb · w = ความหนา 1-24 */
export type WfInk = { id: string; pts: number[]; color: string; w: number };
export const WF_INK_COLORS = ["#334155", "#7c3aed", "#2563eb", "#059669", "#d97706", "#e11d48"] as const;

/** ปลายเส้นของลูกศรที่ชี้ของเดิมบนแคนวาส */
export const wfBoxRef = (key: string) => sysId(key);
export const wfNoteRef = (id: string) => sysId(`note:${id}`);
export const wfPageEnd = (id: string) => sysId(`page:${id}`);
export type WfEndKind = { kind: "flow"; id: string } | { kind: "box"; key: string } | { kind: "note"; id: string } | { kind: "page"; id: string };
export function wfEndOf(ref: string): WfEndKind {
  if (!ref.startsWith(SYS_PREFIX)) return { kind: "flow", id: ref };
  const r = ref.slice(SYS_PREFIX.length);
  if (r.startsWith("note:")) return { kind: "note", id: r.slice(5) };
  if (r.startsWith("page:")) return { kind: "page", id: r.slice(5) };
  return { kind: "box", key: r };
}

/** ทำความสะอาดชั้นกล่อง (ตัวกรองกลาง parseFlowScene) + จำกัดจำนวน · ว่าง = ฉากเปล่า */
export function cleanWfFlow(v: unknown): FlowScene {
  const s = parseFlowScene(v);
  if (!s) return { ...EMPTY_FLOW_SCENE, nodes: [], edges: [] };
  const nodes = s.nodes.slice(0, WF_FLOW_MAX_NODES).map((n) => ({ ...n, position: { x: clamp(n.position.x), y: clamp(n.position.y) } }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = s.edges.filter((e) => (ids.has(e.source) || e.source.startsWith(SYS_PREFIX)) && (ids.has(e.target) || e.target.startsWith(SYS_PREFIX))).slice(0, WF_FLOW_MAX_EDGES);
  return { kind: "flowchart", v: 1, nodes, edges, ...(s.todoTags ? { todoTags: s.todoTags } : {}) };
}
const clamp = (n: number) => Math.max(-LIMIT, Math.min(LIMIT, Math.round(n)));

/** ทำความสะอาดเส้นปากกา */
export function cleanWfInk(v: unknown): WfInk[] {
  const out: WfInk[] = [];
  for (const s of Array.isArray(v) ? v : []) {
    if (!s || typeof s !== "object" || out.length >= WF_INK_MAX) continue;
    const r = s as Record<string, unknown>;
    const id = typeof r.id === "string" && /^[a-z0-9_-]{1,40}$/i.test(r.id) ? r.id : null;
    if (!id || out.some((x) => x.id === id) || !Array.isArray(r.pts)) continue;
    const pts: number[] = [];
    for (let i = 0; i + 1 < r.pts.length && pts.length < WF_INK_MAX_PTS * 2; i += 2) {
      const x = Number(r.pts[i]), y = Number(r.pts[i + 1]);
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push(clamp(x), clamp(y));
    }
    if (pts.length < 4) continue;
    const w = Number(r.w);
    out.push({ id, pts, color: isHexColor(r.color) ? r.color : WF_INK_COLORS[0], w: Number.isFinite(w) ? Math.min(24, Math.max(1, Math.round(w))) : 3 });
  }
  return out;
}

/** ลดจุดของเส้นปากกา (ตัดจุดที่ห่างจากจุดก่อนหน้าน้อยกว่า gap) — กันข้อมูลบวม */
export function thinInk(pts: number[], gap = 3): number[] {
  if (pts.length <= 4) return pts.slice();
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i += 2) {
    const lx = out[out.length - 2], ly = out[out.length - 1];
    if (Math.hypot(pts[i] - lx, pts[i + 1] - ly) >= gap || i === pts.length - 2) out.push(pts[i], pts[i + 1]);
  }
  return out.slice(0, WF_INK_MAX_PTS * 2);
}
/** เส้นปากกา → path SVG (เส้นโค้งผ่านกึ่งกลางจุด ให้ลื่น) */
export function inkPath(pts: number[]): string {
  if (pts.length < 4) return "";
  let d = `M${pts[0]} ${pts[1]}`;
  for (let i = 2; i < pts.length - 2; i += 2) d += ` Q${pts[i]} ${pts[i + 1]} ${(pts[i] + pts[i + 2]) / 2} ${(pts[i + 1] + pts[i + 3]) / 2}`;
  return `${d} L${pts[pts.length - 2]} ${pts[pts.length - 1]}`;
}
export function inkBounds(s: WfInk): { x: number; y: number; w: number; h: number } {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < s.pts.length; i += 2) { x1 = Math.min(x1, s.pts[i]); y1 = Math.min(y1, s.pts[i + 1]); x2 = Math.max(x2, s.pts[i]); y2 = Math.max(y2, s.pts[i + 1]); }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

type Rect = { x: number; y: number; w: number; h: number };
/** จุดบนขอบกล่อง r ที่เส้นจากกลางกล่องไปหา p ตัดผ่าน */
export function rectEdgePoint(r: Rect, p: WfPoint, pad = 4): WfPoint {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = p.x - cx, dy = p.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const hw = r.w / 2 + pad, hh = r.h / 2 + pad;
  const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: cx + dx * k, y: cy + dy * k };
}
/** ลูกศรระหว่างกล่อง 2 ใบ: straight = ตรง · curve = โค้ง · step = หักมุม → path + จุดกลางเส้น (วางป้าย) */
export function wfArrowPath(a: Rect, b: Rect, shape: "step" | "straight" | "curve"): { d: string; mx: number; my: number } {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const horiz = Math.abs(bc.x - ac.x) >= Math.abs(bc.y - ac.y);
  if (shape === "straight") {
    const s = rectEdgePoint(a, bc), e = rectEdgePoint(b, ac);
    return { d: `M${s.x} ${s.y} L${e.x} ${e.y}`, mx: (s.x + e.x) / 2, my: (s.y + e.y) / 2 };
  }
  // ออกจากด้านที่หันเข้าหากัน
  const s = horiz ? { x: bc.x > ac.x ? a.x + a.w + 4 : a.x - 4, y: ac.y } : { x: ac.x, y: bc.y > ac.y ? a.y + a.h + 4 : a.y - 4 };
  const e = horiz ? { x: bc.x > ac.x ? b.x - 4 : b.x + b.w + 4, y: bc.y } : { x: bc.x, y: bc.y > ac.y ? b.y - 4 : b.y + b.h + 4 };
  if (shape === "curve") {
    const k = horiz ? Math.max(40, Math.abs(e.x - s.x) / 2) * Math.sign(e.x - s.x || 1) : Math.max(40, Math.abs(e.y - s.y) / 2) * Math.sign(e.y - s.y || 1);
    const c1 = horiz ? { x: s.x + k, y: s.y } : { x: s.x, y: s.y + k }, c2 = horiz ? { x: e.x - k, y: e.y } : { x: e.x, y: e.y - k };
    return { d: `M${s.x} ${s.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${e.x} ${e.y}`, mx: (s.x + 3 * c1.x + 3 * c2.x + e.x) / 8, my: (s.y + 3 * c1.y + 3 * c2.y + e.y) / 8 };
  }
  const m = horiz ? (s.x + e.x) / 2 : (s.y + e.y) / 2;
  return horiz
    ? { d: `M${s.x} ${s.y} H${m} V${e.y} H${e.x}`, mx: m, my: (s.y + e.y) / 2 }
    : { d: `M${s.x} ${s.y} V${m} H${e.x} V${e.y}`, mx: (s.x + e.x) / 2, my: m };
}

/** มีลูกศร a→b อยู่แล้วไหม (ทางใดทางหนึ่ง) */
export const wfHasArrow = (edges: Pick<FlowSceneEdge, "source" | "target">[], a: string, b: string) => edges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a));

/** ลบกล่องในชั้นวาด + ลูกศรที่ต่อกับมัน (หรือของเดิมที่ถูกลบ เช่น โน้ต) */
export function wfDropRefs(flow: FlowScene, refs: string[]): FlowScene {
  const gone = new Set(refs);
  return { ...flow, nodes: flow.nodes.filter((n) => !gone.has(n.id)), edges: flow.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)) };
}

/** ค้นหาบนแคนวาส (ข้อเสนอ 1) — ไม่สนตัวพิมพ์ใหญ่/เล็ก · เว้นวรรคซ้ำ */
export type WfHit = { kind: "box" | "flow" | "note" | "page" | "frame" | "crew"; id: string; label: string; x: number; y: number; w: number; h: number };
export function wfSearch(q: string, items: WfHit[]): WfHit[] {
  const s = q.replace(/\s+/g, " ").trim().toLowerCase();
  if (!s) return [];
  return items.filter((it) => it.label.toLowerCase().includes(s)).slice(0, 200);
}

/** คัดลอก/วาง (ปุ่ม "วาง" · Ctrl+C / Ctrl+V) — ของที่คัดลอกจากแคนวาสนี้ใส่ป้าย wfClip */
export const WF_CLIP_TAG = "wfClip";
export function wfClipOf(flow: FlowScene, ids: string[]): string {
  const keep = new Set(ids);
  return JSON.stringify({ [WF_CLIP_TAG]: 1, nodes: flow.nodes.filter((n) => keep.has(n.id)), edges: flow.edges.filter((e) => keep.has(e.source) && keep.has(e.target)) });
}
/** ข้อความในคลิปบอร์ด → ของที่จะวาง: ของจากแคนวาส (id ใหม่ · เลื่อนไปจุด at) หรือข้อความ (บรรทัดเดียว = ข้อความ · หลายบรรทัด = บุลเล็ต) */
export function wfParseClip(text: string, at: WfPoint, newId: () => string): { scene: Pick<FlowScene, "nodes" | "edges"> } | { text: string; lines: string[] } | null {
  const raw = text.trim();
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    if (j && j[WF_CLIP_TAG] === 1) {
      const s = parseFlowScene({ kind: "flowchart", v: 1, nodes: j.nodes, edges: j.edges });
      if (s && s.nodes.length) {
        const x0 = Math.min(...s.nodes.map((n) => n.position.x)), y0 = Math.min(...s.nodes.map((n) => n.position.y));
        const map = new Map(s.nodes.map((n) => [n.id, newId()]));
        return { scene: {
          nodes: s.nodes.map((n) => ({ ...n, id: map.get(n.id)!, position: { x: clamp(at.x + n.position.x - x0), y: clamp(at.y + n.position.y - y0) } })),
          edges: s.edges.filter((e) => map.has(e.source) && map.has(e.target)).map((e) => ({ ...e, id: `e-${newId()}`, source: map.get(e.source)!, target: map.get(e.target)! })),
        } };
      }
    }
  } catch { /* ไม่ใช่ JSON = ข้อความธรรมดา */ }
  const lines = raw.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean).slice(0, 60);
  return { text: raw.slice(0, 300), lines };
}

/** แก้ข้อในรายการ/บุลเล็ตแบบพิมพ์ทีละบรรทัด: เว้นวรรค 2 = ข้อย่อย 1 · 4 = ข้อย่อย 2 · "[x] " = ติ๊กแล้ว */
export function itemsToText(items: { text: string; lv?: 1 | 2; done?: boolean }[] | undefined): string {
  return (items ?? []).map((i) => `${"  ".repeat(i.lv ?? 0)}${i.done ? "[x] " : ""}${i.text}`).join("\n");
}
export function textToItems(text: string, prev: { id: string; text: string; done?: boolean }[] = [], newId: () => string): { id: string; text: string; lv?: 1 | 2; done?: boolean }[] {
  const used = new Set<string>();
  return text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 100).map((l) => {
    const lead = l.match(/^\s*/)?.[0].replace(/\t/g, "  ").length ?? 0;
    const lv = Math.min(2, Math.floor(lead / 2)) as 0 | 1 | 2;
    let body = l.trim();
    const done = /^\[x\]\s*/i.test(body);
    body = body.replace(/^\[[x ]?\]\s*/i, "").slice(0, 300);
    // คงรหัสข้อเดิมถ้าข้อความตรงกัน (ติ๊ก/ป้ายไม่หาย)
    const old = prev.find((p) => p.text === body && !used.has(p.id));
    if (old) used.add(old.id);
    return { id: old?.id ?? newId(), text: body, ...(lv ? { lv: lv as 1 | 2 } : {}), ...(done ? { done: true } : {}) };
  });
}
