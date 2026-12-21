/**
 * 🔔 แจ้งเตือนบนเส้นของผังวางแผนระบบ (เจ้าของเลือก 2026-12-20 แบบ A + ข้อ 1-5) — pure ไม่มี React/เซิร์ฟเวอร์
 *   ไม่มีระบบกฎที่ 2: แจ้งเตือนบนเส้น = กฎแจ้งเตือนตัวเดียวกับหน้า "Canvas วางแผน Workflow" (/tasks/workflow)
 *     เก็บที่ /api/flow-map/steps (FlowStepsScene.rules) · กฎจำเส้นของตัวเองที่ FlowRule.map = { dept, edge }
 *   ใช้ได้ทุกแผนก: กฎผูกกับเหตุการณ์ของเอกสาร (lib/doc-events · 18 เอกสาร ทุกฝ่าย) — เอกสารที่ไม่มีขั้นในเส้นทางงานเก็บในขั้น "map"
 *   ส่งจริงไหม (ป้ายบนเส้น): live = เปิดใช้ + มีเหตุการณ์เอกสาร → ตัวตั้งเวลา /api/cron/automation ส่งทุก 5 นาที (lib/doc-events-server)
 *                           plan = ยังเป็นแผน (ปิดสวิตช์ "ใช้งาน" ในตัวแก้ / ผู้ช่วยร่างไว้) · off = ปิดอยู่
 *   ใช้ที่: components/system-map (ป้ายบนเส้น + การ์ด) · lib/mcp/erp-system-plan-tools-server (system_map_alert / system_map_view)
 *   เทสต์ lib/__tests__/system-map-alerts.test.ts
 */
import { EV_CHANNELS, EV_DOCS, EV_DOC_KEYS, EV_STATUS, channelOfAct, docsOfDept, evStatusLabel, type EvChannel, type EvDept, type EvDoc, type EvSpec } from "@/lib/doc-events";
import { STEP_DOC } from "@/lib/flow-step-about";
import { MAP_STEP, isStepRef, type FlowRule } from "@/lib/flow-steps";
import type { FlowScene } from "@/lib/flowchart";

export type MapAlertState = "live" | "plan" | "off";
export const MAP_ALERT_STATE: Record<MapAlertState, { th: string; en: string; hint_th: string; hint_en: string }> = {
  live: { th: "ส่งจริง", en: "Sending", hint_th: "เปิดใช้อยู่ — เกิดเหตุการณ์กับเอกสารจริงเมื่อไร ระบบส่งภายใน 5 นาที", hint_en: "On — the ERP sends within 5 minutes whenever this happens to a real document" },
  plan: { th: "แผน · ยังไม่ส่ง", en: "Plan · not sending", hint_th: "ยังเป็นแผน ระบบยังไม่ส่ง — เปิดสวิตช์ \"ใช้งาน\" ในตัวแก้เมื่อพร้อม", hint_en: "Still a plan, nothing is sent — switch it on in the editor when ready" },
  off: { th: "ปิดอยู่", en: "Off", hint_th: "ปิดไว้ — ระบบไม่ส่ง", hint_en: "Switched off — nothing is sent" },
};
export const mapAlertState = (r: Pick<FlowRule, "auto" | "ev">): MapAlertState =>
  r.auto.status === "live" && r.ev ? "live" : r.auto.status === "off" ? "off" : "plan";

/** กฎแจ้งเตือนของผังแผนกนี้ แยกตามเส้น (ไม่รวมในถังขยะ) */
export function mapAlertsByEdge(rules: FlowRule[], dept: string): Map<string, FlowRule[]> {
  const m = new Map<string, FlowRule[]>();
  for (const r of rules) {
    if (r.deleted_at || r.map?.dept !== dept || !r.map.edge) continue;
    const list = m.get(r.map.edge) ?? [];
    list.push(r);
    m.set(r.map.edge, list);
  }
  return m;
}

/** กฎแจ้งเตือนที่ผูกกับกล่อง (ไม่ใช่เส้น · เจ้าของเลือก 2026-12-21 ข้อ 4) แยกตามกล่อง */
export function mapAlertsByNode(rules: FlowRule[], dept: string): Map<string, FlowRule[]> {
  const m = new Map<string, FlowRule[]>();
  for (const r of rules) {
    if (r.deleted_at || r.map?.dept !== dept || !r.map.node) continue;
    const list = m.get(r.map.node) ?? [];
    list.push(r);
    m.set(r.map.node, list);
  }
  return m;
}

/** เส้นงานที่เข้า/ออกจากกล่อง (ไม่นับเส้นจากกล่องคน) — เมนูคลิกขวา "เพิ่มแจ้งเตือน ▸ เลือกเส้น" */
export function boxLines(scene: Pick<FlowScene, "nodes" | "edges">, nodeId: string): { edge: string; dir: "in" | "out"; other: string }[] {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const out: { edge: string; dir: "in" | "out"; other: string }[] = [];
  for (const e of scene.edges) {
    if (e.source !== nodeId && e.target !== nodeId) continue;
    const dir = e.source === nodeId ? "out" : "in";
    const o = byId.get(dir === "out" ? e.target : e.source);
    if (!o || o.type === "person" || byId.get(e.source)?.type === "person") continue;
    out.push({ edge: e.id, dir, other: String(o.data.label ?? "").trim() });
  }
  return out;
}

