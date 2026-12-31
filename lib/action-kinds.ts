/**
 * ⚡ กล่อง "งาน" (action) บนกระดาน flowchart (pure · เจ้าของเลือกแบบ A แคปซูล 2026-12-31)
 *   ปุ่ม "งาน" → เลือกว่าขั้นนี้ทำอะไร (แต่งรูป · ถ่ายรูป · ตัดต่อ ... อื่น ๆ) · ใส่ชื่อเองใต้งานได้
 *   ใช้โครงเดียวกับประเภทไฟล์ (lib/file-kinds — ชุดกลาง · ถังขยะ · ชื่อไทย/อังกฤษ · ไอคอน) แต่ไม่มีนามสกุล/ที่เก็บ/ประเภทย่อย
 *   เก็บใน ui_config key = ACTION_KINDS_KEY · อ่าน/บันทึกผ่าน /api/flowchart/file-kinds?set=action
 *   กล่องเก็บ data.act = key + สำเนาชื่อ/ไอคอน · ตอนแสดง = ค่าล่าสุดจากชุดกลาง (actionView)
 */
import { DEFAULT_FILE_KINDS, FILE_KINDS_KEY, fileKindName, fileKindOwnName, sidesBetween, type FileKind } from "./file-kinds";
import { OPPOSITE_SIDE, isSysId, newFlowId, snap, type FlowNodeData, type FlowScene, type FlowSceneEdge, type FlowSceneNode, type FlowSide } from "./flowchart";

export const ACTION_KINDS_KEY = "flow_action_kinds";
export const FALLBACK_ACTION_ICON = "i:bolt";

const def = (key: string, name: string, name_en: string, icon: string): FileKind => ({ key, name, name_en, icon, exts: [], place: "", subs: [] });
export const DEFAULT_ACTION_KINDS: FileKind[] = [
  def("retouch", "แต่งรูป", "Retouch", "a:lt-edit-2#d97706"),
  def("shoot", "ถ่ายรูป", "Photo shoot", "a:lt-camera#0891b2"),
  def("film", "ถ่ายวิดีโอ", "Film video", "a:lt-video#dc2626"),
  def("cut", "ตัดต่อ", "Edit video", "a:lt-scissors#7c3aed"),
  def("design", "ออกแบบ", "Design", "a:lt-layout#db2777"),
  def("write", "เขียนข้อความ", "Write copy", "a:lt-type#475569"),
  def("review", "ตรวจ / อนุมัติ", "Review / approve", "a:lt-check-circle#059669"),
  def("publish", "อัปขึ้นร้าน", "Publish to shop", "a:lt-upload#2563eb"),
  def("backup", "สำรองไฟล์", "Back up files", "a:lt-copy#0f766e"),
  def("print", "พิมพ์", "Print", "a:lt-printer#4f46e5"),
  def("send", "ส่งต่อ", "Hand over", "a:lt-send#ea580c"),
  def("other", "อื่น ๆ", "Other", "a:lt-zap#64748b"),
];

/** ชุดกลางที่ใช้หน้าตั้งค่า/ที่เก็บ/API ตัวเดียวกัน */
export const PROGRAM_NAMES_KEY = "flow_program_names";
export type KindSetName = "file" | "action" | "program";
export const KIND_SETS: Record<KindSetName, { key: string; defaults: FileKind[]; audit: string }> = {
  file: { key: FILE_KINDS_KEY, defaults: DEFAULT_FILE_KINDS, audit: "flow_file_kinds.update" },
  action: { key: ACTION_KINDS_KEY, defaults: DEFAULT_ACTION_KINDS, audit: "flow_action_kinds.update" },
  /** ชื่อโปรแกรมที่คนพิมพ์เอง (lib/flow-programs) — เริ่มจากว่าง และลบจนหมดได้ */
  program: { key: PROGRAM_NAMES_KEY, defaults: [], audit: "flow_program_names.update" },
};
export const isKindSetName = (v: unknown): v is KindSetName => v === "file" || v === "action" || v === "program";

type T = (th: string, en: string) => string;

/** ข้อมูลกล่องตอนเลือกงาน — own = ชื่อที่คนตั้งเอง ("" = ใช้ชื่องาน) */
export const actionData = (k: FileKind, own = ""): Pick<FlowNodeData, "label" | "act" | "kindLabel" | "icon"> =>
  ({ act: k.key, kindLabel: k.name, label: own.trim() || k.name, icon: k.icon });

/** สิ่งที่กล่องงานควรแสดงตอนนี้: ชื่องาน + ชื่อที่ตั้งเอง + ไอคอน (งานถูกลบจากชุด/ยังไม่โหลด = สำเนาในกล่อง) */
export function actionView(d: FlowNodeData, kinds: FileKind[] | null, t: T): { title: string; own: string; icon: string } {
  const k = d.act ? kinds?.find((x) => x.key === d.act) : undefined;
  return { title: k ? fileKindName(k, t) : d.kindLabel || d.label, own: fileKindOwnName(d), icon: k?.icon ?? d.icon ?? FALLBACK_ACTION_ICON };
}

