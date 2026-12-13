/**
 * ⚡ ระบบอัตโนมัติ — ฝั่งเซิร์ฟเวอร์ (ห้าม import จากหน้าจอ) · กติกาล้วน = lib/automation-chain
 *
 * ทางเดิน: สถานะเอกสารเปลี่ยน (หน้าไหนก็ได้) → trigger ในฐานข้อมูลจดลง erp_status_events
 *   → ตัวตั้งเวลา /api/cron/automation (ทุก 5 นาที) หรือปุ่ม "ทำตอนนี้" เรียก processChainEvents
 *   → เทียบกับกฎใน erp_canvas_sketches flow_map_canvas/steps (scene.chains)
 *   → แบบรอยืนยัน = การ์ดในแท็บ "รอยืนยัน" (addInboxCard) · แบบทำให้เลย = ประตูสถานะเดิมผ่าน erp_rpc_as_user ในนามคนตั้งกฎ
 *   ทุกครั้งลง audit "automation.chain" (เปลี่ยนจริง: from/to · ย้อนได้ถ้าประตูมี revert)
 * ตาราง erp_status_events ยังไม่มี (ยังไม่ลง migration) = คืน ready:false ไม่ล้ม
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { rpcAsUser, type AsUserFn } from "@/lib/rpc-as-user";
import { loadFlowSteps, addInboxCard } from "@/lib/flow-steps-server";
import type { FlowCard, FlowDocType } from "@/lib/flow-steps";
import { runDocEventRules, runOverdueRules, flushDigests, type DocEventRow, type DocRuleResult } from "@/lib/doc-events-server";
import { CHAIN_DOCS, CHAIN_RPC, chainTarget, chainLabel, chainProblems, type ChainDoc, type ChainRule } from "@/lib/automation-chain";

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
export type ChainPlan = { rule: ChainRule; go: ChainPlanItem[]; already: number; blocked: ChainPlanItem[]; waiting: number };

/** คิดว่ากฎนี้จะเปลี่ยนใบไหน จากใบต้นทางที่เพิ่งถึงสถานะ (srcIds) — ยังไม่ทำจริง */
export async function planChain(admin: Admin, rule: ChainRule, srcIds: string[]): Promise<ChainPlan> {
  const plan: ChainPlan = { rule, go: [], already: 0, blocked: [], waiting: 0 };
  const tg = chainTarget(rule.then.doc, rule.then.status);
  if (!tg || !srcIds.length) return plan;
  const rel = await relatedIds(admin, rule.when.doc, rule.then.doc, srcIds);
  const targets = [...new Set([...rel.values()].flat())];
  if (!targets.length) return plan;
  let ok = new Set(targets);
  if (rule.all) {
    const sib = await relatedIds(admin, rule.then.doc, rule.when.doc, targets);
    const st = await docInfo(admin, rule.when.doc, [...new Set([...sib.values()].flat())]);
    ok = new Set(targets.filter((t) => {
      const xs = (sib.get(t) ?? []).map((id) => st.get(id)?.status).filter((s): s is string => !!s && (s !== "cancelled" || rule.when.status === "cancelled"));
      return xs.length > 0 && xs.every((s) => s === rule.when.status);
    }));
    plan.waiting = targets.length - ok.size;
  }
  const info = await docInfo(admin, rule.then.doc, [...ok]);
  for (const id of ok) {
    const d = info.get(id); if (!d) continue;
    if (d.status === rule.then.status) { plan.already++; continue; }
    if (!tg.from.includes(d.status)) { plan.blocked.push({ id, no: d.no, status: d.status, why: `สถานะตอนนี้ “${CHAIN_DOCS[rule.then.doc].statuses[d.status]?.th ?? d.status}” เปลี่ยนเป็น “${CHAIN_DOCS[rule.then.doc].statuses[rule.then.status]?.th}” ไม่ได้` }); continue; }
    plan.go.push({ id, no: d.no, status: d.status });
  }
  return plan;
}

/** "ลองกฎ" — ใบต้นทางล่าสุดที่อยู่สถานะนั้น (100 ใบ) ถ้ากฎนี้เปิดจะโดนอะไรบ้าง · ไม่ทำจริง */
export async function dryRunChain(admin: Admin, rule: ChainRule): Promise<ChainPlan & { sources: number }> {
  const d = CHAIN_DOCS[rule.when.doc];
  const { data } = await admin.from(d.table).select("id").eq("status", rule.when.status).order("updated_at", { ascending: false }).limit(100);
  const ids = ((data ?? []) as Row[]).map((r) => String(r.id));
  return { ...(await planChain(admin, rule, ids)), sources: ids.length };
}

