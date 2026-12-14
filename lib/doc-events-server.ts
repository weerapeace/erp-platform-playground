/**
 * 🔔 ตัวทำงานกฎ "เหตุการณ์เอกสาร" (ฝั่ง server · ป๊อปตั้งค่าแจ้งเตือน 2026-12-13 · ทะเบียน lib/doc-events)
 *   runDocEventRules(admin, evs) — เรียกจาก processChainEvents (ตัวตั้งเวลา /api/cron/automation ทุก 5 นาที) ด้วยเหตุการณ์ชุดเดียวกับกฎสถานะต่อกัน
 *     → กฎที่ใช้งานอยู่ (auto.when.key = "doc_event") ที่ตรงกับเหตุการณ์ + เงื่อนไขผ่าน → ส่งทันที หรือเก็บรวมเป็นรอบ (digest)
 *   runOverdueRules(admin) — "เกินกำหนด" เช็กชั่วโมงละครั้ง · 1 ใบแจ้งครั้งเดียวต่อกฎ (จำ 60 วัน)
 *   flushDigests(admin) — ครบรอบแล้วส่งสรุปรวม 1 ข้อความต่อช่องทาง
 *   ช่องทางกลางเดิม: กระดิ่ง erp_notifications · LINE lib/line-send · อีเมล lib/email · Discord enqueueDiscordEvent (ช่วงเงียบในตัว) · ทีวี pushTvFlowAlert
 *   previewRule / testRule — ป๊อปตั้งค่า: ตัวอย่างจากเอกสารล่าสุดจริง · ลองส่งหาตัวเอง (ในระบบ + อีเมล + Discord DM ถ้าผูกบัญชีไว้ — ไม่ส่งเข้าห้อง/ทีวีจริง)
 *   syncEventWatch — บันทึกกฎแล้ว → บอก trigger ว่าต้องจดชนิดไหน (erp_event_watch)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { loadLineConfig, linePush, lineText } from "@/lib/line-send";
import { sendEmail, emailConfigured } from "@/lib/email";
import { absoluteUrl } from "@/lib/app-url";
import { enqueueDiscordEvent } from "@/lib/discord-events-server";
import { discordDmChannel, discordSend, discordReady } from "@/lib/discord";
import { pushTvFlowAlert } from "@/lib/tv-dashboard-server";
import { STEPS_ENTITY_TYPE, isDocEventTrigger, type FlowRule, type FlowStepsScene } from "@/lib/flow-steps";
import { r2ImageUrl } from "@/lib/r2-image";
import { plainChannelText } from "@/lib/msg-icons";
import { DEFAULT_CARD, buildCardMessage, cardColor, type CardField, type CardMessage } from "@/lib/discord-card";
import { discordIconTexts, moveTitleIcons } from "@/lib/discord-emoji-server";
import { mentionsIn, toEmailHtml } from "@/lib/msg-format";
import { emailLayout } from "@/lib/email-layout";
import { lineCard } from "@/lib/line-flex-msg";
import { iconEmoji } from "@/lib/msg-icons";
import { NOTIF_TONES } from "@/lib/notif-style";
import { DEFAULT_APP, type NotifStyle, type NotifTone } from "@/lib/notif-style";
import {
  EV_DOCS, EV_CHANNELS, EV_TONES, channelOfAct, defaultBody, docOpenPath, defaultTitle, docNo, evCondsPass, evContext, evMatch, fillTemplate, watchPairs,
  type EvChannel, type EvDoc, type EvImgSpec, type EvEventInfo,
  isGifUrl,
} from "@/lib/doc-events";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;
const appUrl = (p: string) => absoluteUrl(p) ?? p;
const STATE_ID = "steps_event_state";
const MAX_SEND_PER_RULE = 20;

export type DocEventRow = { id: number; doc: string; record_id: string; kind: string; old_status: string | null; new_status: string | null; changed: string[] | null; snap: Row | null };

const liveEventRules = (scene: FlowStepsScene): FlowRule[] =>
  scene.rules.filter((r) => !r.deleted_at && r.auto.status === "live" && isDocEventTrigger(r.auto.when?.key) && !!r.ev);
const channelsOf = (r: FlowRule): EvChannel[] =>
  [...new Set(r.auto.acts.map((a) => channelOfAct(a.key ?? "")).filter((c): c is EvChannel => !!c))];

// ── จดว่า trigger ต้องจดชนิดไหน ──
export async function syncEventWatch(admin: Admin, scene: FlowStepsScene): Promise<void> {
  try {
    // กฎแจ้งเตือน + กฎหน้า "ระบบอัตโนมัติ" (scene.chains · when[]) ที่เปิดอยู่
    const want = watchPairs([...liveEventRules(scene).map((r) => r.ev), ...(scene.chains ?? []).filter((c) => c.on && !c.deleted_at).flatMap((c) => c.when)]);
    const { data } = await admin.from("erp_event_watch").select("doc, kind");
    const have = ((data ?? []) as { doc: string; kind: string }[]);
    const key = (x: { doc: string; kind: string }) => `${x.doc}|${x.kind}`;
    const wantK = new Set(want.map(key));
    for (const h of have) if (!wantK.has(key(h))) await admin.from("erp_event_watch").delete().eq("doc", h.doc).eq("kind", h.kind);
    if (want.length) await admin.from("erp_event_watch").upsert(want.map((w) => ({ ...w, updated_at: new Date().toISOString() })), { onConflict: "doc,kind" });
  } catch (e) { console.error("[doc-events] watch", e); }
}

// ── อ่านเอกสาร / คน ──
async function docRows(admin: Admin, doc: EvDoc, ids: string[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += 200) {
    const { data } = await admin.from(EV_DOCS[doc].table).select("*").in("id", uniq.slice(i, i + 200));
    for (const r of (data ?? []) as Row[]) out.set(String(r.id), r);
  }
  return out;
}
export type Person = { id: string; name: string; email: string | null; line: string | null };
async function people(admin: Admin, ids: string[]): Promise<Person[]> {
  const uniq = [...new Set(ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
  if (!uniq.length) return [];
  const { data } = await admin.from("user_profiles").select("id, display_name, email, line_user_id, active").in("id", uniq);
  return ((data ?? []) as Row[]).filter((p) => p.active !== false).map((p) => ({ id: String(p.id), name: String(p.display_name ?? p.email ?? "—"), email: (p.email as string) || null, line: (p.line_user_id as string) || null }));
}
/** ผู้รับของ 1 กฎ ต่อ 1 เอกสาร: คนที่เลือก + คนที่เกี่ยวกับเอกสาร + ตำแหน่ง + แผนก */
export async function recipients(admin: Admin, rule: FlowRule, row: Row | null): Promise<Person[]> {
  const ids = new Set(rule.to.users.map((u) => u.id));
  const who = rule.who;
  if (who && rule.ev) {
    const d = EV_DOCS[rule.ev.doc];
    const creator = d.creatorCol && row ? String(row[d.creatorCol] ?? "") : "";
    if (who.rels?.includes("creator") && creator) ids.add(creator);
    if (who.rels?.includes("owner") && d.ownerCol && row?.[d.ownerCol]) ids.add(String(row[d.ownerCol]));
    if (who.rels?.includes("owner") && d.ownerTable && row?.id) { const { data } = await admin.from(d.ownerTable.table).select("user_id").eq(d.ownerTable.idCol, String(row.id)); for (const x of (data ?? []) as Row[]) if (x.user_id) ids.add(String(x.user_id)); }
    if (who.rels?.includes("reviewer")) {
      if (d.reviewerCol && row?.[d.reviewerCol]) ids.add(String(row[d.reviewerCol]));
      if (d.reviewerTable && row?.id) { const { data } = await admin.from(d.reviewerTable.table).select("user_id").eq(d.reviewerTable.idCol, String(row.id)); for (const x of (data ?? []) as Row[]) if (x.user_id) ids.add(String(x.user_id)); }
    }
    if (who.rels?.includes("head") && creator) {
      const { data: me } = await admin.from("user_profiles").select("employee_id").eq("id", creator).maybeSingle();
      const emp = (me as Row | null)?.employee_id;
      if (emp) {
        const { data: e } = await admin.from("employees").select("department_id").eq("id", emp).maybeSingle();
        const dep = (e as Row | null)?.department_id;
        if (dep) {
          const { data: dp } = await admin.from("departments").select("manager_employee_id").eq("id", dep).maybeSingle();
          const mgr = (dp as Row | null)?.manager_employee_id;
          if (mgr) { const { data: u } = await admin.from("user_profiles").select("id").eq("employee_id", mgr).eq("active", true); for (const x of (u ?? []) as Row[]) ids.add(String(x.id)); }
        }
      }
    }
    if (who.roles?.length) { const { data } = await admin.from("user_profiles").select("id").in("role", who.roles).eq("active", true); for (const x of (data ?? []) as Row[]) ids.add(String(x.id)); }
    if (who.depts?.length) {
      const { data: emps } = await admin.from("employees").select("id").in("department_id", who.depts);
      const eids = ((emps ?? []) as Row[]).map((x) => String(x.id));
      if (eids.length) { const { data } = await admin.from("user_profiles").select("id").in("employee_id", eids).eq("active", true); for (const x of (data ?? []) as Row[]) ids.add(String(x.id)); }
    }
  }
  const list = await people(admin, [...ids].slice(0, 60));
  // คนที่เลือกเองแต่ไม่มีโปรไฟล์ (ไม่น่าเกิด) — ใช้อีเมลที่จดไว้
  for (const u of rule.to.users) if (!list.some((p) => p.id === u.id)) list.push({ id: u.id, name: u.name, email: u.email ?? null, line: null });
  return list;
}

