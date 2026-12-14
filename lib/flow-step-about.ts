/**
 * ➡️ "ขั้นนี้คืออะไร" ในป๊อปขั้นงานของเส้นทางงาน (เจ้าของเลือก 2026-12-13 · ป๊อปขั้นงาน ข้อ 2)
 *   ระบบเขียนให้ก่อนจากทะเบียนจริง: ตัวเลขนับอะไร (FLOW_METRICS) · สถานะ (FLOW_NODES.statuses) · มาจาก/ไปขั้นไหน (ลำดับ FLOW_STEP_IDS)
 *   · ใครดูแล (ฝ่ายของเอกสารใน lib/doc-events) · ต่อไปทำอะไร (เส้นส่งต่อ FLOW_EDGES ของเส้นทาง FLOW_STEP_JOURNEY)
 *   แอดมินแก้ข้อความได้ (ไทย/อังกฤษ) → เก็บใน scene.about ของ /api/flow-map/steps (ย้อนกลับได้ + audit) · ลบข้อความที่แก้ = กลับเป็นค่าที่ระบบเขียน
 * pure ไม่มี React · เทสต์ lib/__tests__/flow-step-about.test.ts
 */
import { FLOW_EDGES, FLOW_METRICS, FLOW_NODES } from "./flow-map";
import { FLOW_STEP_IDS, FLOW_STEP_JOURNEY, FLOW_STEP_SHORT, type FlowRule, type FlowStepsScene } from "./flow-steps";   // วนกันได้: ใช้ในฟังก์ชันเท่านั้น
import type { ChainRule } from "./automation-chain";
import { EV_DEPTS, EV_DOCS, type EvDoc } from "./doc-events";

/** ขั้น → เอกสารในระบบแจ้งเตือน/อัตโนมัติ (ใช้กรองกฎ + เปิดป๊อปแจ้งเตือนที่เลือกเอกสารไว้แล้ว) */
export const STEP_DOC: Record<string, EvDoc> = {
  task: "task", post: "post", pt: "pt", ds: "ds", qt: "qt", so: "so", mo: "mo", pr: "pr", gr: "gr", prep: "mo", wo: "wo", sub: "wo", qc: "qc", bill: "iv", dn: "dn", bn: "bn",
};

export const STEP_ABOUT_FIELDS = ["what", "who", "next"] as const;
export type StepAboutField = (typeof STEP_ABOUT_FIELDS)[number];
export type StepAboutText = Record<StepAboutField, string>;
/** ข้อความที่แอดมินแก้ (ช่องที่ไม่มี = ใช้ค่าที่ระบบเขียน) */
export type StepAboutEdit = Partial<Record<StepAboutField | `${StepAboutField}_en`, string>> & { updated_at?: string };
export const STEP_ABOUT_MAX = 600;

export const stepName = (id: string, en = false) => { const s = FLOW_STEP_SHORT[id]; return s ? (en ? s.en : s.th) : FLOW_NODES[id]?.label ?? id; };
export function stepNeighbors(id: string): { prev?: string; next?: string; index: number; total: number } {
  const i = FLOW_STEP_IDS.indexOf(id);
  return { prev: i > 0 ? FLOW_STEP_IDS[i - 1] : undefined, next: i >= 0 && i < FLOW_STEP_IDS.length - 1 ? FLOW_STEP_IDS[i + 1] : undefined, index: i, total: FLOW_STEP_IDS.length };
}
/** เส้นส่งต่อออกจากขั้นนี้ (ตามเส้นทางงาน) */
function outEdge(id: string) {
  for (const s of FLOW_STEP_JOURNEY) {
    if (s.node !== id) continue;
    const e = s.edges.map((k) => FLOW_EDGES[k]).find((x) => x && x.from === id);
    if (e) return e;
  }
  return undefined;
}

