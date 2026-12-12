/**
 * ➡️ "เส้นทางงาน" แบบเรียบ ในแดชบอร์ดผลิต (/master/production-home · เจ้าของเลือก 2026-12-11 แบบ A + 1,2,3,6,7,8,9,10)
 *   กล่องเรียงต่อกัน = ขั้นใน FLOW_STEP_JOURNEY (ทางเข้า ใบงานออกแบบ → ใบเสนอราคา + FLOW_JOURNEY ทะเบียนเดิม lib/flow-map.ts)
 *   กดกล่อง = ป๊อป 3 แท็บ: อธิบาย · โน้ต (ระบบโน้ตเดิมของแผนผัง) · อัตโนมัติ (กฎ เมื่อ/ถ้า/ให้ — แจ้งเตือนทำงานจริง)
 *   กฎเก็บก้อนเดียวในกระดานกลาง erp_canvas_sketches (entity flow_map_canvas / steps — ไม่มีตารางใหม่) ผ่าน /api/flow-map/steps
 *   ทำงานจริงเฉพาะ "แจ้ง" (LIVE_ACTIONS) กับเหตุการณ์ที่ต่อแล้ว (LIVE_TRIGGERS) · ส่งจริง = lib/flow-steps-server (fireFlowRules)
 *   (เดิมคือ "หมู่บ้าน" — เจ้าของให้เอาภาพวาดออก เหลือแบบเรียบ 2026-12-11)
 * pure ไม่มี React · เทสต์: lib/__tests__/flow-steps.test.ts · คู่มือ docs/flow-map.md หัวข้อ "เส้นทางงาน"
 */
import { FLOW_NODES, FLOW_EDGES, FLOW_JOURNEY, type FlowJourneyStep } from "./flow-map";
import { cleanAuto, type FlowAuto, type AutoStatus } from "./flow-automation";

/** ที่เก็บในกระดานกลาง (erp_canvas_sketches) */
export const STEPS_ENTITY_TYPE = "flow_map_canvas";
export const STEPS_ENTITY_ID = "steps";

/** ทางเข้า: ใบงานออกแบบ → ใบเสนอราคา แล้วต่อเส้นทางออเดอร์เดิม (ไม่แตะ FLOW_JOURNEY — แท็บ "ออเดอร์ 1 ใบ" เหมือนเดิม) */
export const FLOW_STEP_ENTRANCE: FlowJourneyStep[] = [
  { node: "ds", title: "ใบงานออกแบบ", edges: ["M12", "M3"] },
  { node: "qt", title: "ใบเสนอราคา", edges: ["S2"] },
];
/** เส้นทางเต็ม (มีขั้นซ้ำ เช่น ใบสั่งขายโผล่ 2 รอบ) — ใช้กับ "เล่นทีละขั้น" */
export const FLOW_STEP_JOURNEY: FlowJourneyStep[] = [...FLOW_STEP_ENTRANCE, ...FLOW_JOURNEY];
/** กล่องบนแถบ = ขั้นตามลำดับที่โผล่ครั้งแรก (ไม่ซ้ำ) */
export const FLOW_STEP_IDS: string[] = [...new Set(FLOW_STEP_JOURNEY.map((s) => s.node))];
/** ชื่อสั้นบนกล่อง (ไทย/อังกฤษ) — ไม่มี = ใช้ชื่อกล่องในทะเบียน */
export const FLOW_STEP_SHORT: Record<string, { th: string; en: string }> = {
  ds: { th: "ใบงานออกแบบ", en: "Design sheet" }, qt: { th: "ใบเสนอราคา", en: "Quotation" }, so: { th: "ใบสั่งขาย", en: "Sales order" },
  mo: { th: "ใบสั่งผลิต", en: "Production order" }, pr: { th: "ซื้อของ", en: "Purchasing" }, gr: { th: "รับของ", en: "Receiving" },
  prep: { th: "เตรียม / ตัด", en: "Prep / cut" }, wo: { th: "จ่ายงาน", en: "Work orders" }, sub: { th: "ช่างส่งงาน", en: "Work returns" },
  qc: { th: "QC", en: "QC" }, bill: { th: "ใบขาย", en: "Invoice" }, dn: { th: "ส่งของ", en: "Delivery" }, bn: { th: "วางบิล", en: "Billing" },
};

