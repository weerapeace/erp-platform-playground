/**
 * 🏡 ฝั่ง server ของหมู่บ้าน (lib/flow-village.ts): อ่าน/เขียนฉาก + "กฎแจ้งเตือนทำงานจริง"
 *   fireFlowRules(admin, trigger, ev) — เรียกจากจุดที่เหตุการณ์เกิดจริง (LIVE_TRIGGERS) หลังบันทึกสำเร็จ
 *     → หากฎที่ "ใช้งานอยู่" ของเหตุการณ์นั้น → ทำเฉพาะการแจ้ง (กระดิ่ง ERP / LINE กลุ่ม / อีเมล) → ลงประวัติ flow_rule.fire (นับครั้งในหน้าหมู่บ้าน)
 *     ล้มเงียบ ไม่ขวางงานหลัก · อ่านฉากจำไว้ 30 วิ (ไม่มีกฎ = แทบไม่เสียเวลา) · จำกัดเวลารวม ~6 วิ
 *   dryRunRule(admin, rule, ev) — ปุ่ม "ลองกฎ": บอกว่าจะส่งอะไรถึงใคร ทางไหน พร้อมไหม — ไม่ส่งจริง
 *   ข้อความแจ้งใช้ช่องทางกลางเดิม: erp_notifications (กระดิ่ง + มือถือ) · lib/line-send (linePush) · lib/email (sendEmail)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { loadLineConfig, linePush, lineText } from "@/lib/line-send";
import { LINE_SLOTS } from "@/lib/line-registry";
import { sendEmail, emailConfigured } from "@/lib/email";
import { absoluteUrl } from "@/lib/app-url";
import {
  VILLAGE_ENTITY_TYPE, VILLAGE_ENTITY_ID, LIVE_ACTIONS, cleanVillage, ruleMessage, ruleProblems,
  type LiveTrigger, type VillageRule, type VillageScene,
} from "@/lib/flow-village";

type Admin = SupabaseClient;
const appUrl = (p: string) => absoluteUrl(p) ?? p;
export type FlowRuleEvent = { title: string; body: string; link?: string };

let cache: { at: number; scene: VillageScene } | null = null;
const CACHE_MS = 30_000;

/** อ่านฉากหมู่บ้าน (+ rev สำหรับเซฟแบบเช็กเวอร์ชัน) */
export async function loadVillage(admin: Admin): Promise<{ scene: VillageScene; rev: number; updated_at: string | null }> {
  const { data, error } = await admin.from("erp_canvas_sketches").select("scene, rev, updated_at")
    .eq("entity_type", VILLAGE_ENTITY_TYPE).eq("entity_id", VILLAGE_ENTITY_ID).maybeSingle();
  if (error) throw new Error(error.message);
  const scene = cleanVillage(data?.scene);
  cache = { at: Date.now(), scene };
  return { scene, rev: (data?.rev as number) ?? 0, updated_at: (data?.updated_at as string) ?? null };
}
export const forgetVillageCache = () => { cache = null; };
async function cachedScene(admin: Admin): Promise<VillageScene> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.scene;
  return (await loadVillage(admin)).scene;
}

