/**
 * 🔔 แจ้งเตือนบนเส้นของผังวางแผนระบบ — ฝั่ง server (ผู้ช่วย MCP · system_map_alert / system_map_view)
 *   กฎชุดเดียวกับหน้า /tasks/workflow: อ่าน/เขียน FlowStepsScene ผ่าน loadFlowSteps/saveFlowSteps (เช็กเวอร์ชัน · ชนกัน = โหลดใหม่ลองอีกรอบ)
 *   บันทึกแล้ว syncEventWatch (ตัวจดเหตุการณ์ในฐานข้อมูลรู้ว่าต้องจดชนิดไหน) แบบเดียวกับ PUT /api/flow-map/steps
 *   ตรรกะ pure = lib/system-map-alerts · ประตู MCP = lib/mcp/erp-system-plan-tools-server
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadFlowSteps, saveFlowSteps } from "@/lib/flow-steps-server";
import { syncEventWatch } from "@/lib/doc-events-server";
import { findUserByName } from "@/lib/record-tasks-server";
import { discordGuildOptions, discordReady } from "@/lib/discord";
import { LINE_SLOTS } from "@/lib/line-registry";
import { DEFAULT_CARD } from "@/lib/discord-card";
import { DOC_EVENT_TRIGGER, cleanFlowSteps, ruleProblems, type FlowPerson, type FlowRule, type FlowStepsScene } from "@/lib/flow-steps";
import { EV_CHANNELS, EV_DOCS, EV_KINDS, EV_RELS, evSummary, isEvDoc, kindsOf, type EvChannel, type EvKind, type EvRel, type EvSpec } from "@/lib/doc-events";
import { actsOf, docStep, guessLineEvent, ruleChannels } from "@/lib/system-map-alerts";
import type { FlowScene } from "@/lib/flowchart";

type Admin = SupabaseClient;
const newId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** สิ่งที่ผู้ช่วยส่งมา (ไม่ส่ง = ไม่แก้ช่องนั้น ตอน edit) */
export type MapAlertInput = {
  title?: string; doc?: string; event?: string; to_status?: string; from_status?: string; overdue_days?: number;
  channels?: string[]; people?: string[]; related?: string[]; line_group?: string; emails?: string[]; discord_channel?: string; message?: string; on?: boolean;
};

/** เขียนกฎแบบเช็กเวอร์ชัน · mutate คืน error = ไม่บันทึก */
export async function writeRules(admin: Admin, userId: string, mutate: (s: FlowStepsScene) => FlowStepsScene | { error: string }):
  Promise<{ ok: true; scene: FlowStepsScene; before: FlowStepsScene } | { ok: false; error: string }> {
  for (let i = 0; i < 2; i++) {
    const cur = await loadFlowSteps(admin);
    const next = mutate(cur.scene);
    if ("error" in next) return { ok: false, error: next.error };
    const clean = cleanFlowSteps(next);
    const r = await saveFlowSteps(admin, clean, cur.rev, userId);
    if (r.ok) { await syncEventWatch(admin, clean).catch(() => {}); return { ok: true, scene: clean, before: cur.scene }; }
  }
  return { ok: false, error: "Someone else saved the rules at the same moment — try again." };
}

/** ช่องทาง / ผู้รับ / ข้อความ จากคำของผู้ช่วย → ส่วนของกฎ (คืน notes = สิ่งที่หาไม่เจอ) */
async function recipientsOf(admin: Admin, a: MapAlertInput, base: FlowRule | null): Promise<{ patch: Partial<FlowRule>; chs: EvChannel[]; notes: string[]; error?: string }> {
  const notes: string[] = [];
  const chs: EvChannel[] = a.channels ? [...new Set(a.channels.map((c) => String(c).toLowerCase().trim()).filter((c): c is EvChannel => c in EV_CHANNELS))] : base ? ruleChannels(base) : ["app"];
  if (a.channels && !chs.length) return { patch: {}, chs, notes, error: `Unknown channels. Use: ${Object.keys(EV_CHANNELS).join(", ")}` };
  const patch: Partial<FlowRule> = {};
  let users: FlowPerson[] = base?.to.users ?? [];
  if (a.people) {
    users = [];
    for (const n of a.people.slice(0, 20)) {
      const p = await findUserByName(admin, String(n));
      if (p && !("error" in p)) users.push({ id: p.id, name: p.name }); else notes.push(`person not found: ${n}`);
    }
  }
  const emails = a.emails ? a.emails.map((e) => String(e).trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)).slice(0, 10) : base?.to.emails ?? [];
  let line = base?.to.line;
  if (a.line_group !== undefined) {
    const k = String(a.line_group).trim();
    const slot = Object.values(LINE_SLOTS).find((s) => s.key === k || s.label.includes(k));
    line = k ? slot?.key : undefined;
    if (k && !slot) notes.push(`LINE group not found: ${k} (groups: ${Object.values(LINE_SLOTS).map((s) => `${s.key}=${s.label}`).join(", ")})`);
  }
  patch.to = { users, emails, ...(line && chs.includes("line") ? { line } : {}) };
  if (a.related) {
    const rels = a.related.filter((r): r is EvRel => r in EV_RELS);
    patch.who = rels.length ? { ...(base?.who ?? {}), rels } : { ...(base?.who ?? {}), rels: [] };
  } else if (!base) patch.who = { rels: ["creator"] };
  if (a.discord_channel !== undefined && chs.includes("discord")) {
    const q = String(a.discord_channel).trim().replace(/^#/, "").toLowerCase();
    if (q && discordReady().bot) {
      const opts = await discordGuildOptions().catch(() => ({ channels: [] as { id: string; name: string }[] }));
      const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");
      const hit = opts.channels.find((c) => c.id === q || c.name.toLowerCase() === q) ?? opts.channels.find((c) => norm(c.name).includes(norm(q)));
      if (hit) patch.discord = { channel_id: hit.id, channel_name: hit.name };
      else notes.push(`Discord channel not found: ${a.discord_channel} — the alert uses the default rules channel. Channels: ${opts.channels.slice(0, 30).map((c) => c.name).join(", ")}`);
    } else if (q) notes.push("Discord bot is not set up — the alert uses the default rules channel.");
  }
  if (chs.includes("discord") && !base?.card) patch.card = DEFAULT_CARD;
  if (a.message !== undefined) {
    const m = String(a.message).trim().slice(0, 1000);
    patch.msg = m ? Object.fromEntries(chs.map((c) => [c, m])) : {};
  }
  return { patch, chs, notes };
}