// ── ข้อความ ──
/** title/bodies/fields ยังมีโทเคนไอคอน {i:key} + **ตัวหนา** — ตัวส่งแปลงตามช่องทางเอง (plainChannelText / discordCard) */
export type Rendered = { title: string; bodies: Partial<Record<EvChannel, string>>; link: string; docId: string; no: string; fields?: CardField[]; image?: string | null; print?: string | null; status?: string | null; doc?: EvDoc;
  /** รอบ 3: รูปจากเอกสาร (r2 key) + แบบ/ช่องทาง — ตัวส่งแต่ละช่องทางทำลิงก์เอง */
  imgKeys?: string[]; img?: EvImgSpec };

/** ลิงก์เต็มของรูป (r2 key) · jpeg = ไฟล์ JPEG จัตุรัสพื้นขาว (LINE ไม่รับ webp · อีเมลบางเจ้าไม่รับ webp) */
/** GIF ขยับของกฎ (รอบ 6): ลิงก์ https ใช้ตรง · ไฟล์ในคลัง = ตัวเต็ม (ไม่ย่อ จะได้ยังขยับ) · abs = ลิงก์เต็มสำหรับนอกระบบ */
export function gifFor(rule: FlowRule, ch: EvChannel, abs = true): string | null {
  const g = rule.gif;
  if (!g || !g.chs.includes(ch)) return null;
  if (isGifUrl(g.src)) return g.src;
  const rel = `/api/r2-image?key=${encodeURIComponent(g.src)}`;
  return abs ? absoluteUrl(rel) ?? null : rel;
}
export const imgUrl = (key: string, w = 600, jpeg = false): string | null => absoluteUrl(`${r2ImageUrl(key, w) ?? ""}${jpeg ? "&sq=1" : ""}`) ?? null;
/** รูปจากเอกสารตามลำดับแหล่ง (ปกของใบ → รูปสินค้า → รูปที่แนบล่าสุด) ได้ครบ max แล้วหยุด · คืน r2 key */
export async function docImageKeys(admin: Admin, doc: EvDoc, row: Row, spec: Pick<EvImgSpec, "src" | "max">): Promise<string[]> {
  const im = EV_DOCS[doc].img;
  const keys: string[] = [];
  const add = (k: unknown) => { const s = typeof k === "string" ? k.trim() : ""; if (s && !/^(sb:|https?:)/.test(s) && !keys.includes(s)) keys.push(s); };
  const full = () => keys.length >= spec.max;
  const attachOf = async (type: string, ids: string[]) => {
    if (!ids.length || full()) return;
    const { data } = await admin.from("erp_playground_attachments").select("file_path, content_type").eq("entity_type", type).in("entity_id", ids)
      .order("is_primary", { ascending: false }).order("sort_order", { ascending: true }).limit(8);
    for (const a of (data ?? []) as Row[]) if (String(a.content_type ?? "image/").startsWith("image/")) add(a.file_path);
  };
  const sku = async () => {
    const code = im?.sku && row[im.sku] ? String(row[im.sku]).trim() : "";
    if (!code) return null;
    const { data } = await admin.from("skus_v2").select("id, cover_image_r2_key, parent_sku_id").eq("code", code).limit(1).maybeSingle();
    return data as Row | null;
  };
  const parentByCode = async () => {
    const code = im?.parent && row[im.parent] ? String(row[im.parent]).trim() : "";
    if (!code) return null;
    const { data } = await admin.from("parent_skus_v2").select("id, cover_image_r2_key").eq("code", code).limit(1).maybeSingle();
    return data as Row | null;
  };
  for (const s of spec.src) {
    if (full()) break;
    try {
      if (s === "cover") {
        if (im?.r2 && row[im.r2]) add(row[im.r2]);
        else if (im?.sku) {
          const k = await sku();
          if (k?.cover_image_r2_key) add(k.cover_image_r2_key);
          else if (k?.parent_sku_id) { const { data: p } = await admin.from("parent_skus_v2").select("cover_image_r2_key").eq("id", String(k.parent_sku_id)).maybeSingle(); add((p as Row | null)?.cover_image_r2_key); }
        } else if (im?.parent) add((await parentByCode())?.cover_image_r2_key);
      } else if (s === "product") {
        const k = await sku();
        if (k) { add(k.cover_image_r2_key); await attachOf("skus_v2", [String(k.id)]); if (k.parent_sku_id) await attachOf("parent_skus_v2", [String(k.parent_sku_id)]); }
        const p = await parentByCode();
        if (p) { add(p.cover_image_r2_key); await attachOf("parent_skus_v2", [String(p.id)]); }
      } else if (s === "attach" && row.id) {
        if (doc === "task") {
          const { data } = await admin.from("erp_creative_attachments").select("r2_key").eq("task_id", String(row.id)).eq("kind", "image").order("created_at", { ascending: false }).limit(8);
          for (const a of (data ?? []) as Row[]) add(a.r2_key);
        } else {
          const { data } = await admin.from("erp_playground_attachments").select("file_path, content_type").eq("entity_type", EV_DOCS[doc].table).eq("entity_id", String(row.id)).order("created_at", { ascending: false }).limit(8);
          for (const a of (data ?? []) as Row[]) if (String(a.content_type ?? "").startsWith("image/")) add(a.file_path);
        }
      }
    } catch { /* รูปไม่ใช่เรื่องหลัก */ }
  }
  return keys.slice(0, spec.max);
}