/** เซฟฉากแบบเช็กเวอร์ชัน — rev ไม่ตรง = conflict (มีคนเซฟแทรก) คืนของล่าสุดให้รวมเอง */
export async function saveVillage(admin: Admin, scene: VillageScene, baseRev: number, userId: string | null):
  Promise<{ ok: true; rev: number } | { ok: false; conflict: true; rev: number; scene: VillageScene }> {
  const patch = { scene, updated_by: userId, updated_at: new Date().toISOString(), rev: baseRev + 1 };
  const { data: upd } = await admin.from("erp_canvas_sketches").update(patch)
    .eq("entity_type", VILLAGE_ENTITY_TYPE).eq("entity_id", VILLAGE_ENTITY_ID).eq("rev", baseRev).select("rev").maybeSingle();
  if (upd) { cache = { at: Date.now(), scene }; return { ok: true, rev: upd.rev as number }; }
  const cur = await loadVillage(admin);
  if (cur.rev === 0 && baseRev === 0 && !cur.updated_at) {
    const { data: ins, error } = await admin.from("erp_canvas_sketches")
      .insert({ entity_type: VILLAGE_ENTITY_TYPE, entity_id: VILLAGE_ENTITY_ID, scene, updated_by: userId, rev: 1 }).select("rev").single();
    if (!error && ins) { cache = { at: Date.now(), scene }; return { ok: true, rev: ins.rev as number }; }
    const again = await loadVillage(admin);
    return { ok: false, conflict: true, rev: again.rev, scene: again.scene };
  }
  return { ok: false, conflict: true, rev: cur.rev, scene: cur.scene };
}

export type DryLine = { channel: "notify_app" | "notify_line" | "send_email"; to: string; ready: boolean; note?: string };

/** คนรับ/ช่องทางของกฎ (ใช้ทั้ง ลองกฎ และ ส่งจริง) */
async function plan(admin: Admin, rule: VillageRule): Promise<{ lines: DryLine[]; lineTarget: { to: string; slot: string } | null; emails: string[]; userIds: string[] }> {
  const acts = new Set(rule.auto.acts.map((a) => a.key).filter((k): k is string => !!k && LIVE_ACTIONS.has(k)));
  const lines: DryLine[] = [];
  let lineTarget: { to: string; slot: string } | null = null;
  const userIds = rule.to.users.map((u) => u.id);
  const emails = [...new Set([...rule.to.emails, ...rule.to.users.map((u) => u.email ?? "").filter(Boolean)].map((e) => e.toLowerCase()))];
  if (acts.has("notify_app")) {
    if (!rule.to.users.length) lines.push({ channel: "notify_app", to: "—", ready: false, note: "ยังไม่ได้เลือกคนรับ" });
    for (const u of rule.to.users) lines.push({ channel: "notify_app", to: u.name, ready: true });
  }
  if (acts.has("notify_line")) {
    const slot = rule.to.line ?? "";
    const label = (LINE_SLOTS as Record<string, { label: string }>)[slot]?.label ?? (slot || "—");
    let ready = false, note = "";
    try {
      const cfg = await loadLineConfig(admin);
      const g = slot ? cfg.groups?.[slot] : undefined;
      if (!cfg.token) note = "ยังไม่ได้ตั้งบอท LINE";
      else if (!slot) note = "ยังไม่ได้เลือกกลุ่ม";
      else if (!g) note = "กลุ่มนี้ยังไม่ได้ผูกในศูนย์ LINE";
      else { ready = true; lineTarget = { to: g, slot }; note = "กินโควตา LINE ตามจำนวนคนในกลุ่ม"; }
    } catch { note = "อ่านการตั้งค่า LINE ไม่สำเร็จ"; }
    lines.push({ channel: "notify_line", to: label, ready, note });
  }
  if (acts.has("send_email")) {
    if (!emails.length) lines.push({ channel: "send_email", to: "—", ready: false, note: "ยังไม่มีอีเมลคนรับ" });
    const ok = emailConfigured();
    for (const e of emails) lines.push({ channel: "send_email", to: e, ready: ok, note: ok ? undefined : "ระบบอีเมลยังไม่ได้ตั้งค่า" });
  }
  return { lines, lineTarget, emails, userIds };
}