/** เหตุการณ์จากคำของผู้ช่วย (ไม่ส่ง = ของเดิม / เดาจากเส้น) */
function eventOf(a: MapAlertInput, fallback: EvSpec): { ev: EvSpec; error?: string } {
  const doc = a.doc ? String(a.doc).trim() : fallback.doc;
  if (!isEvDoc(doc)) return { ev: fallback, error: `Unknown document "${a.doc}". Use one of: ${Object.entries(EV_DOCS).map(([k, d]) => `${k} (${d.en})`).join(", ")}` };
  const kind = (a.event ? String(a.event).trim() : doc === fallback.doc ? fallback.kind : "create") as EvKind;
  if (!(kind in EV_KINDS) || !kindsOf(doc).includes(kind)) return { ev: fallback, error: `Event "${kind}" is not available for ${EV_DOCS[doc].en}. Use: ${kindsOf(doc).join(", ")}` };
  const st = (s: unknown) => (typeof s === "string" && EV_DOCS[doc].statuses.includes(s.trim()) ? s.trim() : undefined);
  if ((a.to_status && !st(a.to_status)) || (a.from_status && !st(a.from_status))) return { ev: fallback, error: `Unknown status for ${EV_DOCS[doc].en}. Statuses: ${EV_DOCS[doc].statuses.join(", ")}` };
  const same = doc === fallback.doc && kind === fallback.kind;
  const ev: EvSpec = { doc, kind };
  if (kind === "status") { const to = st(a.to_status) ?? (same ? fallback.to : undefined), from = st(a.from_status) ?? (same ? fallback.from : undefined); if (to) ev.to = to; if (from) ev.from = from; }
  if (kind === "overdue") { ev.days = Math.max(0, Math.min(60, Math.round(Number(a.overdue_days ?? (same ? fallback.days : 0)) || 0))); ev.date_col = (same && fallback.date_col) || EV_DOCS[doc].dueCols[0]; }
  return { ev };
}

/** สร้าง/แก้กฎของเส้น — คืนกฎใหม่ (ยังไม่บันทึก) */
export async function buildMapRule(admin: Admin, map: { dept: string; edge: string; scene: Pick<FlowScene, "nodes" | "edges"> }, a: MapAlertInput, base: FlowRule | null):
  Promise<{ rule: FlowRule; notes: string[] } | { error: string }> {
  const guess = guessLineEvent(map.scene, map.edge, map.dept);
  const e = eventOf(a, base?.ev ?? guess.ev);
  if (e.error) return { error: e.error };
  const rc = await recipientsOf(admin, a, base);
  if (rc.error) return { error: rc.error };
  const on = a.on ?? (base ? base.auto.status === "live" : true);
  const title = a.title?.trim() || base?.title || guess.title || evSummary(e.ev);
  const rule: FlowRule = {
    ...(base ?? {}), ...rc.patch,
    id: base?.id ?? newId(), step: docStep(e.ev.doc), title: title.slice(0, 120),
    auto: { when: { key: DOC_EVENT_TRIGGER }, acts: actsOf(rc.chs), status: on ? "live" : base?.auto.status === "off" ? "off" : "plan" },
    to: rc.patch.to ?? base?.to ?? { users: [], emails: [] },
    ev: e.ev, map: base?.map ?? { dept: map.dept, edge: map.edge },
    updated_at: new Date().toISOString(),
  };
  if (e.ev.doc !== base?.ev?.doc) { delete rule.xconds; delete rule.xjoin; }
  if (!rc.chs.includes("discord")) delete rule.discord;
  const probs = ruleProblems(rule);
  if (probs.length) return { error: probs.join(" · ") };
  if (rc.chs.includes("line") && !rule.to.line && !rule.to.users.length && !rule.who?.rels?.length) return { error: "LINE needs a group (line_group) or people." };
  return { rule, notes: rc.notes };
}