/** ข้อความที่ระบบเขียนให้ (ไทย + อังกฤษ) */
export function stepAboutDefault(id: string): { th: StepAboutText; en: StepAboutText } {
  const n = FLOW_NODES[id];
  const doc = STEP_DOC[id] ? EV_DOCS[STEP_DOC[id]] : undefined;
  const dept = doc ? EV_DEPTS[doc.dept] : undefined;
  const metrics = (n?.metrics ?? []).map((k) => FLOW_METRICS[k]?.label).filter(Boolean);
  const { next } = stepNeighbors(id);
  const e = outEdge(id);
  const nameTh = stepName(id), nameEn = stepName(id, true);
  return {
    th: {
      what: [metrics.length ? `ตัวเลขบนการ์ด = ${metrics[0]}${metrics.length > 1 ? ` (ดูเพิ่ม: ${metrics.slice(1).join(" · ")})` : ""}` : `ขั้น “${nameTh}” ไม่มีตัวเลขนับ`, n?.statuses ? `สถานะ: ${n.statuses}` : ""].filter(Boolean).join("\n"),
      who: [dept ? `ฝ่าย${dept.th} ดูแล` : "", n?.pages ? `ทำงานที่ ${n.pages}` : ""].filter(Boolean).join(" · ") || "—",
      next: e ? `${e.title} → ${e.detail}` : next ? `ส่งต่อไปขั้น “${stepName(next)}”` : "ขั้นสุดท้ายของเส้นทาง",
    },
    en: {
      what: metrics.length ? `The number on the card counts ${nameEn.toLowerCase()} items still open in this step.` : `“${nameEn}” has no counter.`,
      who: [dept ? `${dept.en} team` : "", n?.href ? `works on ${n.href}` : ""].filter(Boolean).join(" · ") || "—",
      next: next ? `When done, it moves on to “${stepName(next, true)}”.` : "Last step of the flow.",
    },
  };
}

/** ข้อความที่จะโชว์: ที่แอดมินแก้ (ถ้ามี) ไม่งั้นค่าที่ระบบเขียน · en ว่าง = ใช้ไทยที่แก้ ถ้าไม่มีก็อังกฤษของระบบ */
export function stepAbout(id: string, edit: StepAboutEdit | undefined, en: boolean): StepAboutText & { edited: Partial<Record<StepAboutField, boolean>> } {
  const d = stepAboutDefault(id);
  const out = { what: "", who: "", next: "", edited: {} as Partial<Record<StepAboutField, boolean>> };
  for (const f of STEP_ABOUT_FIELDS) {
    const th = edit?.[f], e = edit?.[`${f}_en`];
    out[f] = en ? (e || th || d.en[f]) : (th || d.th[f]);
    out.edited[f] = !!(en ? e || th : th);
  }
  return out;
}

/** ข้อมูลดิบ → ก้อนที่ปลอดภัย (เฉพาะขั้นที่มีจริง · ตัดความยาว · ก้อนว่างทิ้ง) */
export function cleanStepAbout(raw: unknown): Record<string, StepAboutEdit> {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, StepAboutEdit> = {};
  for (const [id, v] of Object.entries(o)) {
    if (!FLOW_STEP_IDS.includes(id) || !v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>, e: StepAboutEdit = {};
    for (const f of STEP_ABOUT_FIELDS) for (const k of [f, `${f}_en`] as const) {
      const s = typeof r[k] === "string" ? (r[k] as string).trim().slice(0, STEP_ABOUT_MAX) : "";
      if (s) e[k] = s;
    }
    if (!Object.keys(e).length) continue;
    if (typeof r.updated_at === "string" && !Number.isNaN(Date.parse(r.updated_at))) e.updated_at = r.updated_at;
    out[id] = e;
  }
  return out;
}

/** กฎที่เกี่ยวกับขั้นนี้: กฎแจ้งเตือนของขั้น + กฎอัตโนมัติที่เกิดจากเอกสารของขั้น หรือไปเปลี่ยนสถานะเอกสารของขั้น (ไม่นับที่อยู่ในถังขยะ) */
export function stepRules(scene: Pick<FlowStepsScene, "rules" | "chains">, id: string): { alerts: FlowRule[]; chains: ChainRule[] } {
  const doc = STEP_DOC[id];
  return {
    alerts: scene.rules.filter((r) => r.step === id && !r.deleted_at),
    chains: doc ? (scene.chains ?? []).filter((c) => !c.deleted_at && (c.when.some((w) => w.doc === doc) || c.time?.doc === doc || c.then.some((a) => a.type === "status" && a.doc === doc))) : [],
  };
}