/** กล่องนี้ในผัง → เหตุการณ์ตั้งต้นของกฎที่ผูกกล่อง (หน้าในกล่อง → เอกสาร · ชื่อกล่อง → สถานะ) */
export function guessBoxEvent(scene: Pick<FlowScene, "nodes">, nodeId: string, dept: string): { ev: EvSpec; title: string } {
  const n = scene.nodes.find((x) => x.id === nodeId);
  const label = String(n?.data.label ?? "").trim();
  const d = docOfHref(n?.data.href);
  const evDept = MAP_DEPT_EV[dept];
  const doc: EvDoc = d ?? (evDept ? docsOfDept(evDept)[0] : undefined) ?? "task";
  const to = statusOfLabel(doc, label);
  if (to) return { ev: { doc, kind: "status", to }, title: label.slice(0, 120) };
  return { ev: { doc, kind: d ? "create" : "status" }, title: label.slice(0, 120) };
}

/** ช่องทางของกฎ (Discord · LINE · อีเมล · ในระบบ · ทีวี) ตามลำดับเดียวกับตัวแก้ */
export const MAP_CH_ORDER: EvChannel[] = ["app", "line", "email", "discord", "tv"];
export const ruleChannels = (r: Pick<FlowRule, "auto">): EvChannel[] => {
  const has = new Set(r.auto.acts.map((a) => channelOfAct(a.key ?? "")).filter((c): c is EvChannel => !!c));
  return MAP_CH_ORDER.filter((c) => has.has(c));
};
export const actsOf = (chs: EvChannel[]) => MAP_CH_ORDER.filter((c) => chs.includes(c)).map((c) => ({ key: EV_CHANNELS[c].act }));

/** แผนกของผัง → ฝ่ายในระบบแจ้งเตือน (ไว้เดาเอกสารตั้งต้น) */
export const MAP_DEPT_EV: Record<string, EvDept | undefined> = {
  design: "design", content: "design", production: "production", qc: "qc", sales: "sales", stock: "warehouse", purchasing: "purchasing", accounting: "accounting", hr: "hr",
};

/** เอกสาร → ขั้นของกฎ (ขั้นแรกในเส้นทางงานที่ใช้เอกสารนี้) · ไม่มีขั้น = "map" (กลุ่ม "จากผังระบบ") */
export function docStep(doc: EvDoc): string {
  const hit = Object.entries(STEP_DOC).find(([step, d]) => d === doc && isStepRef(step));
  return hit ? hit[0] : MAP_STEP;
}

/** หน้าในกล่อง → เอกสารที่ทำในหน้านั้น (ลิงก์ตรงกับ EV_DOCS.href) */
export function docOfHref(href: string | undefined | null): EvDoc | null {
  const h = String(href ?? "").split("?")[0].replace(/\/+$/, "");
  if (!h) return null;
  return EV_DOC_KEYS.find((k) => EV_DOCS[k].href.split("?")[0].replace(/\/+$/, "") === h) ?? null;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
/** ป้ายกล่อง → สถานะของเอกสารที่ชื่อตรงกัน (เช่น "อนุมัติแล้ว") */
function statusOfLabel(doc: EvDoc, label: string): string | null {
  const l = norm(label);
  if (!l) return null;
  for (const s of EV_DOCS[doc].statuses) {
    const th = norm(evStatusLabel(s, (a) => a, doc)), en = norm(evStatusLabel(s, (_a, b) => b, doc));
    if ((th && l.includes(th)) || (en && l.includes(en)) || (EV_STATUS[s] && l.includes(norm(EV_STATUS[s].th)))) return s;
  }
  return null;
}

/** เส้นนี้ในผัง → เหตุการณ์ตั้งต้นของกฎใหม่ (ข้อ 2 "ยังไม่มีแจ้งเตือน +") — ผู้ใช้แก้ต่อในตัวแก้ได้ทุกช่อง */
export function guessLineEvent(scene: Pick<FlowScene, "nodes" | "edges">, edgeId: string, dept: string): { ev: EvSpec; title: string } {
  const e = scene.edges.find((x) => x.id === edgeId);
  const src = e ? scene.nodes.find((n) => n.id === e.source) : undefined, dst = e ? scene.nodes.find((n) => n.id === e.target) : undefined;
  const title = [src?.data.label, dst?.data.label].map((s) => String(s ?? "").trim()).filter(Boolean).join(" → ").slice(0, 120);
  const dDst = docOfHref(dst?.data.href), dSrc = docOfHref(src?.data.href);
  const evDept = MAP_DEPT_EV[dept];
  const doc: EvDoc = dDst ?? dSrc ?? (evDept ? docsOfDept(evDept)[0] : undefined) ?? "task";
  const to = statusOfLabel(doc, String(dst?.data.label ?? "")) ?? (e?.label ? statusOfLabel(doc, e.label) : null);
  if (to) return { ev: { doc, kind: "status", to }, title };
  return { ev: { doc, kind: dDst && dSrc && dDst !== dSrc ? "create" : dDst ? "create" : "status" }, title };
}

/** สรุปกฎ 1 บรรทัด (ผู้ช่วย / ป้ายบนเส้น) */
export function mapAlertBrief(r: FlowRule) {
  return {
    id: r.id, title: r.title, state: mapAlertState(r), channels: ruleChannels(r),
    when: r.ev ? { doc: r.ev.doc, doc_name: EV_DOCS[r.ev.doc].en, event: r.ev.kind, ...(r.ev.to ? { to: r.ev.to } : {}), ...(r.ev.from ? { from: r.ev.from } : {}) } : null,
    to: { people: r.to.users.map((u) => u.name), ...(r.to.line ? { line_group: r.to.line } : {}), ...(r.to.emails.length ? { emails: r.to.emails } : {}), ...(r.who?.rels?.length ? { related: r.who.rels } : {}), ...(r.discord ? { discord: r.discord.channel_name ?? r.discord.channel_id } : {}) },
    ...(r.msg && Object.values(r.msg).some(Boolean) ? { message: r.msg } : {}),
  };
}
