/**
 * ⚡ ระบบอัตโนมัติ — ฝั่งเซิร์ฟเวอร์ (ห้าม import จากหน้าจอ) · กติกาล้วน = lib/automation-chain
 *
 * ทางเดิน: สถานะเอกสารเปลี่ยน (หน้าไหนก็ได้) → trigger ในฐานข้อมูลจดลง erp_status_events
 *   → ตัวตั้งเวลา /api/cron/automation (ทุก 5 นาที) หรือปุ่ม "ทำตอนนี้" เรียก processChainEvents
 *   → เทียบกับกฎใน erp_canvas_sketches flow_map_canvas/steps (scene.chains · when[] หรือ · if · then[] เรียงลำดับ)
 *   → แต่ละการกระทำ: รอยืนยัน = การ์ดในแท็บ "รอยืนยัน" (addInboxCard) · ทำเลย = ในนามคนตั้งกฎ (สถานะ = ประตูเดิมผ่าน erp_rpc_as_user)
 *   ทุกการกระทำลง audit "automation.chain" แยกกัน (พังอันหนึ่งไม่ล้มอันอื่น) · ย้อนได้: สถานะ (ประตูมี revert) · สร้างงาน (ปิดงาน)
 *   กันวน: ทำต่อเนื่องไม่เกิน CHAIN_LIMITS.depth ทอด · ใบเดียวกันไม่ทำซ้ำด้วยกฎเดิมในรอบเดียว
 *   ลองกฎ (tryChain) = เอกสารจริง 30 วันล่าสุด ไม่แก้ข้อมูล
 * ตาราง erp_status_events ยังไม่มี (ยังไม่ลง migration) = คืน ready:false ไม่ล้ม
 * รอบ 2 (2026-12-13): รอก่อนทำ / นอกเวลาทำงาน = เข้าคิว (แถว chain_wait_queue) แล้วทำเมื่อถึงเวลา · เริ่มจากเวลา (ไม่เคลื่อนไหว X วัน / ทุกวัน) = แถว chain_time_state
 *   ทำครั้งเดียวต่อใบ = เช็กประวัติ audit (metadata.src_id) · ทำไม่สำเร็จ = แจ้งเจ้าของกฎในระบบ (erp_notifications) · ตั้งค่าช่อง = แก้ช่องคน/วันที่ของใบ (ลงประวัติ เดิม→ใหม่)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { rpcAsUser, type AsUserFn } from "@/lib/rpc-as-user";
import { absoluteUrl } from "@/lib/app-url";
import { nextTaskNo } from "@/lib/creative-tasks-server";
import { updateCreativeTask } from "@/lib/creative-task-update-server";
import { defaultStatusStart, findTransition } from "@/lib/creative-statuses-server";
import { loadUserAccess } from "@/lib/menu-pages-server";
import { loadFlowSteps, addInboxCard, loadInbox, setCardsState } from "@/lib/flow-steps-server";
import { DOC_EVENT_TRIGGER, STEPS_ENTITY_TYPE, type FlowCard, type FlowDocType, type FlowRule, type FlowSourceKind } from "@/lib/flow-steps";
import { runDocEventRules, runOverdueRules, flushDigests, renderRule, deliver, recipients, docRefs, type DocEventRow, type DocRuleResult } from "@/lib/doc-events-server";
import { EV_DOCS, EV_KINDS, EV_CHANNELS, isEvDoc, evMatch, evContext, evStatusLabel, fillTemplate, defaultTitle, docNo, type EvDoc, type EvEventInfo } from "@/lib/doc-events";
import {
  CHAIN_DOCS, CHAIN_RPC, CHAIN_LIMITS, NOTE_DOCS, DRAFT_SRC, DRAFT_KINDS, isMoveDoc, moveStatusName, chainTarget, inWorkHours, nextWorkStart, settableFields, chainLabel, chainProblems, condLabel, evalIf, linked, isChainDoc, relDocsNeeded, sibKey,
  type ChainAction, type ChainDoc, type ChainEvent, type ChainIfData, type ChainRule, type ChainTime,
} from "@/lib/automation-chain";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;
const CHUNK = 200;

/** ช่องเชื่อมในฐานข้อมูลจริง — holder = ตารางที่มีช่อง fk */
type LinkSpec = { holder: ChainDoc; other: ChainDoc; table: string; idCol: string; fk: string; array?: boolean };
const LINKS: LinkSpec[] = [
  { holder: "mo", other: "so", table: "manufacturing_orders", idCol: "id", fk: "so_order_id" },
  { holder: "bn", other: "iv", table: "erp_playground_billing_note_lines", idCol: "billing_note_id", fk: "so_id" },
  { holder: "dn", other: "iv", table: "erp_playground_delivery_notes", idCol: "id", fk: "so_ids", array: true },
  { holder: "qt", other: "iv", table: "erp_playground_quotations", idCol: "id", fk: "converted_so_id" },
  { holder: "so", other: "qt", table: "so_orders", idCol: "id", fk: "quote_id" },
  { holder: "so", other: "iv", table: "so_orders", idCol: "id", fk: "invoice_so_id" },
];

const groupBy = <T,>(xs: T[], key: (x: T) => string): [string, T[]][] => { const m = new Map<string, T[]>(); for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]); return [...m]; };
const chunks = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, i * CHUNK + CHUNK));

/** เอกสาร from (ids) → เอกสาร to ที่ผูกอยู่ · Map<fromId, toIds> */
export async function relatedIds(admin: Admin, from: ChainDoc, to: ChainDoc, ids: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const add = (k: string, v: string) => { if (!k || !v) return; const a = out.get(k) ?? []; if (!a.includes(v)) a.push(v); out.set(k, a); };
  const spec = LINKS.find((l) => (l.holder === from && l.other === to) || (l.holder === to && l.other === from));
  if (!spec || !ids.length) return out;
  for (const c of chunks([...new Set(ids)])) {
    if (spec.holder === from) {
      const { data } = await admin.from(spec.table).select(`${spec.idCol}, ${spec.fk}`).in(spec.idCol, c);
      for (const r of (data ?? []) as unknown as Row[]) {
        const v = r[spec.fk];
        for (const x of spec.array ? (Array.isArray(v) ? v : []) : [v]) add(String(r[spec.idCol] ?? ""), String(x ?? ""));
      }
    } else {
      const q = admin.from(spec.table).select(`${spec.idCol}, ${spec.fk}`);
      const { data } = await (spec.array ? q.overlaps(spec.fk, c) : q.in(spec.fk, c));
      for (const r of (data ?? []) as unknown as Row[]) {
        const v = r[spec.fk];
        for (const x of spec.array ? (Array.isArray(v) ? v : []) : [v]) if (c.includes(String(x))) add(String(x), String(r[spec.idCol] ?? ""));
      }
    }
  }
  return out;
}

type DocInfo = { status: string; no: string };
export async function docInfo(admin: Admin, doc: ChainDoc, ids: string[]): Promise<Map<string, DocInfo>> {
  const d = CHAIN_DOCS[doc], out = new Map<string, DocInfo>();
  for (const c of chunks([...new Set(ids)])) {
    const { data } = await admin.from(d.table).select(`id, status, ${d.noCol}`).in("id", c);
    for (const r of (data ?? []) as unknown as Row[]) out.set(String(r.id), { status: String(r.status ?? ""), no: String(r[d.noCol] ?? r.id) });
  }
  return out;
}

export type ChainPlanItem = { id: string; no: string; status: string; why?: string };