// ── เล่นทีละขั้น: คำบรรยายจากเส้นแรกของขั้น ──
export type FlowStepPlay = { node: string; title: string; text: string };
export function flowStepPlays(): FlowStepPlay[] {
  return FLOW_STEP_JOURNEY.map((s) => {
    const e = s.edges.map((id) => FLOW_EDGES[id]).find(Boolean);
    return { node: s.node, title: s.title, text: e ? `${e.title} → ${e.detail}` : FLOW_NODES[s.node]?.sub ?? "" };
  });
}

// ── กฎแจ้งเตือนที่ทำงานจริง ──
/** เหตุการณ์ที่ต่อเข้าโค้ดจริงแล้ว (key ใน AUTO_TRIGGERS) → ไฟล์ที่เรียก fireFlowRules · เพิ่มทีละตัว (เทสต์เช็กว่าไฟล์เรียกจริง) */
export const LIVE_TRIGGERS: Record<string, { files: string[]; step: string }> = {
  pr_submitted:   { files: ["app/api/purchasing/create-pr/route.ts"], step: "pr" },
  po_created:     { files: ["app/api/purchasing/create-po/route.ts"], step: "pr" },
  goods_received: { files: ["app/api/purchasing/receive/route.ts"],   step: "gr" },
  quote_accepted: { files: ["app/api/quotations/[id]/transition/route.ts", "app/api/quotations/run.ts"], step: "qt" },
  so_created:     { files: ["app/api/so-orders/route.ts"],             step: "so" },
  mo_opened:      { files: ["app/api/mo/route.ts", "app/api/so-orders/route.ts"], step: "mo" },
  dn_shipped:     { files: ["app/api/delivery-notes/route.ts"],        step: "dn" },
};
export type LiveTrigger = keyof typeof LIVE_TRIGGERS;
export const isLiveTrigger = (k: unknown): k is LiveTrigger => typeof k === "string" && k in LIVE_TRIGGERS;
/** การกระทำที่ทำได้จริงรอบนี้ (แจ้งเท่านั้น) — สร้าง/เปลี่ยนเอกสาร = "รอบถัดไป" */
export const LIVE_ACTIONS = new Set(["notify_app", "notify_line", "send_email", "create_task", "create_doc"]);