/** ใส่ชื่อ/ไอคอนล่าสุดลงทั้งกระดาน — ใช้ตอนบันทึกเป็นรูป / พิมพ์ (ไม่บันทึกกลับ) */
export function applyActionKinds(s: FlowScene, kinds: FileKind[] | null, t: T): FlowScene {
  if (!s.nodes.some((n) => n.type === "action")) return s;
  return { ...s, nodes: s.nodes.map((n) => {
    if (n.type !== "action") return n;
    const v = actionView(n.data, kinds, t);
    return { ...n, data: { ...n.data, label: v.own ? `${v.title}\n${v.own}` : v.title, kindLabel: v.title, icon: v.icon, rich: undefined } };
  }) };
}

const EDGE_ROOM = 50;   // ที่ว่างขั้นต่ำสองข้างของกล่องที่แทรก (ให้เห็นลูกศร)
/**
 * แทรกกล่องกลางเส้น: A → B กลายเป็น A → กล่องใหม่ → B
 *   วางกึ่งกลางระหว่างสองกล่อง · ที่ไม่พอ = เลื่อน B และทุกกล่องที่ตามหลัง B ออกไปทางเดียวกัน (A ไม่ขยับ)
 *   ป้าย/สี/แบบเส้นเดิมอยู่กับเส้นแรก · เส้นหลังใช้สีและแบบเดียวกัน
 *   ปลายเส้นเป็นกล่องของระบบ (ไม่รู้ตำแหน่ง/เลื่อนไม่ได้) = วางตรงจุดที่กด
 */
export function insertOnEdge(s: FlowScene, edgeId: string, node: Pick<FlowSceneNode, "id" | "width" | "height">, spot: { x: number; y: number }): { center: { x: number; y: number }; moved: Record<string, { x: number; y: number }>; edges: [FlowSceneEdge, FlowSceneEdge] } | null {
  const e = s.edges.find((x) => x.id === edgeId);
  if (!e) return null;
  const a = s.nodes.find((n) => n.id === e.source), b = s.nodes.find((n) => n.id === e.target);
  let center = { ...spot };
  const moved: Record<string, { x: number; y: number }> = {};
  let sides: { from: FlowSide; to: FlowSide } = { from: "r", to: "l" };
  if (a && b && a.id !== b.id) {
    const ra = { x: a.position.x, y: a.position.y, w: a.width, h: a.height }, rb = { x: b.position.x, y: b.position.y, w: b.width, h: b.height };
    sides = sidesBetween(ra, rb);
    const horiz = sides.from === "r" || sides.from === "l", dir = sides.from === "r" || sides.from === "b" ? 1 : -1;
    const start = (r: typeof ra) => (horiz ? r.x : r.y), len = (r: typeof ra) => (horiz ? r.w : r.h);
    const gap = dir > 0 ? start(rb) - start(ra) - len(ra) : start(ra) - start(rb) - len(rb);
    const push = Math.max(0, (horiz ? node.width : node.height) + EDGE_ROOM * 2 - gap);
    const shift = push > 0 ? (snap(push) >= push ? snap(push) : snap(push) + snap(20)) * dir : 0;
    if (shift) {
      const follow = new Set([b.id]);
      for (const id of follow) for (const x of s.edges) if (x.id !== edgeId && x.source === id && x.target !== a.id && !isSysId(x.target)) follow.add(x.target);
      for (const n of s.nodes) if (follow.has(n.id)) moved[n.id] = { x: n.position.x + (horiz ? shift : 0), y: n.position.y + (horiz ? 0 : shift) };
    }
    const edgeA = dir > 0 ? start(ra) + len(ra) : start(ra), edgeB = (dir > 0 ? start(rb) : start(rb) + len(rb)) + shift;
    const main = (edgeA + edgeB) / 2;
    const cross = horiz ? (ra.y + ra.h / 2 + rb.y + rb.h / 2) / 2 : (ra.x + ra.w / 2 + rb.x + rb.w / 2) / 2;
    center = horiz ? { x: main, y: cross } : { x: cross, y: main };
  }
  const { bend: _bend, ...first } = e;
  return {
    center, moved,
    edges: [
      { ...first, target: node.id, targetHandle: sides.to },
      { id: newFlowId("e"), source: node.id, sourceHandle: OPPOSITE_SIDE[sides.to], target: e.target, targetHandle: e.targetHandle, label: "", ...(e.shape ? { shape: e.shape } : {}), ...(e.color ? { color: e.color } : {}), ...(e.anim ? { anim: e.anim } : {}) },
    ],
  };
}