/** รูปของใบ (ปกงาน · รูปของที่ขอซื้อ · รูปปก SKU → รุ่น) → ลิงก์เต็มที่ Discord โหลดได้ · ไม่มี = null */
export async function docImage(admin: Admin, doc: EvDoc, row: Row): Promise<string | null> {
  const im = EV_DOCS[doc].img;
  if (!im) return null;
  const full = (key: string | null | undefined) => (key && !/^sb:/.test(key) ? absoluteUrl(r2ImageUrl(key, 600) ?? "") ?? null : null);
  try {
    if (im.r2 && row[im.r2]) return full(String(row[im.r2]));
    if (im.sku && row[im.sku]) {
      const { data } = await admin.from("skus_v2").select("cover_image_r2_key, parent_sku_id").eq("code", String(row[im.sku]).trim()).limit(1).maybeSingle();
      const s = data as Row | null;
      if (s?.cover_image_r2_key) return full(String(s.cover_image_r2_key));
      if (s?.parent_sku_id) { const { data: p } = await admin.from("parent_skus_v2").select("cover_image_r2_key").eq("id", String(s.parent_sku_id)).maybeSingle(); return full((p as Row | null)?.cover_image_r2_key as string); }
    }
    if (im.parent && row[im.parent]) {
      const { data: p } = await admin.from("parent_skus_v2").select("cover_image_r2_key").eq("code", String(row[im.parent]).trim()).limit(1).maybeSingle();
      return full((p as Row | null)?.cover_image_r2_key as string);
    }
  } catch { /* รูปไม่ใช่เรื่องหลัก */ }
  return null;
}
export const docPrintUrl = (doc: EvDoc, id: string): string | null => (EV_DOCS[doc].print && /^[0-9a-f-]{36}$/i.test(id) ? appUrl(EV_DOCS[doc].print!.replace("{id}", id)) : null);