// ── ช่อง "ถ้า" ที่ระบบเช็กจริง (รอบ 1 · 2026-12-11) — ค่าจากเหตุการณ์ (ev.data) ──
export type CondField = "count" | "amount" | "supplier" | "customer" | "doc_no";
export const COND_FIELDS: Record<CondField, { th: string; en: string; kind: "num" | "text" }> = {
  count:    { th: "จำนวนรายการ/ใบ", en: "Count",       kind: "num" },
  amount:   { th: "ยอดรวม",        en: "Total amount", kind: "num" },
  supplier: { th: "ร้าน / ผู้ขาย",  en: "Supplier",     kind: "text" },
  customer: { th: "ลูกค้า",         en: "Customer",     kind: "text" },
  doc_no:   { th: "เลขเอกสาร",      en: "Document no.", kind: "text" },
};
/** เหตุการณ์ไหนมีค่าอะไรให้เช็ก */
export const TRIGGER_FIELDS: Record<string, CondField[]> = {
  pr_submitted: ["count", "doc_no"],
  po_created: ["count", "amount", "supplier", "doc_no"],
  goods_received: ["count", "supplier", "doc_no"],
  quote_accepted: ["amount", "customer", "doc_no"],
  so_created: ["count", "amount", "customer", "doc_no"],
  mo_opened: ["count", "doc_no"],
  dn_shipped: ["count", "customer", "doc_no"],
};
export type CondOp = "gt" | "lt" | "eq" | "contains";
export const COND_OPS: Record<CondOp, { th: string; en: string; kinds: ("num" | "text")[] }> = {
  gt: { th: "มากกว่า", en: "greater than", kinds: ["num"] },
  lt: { th: "น้อยกว่า", en: "less than", kinds: ["num"] },
  eq: { th: "เท่ากับ", en: "equals", kinds: ["num", "text"] },
  contains: { th: "มีคำว่า", en: "contains", kinds: ["text"] },
};
export type FlowCond = { field: CondField; op: CondOp; value: string };
/** เอกสารต้นทางของเหตุการณ์ (ใช้กับ "สร้างเอกสาร (รอยืนยัน)") */
export type FlowSourceKind = "quote" | "so" | "mo" | "dn" | "pr" | "po" | "gr";
export type FlowEventSource = { kind: FlowSourceKind; id: string; no: string; ids?: string[] };
export type FlowEventData = Partial<{ count: number; amount: number; supplier: string; customer: string; doc_no: string; source: FlowEventSource }>;

// ── "สร้างเอกสาร (รอยืนยัน)" (รอบ 2 · เจ้าของเลือกแนวทาง A 2026-12-12) ──
//   กฎไม่สร้างเอกสารเอง → สร้าง "การ์ดรอสร้าง" (ป๊อปเส้นทางงาน แท็บรอสร้าง) · คนกด "สร้างจริง" = เปิดหน้าสร้างปกติที่กรอกค่าจากใบต้นทางไว้แล้ว → ตรวจ แล้วบันทึกเอง
export type FlowDocType = "so" | "mo" | "bn";
export const FLOW_DOC_TYPES: Record<FlowDocType, { th: string; en: string; from: string; fromKind: FlowSourceKind }> = {
  so: { th: "ใบสั่งขาย", en: "Sales order", from: "quote_accepted", fromKind: "quote" },
  mo: { th: "ใบสั่งผลิต", en: "Production order", from: "so_created", fromKind: "so" },
  bn: { th: "ใบวางบิล", en: "Billing note", from: "dn_shipped", fromKind: "dn" },
};
/** ประเภทเอกสารที่เหตุการณ์นี้สร้างได้ (ต้องมีใบต้นทางให้ดึง) */
export const docTypesFor = (trigger?: string): FlowDocType[] => (Object.keys(FLOW_DOC_TYPES) as FlowDocType[]).filter((k) => FLOW_DOC_TYPES[k].from === trigger);
/** ลิงก์ "สร้างจริง": หน้าสร้างปกติ + ค่าจากใบต้นทาง */
export function docCreateLink(type: FlowDocType, src: FlowEventSource): string {
  if (type === "so") return `/sales/orders?new=1&from_quote=${encodeURIComponent(src.no)}`;
  if (type === "mo") return `/sales/orders?open=${encodeURIComponent(src.id)}`;
  // ใบส่งของที่ไม่ได้ผูกใบกำกับ (ส่วนใหญ่ตอนนี้) = เปิดฟอร์มเปล่า ให้เลือกเอง
  return src.ids?.length ? `/billing-notes?new=1&so=${encodeURIComponent(src.ids.join(","))}` : "/billing-notes?new=1";
}
export type FlowDocSpec = { type: FlowDocType; assignee?: FlowPerson };
export type FlowCardState = "open" | "done" | "dismissed";
export type FlowCard = {
  id: string; rule_id: string; rule: string; step: string; type: FlowDocType;
  source: FlowEventSource; title: string; link: string; assignee?: FlowPerson;
  created_at: string; state: FlowCardState; state_at?: string; state_by?: string;
};
export type FlowInbox = { kind: "flow_inbox"; v: 1; cards: FlowCard[] };
export const INBOX_ENTITY_ID = "steps_inbox";
const CARD_KEEP_DAYS = 30;
/** การ์ดที่เก็บ: เปิดอยู่ทั้งหมด (สูงสุด 300) + ที่ปิดแล้วไม่เกิน 30 วัน */
export function cleanInbox(raw: unknown, now = Date.now()): FlowInbox {
  const o = (raw ?? {}) as Record<string, unknown>;
  const cards = (Array.isArray(o.cards) ? o.cards : []).filter((c): c is FlowCard => {
    const x = c as FlowCard;
    return !!x && typeof x.id === "string" && typeof x.link === "string" && x.link.startsWith("/") && !!x.source?.no && x.type in FLOW_DOC_TYPES && ["open", "done", "dismissed"].includes(x.state);
  }).filter((c) => c.state === "open" || now - Date.parse(c.state_at ?? c.created_at) < CARD_KEEP_DAYS * 86400_000);
  const open = cards.filter((c) => c.state === "open").slice(-300);
  return { kind: "flow_inbox", v: 1, cards: [...cards.filter((c) => c.state !== "open"), ...open] };
}

