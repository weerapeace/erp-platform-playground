/**
 * 🧑 คนบนผังวางแผนระบบ (กติกากลาง · pure) — เจ้าของเลือก 2026-12-20 แบบ ข + ข้อ 1-6
 *   กล่อง "คน" (FlowKind person · data.uid = user_profiles.id / data.eid = employees.id · label = ชื่อ)
 *   เส้นจากคน → กล่อง = คนนี้ดูแล (role main = รับผิดชอบหลัก · backup = สำรอง) — แบบเดียวกับแคนวาส Workflow lay.crew/links
 *   ไม่แตะประวัติพนักงาน / avatar_config — ผังเก็บแค่ id + ชื่อที่โชว์
 *   คำสั่งผู้ช่วย (ผ่าน applySystemOps ใน lib/system-plan):
 *     add_person {ref:'new1', who:{uid?,eid?,name}, near?:'b3'}   (ชื่อ → คนจริง หาที่ฝั่งเซิร์ฟเวอร์ก่อน: findPlanPerson)
 *     assign {person:'b7'|ชื่อบนผัง, node:'b3', role?:'main'|'backup'} · unassign {person, node} · remove_person {person}
 *   ใช้ที่: lib/system-plan · lib/mcp/erp-system-plan-tools-server · app/tasks/system-map · เทสต์ lib/__tests__/system-plan-people.test.ts
 */
import { FLOW_KIND_META, OWNED_KINDS, isPersonId, isPersonRole, makeFlowNode, newFlowId, nextNodePos, snap, type FlowPersonRole, type FlowScene, type FlowSceneEdge, type FlowSceneNode } from "@/lib/flowchart";

export type PlanPersonWho = { uid?: string | null; eid?: string | null; name: string };
export type PlanPerson = { id: string; uid?: string; eid?: string; name: string; boxes: { id: string; label: string; role: FlowPersonRole }[] };

export const isPersonNode = (n: Pick<FlowSceneNode, "type">): boolean => n.type === "person";
/** บทบาทของเส้นจากคน (เส้นเก่าที่ไม่มี role = หลัก) */
export const roleOf = (e: Pick<FlowSceneEdge, "role">): FlowPersonRole => (isPersonRole(e.role) ? e.role : "main");

/** คนทั้งหมดบนผัง + กล่องที่ดูแล (หลักก่อนสำรอง) */
export function planPeople(scene: FlowScene): PlanPerson[] {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  return scene.nodes.filter(isPersonNode).map((p) => ({
    id: p.id, ...(p.data.uid ? { uid: p.data.uid } : {}), ...(p.data.eid ? { eid: p.data.eid } : {}), name: p.data.label,
    boxes: scene.edges.filter((e) => e.source === p.id && byId.has(e.target) && !isPersonNode(byId.get(e.target)!))
      .map((e) => ({ id: e.target, label: byId.get(e.target)!.data.label, role: roleOf(e) }))
      .sort((a, b) => Number(a.role === "backup") - Number(b.role === "backup")),
  }));
}

/** กล่องงาน (หน้า/กล่อง/รายการงาน) ที่ยังไม่มีใครดูแล — ป้าย "ยังไม่มีคนดูแล" (ข้อ 4) */
export function unownedNodes(scene: FlowScene): FlowSceneNode[] {
  const people = new Set(scene.nodes.filter(isPersonNode).map((n) => n.id));
  const owned = new Set(scene.edges.filter((e) => people.has(e.source)).map((e) => e.target));
  return scene.nodes.filter((n) => OWNED_KINDS.includes(n.type) && !owned.has(n.id));
}

/** คนที่ดูแลกล่องนี้ (การ์ดกล่อง) */
export function ownersOf(scene: FlowScene, nodeId: string): { id: string; name: string; role: FlowPersonRole }[] {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  return scene.edges.filter((e) => e.target === nodeId && byId.get(e.source)?.type === "person")
    .map((e) => ({ id: e.source, name: byId.get(e.source)!.data.label, role: roleOf(e) }));
}

const clean = (v: unknown, n = 80) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

export type PeopleOpResult = { added: string[]; changed: string[]; removed: string[]; newEdges: string[]; notes: string[]; newRefs: Record<string, string> };
export const PEOPLE_OPS = new Set(["add_person", "assign", "unassign", "remove_person"]);

/**
 * คำสั่งเรื่องคน (แก้ scene ในตัว) — refOf = ชื่อเล่น b1/new1 → id กล่อง (ของ applySystemOps)
 * person อ้างด้วย ref หรือชื่อบนผังก็ได้ ("สมชาย") · คนเดิมซ้ำ (uid/eid เดียวกัน) = ไม่เพิ่มใหม่ ใช้คนเดิม
 */