/** การ์ด Discord ของ 1 ข้อความ (ไอคอน → อีโมจิของบอท · หัวเรื่องไม่วาดอีโมจิ → ย้ายไปเนื้อหา) */
export async function discordCard(admin: Admin, rule: FlowRule, m: Pick<Rendered, "title" | "bodies" | "link" | "fields" | "image" | "print" | "status" | "doc" | "docId" | "imgKeys" | "img">, opts: { test?: boolean } = {}): Promise<CardMessage> {
  const spec = rule.card ?? DEFAULT_CARD;
  const moved = moveTitleIcons(m.title, m.bodies.discord ?? "");
  const fields = m.fields ?? [];
  // แท็กคน: ผูกบัญชี Discord แล้ว = <@id> (เด้งแจ้งเตือนคนนั้น) · ยังไม่ผูก = @ชื่อ
  const texts = [moved.title, moved.body, ...fields.flatMap((f) => [f.name, f.value])];
  const ids = [...new Set(texts.flatMap(mentionsIn))];
  const did = new Map<string, string>();
  if (ids.length) {
    const { data } = await admin.from("erp_discord_links").select("user_id, discord_user_id").in("user_id", ids);
    for (const r of (data ?? []) as Row[]) if (r.discord_user_id) did.set(String(r.user_id), String(r.discord_user_id));
  }
  const ping = new Set<string>();
  const resolved = texts.map((x) => x.replace(/\{@u:([0-9a-f-]{36})\|([^{}|]{0,60})\}/g, (_m, id: string, name: string) => { const d = did.get(id); if (!d) return `@${name}`; ping.add(d); return `<@${d}>`; }));
  const [title, body, ...vals] = await discordIconTexts(admin, resolved);
  return buildCardMessage({
    spec, title: title.replace(/<a?:\w+:\d+>/g, "").trim() || m.title, body, fields: fields.map((_, i) => ({ name: vals[i * 2], value: vals[i * 2 + 1] })),
    color: cardColor(spec, m.status), open: m.link, print: m.print, image: m.image,
    ...(m.img?.chs.includes("discord") && m.imgKeys?.length ? { imageMode: m.img.mode, images: m.imgKeys.map((k) => imgUrl(k, 800)).filter((x): x is string => !!x) } : {}), ...(gifFor(rule, "discord") ? { gif: gifFor(rule, "discord")! } : {}), doc: m.doc, id: m.docId, footer: rule.title, test: opts.test, ping: [...ping],
  });
}
/** คนทำ (ผู้รับผิดชอบ/คนสร้าง) + ชื่อคนของช่องชนิด "user" ทุกช่อง (ใช้แทน id และแท็ก) — ดึงชื่อทีเดียว */
async function docPeople(admin: Admin, rule: FlowRule, row: Row | null): Promise<{ person: string | null; personId: string | null; users: Record<string, string> }> {
  if (!rule.ev || !row) return { person: null, personId: null, users: {} };
  const d = EV_DOCS[rule.ev.doc];
  const isId = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x);
  const col = d.ownerCol && row[d.ownerCol] ? d.ownerCol : d.creatorCol;
  const pv = col ? row[col] : null;
  const ids = [...(isId(pv) ? [pv] : []), ...Object.entries(d.fields).filter(([, f]) => f.type === "user").map(([c]) => row[c]).filter(isId)];
  const users: Record<string, string> = {};
  for (const p of await people(admin, ids)) users[p.id] = p.name;
  if (isId(pv) && users[pv]) return { person: users[pv], personId: pv, users };
  return { person: (row.created_by_name as string) || (row.requester as string) || (row.requester_name as string) || (row.assignee_name as string) || null, personId: null, users };
}
/** ช่องที่มี ref (เช่น ประเภทงาน opt_1 → "เพิ่มสี") → ชื่อตามภาษาไทย · อ่านไม่ได้ = ใช้ค่าดิบ */
export async function docRefs(admin: Admin, doc: EvDoc, row: Row): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(Object.entries(EV_DOCS[doc].fields).map(async ([c, f]) => {
    const v = row[c];
    if (!f.ref || v == null || v === "") return;
    try {
      const { data } = await admin.from(f.ref.table).select(f.ref.th).eq(f.ref.key, String(v)).limit(1).maybeSingle();
      const name = (data as Row | null)?.[f.ref.th];
      if (name) out[c] = String(name);
    } catch { /* ใช้ค่าดิบ */ }
  }));
  return out;
}
export async function renderRule(admin: Admin, rule: FlowRule, row: Row, ev: EvEventInfo): Promise<Rendered> {
  const spec = rule.ev!;
  const link = appUrl(docOpenPath(spec.doc, row));   // ของกลาง: ลิงก์เปิดป๊อปของใบนี้ (ไม่มีป๊อป = หน้ารายการ)
  const [ppl, refs] = await Promise.all([docPeople(admin, rule, row), docRefs(admin, spec.doc, row)]);
  const ctx = evContext(spec.doc, row, ev, { link, rule: rule.title, ...ppl, refs });
  const title = fillTemplate(rule.msg?.title || defaultTitle(spec), ctx);
  const bodies: Partial<Record<EvChannel, string>> = {};
  for (const c of Object.keys(EV_CHANNELS) as EvChannel[]) bodies[c] = fillTemplate(rule.msg?.[c] || defaultBody(spec, c), ctx);
  const docId = String(row.id ?? "");
  const wantsDiscord = rule.auto.acts.some((a) => a.key === EV_CHANNELS.discord.act);
  const card = rule.card ?? DEFAULT_CARD;
  const fields = (card.fields ?? []).map((f) => ({ name: fillTemplate(f.name, ctx), value: fillTemplate(f.value, ctx) }));
  // รอบ 3: ตั้งรูปไว้ในกฎ = ใช้ทุกช่องทางที่เลือก · ไม่ตั้ง = แบบเดิม (รูปเล็กใน Discord ตาม card.image)
  const img = rule.img && rule.img.mode !== "off" && rule.img.chs.length ? rule.img : null;
  const imgKeys = img ? await docImageKeys(admin, spec.doc, row, img) : [];
  const image = img ? (img.chs.includes("discord") && imgKeys[0] ? imgUrl(imgKeys[0]) : null) : wantsDiscord && card.image ? await docImage(admin, spec.doc, row) : null;
  return { title, bodies, link, docId, no: docNo(spec.doc, row), fields, image, print: docPrintUrl(spec.doc, docId), status: (ev.new_status ?? row.status ?? null) as string | null, doc: spec.doc,
    ...(img && imgKeys.length ? { imgKeys, img } : {}) };
}