/** เงื่อนไขผ่านไหม · ไม่มีเงื่อนไข = ผ่าน · ค่าที่เหตุการณ์ไม่มี = ไม่ผ่าน */
export function condsPass(conds: FlowCond[] | undefined, join: "and" | "or" | undefined, data: FlowEventData | undefined): boolean {
  if (!conds?.length) return true;
  const one = (c: FlowCond): boolean => {
    const v = data?.[c.field];
    if (v == null || v === "") return false;
    if (COND_FIELDS[c.field].kind === "num") {
      const a = Number(v), b = Number(String(c.value).replace(/,/g, ""));
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      return c.op === "gt" ? a > b : c.op === "lt" ? a < b : a === b;
    }
    const a = String(v).toLowerCase(), b = String(c.value).trim().toLowerCase();
    return c.op === "contains" ? a.includes(b) : a === b;
  };
  return join === "or" ? conds.some(one) : conds.every(one);
}

/** "สร้างงาน (Task)" — ชื่องานใช้ {เลขใบ} {ร้าน} {จำนวน} แทนค่าจากเหตุการณ์ได้ */
export type FlowTaskSpec = { title: string; assignee?: FlowPerson; due_days: number };
export function fillTaskTitle(tpl: string, ev: { title: string; data?: FlowEventData }): string {
  const d = ev.data ?? {};
  const out = tpl.replace(/\{เลขใบ\}/g, d.doc_no ?? "").replace(/\{ร้าน\}/g, d.supplier ?? "").replace(/\{จำนวน\}/g, d.count != null ? String(d.count) : "").replace(/\{เหตุการณ์\}/g, ev.title).replace(/\s+/g, " ").trim();
  return (out || ev.title).slice(0, 200);
}