export function applyPeopleOps(scene: FlowScene, ops: Record<string, unknown>[], refOf: (ref: string) => string | null, t: (th: string, en: string) => string = (th) => th): PeopleOpResult {
  const res: PeopleOpResult = { added: [], changed: [], removed: [], newEdges: [], notes: [], newRefs: {} };
  const nodes = scene.nodes, edges = scene.edges;
  const find = (id: string | null) => (id ? nodes.find((n) => n.id === id) : undefined);
  const personOf = (raw: unknown): FlowSceneNode | undefined => {
    const s = clean(raw, 80); if (!s) return undefined;
    const byRef = find(res.newRefs[s] ?? refOf(s));
    if (byRef?.type === "person") return byRef;
    const hits = nodes.filter((n) => n.type === "person" && norm(n.data.label).includes(norm(s)));
    return hits.length === 1 ? hits[0] : undefined;
  };
  const boxOf = (raw: unknown): FlowSceneNode | undefined => { const s = clean(raw, 20); const n = find(res.newRefs[s] ?? refOf(s)); return n && n.type !== "person" ? n : undefined; };
  const touch = (id: string) => { if (!res.added.includes(id) && !res.changed.includes(id)) res.changed.push(id); };

  for (const o of ops) {
    if (o.op === "add_person") {
      const ref = clean(o.ref, 10);
      const w = (o.who ?? {}) as Record<string, unknown>;
      const uid = isPersonId(w.uid) ? w.uid.toLowerCase() : undefined, eid = isPersonId(w.eid) ? w.eid.toLowerCase() : undefined;
      const name = clean(w.name) || clean(o.name);
      if (!uid && !eid) { res.notes.push(`skip add_person ${name || ref}: no such employee`); continue; }
      const same = nodes.find((n) => n.type === "person" && ((uid && n.data.uid === uid) || (eid && n.data.eid === eid)));
      if (same) { if (ref) res.newRefs[ref] = same.id; res.notes.push(`${same.data.label} is already on the map — used the existing one`); continue; }
      const meta = FLOW_KIND_META.person;
      const rects = nodes.filter((n) => n.type !== "zone").map((n) => ({ x: n.position.x, y: n.position.y, w: n.width, h: n.height }));
      const near = boxOf(o.near);
      let at: { x: number; y: number };
      if (near) at = nextNodePos({ x: near.position.x, y: near.position.y, w: near.width, h: near.height }, "l", { w: meta.w, h: meta.h }, rects, 60);
      else if (nodes.length) {
        // ไม่บอกที่ = แถวคนทางซ้ายของผัง (คนต่อคนเรียงลง)
        const x0 = Math.min(...nodes.map((n) => n.position.x)) - meta.w - 120, y0 = Math.min(...nodes.map((n) => n.position.y));
        at = nextNodePos({ x: x0 + meta.w + 60, y: y0, w: 0, h: meta.h }, "l", { w: meta.w, h: meta.h }, rects, 60);
      } else at = { x: 0, y: 0 };
      const node = makeFlowNode("person", { x: at.x + meta.w / 2, y: at.y + meta.h / 2 }, t, { label: name || t("คน", "Person") });
      node.position = { x: snap(at.x), y: snap(at.y) };
      node.data = { ...node.data, ...(uid ? { uid } : {}), ...(eid ? { eid } : {}) };
      nodes.push(node);
      res.added.push(node.id);
      if (ref) res.newRefs[ref] = node.id;
      continue;
    }
    if (o.op === "assign" || o.op === "unassign") {
      const p = personOf(o.person), b = boxOf(o.node);
      if (!p || !b) { res.notes.push(`skip ${String(o.op)} ${clean(o.person, 40)} → ${clean(o.node, 20)} (${!p ? "no such person on the map" : "no such box"})`); continue; }
      const i = edges.findIndex((e) => e.source === p.id && e.target === b.id);
      if (o.op === "unassign") {
        if (i < 0) { res.notes.push(`${p.data.label} was not assigned to ${b.data.label}`); continue; }
        edges.splice(i, 1); touch(b.id); continue;
      }
      const role: FlowPersonRole = isPersonRole(o.role) ? o.role : "main";
      if (i >= 0) { if (roleOf(edges[i]) !== role) { edges[i] = { ...edges[i], role }; touch(b.id); } continue; }
      const id = newFlowId("e");
      edges.push({ id, source: p.id, target: b.id, sourceHandle: "r", targetHandle: "l", label: "", role });
      res.newEdges.push(id);
      continue;
    }
    if (o.op === "remove_person") {
      const p = personOf(o.person);
      if (!p) { res.notes.push(`skip remove_person ${clean(o.person, 40)} (no such person on the map)`); continue; }
      nodes.splice(nodes.indexOf(p), 1);
      for (let k = edges.length - 1; k >= 0; k--) if (edges[k].source === p.id || edges[k].target === p.id) edges.splice(k, 1);
      res.removed.push(p.id);
    }
  }
  return res;
}