/** ใบขายของใบนี้ (เปิดใบส่งของร่าง): ใบขายเอง · ใบสั่งขาย/ใบเสนอราคา → ใบขายที่ผูก · ใบสั่งผลิต → ใบสั่งขาย → ใบขาย */
async function invoicesOf(admin: Admin, doc: EvDoc, id: string): Promise<string[]> {
  if (doc === "iv") return [id];
  if (doc === "so" || doc === "qt") return (await relatedIds(admin, doc, "iv", [id])).get(id) ?? [];
  if (doc === "mo") {
    const so = (await relatedIds(admin, "mo", "so", [id])).get(id) ?? [];
    return [...new Set([...(await relatedIds(admin, "so", "iv", so)).values()].flat())];
  }
  return [];
}
/** ใบขายที่ควรเปิดใบส่งของร่าง: ไม่ยกเลิก/ไม่ร่าง และยังไม่มีใบส่งของที่ไม่ยกเลิก */
async function draftTargets(admin: Admin, doc: EvDoc, id: string): Promise<{ go: ChainPlanItem[]; skip: string[]; skipEn: string[] }> {
  const ids = await invoicesOf(admin, doc, id);
  const info = await docInfo(admin, "iv", ids);
  const dns = await relatedIds(admin, "iv", "dn", ids);
  const dnInfo = await docInfo(admin, "dn", [...new Set([...dns.values()].flat())]);
  const go: ChainPlanItem[] = [], skip: string[] = [], skipEn: string[] = [];
  for (const x of ids) {
    const d = info.get(x); if (!d) continue;
    if (d.status === "cancelled" || d.status === "draft") { skip.push(`${d.no} เป็น “${CHAIN_DOCS.iv.statuses[d.status]?.th ?? d.status}”`); skipEn.push(`${d.no} is ${d.status}`); continue; }
    const has = (dns.get(x) ?? []).map((y) => dnInfo.get(y)).find((y) => y && y.status !== "cancelled");
    if (has) { skip.push(`${d.no} มีใบส่งของ ${has.no} แล้ว`); skipEn.push(`${d.no} already has ${has.no}`); continue; }
    go.push({ id: x, no: d.no, status: d.status });
  }
  return { go, skip, skipEn };
}
// ── อ่านใบ (ทุกช่อง) ──
async function rowsOf(admin: Admin, doc: EvDoc, ids: string[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  for (const c of chunks([...new Set(ids)])) {
    const { data } = await admin.from(EV_DOCS[doc].table).select("*").in("id", c);
    for (const r of (data ?? []) as Row[]) out.set(String(r.id), r);
  }
  return out;
}

/** 1 ใบที่เข้าเงื่อนไข "เมื่อ" */
export type ChainHit = { doc: EvDoc; id: string; ev: EvEventInfo; row: Row };
type Prep = { rel: Map<string, Partial<Record<ChainDoc, string[]>>>; relRows: Partial<Record<ChainDoc, Map<string, Row>>>; sib: Map<string, Record<string, boolean>> };

/** เตรียมข้อมูลใบที่ผูกกัน + "ทุกใบครบ" ของใบชุดนี้ (ครั้งเดียวต่อกฎ) */
async function prepare(admin: Admin, rule: ChainRule, hits: ChainHit[]): Promise<Prep> {
  const p: Prep = { rel: new Map(), relRows: {}, sib: new Map() };
  const need = relDocsNeeded(rule);
  const byDoc = new Map<ChainDoc, string[]>();
  for (const h of hits) if (isChainDoc(h.doc)) byDoc.set(h.doc, [...(byDoc.get(h.doc) ?? []), h.id]);
  for (const [src, ids] of byDoc) {
    for (const rel of need) {
      if (rel === src || !linked(src, rel)) continue;
      const m = await relatedIds(admin, src, rel, ids);
      for (const [id, xs] of m) p.rel.set(`${src}|${id}`, { ...(p.rel.get(`${src}|${id}`) ?? {}), [rel]: xs });
    }
    for (const c of rule.if.items) {
      if (c.type !== "siblings" || c.via === src || !linked(src, c.via)) continue;
      const vias = await relatedIds(admin, src, c.via, ids);
      const viaIds = [...new Set([...vias.values()].flat())];
      const sibs = await relatedIds(admin, c.via, src, viaIds);
      const st = await docInfo(admin, src, [...new Set([...sibs.values()].flat())]);
      for (const id of ids) {
        const vs = vias.get(id) ?? [];
        const ok = vs.length > 0 && vs.every((v) => {
          const xs = (sibs.get(v) ?? []).map((x) => st.get(x)?.status).filter((x): x is string => !!x && (x !== "cancelled" || c.status === "cancelled"));
          return xs.length > 0 && xs.every((x) => x === c.status);
        });
        p.sib.set(`${src}|${id}`, { ...(p.sib.get(`${src}|${id}`) ?? {}), [sibKey(c.via, c.status)]: ok });
      }
    }
  }
  const relFieldDocs = [...new Set(rule.if.items.flatMap((c) => (c.type === "field" && c.rel ? [c.rel] : [])))];
  for (const rel of relFieldDocs) {
    const ids = [...new Set([...p.rel.values()].flatMap((m) => m[rel] ?? []))];
    if (ids.length) p.relRows[rel] = await rowsOf(admin, rel, ids);
  }
  return p;
}
const ifData = (p: Prep, h: ChainHit): ChainIfData => {
  const rel = p.rel.get(`${h.doc}|${h.id}`) ?? {};
  const relRows: ChainIfData["rel"] = {};
  for (const [d, ids] of Object.entries(rel) as [ChainDoc, string[]][]) { const m = p.relRows[d]; if (m) relRows[d] = ids.map((x) => m.get(x)).filter((r): r is Row => !!r); }
  return { row: h.row, rel: relRows, sib: p.sib.get(`${h.doc}|${h.id}`) ?? {} };
};

// ── คิดว่าการกระทำแต่ละอย่างจะทำอะไร (ยังไม่ทำจริง) ──
type Txt = { th: string; en: string };
export type ActPlan = { act: string; type: ChainAction["type"]; ok: boolean; text: Txt; targets?: ChainPlanItem[] };
const T = (th: string, en: string): Txt => ({ th, en });
const stTxt = (doc: ChainDoc, st: string): Txt => ({ th: CHAIN_DOCS[doc].statuses[st]?.th ?? st, en: CHAIN_DOCS[doc].statuses[st]?.en ?? st });

async function planAct(admin: Admin, rule: ChainRule, a: ChainAction, h: ChainHit, p: Prep): Promise<ActPlan> {
  const base = { act: a.id, type: a.type };
  const rname = rule.title || chainLabel(rule);
  const ctx = evContext(h.doc, h.row, h.ev, { link: absoluteUrl(EV_DOCS[h.doc].href) ?? EV_DOCS[h.doc].href, rule: rname, refs: await docRefs(admin, h.doc, h.row) });
  switch (a.type) {
    case "status": {
      const tg = chainTarget(a.doc, a.status), D = CHAIN_DOCS[a.doc];
      if (!tg || !isChainDoc(h.doc) || !linked(h.doc, a.doc)) return { ...base, ok: false, text: T(`ข้าม: ${EV_DOCS[h.doc].th} ไม่ได้ผูกกับ${D.th}`, `Skipped: ${EV_DOCS[h.doc].en} isn't linked to ${D.en}`) };
      const ids = p.rel.get(`${h.doc}|${h.id}`)?.[a.doc] ?? [];
      if (!ids.length) return { ...base, ok: false, text: T(`ข้าม: ไม่มี${D.th}ที่ผูกกับใบนี้`, `Skipped: no linked ${D.en}`) };
      const info = await docInfo(admin, a.doc, ids);
      const go: ChainPlanItem[] = [], why: string[] = [], whyEn: string[] = [];
      for (const id of ids) {
        const d = info.get(id); if (!d) continue;
        if (d.status === a.status) { why.push(`${d.no} เป็น “${stTxt(a.doc, a.status).th}” อยู่แล้ว`); whyEn.push(`${d.no} is already “${stTxt(a.doc, a.status).en}”`); continue; }
        if (!tg.from.includes(d.status)) { why.push(`${d.no} สถานะ “${stTxt(a.doc, d.status).th}” ข้ามไป “${stTxt(a.doc, a.status).th}” ไม่ได้`); whyEn.push(`${d.no} is “${stTxt(a.doc, d.status).en}”, can't jump to “${stTxt(a.doc, a.status).en}”`); continue; }
        go.push({ id, no: d.no, status: d.status });
      }
      const how = a.mode === "auto" && tg.auto && rule.owner && CHAIN_RPC[a.doc] ? T("ทำเลย", "do now") : T("ขึ้นการ์ดรอยืนยัน", "card to confirm");
      if (!go.length) return { ...base, ok: false, text: T(`ข้าม: ${why.join(" · ") || "ไม่มีใบที่เปลี่ยนได้"}`, `Skipped: ${whyEn.join(" · ") || "nothing to change"}`) };
      return { ...base, ok: true, targets: go, text: T(`${D.th} ${go.map((g) => g.no).join(", ")} → ${stTxt(a.doc, a.status).th} (${how.th})${why.length ? ` · ข้าม ${why.join(" · ")}` : ""}`, `${D.en} ${go.map((g) => g.no).join(", ")} → ${stTxt(a.doc, a.status).en} (${how.en})${whyEn.length ? ` · skipped ${whyEn.join(" · ")}` : ""}`) };
    }
    case "notify": {
      const ch = a.channels.map((c) => EV_CHANNELS[c]);
      return { ...base, ok: a.channels.length > 0, text: T(`แจ้ง ${ch.map((c) => c.th).join("/")}: “${fillTemplate(a.title || defaultTitle({ doc: h.doc, kind: h.ev.kind }), ctx)}”${a.mode === "confirm" ? " (รอยืนยัน)" : ""}`, `Notify ${ch.map((c) => c.en).join("/")}${a.mode === "confirm" ? " (to confirm)" : ""}`) };
    }
    case "task": {
      const title = fillTemplate(a.title, ctx);
      return { ...base, ok: !!a.title, text: T(`สร้างงาน “${title}”${a.assignee ? ` → ${a.assignee.name}` : ""} กำหนด +${a.due_days} วัน${a.mode === "confirm" ? " (รอยืนยัน)" : ""}`, `Create task “${title}”${a.assignee ? ` → ${a.assignee.name}` : ""} due +${a.due_days}d${a.mode === "confirm" ? " (to confirm)" : ""}`) };
    }
    case "field": {
      const fs_ = settableFields(h.doc);
      const sets = a.sets.filter((x) => fs_.some(([k]) => k === x.col) && (x.user || x.days != null));
      if (!sets.length) return { ...base, ok: false, text: T(`ข้าม: ${EV_DOCS[h.doc].th} ไม่มีช่องที่ตั้งไว้`, `Skipped: ${EV_DOCS[h.doc].en} has none of these fields`) };
      const txt = (en: boolean) => sets.map((x) => { const f = EV_DOCS[h.doc].fields[x.col]; return `${en ? f.en : f.th} = ${x.user ? x.user.name : dayStr(x.days ?? 0)}`; }).join(", ");
      return { ...base, ok: true, text: T(`ตั้งค่า ${txt(false)}${a.mode === "confirm" ? " (รอยืนยัน)" : ""}`, `Set ${txt(true)}${a.mode === "confirm" ? " (to confirm)" : ""}`) };
    }
    case "draft": {
      const K = DRAFT_KINDS[a.make];
      if (!DRAFT_SRC.includes(h.doc)) return { ...base, ok: false, text: T(`ข้าม: ${EV_DOCS[h.doc].th} หาใบขายไม่ได้`, `Skipped: no invoice for ${EV_DOCS[h.doc].en}`) };
      const { go, skip, skipEn } = await draftTargets(admin, h.doc, h.id);
      const sk = skip.length ? ` · ข้าม ${skip.join(" · ")}` : "", skEn = skipEn.length ? ` · skipped ${skipEn.join(" · ")}` : "";
      if (!go.length) return { ...base, ok: false, text: T(`ข้าม: ไม่มีใบขายที่ต้องเปิดใบส่งของ${sk}`, `Skipped: no invoice needs a delivery note${skEn}`) };
      if (a.mode === "auto" && !rule.owner) return { ...base, ok: false, text: T("ข้าม: กฎยังไม่มีเจ้าของ — บันทึกกฎอีกครั้ง", "Skipped: the rule has no owner — save it again") };
      return { ...base, ok: true, targets: go, text: T(`เปิด${K.th} จาก ${go.map((g) => g.no).join(", ")}${a.mode === "confirm" ? " (รอยืนยัน)" : ""}${sk}`, `Open a ${K.en.toLowerCase()} from ${go.map((g) => g.no).join(", ")}${a.mode === "confirm" ? " (to confirm)" : ""}${skEn}`) };
    }
    case "move": {
      if (!isMoveDoc(h.doc)) return { ...base, ok: false, text: T(`ข้าม: ${EV_DOCS[h.doc].th} ยังเปลี่ยนสถานะอัตโนมัติไม่ได้`, `Skipped: ${EV_DOCS[h.doc].en} can't change status automatically`) };
      const cur = String(h.row.status ?? ""), to = a.status, no = docNo(h.doc, h.row);
      const nm = (s: string) => T(moveStatusName(h.doc, s), moveStatusName(h.doc, s, (_x, y) => y));
      if (cur === to) return { ...base, ok: false, text: T(`ข้าม: ${no} เป็น “${nm(to).th}” อยู่แล้ว`, `Skipped: ${no} is already “${nm(to).en}”`) };
      if (!(await findTransition(admin, cur, to))) return { ...base, ok: false, text: T(`ข้าม: เส้นทาง “${nm(cur).th}” → “${nm(to).th}” ไม่มีในตั้งค่างาน`, `Skipped: no “${nm(cur).en}” → “${nm(to).en}” path in task settings`) };
      return { ...base, ok: true, targets: [{ id: h.id, no, status: cur }], text: T(`${no}: ${nm(cur).th} → ${nm(to).th}${a.mode === "confirm" ? " (รอยืนยัน)" : ""}`, `${no}: ${nm(cur).en} → ${nm(to).en}${a.mode === "confirm" ? " (to confirm)" : ""}`) };
    }
    case "note": {
      if (!NOTE_DOCS[h.doc]) return { ...base, ok: false, text: T(`ข้าม: ${EV_DOCS[h.doc].th} ยังไม่มีช่องความเห็น`, `Skipped: ${EV_DOCS[h.doc].en} has no comments`) };
      return { ...base, ok: !!a.text, text: T(`เพิ่มความเห็น “${fillTemplate(a.text, ctx).slice(0, 80)}”${a.mode === "confirm" ? " (รอยืนยัน)" : ""}`, `Add comment${a.mode === "confirm" ? " (to confirm)" : ""}`) };
    }
  }
}

const dayStr = (days: number) => new Date(Date.now() + 7 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
// ── ทำจริง ──
const CARD_TYPE: Record<ChainDoc, FlowDocType> = { qt: "so", so: "so", iv: "so", mo: "mo", dn: "bn", bn: "bn" };
const srcKind = (doc: EvDoc): FlowSourceKind => (["qt", "so", "iv", "mo", "dn", "bn", "task", "pr", "po", "gr"].includes(doc) ? doc : "task") as FlowSourceKind;
type Actor = { id: string; name: string };
const audit = (admin: Admin, rule: ChainRule, a: ChainAction, h: ChainHit, actor: Actor | null, meta: Row) =>
  writeAudit(admin, { action: "automation.chain", entityType: h.doc, entityId: h.id, ...(actor ? { actorId: actor.id, actorName: `อัตโนมัติ (${actor.name})` } : { actorName: "อัตโนมัติ" }),
    metadata: { rule_id: rule.id, rule: rule.title || chainLabel(rule), act_id: a.id, act_type: a.type, src_doc: h.doc, src_id: h.id, src_no: docNo(h.doc, h.row), ...meta } });

/** สร้างกฎแจ้งเตือนชั่วคราวจากการกระทำ "แจ้งเตือน" → ใช้ตัวส่งกลางเดิม (ผู้รับ/ช่องทาง/ช่วงเงียบ) */
const notifyRule = (rule: ChainRule, a: Extract<ChainAction, { type: "notify" }>, doc: EvDoc, kind: EvEventInfo["kind"]): FlowRule => ({
  id: `${rule.id}_${a.id}`, step: "auto", title: rule.title || chainLabel(rule),
  auto: { when: { key: DOC_EVENT_TRIGGER }, acts: a.channels.map((c) => ({ key: EV_CHANNELS[c].act })), status: "live" } as FlowRule["auto"],
  to: { users: a.users.map((u) => ({ id: u.id, name: u.name, email: u.email ?? null })), emails: [], ...(a.line ? { line: a.line } : {}) },
  ev: { doc, kind }, ...(a.who ? { who: a.who } : {}),
  ...(a.title || a.body ? { msg: { ...(a.title ? { title: a.title } : {}), ...(a.body ? { app: a.body, line: a.body, email: a.body, discord: a.body, tv: a.body.slice(0, 300) } : {}) } } : {}),
});

/** ทำ 1 การกระทำ "ทำเลย" ในนาม actor · คืนผลภาษาคน · พังไม่ล้มอย่างอื่น */
async function doAct(admin: Admin, rule: ChainRule, a: ChainAction, h: ChainHit, plan: ActPlan, actor: Actor | null, touched: Set<string>): Promise<{ ok: boolean; error?: string }> {
  const rname = rule.title || chainLabel(rule);
  const ctx = evContext(h.doc, h.row, h.ev, { link: absoluteUrl(EV_DOCS[h.doc].href) ?? EV_DOCS[h.doc].href, rule: rname, refs: await docRefs(admin, h.doc, h.row) });
  switch (a.type) {
    case "status": {
      const tg = chainTarget(a.doc, a.status)!, fn = CHAIN_RPC[a.doc];
      if (!actor || !fn || !tg.auto) return { ok: false, error: "ต้องให้คนยืนยัน" };
      let bad = 0;
      for (const it of plan.targets ?? []) {
        const { error } = await rpcAsUser(admin, actor.id)(fn as AsUserFn, { p_id: it.id, p_action: tg.action, p_actor: `อัตโนมัติ: ${rname}`.slice(0, 120), p_reason: tg.reason ? `อัตโนมัติจากกฎ: ${rname}`.slice(0, 200) : null });
        if (error) { bad++; await audit(admin, rule, a, h, actor, { mode: "auto", doc: a.doc, no: it.no, failed: error.message }); continue; }
        touched.add(`${a.doc}|${it.id}`);
        await writeAudit(admin, { action: "automation.chain", entityType: a.doc, entityId: it.id, actorId: actor.id, actorName: `อัตโนมัติ (${actor.name})`,
          metadata: { rule_id: rule.id, rule: rname, act_id: a.id, act_type: "status", mode: "auto", doc: a.doc, no: it.no, field: "status", old_value: it.status, new_value: a.status, action: tg.action, revert: !!tg.revert, src_doc: h.doc, src_id: h.id, src_no: docNo(h.doc, h.row) } });
      }
      return bad ? { ok: false, error: `ไม่สำเร็จ ${bad} ใบ` } : { ok: true };
    }
    case "notify": {
      const fr = notifyRule(rule, a, h.doc, h.ev.kind);
      const msg = await renderRule(admin, fr, h.row, h.ev);
      const sent = await deliver(admin, fr, msg, await recipients(admin, fr, h.row));
      await audit(admin, rule, a, h, actor, { mode: "auto", title: msg.title, sent });
      return { ok: true };
    }
    case "task": {
      const due = new Date(Date.now() + 7 * 3600_000 + a.due_days * 86400_000).toISOString().slice(0, 10);
      const { data: t, error } = await admin.from("erp_creative_tasks").insert({
        task_no: await nextTaskNo(admin), title: fillTemplate(a.title, ctx).slice(0, 200), description: `สร้างโดยระบบอัตโนมัติ “${rname}”\n${EV_DOCS[h.doc].th} ${docNo(h.doc, h.row)}\n${ctx["ลิงก์"] ?? ""}`,
        priority: "normal", ...(await defaultStatusStart(admin)), assignee_id: a.assignee?.id ?? null, due_date: due, ...(actor ? { created_by: actor.id } : {}),
      }).select("id, task_no").single();
      if (error || !t) return { ok: false, error: error?.message ?? "สร้างงานไม่สำเร็จ" };
      touched.add(`task|${t.id}`);
      await audit(admin, rule, a, h, actor, { mode: "auto", task_id: t.id, task_no: t.task_no, revert: true, no: t.task_no });
      return { ok: true };
    }
    case "field": {
      const D = EV_DOCS[h.doc], ok = settableFields(h.doc);
      const patch: Row = {}, old: Row = {};
      for (const x of a.sets) {
        if (!ok.some(([k]) => k === x.col)) continue;
        const v = x.user ? x.user.id : x.days != null ? dayStr(x.days) : undefined;
        if (v === undefined || String(h.row[x.col] ?? "").slice(0, 10) === String(v).slice(0, 10)) continue;
        patch[x.col] = v; old[x.col] = h.row[x.col] ?? null;
      }
      if (!Object.keys(patch).length) { await audit(admin, rule, a, h, actor, { mode: "auto", text: "ค่าตรงอยู่แล้ว" }); return { ok: true }; }
      const { error } = await admin.from(D.table).update(patch).eq("id", h.id);
      if (error) return { ok: false, error: error.message };
      touched.add(`${h.doc}|${h.id}`);
      await audit(admin, rule, a, h, actor, { mode: "auto", no: docNo(h.doc, h.row), table: D.table, changes: Object.fromEntries(Object.keys(patch).map((k) => [k, { old: old[k], new: patch[k] }])), revert: true });
      return { ok: true };
    }
    case "draft": {
      if (!actor) return { ok: false, error: "ต้องมีเจ้าของกฎ" };
      const ids = (plan.targets ?? []).map((x) => x.id);
      if (!ids.length) return { ok: true };
      const { data: ivs } = await admin.from("erp_playground_sales_orders").select("id, so_number, customer_id, customer_name, customer_code").in("id", ids);
      const { data: lines } = await admin.from("erp_playground_so_lines").select("so_id, product_id, sku, product_name, qty, unit, note, sort_order").in("so_id", ids).order("sort_order");
      const groups = groupBy((ivs ?? []) as Row[], (r) => String(r.customer_id ?? r.customer_name ?? r.id));
      const made: { id: string; no: string }[] = [];
      let bad = "";
      for (const [, g] of groups) {
        const gi = g.map((r) => String(r.id));
        const header = { customer_id: g[0].customer_id ?? null, customer_name: g[0].customer_name ?? null, customer_code: g[0].customer_code ?? null, delivery_date: dayStr(0),
          note: `สร้างร่างอัตโนมัติจากกฎ “${rname}” (${EV_DOCS[h.doc].th} ${docNo(h.doc, h.row)})`.slice(0, 300), so_ids: gi, so_numbers: g.map((r) => String(r.so_number ?? "")) };
        const no = (sid: string) => String(g.find((r) => String(r.id) === sid)?.so_number ?? "");
        const ls = ((lines ?? []) as Row[]).filter((l) => gi.includes(String(l.so_id))).map((l) => ({ product_id: l.product_id ?? null, sku: l.sku ?? null, product_name: l.product_name ?? "", qty: Number(l.qty) || 0, unit: l.unit ?? "ชิ้น", note: [l.note, `จาก ${no(String(l.so_id))}`].filter(Boolean).join(" · ") }));
        const { data, error } = await rpcAsUser(admin, actor.id)("erp_playground_delivery_note_create", { p_header: header, p_lines: ls, p_actor: `อัตโนมัติ: ${rname}`.slice(0, 120) });
        if (error || !data) { bad = error?.message ?? "สร้างใบส่งของไม่สำเร็จ"; continue; }
        const id = String(data), dn = (await docInfo(admin, "dn", [id])).get(id);
        made.push({ id, no: dn?.no ?? id });
        touched.add(`dn|${id}`);
      }
      if (made.length) await audit(admin, rule, a, h, actor, { mode: "auto", doc: "dn", dn_ids: made.map((m) => m.id), no: made.map((m) => m.no).join(", "), text: `ใบส่งของร่าง ${made.map((m) => m.no).join(", ")}`, revert: true });
      if (bad) { await audit(admin, rule, a, h, actor, { mode: "auto", failed: bad }); return { ok: false, error: bad }; }
      return { ok: true };
    }
    case "move": {
      // ด่านสถานะงานตัวเดียวกับปุ่มบนหน้าเว็บ (เส้นทางจากตั้งค่างาน · อนุมัติ/ตีกลับต้องมีสิทธิ์ tasks.approve ของ "คนทำ" · ลงประวัติ status:a→b)
      if (!actor) return { ok: false, error: "ต้องมีเจ้าของกฎ" };
      const it = plan.targets?.[0];
      if (!it) return { ok: true };
      const access = await loadUserAccess(actor.id);
      if (!access.active) return { ok: false, error: "บัญชีเจ้าของกฎถูกปิดใช้งาน" };
      const r = await updateCreativeTask(admin, h.id, { action: "transition", to: a.status }, { id: actor.id, email: `อัตโนมัติ (${actor.name})` }, (perm) => access.can(perm));
      if (!r.ok) { await audit(admin, rule, a, h, actor, { mode: "auto", no: it.no, failed: r.error }); return { ok: false, error: r.error }; }
      touched.add(`${h.doc}|${h.id}`);
      await audit(admin, rule, a, h, actor, { mode: "auto", doc: h.doc, no: it.no, field: "status", old_value: it.status, new_value: a.status, revert: true });
      return { ok: true };
    }
    case "note": {
      const spec = NOTE_DOCS[h.doc];
      if (!spec) return { ok: false, error: "เอกสารนี้ไม่มีช่องความเห็น" };
      const body = `⚡ ${fillTemplate(a.text, ctx)}`.slice(0, 1000);
      const row: Row = { [spec.idCol]: h.id, body, ...(spec.extra ?? {}) };
      if (h.doc === "ds") Object.assign(row, { created_by: actor?.id ?? null, source: "staff" });
      if (h.doc === "task") Object.assign(row, { author_id: actor?.id ?? null, author_name: `อัตโนมัติ${actor ? ` (${actor.name})` : ""}` });
      if (h.doc === "pt") { if (!actor) return { ok: false, error: "ต้องมีเจ้าของกฎ" }; Object.assign(row, { user_id: actor.id }); }
      const { data, error } = await admin.from(spec.table).insert(row).select("id").single();
      if (error || !data) return { ok: false, error: error?.message ?? "เพิ่มความเห็นไม่สำเร็จ" };
      touched.add(`${h.doc}|${h.id}`);
      await audit(admin, rule, a, h, actor, { mode: "auto", comment_id: data.id, table: spec.table, text: body });
      return { ok: true };
    }
  }
}

/** การ์ดรอยืนยัน */
async function cardFor(admin: Admin, rule: ChainRule, a: ChainAction, h: ChainHit, plan: ActPlan): Promise<number> {
  const rname = rule.title || chainLabel(rule);
  let n = 0;
  if (a.type === "status") {
    const D = CHAIN_DOCS[a.doc];
    for (const it of plan.targets ?? []) {
      const card: FlowCard = {
        id: crypto.randomUUID(), rule_id: rule.id, rule: rname, step: "auto", type: CARD_TYPE[a.doc],
        source: { kind: srcKind(a.doc), id: it.id, no: it.no }, chain: { doc: a.doc, status: a.status, from: it.status },
        title: `${D.th} ${it.no}: ${D.statuses[it.status]?.th ?? it.status} → ${D.statuses[a.status]?.th ?? a.status}`, link: D.href, created_at: new Date().toISOString(), state: "open",
      };
      if (await addInboxCard(admin, card).catch(() => false)) {
        n++;
        await writeAudit(admin, { action: "automation.chain", entityType: a.doc, entityId: it.id, actorName: "อัตโนมัติ",
          metadata: { rule_id: rule.id, rule: rname, act_id: a.id, act_type: "status", mode: "confirm", doc: a.doc, no: it.no, card_id: card.id, old_value: it.status, new_value: a.status, src_doc: h.doc, src_id: h.id, src_no: docNo(h.doc, h.row) } });
      }
    }
    return n;
  }
  const no = docNo(h.doc, h.row);
  const card: FlowCard = {
    id: crypto.randomUUID(), rule_id: rule.id, rule: rname, step: "auto", type: "so",
    source: { kind: srcKind(h.doc), id: h.id, no }, cact: { act: a.id, act_type: a.type, doc: h.doc, label: plan.text.th.slice(0, 200) },
    title: `${EV_DOCS[h.doc].th} ${no}: ${plan.text.th}`.slice(0, 200), link: EV_DOCS[h.doc].href, created_at: new Date().toISOString(), state: "open",
  };
  if (await addInboxCard(admin, card).catch(() => false)) {
    await audit(admin, rule, a, h, null, { mode: "confirm", card_id: card.id, no });
    return 1;
  }
  return 0;
}

export type RuleRun = { id: string; title: string; hits: number; pass: number; cards: number; done: number; failed: number; skipped: number; queued?: number };

/** ใบที่กฎนี้เคยทำไปแล้ว (ทำครั้งเดียวต่อใบ) — จากประวัติ audit metadata.src_id */
async function doneBefore(admin: Admin, ruleId: string, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const c of chunks([...new Set(ids)])) {
    const { data } = await admin.from("audit_logs").select("metadata").eq("action", "automation.chain").eq("metadata->>rule_id", ruleId).in("metadata->>src_id", c).limit(2000);
    for (const r of (data ?? []) as Row[]) { const m = (r.metadata ?? {}) as Row; if (m.src_id && !m.failed) out.add(String(m.src_id)); }
  }
  return out;
}

// ── คิว "รอก่อนทำ" / "รอเวลาทำงาน" (แถวเดียวใน erp_canvas_sketches · จองก่อนทำ กันทำซ้ำ) ──
const QUEUE_ID = "chain_wait_queue";
export type QueueItem = { rule_id: string; doc: EvDoc; id: string; ev: EvEventInfo; due: string; status: string | null; at: string };
type QueueState = { kind: "chain_wait"; items: QueueItem[] };
const QUEUE_MAX = 3000;
async function loadQueue(admin: Admin): Promise<{ st: QueueState; rev: number | null }> {
  const { data } = await admin.from("erp_canvas_sketches").select("scene, rev").eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", QUEUE_ID).maybeSingle();
  const sc = data?.scene as QueueState | null;
  return { st: sc?.kind === "chain_wait" && Array.isArray(sc.items) ? sc : { kind: "chain_wait", items: [] }, rev: data ? ((data.rev as number) ?? 0) : null };
}
/** บันทึกคิวแบบเช็ก rev — คืน false ถ้ามีคนแก้ก่อน (รอบนี้ข้าม) */
async function saveQueue(admin: Admin, st: QueueState, rev: number | null): Promise<boolean> {
  const at = new Date().toISOString();
  if (rev == null) { const { error } = await admin.from("erp_canvas_sketches").insert({ entity_type: STEPS_ENTITY_TYPE, entity_id: QUEUE_ID, scene: st, rev: 1, updated_at: at }); return !error; }
  const { data } = await admin.from("erp_canvas_sketches").update({ scene: st, rev: rev + 1, updated_at: at }).eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", QUEUE_ID).eq("rev", rev).select("rev");
  return !!data?.length;
}
async function enqueue(admin: Admin, items: QueueItem[]): Promise<number> {
  if (!items.length) return 0;
  for (let i = 0; i < 3; i++) {
    const { st, rev } = await loadQueue(admin);
    const have = new Set(st.items.map((x) => `${x.rule_id}|${x.doc}|${x.id}`));
    const add = items.filter((x) => !have.has(`${x.rule_id}|${x.doc}|${x.id}`));
    if (await saveQueue(admin, { kind: "chain_wait", items: [...st.items, ...add].slice(-QUEUE_MAX) }, rev)) return add.length;
  }
  return 0;
}
/** คิวที่ถึงเวลา → ทำ (ข้ามขั้นรอ) · ยกเลิกถ้าสถานะเปลี่ยนระหว่างรอ (ตามที่ตั้ง) · กฎถูกปิด/ลบ = ทิ้ง */
async function queueRound(admin: Admin, rules: ChainRule[], touched: Set<string>): Promise<RuleRun[]> {
  const { st, rev } = await loadQueue(admin);
  const now = Date.now();
  const due = st.items.filter((x) => Date.parse(x.due) <= now);
  if (!due.length) return [];
  if (!(await saveQueue(admin, { kind: "chain_wait", items: st.items.filter((x) => Date.parse(x.due) > now) }, rev))) return [];   // จองไม่ได้ = อีกรอบกำลังทำ
  const out: RuleRun[] = [];
  for (const [rid, items] of groupBy(due, (x) => x.rule_id)) {
    const rule = rules.find((r) => r.id === rid);
    if (!rule || !items?.length) continue;
    const hits: ChainHit[] = [];
    for (const [doc, xs] of groupBy(items, (x) => x.doc) as [EvDoc, QueueItem[]][]) {
      const rows = await rowsOf(admin, doc, xs.map((x) => x.id));
      for (const x of xs) {
        const row = rows.get(x.id);
        if (!row) continue;
        if (rule.wait?.cancel_if_changed !== false && x.status != null && String(row.status ?? "") !== x.status) {
          await writeAudit(admin, { action: "automation.chain", entityType: doc, entityId: x.id, actorName: "อัตโนมัติ", metadata: { rule_id: rule.id, rule: rule.title || chainLabel(rule), act_type: "wait", src_doc: doc, src_id: x.id, src_no: docNo(doc, row), text: "ยกเลิก: สถานะเปลี่ยนระหว่างรอ", failed: "cancelled" } });
          continue;
        }
        hits.push({ doc, id: x.id, row, ev: x.ev });
      }
    }
    try { out.push(await runRule(admin, rule, hits, touched, true)); } catch (e) { console.error("[automation] queue", rid, e); }
  }
  return out;
}

/** ทำกฎ 1 ข้อกับใบชุดนี้ · ทุกการกระทำแยกกัน (อันหนึ่งพังไม่ล้มอันอื่น) · queued = มาจากคิวแล้ว (ไม่รอซ้ำ) */
async function runRule(admin: Admin, rule: ChainRule, hits: ChainHit[], touched: Set<string>, queued = false): Promise<RuleRun> {
  const res: RuleRun = { id: rule.id, title: rule.title || chainLabel(rule), hits: hits.length, pass: 0, cards: 0, done: 0, failed: 0, skipped: 0 };
  if (!hits.length) return res;
  const once = rule.limits?.once ? await doneBefore(admin, rule.id, hits.map((h) => h.id)) : null;
  if (once?.size) hits = hits.filter((h) => !once.has(h.id));
  if (!hits.length) return res;
  const p = await prepare(admin, rule, hits);
  const later: QueueItem[] = [];
  for (const h of hits) {
    if (!evalIf(rule.if, ifData(p, h)).pass) continue;
    res.pass++;
    // รอก่อนทำ / นอกเวลาทำงาน → เข้าคิว
    if (!queued) {
      let at = Date.now() + (rule.wait?.minutes ?? 0) * 60_000;
      if (rule.limits?.work_hours) at = nextWorkStart(at);
      if (at > Date.now() + 30_000) { later.push({ rule_id: rule.id, doc: h.doc, id: h.id, ev: h.ev, due: new Date(at).toISOString(), status: (h.row.status as string | undefined) ?? null, at: new Date().toISOString() }); continue; }
    } else if (rule.limits?.work_hours && !inWorkHours()) {
      later.push({ rule_id: rule.id, doc: h.doc, id: h.id, ev: h.ev, due: new Date(nextWorkStart()).toISOString(), status: (h.row.status as string | undefined) ?? null, at: new Date().toISOString() });
      continue;
    }
    for (const a of rule.then) {
      try {
        const plan = await planAct(admin, rule, a, h, p);
        if (!plan.ok) { res.skipped++; continue; }
        const auto = a.mode === "auto" && !!rule.owner && (a.type !== "status" || (!!chainTarget(a.doc, a.status)?.auto && !!CHAIN_RPC[a.doc]));
        if (auto) { const r = await doAct(admin, rule, a, h, plan, rule.owner!, touched); if (r.ok) res.done++; else res.failed++; }
        else res.cards += await cardFor(admin, rule, a, h, plan);
      } catch (e) {
        res.failed++;
        console.error("[automation] act", rule.id, a.id, e);
        await audit(admin, rule, a, h, null, { mode: a.mode, failed: e instanceof Error ? e.message : "error" }).catch(() => {});
      }
    }
  }
  if (later.length) res.queued = await enqueue(admin, later);
  if (res.failed && rule.limits?.notify_fail && rule.owner?.id) {
    await admin.from("erp_notifications").insert({ user_id: rule.owner.id, event_type: "automation_failed", title: `กฎอัตโนมัติทำไม่สำเร็จ ${res.failed} อย่าง: ${res.title}`.slice(0, 200),
      body: "เปิดหน้าระบบอัตโนมัติ แท็บประวัติ เพื่อดูว่าติดอะไร", link_url: `/master/automation?rule=${rule.id}`, priority: "high" }).then(() => {}, () => {});
  }
  return res;
}

/** กฎที่เปิดใช้และไม่มีปัญหา */
export const liveChains = (chains: ChainRule[]) => chains.filter((r) => r.on && !r.deleted_at && chainProblems(r, chains).length === 0);

/** เหตุการณ์ → ใบที่เข้าเงื่อนไข "เมื่อ" ของกฎ (1 ใบ = 1 ครั้งต่อรอบ) */
async function hitsFromEvents(admin: Admin, rule: ChainRule, evs: DocEventRow[], seen: Set<string>): Promise<ChainHit[]> {
  const by = new Map<string, DocEventRow>();
  for (const e of evs) {
    if (!rule.when.some((w) => w.kind !== "overdue" && evMatch(w, e))) continue;
    const k = `${e.doc}|${e.record_id}`;
    if (seen.has(`${rule.id}|${k}`)) continue;
    const prev = by.get(k);
    by.set(k, prev ? { ...e, old_status: prev.old_status, changed: [...new Set([...(prev.changed ?? []), ...(e.changed ?? [])])] } : e);
  }
  const out: ChainHit[] = [];
  const perDoc = new Map<EvDoc, DocEventRow[]>();
  for (const e of by.values()) if (isEvDoc(e.doc)) perDoc.set(e.doc, [...(perDoc.get(e.doc) ?? []), e]);
  for (const [doc, es] of perDoc) {
    const rows = await rowsOf(admin, doc, es.map((e) => e.record_id));
    for (const e of es) {
      const row = rows.get(e.record_id) ?? (e.snap ? { ...e.snap, id: e.record_id } : e.kind === "delete" ? { id: e.record_id } : null);
      if (!row) continue;
      seen.add(`${rule.id}|${doc}|${e.record_id}`);
      out.push({ doc, id: e.record_id, row, ev: { kind: e.kind as EvEventInfo["kind"], old_status: e.old_status, new_status: e.new_status, changed: e.changed } });
    }
  }
  return out;
}

const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
/** ใบที่เกินกำหนดตอนนี้ (สำหรับ "เมื่อ" = เกินกำหนด) */
async function overdueHits(admin: Admin, w: ChainEvent, limit = 200): Promise<ChainHit[]> {
  const d = EV_DOCS[w.doc], col = w.date_col ?? d.dueCols[0];
  if (!col) return [];
  const today = bkkToday();
  const cut = new Date(Date.parse(today) - (w.days ?? 0) * 86400_000).toISOString().slice(0, 10);
  let q = admin.from(d.table).select("*").lt(col, cut).not(col, "is", null).limit(limit);
  if (d.closed.length) q = q.not("status", "in", `(${d.closed.map((x) => `"${x}"`).join(",")})`);
  if (d.soft === "is_active") q = q.not("is_active", "is", false);
  if (d.soft === "deleted_at") q = q.is("deleted_at", null);
  const { data, error } = await q;
  if (error) return [];
  return ((data ?? []) as Row[]).map((row) => ({ doc: w.doc, id: String(row.id), row, ev: { kind: "overdue" as const, new_status: (row.status as string) ?? null, days_over: Math.floor((Date.parse(today) - Date.parse(String(row[col]).slice(0, 10))) / 86400_000) } }));
}

// สถานะ "เกินกำหนด" ที่ทำไปแล้ว (1 ใบต่อกฎครั้งเดียว · จำ 60 วัน) — เก็บแถวเดียวกับกระดานขั้นตอน
const OVERDUE_ID = "chain_overdue_state";
type OdState = { kind: "chain_overdue"; at?: string; seen: Record<string, Record<string, string>> };
async function overdueRound(admin: Admin, rules: ChainRule[], touched: Set<string>): Promise<RuleRun[]> {
  const rs = rules.filter((r) => r.when.some((w) => w.kind === "overdue"));
  if (!rs.length) return [];
  const { data } = await admin.from("erp_canvas_sketches").select("scene, rev").eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", OVERDUE_ID).maybeSingle();
  const st: OdState = (data?.scene as OdState | null)?.kind === "chain_overdue" ? (data!.scene as OdState) : { kind: "chain_overdue", seen: {} };
  if (st.at && Date.now() - Date.parse(st.at) < 55 * 60_000) return [];
  const today = bkkToday(), cut60 = new Date(Date.parse(today) - 60 * 86400_000).toISOString().slice(0, 10);
  const out: RuleRun[] = [];
  for (const r of rs) {
    const seen = st.seen[r.id] ?? {};
    const hits = (await Promise.all(r.when.filter((w) => w.kind === "overdue").map((w) => overdueHits(admin, w)))).flat().filter((h) => !seen[`${h.doc}|${h.id}`]);
    out.push(await runRule(admin, r, hits, touched));
    st.seen[r.id] = Object.fromEntries([...Object.entries(seen).filter(([, d]) => d >= cut60), ...hits.map((h) => [`${h.doc}|${h.id}`, today])]);
  }
  for (const k of Object.keys(st.seen)) if (!rs.some((r) => r.id === k)) delete st.seen[k];
  st.at = new Date().toISOString();
  if (data) await admin.from("erp_canvas_sketches").update({ scene: st, rev: ((data.rev as number) ?? 0) + 1, updated_at: st.at }).eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", OVERDUE_ID);
  else await admin.from("erp_canvas_sketches").insert({ entity_type: STEPS_ENTITY_TYPE, entity_id: OVERDUE_ID, scene: st, rev: 1 });
  return out;
}

// ── เริ่มจากเวลา: ไม่เคลื่อนไหว X วัน (ชั่วโมงละครั้ง · ใบเดิมทำซ้ำเมื่อมีคนแก้แล้วนิ่งอีก) · ทุกวันตามเวลา (วันละครั้ง หลังเวลาที่ตั้ง · เวลาไทย) ──
const TIME_ID = "chain_time_state";
type TimeState = { kind: "chain_time"; at?: string; seen: Record<string, Record<string, string>>; day: Record<string, string> };
/** ใบที่ยังไม่ปิดของเอกสาร (+ ไม่มีใครแก้ก่อน before) */
async function openRows(admin: Admin, doc: EvDoc, before?: string, limit = 300): Promise<Row[]> {
  const d = EV_DOCS[doc];
  let q = admin.from(d.table).select("*").limit(limit);
  if (before) q = q.lt("updated_at", before).order("updated_at", { ascending: true });
  if (d.closed.length) q = q.not("status", "in", `(${d.closed.map((x) => `"${x}"`).join(",")})`);
  if (d.soft === "is_active") q = q.not("is_active", "is", false);
  if (d.soft === "deleted_at") q = q.is("deleted_at", null);
  const { data, error } = await q;
  return error ? [] : ((data ?? []) as Row[]);
}
export async function timeHits(admin: Admin, tm: ChainTime, limit = 300): Promise<ChainHit[]> {
  const before = tm.kind === "idle" ? new Date(Date.now() - tm.days * 86400_000).toISOString() : undefined;
  return (await openRows(admin, tm.doc, before, limit)).map((row) => ({ doc: tm.doc, id: String(row.id), row, ev: { kind: "update" as const, new_status: (row.status as string) ?? null } }));
}
async function timeRound(admin: Admin, rules: ChainRule[], touched: Set<string>): Promise<RuleRun[]> {
  const rs = rules.filter((r) => r.time);
  if (!rs.length) return [];
  const { data } = await admin.from("erp_canvas_sketches").select("scene, rev").eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", TIME_ID).maybeSingle();
  const st: TimeState = (data?.scene as TimeState | null)?.kind === "chain_time" ? { ...(data!.scene as TimeState), day: (data!.scene as TimeState).day ?? {}, seen: (data!.scene as TimeState).seen ?? {} } : { kind: "chain_time", seen: {}, day: {} };
  const bkk = new Date(Date.now() + 7 * 3600_000), today = bkk.toISOString().slice(0, 10), hhmm = bkk.toISOString().slice(11, 16);
  const idleDue = !st.at || Date.now() - Date.parse(st.at) >= 55 * 60_000;
  const out: RuleRun[] = [];
  let changed = false;
  for (const r of rs) {
    const tm = r.time!;
    if (tm.kind === "daily") {
      if (st.day[r.id] === today || hhmm < tm.at) continue;
      st.day[r.id] = today; changed = true;
      out.push(await runRule(admin, r, await timeHits(admin, tm), touched));
    } else if (idleDue) {
      const seen = st.seen[r.id] ?? {};
      const hits = (await timeHits(admin, tm)).filter((h) => seen[h.id] !== String(h.row.updated_at ?? ""));
      out.push(await runRule(admin, r, hits, touched));
      const live = new Set((await timeHits(admin, tm, 1000)).map((h) => h.id));
      st.seen[r.id] = Object.fromEntries([...Object.entries(seen).filter(([k]) => live.has(k)), ...hits.map((h) => [h.id, String(h.row.updated_at ?? "")])]);
      changed = true;
    }
  }
  for (const k of Object.keys(st.seen)) if (!rs.some((r) => r.id === k)) delete st.seen[k];
  for (const k of Object.keys(st.day)) if (!rs.some((r) => r.id === k)) delete st.day[k];
  if (idleDue) st.at = new Date().toISOString();
  if (!changed && !idleDue) return out;
  const at = new Date().toISOString();
  if (data) await admin.from("erp_canvas_sketches").update({ scene: st, rev: ((data.rev as number) ?? 0) + 1, updated_at: at }).eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", TIME_ID);
  else await admin.from("erp_canvas_sketches").insert({ entity_type: STEPS_ENTITY_TYPE, entity_id: TIME_ID, scene: st, rev: 1 });
  return out;
}

export type ChainRunResult = { ready: boolean; events: number; rounds: number; stopped: number; rules: RuleRun[]; alerts?: DocRuleResult[]; digests?: number };

const readEvents = async (admin: Admin): Promise<DocEventRow[] | null> => {
  const first = await admin.from("erp_status_events").select("id, doc, record_id, kind, old_status, new_status, changed, snap").is("processed_at", null).order("id").limit(500);
  // ยังไม่ลง migration ตัวจดใหม่ (ไม่มีช่อง kind) → อ่านแบบเดิม (สถานะอย่างเดียว)
  const res: { data: unknown[] | null; error: unknown } = first.error ? await admin.from("erp_status_events").select("id, doc, record_id, old_status, new_status").is("processed_at", null).order("id").limit(500) : first;
  if (res.error) return null;
  return ((res.data ?? []) as DocEventRow[]).map((e) => ({ ...e, kind: e.kind ?? "status" }));
};
const markDone = async (admin: Admin, ids: number[]) => { for (const c of chunks(ids)) await admin.from("erp_status_events").update({ processed_at: new Date().toISOString() }).in("id", c); };

/**
 * อ่านเหตุการณ์ที่ยังไม่ทำ → กฎแจ้งเตือน + กฎอัตโนมัติ → ปิดแถว
 * กันวน: ทำต่อเนื่องได้ไม่เกิน CHAIN_LIMITS.depth ทอด (ผลของกฎไปเข้ากฎอื่น) · ใบเดียวกันไม่ทำซ้ำด้วยกฎเดิมในรอบเดียว
 *        ครบทอดแล้ว เหตุการณ์ที่เกิดจากระบบอัตโนมัติเองในรอบนี้ = ปิดทิ้ง (นับใน stopped) — เหตุการณ์จากคนจริงรอรอบหน้า
 */
export async function processChainEvents(admin: Admin): Promise<ChainRunResult> {
  let evs = await readEvents(admin);
  if (!evs) return { ready: false, events: 0, rounds: 0, stopped: 0, rules: [] };
  const out: ChainRunResult = { ready: true, events: evs.length, rounds: 0, stopped: 0, rules: [] };
  const { scene } = await loadFlowSteps(admin);
  const rules = liveChains(scene.chains ?? []);
  const touched = new Set<string>(), seen = new Set<string>();
  // กฎแจ้งเตือนเหตุการณ์เอกสาร: เกินกำหนด (ชั่วโมงละครั้ง) + ส่งสรุปรอบที่ครบ — ทำทุกรอบแม้ไม่มีเหตุการณ์ใหม่
  try { out.alerts = await runOverdueRules(admin, scene); out.digests = await flushDigests(admin, scene); } catch (e) { console.error("[automation] overdue/digest", e); }
  try { out.rules.push(...(await overdueRound(admin, rules, touched))); } catch (e) { console.error("[automation] chain overdue", e); }
  try { out.rules.push(...(await queueRound(admin, rules, touched))); } catch (e) { console.error("[automation] chain queue", e); }
  try { out.rules.push(...(await timeRound(admin, rules, touched))); } catch (e) { console.error("[automation] chain time", e); }
  for (let depth = 0; evs.length; depth++) {
    if (depth >= CHAIN_LIMITS.depth) {
      const mine = evs.filter((e) => touched.has(`${e.doc}|${e.record_id}`));
      try { out.alerts = [...(out.alerts ?? []), ...(await runDocEventRules(admin, scene, mine))]; } catch (e) { console.error("[automation] doc events", e); }
      await markDone(admin, mine.map((e) => e.id));
      out.stopped = mine.length;
      break;
    }
    out.rounds = depth + 1;
    try { out.alerts = [...(out.alerts ?? []), ...(await runDocEventRules(admin, scene, evs))]; } catch (e) { console.error("[automation] doc events", e); }
    const before = touched.size;
    for (const r of rules) {
      try {
        const hits = await hitsFromEvents(admin, r, evs, seen);
        if (hits.length) out.rules.push(await runRule(admin, r, hits, touched));
      } catch (e) { console.error("[automation] rule", r.id, e); }
    }
    await markDone(admin, evs.map((e) => e.id));
    if (touched.size === before) break;   // รอบนี้ไม่ได้เปลี่ยนอะไรเอง = ไม่มีทอดต่อ
    evs = (await readEvents(admin)) ?? [];
    out.events += evs.length;
  }
  await admin.from("erp_status_events").delete().lt("created_at", new Date(Date.now() - 30 * 86400_000).toISOString()).not("processed_at", "is", null);
  return out;
}

// ── "ลองกฎ" กับเอกสารจริง 30 วันล่าสุด — ไม่แก้ข้อมูล ──
export type TryDoc = { doc: EvDoc; id: string; no: string; pass: boolean; failed: Txt[]; acts: ActPlan[]; from_status?: boolean };
export type TryResult = { since: string; sources: number; pass: number; fail: number; docs: TryDoc[]; more: number; notes: Txt[] };
export async function tryChain(admin: Admin, rule: ChainRule): Promise<TryResult> {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const notes: Txt[] = [];
  const hits: ChainHit[] = [];
  const add = (h: ChainHit & { from_status?: boolean }) => { if (!hits.some((x) => x.doc === h.doc && x.id === h.id) && hits.length < 150) hits.push(h); };
  if (rule.time) {
    for (const h of await timeHits(admin, rule.time, 150)) add(h);
    notes.push(rule.time.kind === "idle" ? T(`ใบที่ไม่มีใครแก้เกิน ${rule.time.days} วันตอนนี้ (ยังไม่ปิด)`, `Open documents untouched for ${rule.time.days}+ days right now`) : T(`ใบที่ยังไม่ปิดตอนนี้ — ใช้จริงทำวันละครั้งหลัง ${rule.time.at}`, `Open documents now — live, runs once a day after ${rule.time.at}`));
  }
  if (rule.wait || rule.limits?.work_hours) notes.push(T("ใช้จริงจะรอตามที่ตั้งก่อนทำ (ลองนี้แสดงผลทันที)", "Live, it waits as set before acting (this test shows results right away)"));
  for (const w of rule.when) {
    const d = EV_DOCS[w.doc];
    if (w.kind === "overdue") { for (const h of await overdueHits(admin, w, 150)) add(h); continue; }
    if (w.kind === "create") {
      const { data } = await admin.from(d.table).select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(150);
      for (const row of (data ?? []) as Row[]) add({ doc: w.doc, id: String(row.id), row, ev: { kind: "create", new_status: (row.status as string) ?? null } });
      continue;
    }
    const { data: ev } = await admin.from("erp_status_events").select("id, doc, record_id, kind, old_status, new_status, changed, snap").eq("doc", w.doc).eq("kind", w.kind).gte("created_at", since).order("id", { ascending: false }).limit(500);
    const evs = ((ev ?? []) as DocEventRow[]).filter((e) => evMatch(w, e));
    const rows = await rowsOf(admin, w.doc, evs.map((e) => e.record_id));
    for (const e of evs) { const row = rows.get(e.record_id) ?? (e.snap ? { ...e.snap, id: e.record_id } : null); if (row) add({ doc: w.doc, id: e.record_id, row, ev: { kind: w.kind, old_status: e.old_status, new_status: e.new_status, changed: e.changed } }); }
    if (!evs.length && w.kind === "status" && w.to) {
      // ตัวจดเพิ่งเริ่ม — ใช้ใบที่อยู่สถานะนั้นและแก้ใน 30 วันแทน
      const { data } = await admin.from(d.table).select("*").eq("status", w.to).gte("updated_at", since).order("updated_at", { ascending: false }).limit(150);
      const xs = (data ?? []) as Row[];
      for (const row of xs) add({ doc: w.doc, id: String(row.id), row, ev: { kind: "status", old_status: w.from ?? null, new_status: w.to }, from_status: true });
      if (xs.length) notes.push(T(`${d.th}: ยังไม่มีประวัติการเปลี่ยนสถานะ — ใช้ใบที่เป็น “${evStatusLabel(w.to)}” และแก้ใน 30 วันแทน`, `${d.en}: no status history yet — using documents now “${evStatusLabel(w.to, (_a, b) => b)}” edited in 30 days`));
    } else if (!evs.length && w.kind !== "status") notes.push(T(`${d.th} · ${EV_KINDS[w.kind].th}: ระบบเริ่มจดเหตุการณ์นี้ตอนมีกฎที่เปิดใช้ — ยังไม่มีประวัติให้ลอง`, `${d.en} · ${EV_KINDS[w.kind].en}: logged only once a live rule uses it — no history yet`));
  }
  const p = await prepare(admin, rule, hits);
  const res: TryResult = { since, sources: hits.length, pass: 0, fail: 0, docs: [], more: 0, notes };
  const whenDoc = rule.when[0]?.doc ?? rule.time?.doc;
  for (const h of hits) {
    const r = evalIf(rule.if, ifData(p, h));
    if (r.pass) res.pass++; else res.fail++;
    if (res.docs.length >= 60) { res.more++; continue; }
    const acts: ActPlan[] = [];
    if (r.pass) for (const a of rule.then) { try { acts.push(await planAct(admin, rule, a, h, p)); } catch { acts.push({ act: a.id, type: a.type, ok: false, text: T("คิดผลไม่สำเร็จ", "Couldn't plan") }); } }
    res.docs.push({ doc: h.doc, id: h.id, no: docNo(h.doc, h.row), pass: r.pass, acts, ...((h as { from_status?: boolean }).from_status ? { from_status: true } : {}),
      failed: r.failed.map((i) => ({ th: condLabel(rule.if.items[i], h.doc ?? whenDoc), en: condLabel(rule.if.items[i], h.doc ?? whenDoc, (_a, b) => b) })) });
  }
  return res;
}

/** ยืนยันการ์ดของการกระทำอื่น (แจ้งเตือน/สร้างงาน/ความเห็น) — ทำในนามคนกด */
export async function confirmActCard(admin: Admin, cardId: string, user: Actor): Promise<{ ok: boolean; error?: string }> {
  const { inbox } = await loadInbox(admin);
  const card = inbox.cards.find((c) => c.id === cardId);
  if (!card?.cact || card.state !== "open") return { ok: false, error: "ไม่พบการ์ดนี้ หรือปิดไปแล้ว" };
  const { scene } = await loadFlowSteps(admin);
  const rule = (scene.chains ?? []).find((r) => r.id === card.rule_id && !r.deleted_at);
  const a = rule?.then.find((x) => x.id === card.cact!.act);
  if (!rule || !a) return { ok: false, error: "กฎหรือการกระทำนี้ถูกแก้/ลบไปแล้ว — ทิ้งการ์ดได้เลย" };
  if (!isEvDoc(card.cact.doc)) return { ok: false, error: "ข้อมูลการ์ดไม่ถูกต้อง" };
  const doc = card.cact.doc;
  const row = (await rowsOf(admin, doc, [card.source.id])).get(card.source.id);
  if (!row) return { ok: false, error: "ไม่พบเอกสารแล้ว" };
  const h: ChainHit = { doc, id: card.source.id, row, ev: { kind: rule.when.find((w) => w.doc === doc)?.kind ?? "update", new_status: (row.status as string) ?? null } };
  const p = await prepare(admin, rule, [h]);
  const plan = await planAct(admin, rule, a, h, p);
  if (!plan.ok) return { ok: false, error: plan.text.th };
  const r = await doAct(admin, rule, a, h, plan, user, new Set());
  if (!r.ok) return r;
  await setCardsState(admin, [card.id], "done", user.id, ["open"]);
  return { ok: true };
}

export type ChainHistoryRow = { id: string; at: string; rule: string; mode: string; type: string; doc: string; no: string; src: string; from: string; to: string; text: string; failed: string | null; revert: boolean; undone: boolean; by: string | null };
/** ชื่อคนทำอยู่ใน metadata.actor (ตาราง audit_logs ไม่มีช่อง actor_name — รุ่นก่อนอ่านช่องนี้ ประวัติเลยว่างตลอด) */
export async function chainHistory(admin: Admin, limit = 80): Promise<ChainHistoryRow[]> {
  const { data } = await admin.from("audit_logs").select("id, created_at, metadata").eq("action", "automation.chain").order("created_at", { ascending: false }).limit(limit);
  return ((data ?? []) as Row[]).map((x) => {
    const m = (x.metadata ?? {}) as Row;
    const type = String(m.act_type ?? "status");
    return { id: String(x.id), at: String(x.created_at), rule: String(m.rule ?? ""), mode: String(m.mode ?? ""), type, doc: String(m.doc ?? m.src_doc ?? ""), no: String(m.no ?? m.src_no ?? ""),
      src: m.src_no ? `${m.src_doc ?? ""}:${m.src_no}` : "", from: String(m.old_value ?? ""), to: String(m.new_value ?? ""),
      text: String(m.title ?? m.text ?? m.task_no ?? ""), failed: m.failed ? String(m.failed) : null,
      revert: m.mode === "auto" && m.revert === true && !m.failed, undone: !!m.undone_at, by: m.actor ? String(m.actor) : null };
  });
}

/** ย้อนกลับ "ทำเลย" — สถานะ: คำสั่ง revert ของประตูเดิม ในนามคนกดย้อน · สร้างงาน: ปิดงาน (เก็บไว้ ไม่ลบ) */
export async function undoChain(admin: Admin, auditId: string, userId: string): Promise<{ ok: boolean; error?: string }> {
  const { data: row } = await admin.from("audit_logs").select("id, action, entity_id, metadata").eq("id", auditId).maybeSingle();
  const m = ((row?.metadata ?? {}) as Row);
  if (!row || row.action !== "automation.chain" || m.mode !== "auto" || m.failed) return { ok: false, error: "ไม่พบประวัตินี้" };
  if (m.undone_at) return { ok: false, error: "ย้อนกลับไปแล้ว" };
  if (m.act_type === "field") {
    const ch = (m.changes ?? {}) as Record<string, { old: unknown; new: unknown }>;
    if (!isEvDoc(m.src_doc) || !m.src_id || !Object.keys(ch).length) return { ok: false, error: "ไม่พบค่าที่ตั้ง" };
    const tbl = EV_DOCS[m.src_doc].table;
    const { data: cur } = await admin.from(tbl).select(Object.keys(ch).join(", ")).eq("id", String(m.src_id)).maybeSingle();
    const row = (cur ?? null) as Row | null;
    if (!row) return { ok: false, error: "ไม่พบเอกสารแล้ว" };
    if (Object.entries(ch).some(([k, v]) => String(row[k] ?? "").slice(0, 10) !== String(v.new ?? "").slice(0, 10))) return { ok: false, error: "มีคนแก้ช่องนี้ต่อแล้ว — ย้อนไม่ได้" };
    const { error } = await admin.from(tbl).update(Object.fromEntries(Object.entries(ch).map(([k, v]) => [k, v.old]))).eq("id", String(m.src_id));
    if (error) return { ok: false, error: error.message };
  } else if (m.act_type === "draft") {
    const ids = Array.isArray(m.dn_ids) ? (m.dn_ids as unknown[]).map(String) : [];
    if (!ids.length) return { ok: false, error: "ไม่พบใบส่งของที่สร้าง" };
    const info = await docInfo(admin, "dn", ids);
    const live = ids.filter((x) => info.get(x)?.status === "draft");
    if (ids.some((x) => { const st = info.get(x)?.status; return st && st !== "draft" && st !== "cancelled"; })) return { ok: false, error: "ใบส่งของถูกส่งแล้ว — ย้อนอัตโนมัติไม่ได้ เปิดใบแก้เอง" };
    for (const x of live) {
      const { error } = await rpcAsUser(admin, userId)("erp_playground_delivery_note_transition", { p_id: x, p_action: "cancel", p_actor: "ย้อนกฎอัตโนมัติ", p_reason: "ย้อนกลับจากประวัติระบบอัตโนมัติ" });
      if (error) return { ok: false, error: error.message };
    }
  } else if (m.act_type === "move") {
    // ย้อน = ย้ายกลับสถานะเดิมผ่านด่านเดียวกัน ในนามคนกดย้อน (ไม่มีเส้นทางกลับ = ข้ามขั้นได้เฉพาะคนมีสิทธิ์อนุมัติงาน)
    if (!m.src_id || typeof m.old_value !== "string") return { ok: false, error: "ไม่พบสถานะเดิม" };
    const { data: cur } = await admin.from("erp_creative_tasks").select("status").eq("id", String(m.src_id)).maybeSingle();
    if (!cur) return { ok: false, error: "ไม่พบงานแล้ว" };
    if (String((cur as Row).status) !== String(m.new_value)) return { ok: false, error: "สถานะเปลี่ยนไปแล้ว (มีคนแก้ต่อ) — ย้อนไม่ได้" };
    const access = await loadUserAccess(userId);
    const who = { id: userId, email: "ย้อนกฎอัตโนมัติ" }, can = (p: string) => access.can(p);
    let r = await updateCreativeTask(admin, String(m.src_id), { action: "transition", to: m.old_value }, who, can);
    if (!r.ok) r = await updateCreativeTask(admin, String(m.src_id), { action: "transition", to: m.old_value, force: true }, who, can);
    if (!r.ok) return { ok: false, error: r.error };
  } else if (m.act_type === "task") {
    if (!m.task_id) return { ok: false, error: "ไม่พบงานที่สร้าง" };
    const { data } = await admin.from("erp_creative_tasks").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", String(m.task_id)).select("id");
    if (!data?.length) return { ok: false, error: "ปิดงานไม่สำเร็จ" };
  } else {
    if (!isChainDoc(m.doc)) return { ok: false, error: "ย้อนอัตโนมัติไม่ได้ — เปิดเอกสารแก้เอง" };
    const doc = m.doc, fn = CHAIN_RPC[doc];
    if (!m.revert || !fn) return { ok: false, error: "เอกสารชนิดนี้ย้อนอัตโนมัติไม่ได้ — เปิดเอกสารแก้เอง" };
    const info = (await docInfo(admin, doc, [String(row.entity_id)])).get(String(row.entity_id));
    if (!info || info.status !== m.new_value) return { ok: false, error: "สถานะเปลี่ยนไปแล้ว (มีคนแก้ต่อ) — ย้อนไม่ได้" };
    const { error } = await rpcAsUser(admin, userId)(fn as AsUserFn, { p_id: row.entity_id, p_action: "revert", p_actor: "ย้อนกฎอัตโนมัติ", p_reason: null });
    if (error) return { ok: false, error: error.message };
  }
  await admin.from("audit_logs").update({ metadata: { ...m, undone_at: new Date().toISOString(), undone_by: userId } }).eq("id", auditId);
  return { ok: true };
}

/** เปิดทำงานแล้วหรือยัง (ตารางจดการเปลี่ยนสถานะมีไหม) + งานค้าง */
export async function chainStatus(admin: Admin): Promise<{ ready: boolean; pending: number }> {
  const { count, error } = await admin.from("erp_status_events").select("id", { count: "exact", head: true }).is("processed_at", null);
  return { ready: !error, pending: count ?? 0 };
}