// ── กฎสำเร็จรูป (เริ่มจากตัวอย่าง แล้วแก้ต่อ) ──
export type FlowRuleTemplate = { id: string; step: string; th: string; en: string; make: () => Pick<FlowRule, "title" | "auto" | "conds" | "join" | "task" | "doc"> };
export const FLOW_RULE_TEMPLATES: FlowRuleTemplate[] = [
  { id: "qt_to_so", step: "qt", th: "ลูกค้าตอบรับ → ใบสั่งขาย (รอยืนยัน)", en: "Quote accepted → sales order (to confirm)", make: () => ({ title: "ลูกค้าตอบรับ — เตรียมเปิดใบสั่งขาย", auto: { when: { key: "quote_accepted" }, acts: [{ key: "create_doc" }], status: "plan" }, doc: { type: "so" } }) },
  { id: "so_to_mo", step: "so", th: "ได้ใบสั่งขาย → ใบสั่งผลิต (รอยืนยัน)", en: "New sales order → production order (to confirm)", make: () => ({ title: "ใบสั่งขายใหม่ — เตรียมเปิดใบสั่งผลิต", auto: { when: { key: "so_created" }, acts: [{ key: "create_doc" }], status: "plan" }, doc: { type: "mo" } }) },
  { id: "dn_to_bn", step: "dn", th: "ออกใบส่งของ → ใบวางบิล (รอยืนยัน)", en: "Delivery note → billing note (to confirm)", make: () => ({ title: "ส่งของแล้ว — เตรียมวางบิล", auto: { when: { key: "dn_shipped" }, acts: [{ key: "create_doc" }], status: "plan" }, doc: { type: "bn" } }) },
  { id: "pr_notify", step: "pr", th: "ส่งใบขอซื้อ → แจ้งในระบบ", en: "PR submitted → notify", make: () => ({ title: "มีใบขอซื้อใหม่ — แจ้งฝ่ายจัดซื้อ", auto: { when: { key: "pr_submitted" }, acts: [{ key: "notify_app" }], status: "plan" } }) },
  { id: "po_big", step: "pr", th: "ใบสั่งซื้อยอดเกิน 10,000 → แจ้ง", en: "PO over 10,000 → notify", make: () => ({ title: "ใบสั่งซื้อยอดสูง — แจ้งหัวหน้า", auto: { when: { key: "po_created" }, acts: [{ key: "notify_app" }], status: "plan" }, conds: [{ field: "amount", op: "gt", value: "10000" }] }) },
  { id: "gr_task", step: "gr", th: "รับของเข้า → สร้างงานตรวจของ", en: "Goods received → inspection task", make: () => ({ title: "รับของแล้ว — สร้างงานตรวจของ", auto: { when: { key: "goods_received" }, acts: [{ key: "create_task" }, { key: "notify_app" }], status: "plan" }, task: { title: "ตรวจของที่รับเข้า {เลขใบ} ({ร้าน})", due_days: 1 } }) },
];

export type FlowPerson = { id: string; name: string; email?: string | null };
export type FlowRule = {
  id: string;
  step: string;               // ขั้น (id ใน FLOW_STEP_IDS)
  title: string;
  title_en?: string;
  auto: FlowAuto;             // เมื่อ / ถ้า / ให้ / สถานะ — รูปแบบเดียวกับกล่องอัตโนมัติบนกระดานกลาง
  conds?: FlowCond[];         // "ถ้า" ที่ระบบเช็กจริง (auto.cond = โน้ตข้อความเดิม)
  join?: "and" | "or";
  task?: FlowTaskSpec;        // ตั้งค่าของ "สร้างงาน"
  doc?: FlowDocSpec;          // ตั้งค่าของ "สร้างเอกสาร (รอยืนยัน)"
  to: { users: FlowPerson[]; line?: string; emails: string[] };
  deleted_at?: string;        // ลบแบบเก็บไว้ก่อน (กู้คืนได้ 30 วัน)
  updated_at?: string;
};
export type FlowStepsScene = { kind: "flow_steps"; v: 1; rules: FlowRule[] };
export const emptyFlowSteps = (): FlowStepsScene => ({ kind: "flow_steps", v: 1, rules: [] });