// ── ส่ง ──
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
type Sent = Partial<Record<EvChannel, number | boolean>>;
/** อีเมล: GIF ใต้ข้อความ (รอบ 6) */
const emailGif = (rule: FlowRule): string => { const u = gifFor(rule, "email"); return u ? `<p><img src="${esc(u)}" width="320" alt="" style="max-width:100%;border-radius:10px;border:0"></p>` : ""; };
/** หน้าตาแจ้งเตือนในระบบ (รอบ 4 · lib/notif-style) */
function appStyle(rule: FlowRule, raw: Partial<Rendered> & { bodies: Partial<Record<EvChannel, string>> }): NotifStyle {
  const app = rule.app ?? DEFAULT_APP;
  const imgs = raw.img?.chs.includes("app") ? raw.imgKeys ?? [] : [];
  return {
    text: raw.bodies.app ?? "", ...(rule.msg?.font ? { font: rule.msg.font } : {}), ...(app.icon ? { icon: app.icon } : rule.tv?.icon ? { icon: rule.tv.icon } : {}),
    anim: rule.app ? app.anim : "none", tone: rule.app ? app.tone : ((rule.tv?.tone ?? "info") as NotifTone),
    ...(imgs.length ? { images: imgs, round: raw.img?.round !== false, imgMode: raw.img?.mode === "big" || raw.img?.mode === "gallery" ? raw.img.mode : "thumb" } : {}),
    ...(app.popup ? { popup: true } : {}), ...(app.sound ? { sound: true } : {}), buttons: app.buttons, ...(raw.no ? { copy: raw.no } : {}),
    ...(gifFor(rule, "app", false) ? { gif: gifFor(rule, "app", false)! } : {}),
  };
}
/** ส่ง 1 ข้อความ (ใบเดียว หรือสรุปรวม) ทุกช่องทางของกฎ · people = ผู้รับ (ในระบบ/อีเมล/LINE รายคน) */
export async function deliver(admin: Admin, rule: FlowRule, raw: { title: string; bodies: Partial<Record<EvChannel, string>>; link: string } & Partial<Rendered>, ppl: Person[]): Promise<Sent> {
  const chs = new Set(channelsOf(rule));
  // LINE / อีเมล / ในระบบ / ทีวี: ตัดเครื่องหมายตัวหนา + ไอคอนเส้นเป็นอีโมจิ (F1)
  const msg = { ...raw, title: plainChannelText(raw.title), bodies: Object.fromEntries(Object.entries(raw.bodies).map(([k, v]) => [k, plainChannelText(v ?? "")])) as Partial<Record<EvChannel, string>> };
  const sent: Sent = {};
  const linkPath = msg.link;
  const imgsFor = (c: EvChannel): string[] => (raw.img?.chs.includes(c) ? raw.imgKeys ?? [] : []);
  /** อีเมล: thumb = รูปเล็กข้างบน · big/gallery = รูปใต้ข้อความ */
  const emailImgs = (at: "top" | "bottom"): string => {
    const ks = imgsFor("email"), mode = raw.img?.mode;
    if (!ks.length || (at === "top") !== (mode === "thumb")) return "";
    const r = raw.img?.round !== false ? "border-radius:10px;" : "";
    const w = mode === "thumb" ? 120 : mode === "gallery" ? 260 : 520;
    return `<p>${ks.map((k) => `<a href="${esc(msg.link)}"><img src="${esc(imgUrl(k, w * 2, true) ?? "")}" width="${w}" alt="" style="${r}max-width:100%;margin:0 6px 6px 0;border:0"></a>`).join("")}</p>`;
  };
  if (chs.has("app") && ppl.length) {
    // รอบ 4: body = ข้อความธรรมดา (หน้าเก่าอ่านได้) · style = ข้อความแต่งได้ + รูป + ปุ่ม + แอนิเมชัน (กระดิ่งแบบใหม่)
    const app = rule.app ?? DEFAULT_APP;
    const style = appStyle(rule, raw);
    const rows = ppl.map((p) => ({ user_id: p.id, event_type: "flow_rule.fire", title: msg.title, body: msg.bodies.app ?? "", link_url: linkPath, priority: rule.tv?.tone === "bad" || app.tone === "bad" ? "high" : "normal", style }));
    let { error } = await admin.from("erp_notifications").insert(rows);
    // ฐานข้อมูลยังไม่มีคอลัมน์ style (ย้อน migration) → ส่งแบบเดิม ไม่ให้แจ้งเตือนหาย
    if (error && /style/.test(error.message ?? "")) ({ error } = await admin.from("erp_notifications").insert(rows.map(({ style: _s, ...r }) => r)));
    sent.app = error ? 0 : ppl.length;
  }
  if (chs.has("line")) {
    try {
      const cfg = await loadLineConfig(admin);
      const text = lineText(`${msg.title}\n${msg.bodies.line ?? ""}`.slice(0, 4900));
      // รอบ 3: รูปแนบท้ายข้อความ (ส่งครั้งเดียวกัน = ไม่กินโควตาเพิ่ม · LINE ส่งได้ 5 ชิ้นต่อครั้ง)
      const lineImgs = imgsFor("line").slice(0, 4).map((k) => imgUrl(k, 800, true)).filter((x): x is string => !!x).map((u) => ({ type: "image" as const, originalContentUrl: u, previewImageUrl: u }));
      // รอบ 5: การ์ด LINE (1 ข้อความ = โควตาเท่าเดิม) · altText = ข้อความสั้นที่ขึ้นในแจ้งเตือนมือถือ
      const tone = rule.app?.tone ?? ((rule.tv?.tone ?? "info") as NotifTone);
      const messages = rule.lineCard ? [lineCard({
        title: msg.title, body: raw.bodies.line ?? "", alt: `${msg.title} · ${(msg.bodies.line ?? "").split("\n")[0]}`, color: NOTIF_TONES[tone].color,
        link: msg.link, copy: raw.no || null, images: imgsFor("line").map((k) => imgUrl(k, 800, true)).filter((x): x is string => !!x),
        imgMode: raw.img?.mode === "big" || raw.img?.mode === "gallery" ? raw.img.mode : "thumb", round: raw.img?.round !== false,
        t: { open: "เปิดเอกสาร", copy: "คัดลอก" }, icon: iconEmoji,
      })] : [text, ...lineImgs];
      let n = 0;
      const group = rule.to.line ? cfg.groups?.[rule.to.line] : undefined;
      if (group) { const r = await linePush(cfg, { to: group, slot: rule.to.line, messages }); if (r?.ok) n++; }
      for (const p of ppl.filter((x) => x.line).slice(0, 20)) { const r = await linePush(cfg, { to: p.line!, slot: rule.to.line ?? null, messages }); if (r?.ok) n++; }
      sent.line = n;
    } catch { sent.line = 0; }
  }
  if (chs.has("email") && emailConfigured()) {
    const to = [...new Set([...rule.to.emails, ...ppl.map((p) => p.email ?? "").filter(Boolean)].map((e) => e.toLowerCase()))].slice(0, 20);
    let n = 0;
    const body = msg.bodies.email ?? "";
    // รอบ 5: หน้าตาอีเมลกลาง (lib/email-layout) + ข้อความแต่งได้ (toEmailHtml · escape ทุกตัว)
    const html = emailLayout({ lang: "th", shopName: "ERP", title: msg.title, lines: [], html: `${emailImgs("top")}${toEmailHtml(raw.bodies.email ?? "", iconEmoji)}${emailImgs("bottom")}${emailGif(rule)}`, ...(/^https:\/\//.test(msg.link) ? { button: { text: "เปิดเอกสาร", href: msg.link } } : {}) });
    for (const e of to) { const r = await sendEmail({ to: e, subject: msg.title, html, text: `${msg.title}\n${body}` }).catch(() => null); if (r?.ok) n++; }
    sent.email = n;
  }
  if (chs.has("discord")) {
    const card = await discordCard(admin, rule, { ...raw, docId: raw.docId ?? "" }).catch(() => null);
    const q = await enqueueDiscordEvent(admin, "flow_rule", {
      vars: { rule: rule.title, title: msg.title, body: msg.bodies.discord ?? "", link: msg.link, ...(card ? { card } : {}) }, link: msg.link, sendNow: true,
      channelId: rule.discord?.channel_id ?? null, channelName: rule.discord?.channel_name ?? null,
    }).catch(() => null);
    sent.discord = !!q;
  }
  if (chs.has("tv")) {
    const tv = rule.tv ?? { secs: 10, tone: "info" as const, sound: true };
    sent.tv = await pushTvFlowAlert(admin, {
      id: crypto.randomUUID(), title: msg.title.slice(0, 160), text: (msg.bodies.tv ?? "").slice(0, 300), tone: tv.tone,
      ...(tv.icon ? { icon: tv.icon } : {}), rich: raw.bodies.tv ?? "", ...(gifFor(rule, "tv", false) ? { gif: gifFor(rule, "tv", false)! } : {}), ...(rule.msg?.font ? { font: rule.msg.font } : {}), ...(rule.app && rule.app.anim !== "none" ? { anim: rule.app.anim } : {}), ...(imgsFor("tv")[0] ? { image: imgsFor("tv")[0], round: raw.img?.round !== false } : {}), sound: tv.sound, secs: tv.secs, ...(tv.devices?.length ? { devices: tv.devices } : {}), at: new Date().toISOString(),
    });
  }
  return sent;
}

// ── สถานะเก็บรอบ (digest) + เกินกำหนดที่แจ้งแล้ว ──
type DigestItem = { title: string; line: string; at: string };
type EvState = { kind: "doc_event_state"; v: 1; digest: Record<string, { since: string; items: DigestItem[] }>; overdue: Record<string, Record<string, string>>; overdue_at?: string };
const emptyState = (): EvState => ({ kind: "doc_event_state", v: 1, digest: {}, overdue: {} });
async function loadState(admin: Admin): Promise<{ state: EvState; rev: number; exists: boolean }> {
  const { data } = await admin.from("erp_canvas_sketches").select("scene, rev").eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", STATE_ID).maybeSingle();
  const s = (data?.scene ?? null) as EvState | null;
  return { state: s?.kind === "doc_event_state" ? { ...emptyState(), ...s } : emptyState(), rev: (data?.rev as number) ?? 0, exists: !!data };
}
async function mutateState(admin: Admin, fn: (s: EvState) => EvState): Promise<EvState | null> {
  for (let i = 0; i < 4; i++) {
    const cur = await loadState(admin);
    const scene = fn(structuredClone(cur.state));
    if (!cur.exists) { const { error } = await admin.from("erp_canvas_sketches").insert({ entity_type: STEPS_ENTITY_TYPE, entity_id: STATE_ID, scene, rev: 1 }); if (!error) return scene; continue; }
    const { data } = await admin.from("erp_canvas_sketches").update({ scene, rev: cur.rev + 1, updated_at: new Date().toISOString() })
      .eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", STATE_ID).eq("rev", cur.rev).select("rev").maybeSingle();
    if (data) return scene;
  }
  return null;
}

export type DocRuleResult = { id: string; title: string; matched: number; sent: number; queued: number };

/** ใบที่ตรงกฎ → ส่งทันที หรือเก็บรอบ · ลง audit flow_rule.fire */
async function fire(admin: Admin, rule: FlowRule, items: { row: Row; ev: EvEventInfo }[]): Promise<{ sent: number; queued: number }> {
  if (!items.length) return { sent: 0, queued: 0 };
  const rendered = await Promise.all(items.slice(0, 100).map((x) => renderRule(admin, rule, x.row, x.ev)));
  if (rule.digest) {
    await mutateState(admin, (s) => {
      const cur = s.digest[rule.id] ?? { since: new Date().toISOString(), items: [] };
      cur.items = [...cur.items, ...rendered.map((m) => ({ title: m.title, line: m.bodies.app ?? "", at: new Date().toISOString() }))].slice(-200);
      s.digest[rule.id] = cur;
      return s;
    });
    return { sent: 0, queued: rendered.length };
  }
  let n = 0;
  const log: Sent[] = [];
  for (const [i, m] of rendered.slice(0, MAX_SEND_PER_RULE).entries()) {
    const ppl = await recipients(admin, rule, items[i].row);
    log.push(await deliver(admin, rule, m, ppl));
    n++;
  }
  if (rendered.length > MAX_SEND_PER_RULE) {   // เกินโควตาต่อรอบ → รวมที่เหลือเป็นสรุป 1 ข้อความ
    const rest = rendered.slice(MAX_SEND_PER_RULE);
    const ppl = await recipients(admin, rule, null);
    const body = rest.map((m) => `• ${m.title}`).join("\n");
    log.push(await deliver(admin, rule, { title: `${rule.title} — อีก ${rest.length} รายการ`, bodies: { app: body, line: body, email: body, discord: body, tv: `${rest.length} รายการ` }, link: rest.length === 1 ? rest[0].link : appUrl(EV_DOCS[rule.ev!.doc].href) }, ppl));
    n++;
  }
  await writeAudit(admin, {
    action: "flow_rule.fire", entityType: "flow_step_rule", entityId: rule.id, actorName: "ระบบ (กฎอัตโนมัติ)",
    metadata: { rule_id: rule.id, rule: rule.title, step: rule.step, trigger: "doc_event", event: rendered[0].title, docs: rendered.map((m) => m.no).slice(0, 50), sent: log },
  });
  return { sent: n, queued: 0 };
}

/** เหตุการณ์ชุดนี้ (จาก erp_status_events) → กฎเหตุการณ์เอกสาร */
export async function runDocEventRules(admin: Admin, scene: FlowStepsScene, evs: DocEventRow[]): Promise<DocRuleResult[]> {
  const out: DocRuleResult[] = [];
  for (const rule of liveEventRules(scene)) {
    const spec = rule.ev!;
    if (spec.kind === "overdue") continue;
    const hit = evs.filter((e) => evMatch(spec, e));
    if (!hit.length) continue;
    // 1 ใบ = 1 ครั้งต่อรอบ (แก้หลายครั้งติดกัน = รวมช่องที่แก้)
    const byDoc = new Map<string, DocEventRow>();
    for (const e of hit) {
      const p = byDoc.get(e.record_id);
      byDoc.set(e.record_id, p ? { ...e, old_status: p.old_status, changed: [...new Set([...(p.changed ?? []), ...(e.changed ?? [])])] } : e);
    }
    const rows = spec.kind === "delete" ? new Map<string, Row>() : await docRows(admin, spec.doc, [...byDoc.keys()]);
    const items: { row: Row; ev: EvEventInfo }[] = [];
    for (const [id, e] of byDoc) {
      const row = rows.get(id) ?? (e.snap ? { ...e.snap, id } : spec.kind === "delete" ? { id } : null);
      if (!row) continue;
      if (!evCondsPass(rule.xconds, rule.xjoin, row)) continue;
      items.push({ row, ev: { kind: spec.kind, old_status: e.old_status, new_status: e.new_status, changed: e.changed } });
    }
    const r = await fire(admin, rule, items);
    out.push({ id: rule.id, title: rule.title, matched: items.length, ...r });
  }
  return out;
}

const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
/** เกินกำหนด: ชั่วโมงละครั้ง · ใบที่แจ้งแล้วไม่แจ้งซ้ำ (จำ 60 วัน) */
export async function runOverdueRules(admin: Admin, scene: FlowStepsScene, opts: { force?: boolean } = {}): Promise<DocRuleResult[]> {
  const rules = liveEventRules(scene).filter((r) => r.ev!.kind === "overdue");
  if (!rules.length) return [];
  const { state } = await loadState(admin);
  if (!opts.force && state.overdue_at && Date.now() - Date.parse(state.overdue_at) < 55 * 60_000) return [];
  const today = bkkToday();
  const out: DocRuleResult[] = [], sentNow: Record<string, string[]> = {};
  for (const rule of rules) {
    const spec = rule.ev!, d = EV_DOCS[spec.doc];
    const col = spec.date_col ?? d.dueCols[0];
    if (!col) continue;
    const cut = new Date(Date.parse(today) - (spec.days ?? 0) * 86400_000).toISOString().slice(0, 10);
    let q = admin.from(d.table).select("*").lt(col, cut).not(col, "is", null).limit(300);
    if (d.closed.length) q = q.not("status", "in", `(${d.closed.map((x) => `"${x}"`).join(",")})`);
    if (d.soft === "is_active") q = q.not("is_active", "is", false);
    if (d.soft === "deleted_at") q = q.is("deleted_at", null);
    const { data, error } = await q;
    if (error) continue;
    const seen = state.overdue[rule.id] ?? {};
    const items: { row: Row; ev: EvEventInfo }[] = [];
    for (const row of (data ?? []) as Row[]) {
      const id = String(row.id);
      if (seen[id] || !evCondsPass(rule.xconds, rule.xjoin, row)) continue;
      const over = Math.floor((Date.parse(today) - Date.parse(String(row[col]).slice(0, 10))) / 86400_000);
      items.push({ row, ev: { kind: "overdue", new_status: row.status as string | null, days_over: over } });
    }
    const r = await fire(admin, rule, items);
    sentNow[rule.id] = items.map((x) => String(x.row.id));
    out.push({ id: rule.id, title: rule.title, matched: items.length, ...r });
  }
  const cut60 = new Date(Date.parse(today) - 60 * 86400_000).toISOString().slice(0, 10);
  await mutateState(admin, (s) => {
    s.overdue_at = new Date().toISOString();
    for (const [rid, ids] of Object.entries(sentNow)) {
      const m = Object.fromEntries(Object.entries(s.overdue[rid] ?? {}).filter(([, day]) => day >= cut60));
      for (const id of ids) m[id] = today;
      s.overdue[rid] = m;
    }
    for (const rid of Object.keys(s.overdue)) if (!rules.some((r) => r.id === rid)) delete s.overdue[rid];
    return s;
  });
  return out;
}

/** ส่งสรุปรวมของกฎที่ครบรอบ */
export async function flushDigests(admin: Admin, scene: FlowStepsScene): Promise<number> {
  const { state } = await loadState(admin);
  const due = Object.entries(state.digest).filter(([id, d]) => {
    const r = scene.rules.find((x) => x.id === id);
    return d.items.length && (!r || !r.digest || Date.now() - Date.parse(d.since) >= r.digest * 60_000);
  });
  if (!due.length) return 0;
  let n = 0;
  const done: string[] = [];
  for (const [id, d] of due) {
    const rule = scene.rules.find((x) => x.id === id);
    done.push(id);
    if (!rule || rule.deleted_at || rule.auto.status !== "live" || !rule.ev) continue;
    const ppl = await recipients(admin, rule, null);
    const lines = d.items.slice(0, 50).map((x) => `• ${x.title}${x.line ? ` — ${x.line.split("\n")[0]}` : ""}`).join("\n") + (d.items.length > 50 ? `\n… และอีก ${d.items.length - 50} รายการ` : "");
    const title = `${rule.title} · สรุป ${d.items.length} รายการ`;
    const link = appUrl(EV_DOCS[rule.ev.doc].href);
    const sent = await deliver(admin, rule, { title, bodies: { app: lines, line: `${lines}\n${link}`, email: `${lines}\n${link}`, discord: lines, tv: `${d.items.length} รายการใหม่` }, link }, ppl);
    await writeAudit(admin, { action: "flow_rule.fire", entityType: "flow_step_rule", entityId: rule.id, actorName: "ระบบ (กฎอัตโนมัติ)", metadata: { rule_id: rule.id, rule: rule.title, step: rule.step, trigger: "doc_event", event: title, digest: d.items.length, sent } });
    n++;
  }
  await mutateState(admin, (s) => { for (const id of done) delete s.digest[id]; return s; });
  return n;
}

// ── ป๊อปตั้งค่า: ตัวอย่าง + ลองส่ง ──
/** เอกสารล่าสุดจริงของชนิดนี้ (ใช้แทนค่าตัวอย่าง) */
export async function latestDoc(admin: Admin, doc: EvDoc): Promise<Row | null> {
  const { data } = await admin.from(EV_DOCS[doc].table).select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data as Row | null) ?? null;
}
export async function previewRule(admin: Admin, rule: FlowRule): Promise<{ sample: { no: string; pass: boolean } | null; rendered: Rendered | null; recipients: string[] }> {
  if (!rule.ev) return { sample: null, rendered: null, recipients: [] };
  const row = await latestDoc(admin, rule.ev.doc);
  if (!row) return { sample: null, rendered: null, recipients: (await recipients(admin, rule, null)).map((p) => p.name) };
  const ev: EvEventInfo = { kind: rule.ev.kind, old_status: rule.ev.from ?? (row.status as string | null), new_status: rule.ev.to ?? (row.status as string | null), changed: rule.ev.fields ?? null, days_over: rule.ev.kind === "overdue" ? (rule.ev.days ?? 0) + 1 : null };
  const rendered = await renderRule(admin, rule, row, ev);
  return { sample: { no: docNo(rule.ev.doc, row), pass: evCondsPass(rule.xconds, rule.xjoin, row) }, rendered, recipients: (await recipients(admin, rule, row)).map((p) => p.name) };
}
/** ลองส่งหาตัวเองเท่านั้น: ในระบบ + อีเมลตัวเอง + Discord DM (ถ้าผูกบัญชีไว้) — ไม่ส่งเข้าห้อง Discord / LINE / ทีวีจริง */
export async function testRule(admin: Admin, rule: FlowRule, userId: string): Promise<{ sent: string[]; skipped: string[] }> {
  const p = await previewRule(admin, rule);
  const me = (await people(admin, [userId]))[0];
  const sent: string[] = [], skipped: string[] = [];
  if (!p.rendered || !me) return { sent, skipped: ["ยังไม่มีเอกสารตัวอย่าง"] };
  const m = p.rendered, title = `[ทดสอบ] ${m.title}`;
  const chs = new Set(channelsOf(rule));
  const testRow = { user_id: me.id, event_type: "flow_rule.test", title: plainChannelText(title), body: plainChannelText(m.bodies.app ?? ""), link_url: m.link, priority: "normal" };
  let { error } = await admin.from("erp_notifications").insert({ ...testRow, style: { ...appStyle(rule, m), popup: true } });
  if (error && /style/.test(error.message ?? "")) ({ error } = await admin.from("erp_notifications").insert(testRow));
  if (!error) sent.push("ในระบบ");
  if (chs.has("email")) {
    if (me.email && emailConfigured()) { const et = plainChannelText(title), eb = plainChannelText(m.bodies.email ?? ""); const r = await sendEmail({ to: me.email, subject: et, html: emailLayout({ lang: "th", shopName: "ERP", title: et, lines: [], html: toEmailHtml(m.bodies.email ?? "", iconEmoji) + emailGif(rule), ...(/^https:\/\//.test(m.link) ? { button: { text: "เปิดเอกสาร", href: m.link } } : {}) }), text: `${et}\n${eb}` }).catch(() => null); (r?.ok ? sent : skipped).push(r?.ok ? `อีเมล ${me.email}` : "อีเมล (ส่งไม่สำเร็จ)"); }
    else skipped.push("อีเมล (ไม่มีอีเมล/ยังไม่ได้ตั้งระบบอีเมล)");
  }
  if (chs.has("discord")) {
    const { data: link } = await admin.from("erp_discord_links").select("discord_user_id").eq("user_id", me.id).maybeSingle();
    const did = (link as Row | null)?.discord_user_id as string | undefined;
    if (did && discordReady().bot) {
      try { const ch = await discordDmChannel(did); await discordSend(ch, await discordCard(admin, rule, m, { test: true })); sent.push("Discord (ข้อความส่วนตัว · การ์ด)"); }
      catch { skipped.push("Discord (ส่งข้อความส่วนตัวไม่สำเร็จ)"); }
    } else skipped.push("Discord (ยังไม่ได้ผูกบัญชี Discord กับ ERP)");
  }
  if (chs.has("line")) skipped.push("LINE (ไม่ลองส่ง — กินโควตา ดูตัวอย่างแทน)");
  if (chs.has("tv")) skipped.push(`ทีวี (ไม่ขึ้นจอจริง — ดูตัวอย่างสี${EV_TONES[rule.tv?.tone ?? "info"].th})`);
  await writeAudit(admin, { action: "flow_rule.test", entityType: "flow_step_rule", entityId: rule.id, actorId: userId, metadata: { rule: rule.title, sent, skipped } });
  return { sent, skipped };
}