/** ปุ่ม "ลองกฎ" — ไม่ส่งจริง */
export async function dryRunRule(admin: Admin, rule: VillageRule, ev: FlowRuleEvent): Promise<{ message: { title: string; body: string }; lines: DryLine[]; problems: string[] }> {
  const p = await plan(admin, rule);
  return { message: ruleMessage(rule, ev), lines: p.lines, problems: ruleProblems(rule) };
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

async function runRule(admin: Admin, rule: VillageRule, ev: FlowRuleEvent, trigger: LiveTrigger): Promise<void> {
  const p = await plan(admin, rule);
  const msg = ruleMessage(rule, ev);
  const link = ev.link ?? "/master/flow-map";
  const sent: Record<string, number | boolean> = {};
  const acts = new Set(rule.auto.acts.map((a) => a.key));
  if (acts.has("notify_app") && p.userIds.length) {
    const { error } = await admin.from("erp_notifications").insert(p.userIds.map((uid) => ({
      user_id: uid, event_type: "flow_rule.fire", title: msg.title, body: msg.body, link_url: link, priority: "normal",
    })));
    sent.app = error ? 0 : p.userIds.length;
  }
  if (acts.has("notify_line") && p.lineTarget) {
    try {
      const cfg = await loadLineConfig(admin);
      const r = await linePush(cfg, { to: p.lineTarget.to, slot: p.lineTarget.slot, messages: [lineText(`${msg.title}\n${msg.body}\n${appUrl(link)}`)] });
      sent.line = !!r?.ok;
    } catch { sent.line = false; }
  }
  if (acts.has("send_email") && p.emails.length && emailConfigured()) {
    let n = 0;
    const html = `<p><b>${esc(msg.title)}</b></p><p>${esc(msg.body).replace(/\n/g, "<br>")}</p><p><a href="${appUrl(link)}">${esc(appUrl(link))}</a></p>`;
    for (const to of p.emails.slice(0, 10)) {
      const r = await sendEmail({ to, subject: msg.title, html, text: `${msg.title}\n${msg.body}\n${appUrl(link)}` }).catch(() => null);
      if (r?.ok) n++;
    }
    sent.email = n;
  }
  await writeAudit(admin, {
    action: "flow_rule.fire", entityType: "flow_village_rule", entityId: rule.id, actorName: "ระบบ (กฎอัตโนมัติ)",
    metadata: { rule_id: rule.id, rule: rule.title, house: rule.house, trigger, event: ev.title, sent },
  });
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

/**
 * เหตุการณ์จริงเกิดแล้ว → ทำกฎแจ้งเตือนที่ใช้งานอยู่ (เรียกหลังบันทึกงานหลักสำเร็จ · await ได้ ไม่ throw · รวมไม่เกิน ~6 วิ)
 * ตัวอย่าง: await fireFlowRules(admin, "po_created", { title: "ออก PO-2612-00012", body: "ร้าน … 3 รายการ", link: "/purchasing" })
 */
export async function fireFlowRules(admin: Admin, trigger: LiveTrigger, ev: FlowRuleEvent): Promise<void> {
  try {
    const scene = await withTimeout(cachedScene(admin), 2500);
    if (!scene) return;
    const rules = scene.rules.filter((r) => !r.deleted_at && r.auto.status === "live" && r.auto.when?.key === trigger);
    if (!rules.length) return;
    await withTimeout(Promise.allSettled(rules.slice(0, 10).map((r) => runRule(admin, r, ev, trigger))), 6000);
  } catch (e) {
    console.error("[flow-rules]", trigger, e instanceof Error ? e.message : e);
  }
}

/** จำนวนครั้งที่กฎทำงานจริง (90 วัน) + ครั้งล่าสุด — จากประวัติ flow_rule.fire */
export async function ruleRuns(admin: Admin): Promise<Record<string, { n: number; last: string }>> {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  const { data } = await admin.from("audit_logs").select("entity_id, created_at")
    .eq("action", "flow_rule.fire").gte("created_at", since).order("created_at", { ascending: false }).limit(3000);
  const out: Record<string, { n: number; last: string }> = {};
  for (const r of (data ?? []) as { entity_id: string | null; created_at: string }[]) {
    if (!r.entity_id) continue;
    const cur = out[r.entity_id];
    if (cur) cur.n++; else out[r.entity_id] = { n: 1, last: r.created_at };
  }
  return out;
}