export const FLOW_STEP_LIMITS = { rules: 200, users: 20, emails: 10, trashDays: 30 };
const ID = /^[A-Za-z0-9_-]{4,40}$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : undefined);
const person = (v: unknown): FlowPerson | null => {
  const o = (v ?? {}) as Record<string, unknown>;
  const id = str(o.id, 60), name = str(o.name, 80);
  if (!id || !name) return null;
  const email = str(o.email, 120);
  return { id, name, ...(email ? { email } : {}) };
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isStepRef = (id: string) => FLOW_STEP_IDS.includes(id);

/** ข้อมูลดิบ → ก้อนที่ปลอดภัย (ทิ้ง id/ค่าที่ไม่ถูก · ตัดความยาว · ถังขยะเกิน 30 วันทิ้ง) */
export function cleanFlowSteps(raw: unknown, now = Date.now()): FlowStepsScene {
  const o = (raw ?? {}) as Record<string, unknown>;
  const fresh = (d?: string) => !d || now - Date.parse(d) < FLOW_STEP_LIMITS.trashDays * 86400_000;
  const rules: FlowRule[] = (Array.isArray(o.rules) ? o.rules : []).map((x): FlowRule | null => {
    const r = (x ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null, step = str(r.step, 40);
    if (!id || !step || !isStepRef(step)) return null;
    const to = (r.to ?? {}) as Record<string, unknown>;
    const users = (Array.isArray(to.users) ? to.users : []).map(person).filter((u): u is FlowPerson => !!u).slice(0, FLOW_STEP_LIMITS.users);
    const emails = [...new Set((Array.isArray(to.emails) ? to.emails : []).filter((e): e is string => typeof e === "string" && EMAIL.test(e.trim())).map((e) => e.trim().toLowerCase()))].slice(0, FLOW_STEP_LIMITS.emails);
    const line = typeof to.line === "string" && /^[a-z_]{2,30}$/.test(to.line) ? to.line : undefined;
    const title_en = str(r.title_en, 120), deleted_at = iso(r.deleted_at), updated_at = iso(r.updated_at);
    const conds: FlowCond[] = (Array.isArray(r.conds) ? r.conds : []).map((c): FlowCond | null => {
      const o2 = (c ?? {}) as Record<string, unknown>;
      const field = o2.field as CondField, op = o2.op as CondOp, value = str(o2.value, 80);
      if (!(field in COND_FIELDS) || !(op in COND_OPS) || !value || !COND_OPS[op].kinds.includes(COND_FIELDS[field].kind)) return null;
      return { field, op, value };
    }).filter((c): c is FlowCond => !!c).slice(0, 5);
    const tk = (r.task ?? null) as Record<string, unknown> | null;
    const tTitle = tk ? str(tk.title, 200) : undefined, tWho = tk ? person(tk.assignee) : null;
    const dk = (r.doc ?? null) as Record<string, unknown> | null, dWho = dk ? person(dk.assignee) : null;
    const doc: FlowDocSpec | undefined = dk && typeof dk.type === "string" && dk.type in FLOW_DOC_TYPES ? { type: dk.type as FlowDocType, ...(dWho ? { assignee: dWho } : {}) } : undefined;
    const task: FlowTaskSpec | undefined = tTitle ? { title: tTitle, due_days: Math.max(0, Math.min(60, Math.round(Number(tk!.due_days) || 0))), ...(tWho ? { assignee: tWho } : {}) } : undefined;
    return {
      id, step, title: str(r.title, 120) ?? "กฎใหม่", ...(title_en ? { title_en } : {}),
      auto: cleanAuto(r.auto), to: { users, emails, ...(line ? { line } : {}) },
      ...(conds.length ? { conds, join: r.join === "or" ? "or" as const : "and" as const } : {}), ...(task ? { task } : {}), ...(doc ? { doc } : {}),
      ...(deleted_at ? { deleted_at } : {}), ...(updated_at ? { updated_at } : {}),
    };
  }).filter((r): r is FlowRule => !!r && fresh(r.deleted_at)).slice(0, FLOW_STEP_LIMITS.rules);
  return { kind: "flow_steps", v: 1, rules };
}

/** ขั้นที่มีกฎ "ใช้งานอยู่" (จุดเขียวบนกล่อง) */
export const liveSteps = (scene: FlowStepsScene): Set<string> =>
  new Set(scene.rules.filter((r) => !r.deleted_at && r.auto.status === "live").map((r) => r.step));

/** กฎใช้งานจริงได้ไหม — คืนเหตุผลที่ยังไม่ทำงาน (ภาษาคน) · [] = พร้อม */
export function ruleProblems(r: Pick<FlowRule, "auto" | "to"> & Partial<Pick<FlowRule, "task" | "doc">>, t: (th: string, en: string) => string = (th) => th): string[] {
  const out: string[] = [];
  if (!r.auto.when?.key) out.push(t("ยังไม่ได้เลือก “เมื่อ”", "No trigger picked"));
  else if (!isLiveTrigger(r.auto.when.key)) out.push(t("เหตุการณ์นี้ยังไม่ต่อเข้าระบบ (รอบถัดไป)", "This trigger is not connected yet (next round)"));
  const live = r.auto.acts.filter((a) => a.key && LIVE_ACTIONS.has(a.key));
  if (!live.length) out.push(t("ยังไม่มีการกระทำที่ทำงานได้", "No working action picked"));
  if (live.some((a) => a.key === "notify_app") && !r.to.users.length) out.push(t("แจ้งในระบบ: ยังไม่ได้เลือกคนรับ", "In-app: no recipients"));
  if (live.some((a) => a.key === "notify_line") && !r.to.line) out.push(t("แจ้ง LINE: ยังไม่ได้เลือกกลุ่ม", "LINE: no group picked"));
  if (live.some((a) => a.key === "create_doc")) {
    if (!r.doc?.type) out.push(t("สร้างเอกสาร: ยังไม่ได้เลือกประเภท", "Create document: no type picked"));
    else if (!docTypesFor(r.auto.when?.key).includes(r.doc.type)) out.push(t(`สร้าง${FLOW_DOC_TYPES[r.doc.type].th}ได้เมื่อ “${FLOW_DOC_TYPES[r.doc.type].from === "quote_accepted" ? "ใบเสนอราคา: ลูกค้าตอบรับ" : FLOW_DOC_TYPES[r.doc.type].from === "so_created" ? "ได้ใบสั่งขายใหม่" : "ออกใบส่งของ"}” เท่านั้น`, "This document type needs a matching trigger"));
  }
  if (live.some((a) => a.key === "create_task") && !r.task?.title) out.push(t("สร้างงาน: ยังไม่ได้ตั้งชื่องาน", "Create task: no title"));
  if (live.some((a) => a.key === "send_email") && !r.to.emails.length && !r.to.users.some((u) => u.email)) out.push(t("ส่งอีเมล: ยังไม่มีอีเมลคนรับ", "Email: no address"));
  return out;
}

/** ข้อความแจ้งของกฎ (ใช้ทั้งส่งจริงและ "ลองกฎ") */
export function ruleMessage(r: Pick<FlowRule, "title">, ev: { title: string; body: string }): { title: string; body: string } {
  return { title: `⚡ ${ev.title}`, body: `${ev.body}\n— กฎอัตโนมัติ: ${r.title}` };
}

/** สรุปความต่าง (ลง audit changes) */
export function flowStepsDiff(before: FlowStepsScene, after: FlowStepsScene): Record<string, unknown> {
  const sig = (x: unknown) => JSON.stringify(x);
  const A = new Map(before.rules.map((x) => [x.id, x])), B = new Map(after.rules.map((x) => [x.id, x]));
  return {
    rules: {
      added: [...B.keys()].filter((k) => !A.has(k)),
      removed: [...A.keys()].filter((k) => !B.has(k)),
      trashed: [...B.values()].filter((x) => x.deleted_at && !A.get(x.id)?.deleted_at).map((x) => x.id),
      restored: [...B.values()].filter((x) => !x.deleted_at && A.get(x.id)?.deleted_at).map((x) => x.id),
      changed: [...B.values()].filter((x) => A.has(x.id) && sig(A.get(x.id)) !== sig(x)).map((x) => x.id),
    },
  };
}

export type { AutoStatus };