const CARD_TYPE: Record<ChainDoc, FlowDocType> = { qt: "so", so: "so", iv: "so", mo: "mo", dn: "bn", bn: "bn" };
const SOURCE_KIND = { qt: "qt", so: "so", iv: "iv", mo: "mo", dn: "dn", bn: "bn" } as const;

/** ทำตามแผน: การ์ด หรือ เปลี่ยนให้เลย · คืนจำนวน */
export async function applyChain(admin: Admin, plan: ChainPlan): Promise<{ cards: number; changed: number; failed: { no: string; error: string }[] }> {
  const r = plan.rule, tg = chainTarget(r.then.doc, r.then.status)!;
  const T = CHAIN_DOCS[r.then.doc], label = r.title || chainLabel(r);
  const res = { cards: 0, changed: 0, failed: [] as { no: string; error: string }[] };
  for (const it of plan.go) {
    if (r.mode === "auto" && tg.auto && r.owner && CHAIN_RPC[r.then.doc]) {
      const { error } = await rpcAsUser(admin, r.owner.id)(CHAIN_RPC[r.then.doc] as AsUserFn, { p_id: it.id, p_action: tg.action, p_actor: `อัตโนมัติ: ${label}`.slice(0, 120), p_reason: tg.reason ? `อัตโนมัติจากกฎ: ${label}`.slice(0, 200) : null });
      if (error) { res.failed.push({ no: it.no, error: error.message }); continue; }
      res.changed++;
      await writeAudit(admin, { action: "automation.chain", entityType: r.then.doc, entityId: it.id, actorId: r.owner.id, actorName: `อัตโนมัติ (${r.owner.name})`,
        metadata: { rule_id: r.id, rule: label, mode: "auto", doc: r.then.doc, no: it.no, field: "status", old_value: it.status, new_value: r.then.status, action: tg.action, revert: !!tg.revert } });
    } else {
      const card: FlowCard = {
        id: crypto.randomUUID(), rule_id: r.id, rule: label, step: "auto", type: CARD_TYPE[r.then.doc],
        source: { kind: SOURCE_KIND[r.then.doc], id: it.id, no: it.no }, chain: { doc: r.then.doc, status: r.then.status, from: it.status },
        title: `${T.th} ${it.no}: ${T.statuses[it.status]?.th ?? it.status} → ${T.statuses[r.then.status]?.th ?? r.then.status}`,
        link: T.href, created_at: new Date().toISOString(), state: "open",
      };
      if (await addInboxCard(admin, card).catch(() => false)) {
        res.cards++;
        await writeAudit(admin, { action: "automation.chain", entityType: r.then.doc, entityId: it.id, actorName: "อัตโนมัติ",
          metadata: { rule_id: r.id, rule: label, mode: "confirm", doc: r.then.doc, no: it.no, card_id: card.id, old_value: it.status, new_value: r.then.status } });
      }
    }
  }
  return res;
}

/** กฎที่เปิดใช้และไม่มีปัญหา */
export const liveChains = (chains: ChainRule[]) => chains.filter((r) => r.on && !r.deleted_at && chainProblems(r, chains).length === 0 && (r.mode === "confirm" || !!r.owner));

export type ChainRunResult = { ready: boolean; events: number; rules: { id: string; title: string; go: number; cards: number; changed: number; blocked: number; failed: number }[]; alerts?: DocRuleResult[]; digests?: number };

/** อ่านการเปลี่ยนสถานะที่ยังไม่ทำ → ทำตามกฎ → ปิดแถว · ครั้งละไม่เกิน 500 แถว */
export async function processChainEvents(admin: Admin): Promise<ChainRunResult> {
  const first = await admin.from("erp_status_events").select("id, doc, record_id, kind, old_status, new_status, changed, snap").is("processed_at", null).order("id").limit(500);
  // ยังไม่ลง migration ตัวจดใหม่ (ไม่มีช่อง kind) → อ่านแบบเดิม (สถานะอย่างเดียว)
  const res: { data: unknown[] | null; error: unknown } = first.error ? await admin.from("erp_status_events").select("id, doc, record_id, old_status, new_status").is("processed_at", null).order("id").limit(500) : first;
  if (res.error) return { ready: false, events: 0, rules: [] };
  const evs = ((res.data ?? []) as DocEventRow[]).map((e) => ({ ...e, kind: e.kind ?? "status" }));
  const out: ChainRunResult = { ready: true, events: evs.length, rules: [] };
  const { scene } = await loadFlowSteps(admin);
  // กฎแจ้งเตือนเหตุการณ์เอกสาร: เกินกำหนด (ชั่วโมงละครั้ง) + ส่งสรุปรอบที่ครบ — ทำทุกรอบแม้ไม่มีเหตุการณ์ใหม่
  try { out.alerts = await runOverdueRules(admin, scene); out.digests = await flushDigests(admin, scene); } catch (e) { console.error("[automation] overdue/digest", e); }
  if (!evs.length) return out;
  try { out.alerts = [...(out.alerts ?? []), ...(await runDocEventRules(admin, scene, evs))]; } catch (e) { console.error("[automation] doc events", e); }
  for (const r of liveChains(scene.chains ?? [])) {
    const src = [...new Set(evs.filter((e) => (e.kind ?? "status") === "status" && e.doc === r.when.doc && e.new_status === r.when.status).map((e) => e.record_id))];
    if (!src.length) continue;
    const plan = await planChain(admin, r, src);
    const a = await applyChain(admin, plan);
    out.rules.push({ id: r.id, title: r.title || chainLabel(r), go: plan.go.length, cards: a.cards, changed: a.changed, blocked: plan.blocked.length, failed: a.failed.length });
  }
  const ids = evs.map((e) => e.id);
  for (const c of chunks(ids)) await admin.from("erp_status_events").update({ processed_at: new Date().toISOString() }).in("id", c);
  await admin.from("erp_status_events").delete().lt("created_at", new Date(Date.now() - 30 * 86400_000).toISOString()).not("processed_at", "is", null);
  return out;
}

export type ChainHistoryRow = { id: string; at: string; rule: string; mode: string; doc: ChainDoc; no: string; from: string; to: string; revert: boolean; undone: boolean; by: string | null };
export async function chainHistory(admin: Admin, limit = 60): Promise<ChainHistoryRow[]> {
  const { data } = await admin.from("audit_logs").select("id, created_at, actor_name, metadata").eq("action", "automation.chain").order("created_at", { ascending: false }).limit(limit);
  return ((data ?? []) as Row[]).map((x) => {
    const m = (x.metadata ?? {}) as Row;
    return { id: String(x.id), at: String(x.created_at), rule: String(m.rule ?? ""), mode: String(m.mode ?? ""), doc: m.doc as ChainDoc, no: String(m.no ?? ""),
      from: String(m.old_value ?? ""), to: String(m.new_value ?? ""), revert: m.revert === true, undone: !!m.undone_at, by: x.actor_name ? String(x.actor_name) : null };
  });
}

/** ย้อนกลับการเปลี่ยนแบบ "ทำให้เลย" — ใช้คำสั่ง revert ของประตูเดิม ในนามคนกดย้อน (สิทธิ์คนนั้น) */
export async function undoChain(admin: Admin, auditId: string, userId: string): Promise<{ ok: boolean; error?: string }> {
  const { data: row } = await admin.from("audit_logs").select("id, action, entity_id, metadata").eq("id", auditId).maybeSingle();
  const m = ((row?.metadata ?? {}) as Row);
  if (!row || row.action !== "automation.chain" || m.mode !== "auto") return { ok: false, error: "ไม่พบประวัตินี้" };
  if (m.undone_at) return { ok: false, error: "ย้อนกลับไปแล้ว" };
  const doc = m.doc as ChainDoc, fn = CHAIN_RPC[doc];
  if (!m.revert || !fn) return { ok: false, error: "เอกสารชนิดนี้ย้อนอัตโนมัติไม่ได้ — เปิดเอกสารแก้เอง" };
  const info = (await docInfo(admin, doc, [String(row.entity_id)])).get(String(row.entity_id));
  if (!info || info.status !== m.new_value) return { ok: false, error: "สถานะเปลี่ยนไปแล้ว (มีคนแก้ต่อ) — ย้อนไม่ได้" };
  const { error } = await rpcAsUser(admin, userId)(fn as AsUserFn, { p_id: row.entity_id, p_action: "revert", p_actor: "ย้อนกฎอัตโนมัติ", p_reason: null });
  if (error) return { ok: false, error: error.message };
  await admin.from("audit_logs").update({ metadata: { ...m, undone_at: new Date().toISOString(), undone_by: userId } }).eq("id", auditId);
  return { ok: true };
}

/** เปิดทำงานแล้วหรือยัง (ตารางจดการเปลี่ยนสถานะมีไหม) + งานค้าง */
export async function chainStatus(admin: Admin): Promise<{ ready: boolean; pending: number }> {
  const { count, error } = await admin.from("erp_status_events").select("id", { count: "exact", head: true }).is("processed_at", null);
  return { ready: !error, pending: count ?? 0 };
}
