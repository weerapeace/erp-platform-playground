/**
 * บอทไลน์รับของเข้าออนไลน์ — ฝั่ง server (webhook) · กติกาล้วน lib/online-receive-line.ts · คู่มือ docs/online-receive.md
 *   เจ้าของเลือก 2026-12-19: แบบ B · ยืนยัน 2 ครั้ง · ข้อเสนอ 1-5 + เปิดขายก่อนตรวจ QC (ข้อเสนอ 6)
 *
 * webhook (app/api/china-pay/line-webhook) ส่ง event ของกลุ่ม slot online_receive มาที่ handleOnlineReceiveEvents ใน after():
 *   ข้อความรับของ → เช็กคน (ผูกไลน์ + สิทธิ์ qc.receive) → หาใบสั่งงานที่ช่างส่งคืนรอ QC (2 แบรนด์ออนไลน์)
 *     → ชัดเจน = "ใช่ตัวนี้ไหม" · ไม่แน่ใจ = ให้เลือก 3 ตัวพร้อมรูป
 *   ปุ่ม "ใช่" → ถามครั้งที่ 2 (เปิดขายเลยไหม) → บันทึกผ่านขั้นกลาง lib/online-receive-server (ตัวเดียวกับหน้าเว็บ)
 *   รูป = แนบกับรายการที่ค้างอยู่ของคนนั้น · "ยกเลิก" ภายในเวลาที่ตั้ง = ย้อนใบล่าสุดของตัวเอง (มีหลายใบ = ให้เลือก)
 *   ⏰ หมวดเวลา (2026-12-20): นอกช่วงเวลาที่ตั้ง = ตอบข้อความนอกเวลา/เงียบ · หัวหน้า/แอดมินผ่านได้ · ยกเลิกได้ทุกเวลา
 *   🧪 โหมดทดลอง (แบบ A): ขึ้นต้น "ทดลอง" = ทุกขั้นเหมือนจริงแต่บันทึกเป็นใบทดลอง (trialReceive) ไม่แตะสต็อก · ใครผูกไลน์ก็ลองได้ · มีใบตัวอย่าง MO-ทดลอง-…
 *   ค่าตั้งทั้งหมด (คำที่อ่าน · ขั้นตอน · ข้อความตอบ) = lib/online-receive-line-settings · ประวัติข้อความที่ได้รับ = online_receive_line_log
 *   ตอบด้วย reply เท่านั้น (ฟรี ไม่กินโควตา) · ขั้นที่ค้างจำในตาราง online_receive_line_sessions
 * 🔒 กันของปลอม: กลุ่มต้องตรงกับที่ตั้ง · คนพิมพ์ต้องผูกไลน์กับบัญชี ERP + มีสิทธิ์ · ปุ่มอ้างรายการด้วย uuid + กลุ่มตรง + คนกดต้องเป็นคนพิมพ์
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchLineImage, isLineMessageId, lineReplyMessages, putLineImage } from "@/lib/line-intake";
import { linePush, loadLineConfig, type LineConfig } from "@/lib/line-send";
import { resolveLineErpUser } from "@/lib/line-erp-user-server";
import { resolveSkuCover } from "@/lib/sku-cover";
import { appBaseUrl } from "@/lib/app-url";
import { ONLINE_RECEIVE_BRANDS, type QcBad } from "@/lib/online-receive";
import { qcReceiveToOnline, undoQcReceive, trialReceive, trialClear, QC_RECEIPT_ACTION, TRIAL_RECEIPT, type QcReceiptMeta } from "@/lib/online-receive-server";
import {
  ONLINE_RECEIVE_LINE_FOLDER, ONLINE_RECEIVE_LINE_SLOT, askSaleMessage, confirmItemMessage, isUndoText,
  linkCardMessage, overQtyMessage, undoPickMessage, parseOrlData, parseQtyOnly, parseReceiveText, parseEditText, pickItemMessage, qtyLine, rankCandidates, receiveWithoutQty, sampleMoNo, splitPrefixes, suggestCandidates, undoQuick, type LineCandidate,
} from "@/lib/online-receive-line";
import { ORL_SETTINGS_SKEY, cleanOrlSettings, diffOrlSettings, fillMsg, orlOffHoursText, orlOpenAt, validateOrlSettings, orlEditUntil, orlEditWithin, type OrlSettings } from "@/lib/online-receive-line-settings";
import { writeAudit } from "@/lib/audit";
import { APPROVE_LIFF_ID } from "@/lib/approval-token";
import { mentionsBot, stripBotMention, type RefTextMessage } from "@/lib/line-ref-bot";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
export const TABLE = "online_receive_line_sessions";
const str = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const chunks = <T,>(a: T[], n: number) => { const out: T[][] = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
const pageLink = () => `${appBaseUrl()}/master/online-receive`;
/** ลิงก์หน้าเล็กในไลน์ (LIFF เดียวกับหน้าอนุมัติ · endpoint /a?orl=) */
export const orlMiniUrl = (sid: string) => `https://liff.line.me/${APPROVE_LIFF_ID}?orl=${encodeURIComponent(sid)}`;

export type OrlEvent = {
  type?: string; replyToken?: string;
  deliveryContext?: { isRedelivery?: boolean };
  source?: { type?: string; groupId?: string; userId?: string };
  message?: { id?: string; type?: string; text?: string; mention?: RefTextMessage["mention"] };
  postback?: { data?: string };
};
export type Session = {
  id: string; line_group_id: string; line_user_id: string; erp_user_id: string | null; sender_name: string | null;
  step: "pick" | "confirm_qc" | "confirm_online" | "done" | "cancelled" | "undone" | "need_qty";
  good: number; bad: QcBad[]; candidates: LineCandidate[]; mo_id: string | null; attachments: string[]; receipt_id: string | null; updated_at: string; is_trial: boolean;
};

/** event ที่บอทรับของต้องดู: กลุ่มที่ตั้งไว้ + ข้อความ/รูป/ปุ่มของบอทนี้ (ไม่ใช่ข้อความที่ไลน์ส่งซ้ำ) */
export function pickOnlineReceiveEvents(cfg: LineConfig, events: unknown[]): OrlEvent[] {
  const gid = str(cfg.groups?.[ONLINE_RECEIVE_LINE_SLOT]);
  if (!gid) return [];
  return (events as OrlEvent[]).filter((e) => {
    if (!e || e.source?.type !== "group" || str(e.source.groupId) !== gid || !e.source.userId) return false;
    if (e.type === "postback") return !!parseOrlData(e.postback?.data);
    if (e.type !== "message" || e.deliveryContext?.isRedelivery) return false;
    return (e.message?.type === "text" || e.message?.type === "image") && isLineMessageId(e.message?.id);
  });
}

// ---------------------------------------------------------------- คน + ใบสั่งงาน

export async function canUser(admin: Admin, userId: string, perm: string): Promise<boolean> {
  const r = await admin.rpc("erp_can_user", { p_user: userId, p_permission: perm });
  return !r.error && r.data === true;
}

/** ใบสั่งงาน 2 แบรนด์ออนไลน์ที่ช่างส่งคืนแล้วแต่ QC ยังไม่รับ */
export async function loadLineCandidates(admin: Admin): Promise<LineCandidate[]> {
  const { data: brands, error: be } = await admin.from("brands").select("id").in("name", ONLINE_RECEIVE_BRANDS as unknown as string[]);
  if (be) throw new Error(be.message);
  const brandIds = new Set(((brands ?? []) as { id: string }[]).map((b) => b.id));
  const { data: wos, error: we } = await admin.from("mo_work_orders").select("mo_no, received_qty, qc_pulled_qty, status, is_active")
    .gt("received_qty", 0).order("created_at", { ascending: false }).limit(5000);
  if (we) throw new Error(we.message);
  const waiting = new Map<string, number>();
  for (const w of (wos ?? []) as { mo_no: string | null; received_qty: number | null; qc_pulled_qty: number | null; status: string | null; is_active: boolean | null }[]) {
    if (!w.mo_no || w.is_active === false || w.status === "cancelled") continue;
    const left = Math.max(0, num(w.received_qty) - num(w.qc_pulled_qty));
    if (left) waiting.set(w.mo_no, (waiting.get(w.mo_no) ?? 0) + left);
  }
  const out: LineCandidate[] = [];
  for (const c of chunks([...waiting.keys()], 200)) {
    const { data: mos, error: me } = await admin.from("manufacturing_orders").select("id, mo_no, product_sku, status, is_active").in("mo_no", c);
    if (me) throw new Error(me.message);
    const live = ((mos ?? []) as { id: string; mo_no: string; product_sku: string | null; status: string | null; is_active: boolean | null }[])
      .filter((m) => m.product_sku && m.is_active !== false && m.status !== "cancelled");
    const codes = [...new Set(live.map((m) => m.product_sku as string))];
    const skus = new Map<string, { name: string; image_key: string | null }>();
    for (const cc of chunks(codes, 300)) {
      const { data: rows, error: se } = await admin.from("skus_v2").select("code, name_th, cover_image_r2_key, parent_skus_v2 ( cover_image_r2_key, brand_id )").in("code", cc);
      if (se) throw new Error(se.message);
      for (const r of (rows ?? []) as Rec[]) {
        const parent = r.parent_skus_v2 as { brand_id?: string | null } | { brand_id?: string | null }[] | null;
        const brand = (Array.isArray(parent) ? parent[0]?.brand_id : parent?.brand_id) ?? null;
        if (brand && brandIds.has(brand)) skus.set(str(r.code), { name: str(r.name_th) || str(r.code), image_key: resolveSkuCover(r).key });
      }
    }
    for (const m of live) {
      const s = skus.get(m.product_sku as string);
      if (s) out.push({ mo_id: m.id, mo_no: m.mo_no, code: m.product_sku as string, name: s.name, waiting: waiting.get(m.mo_no) ?? 0, image_key: s.image_key });
    }
  }
  return out;
}

/** ใบตัวอย่างโหมดทดลอง (ข้อเสนอ 1): สินค้าจริงของ 2 แบรนด์จากใบสั่งงานล่าสุด (เช่น TTM131) · รอ QC 100 ชิ้น · ไม่ผูกใบสั่งงานจริง */
export async function loadSampleCandidates(admin: Admin, count = 5): Promise<LineCandidate[]> {
  if (count < 1) return [];
  const { data: brands } = await admin.from("brands").select("id").in("name", ONLINE_RECEIVE_BRANDS as unknown as string[]);
  const brandIds = new Set(((brands ?? []) as { id: string }[]).map((x) => x.id));
  if (!brandIds.size) return [];
  const { data: mos, error } = await admin.from("manufacturing_orders").select("product_sku").not("product_sku", "is", null).order("created_at", { ascending: false }).limit(400);
  if (error) throw new Error(error.message);
  const codes = [...new Set(((mos ?? []) as { product_sku: string }[]).map((m) => m.product_sku).filter((c) => c && !c.startsWith("_")))].slice(0, 200);
  if (!codes.length) return [];
  const { data: rows, error: se } = await admin.from("skus_v2").select("code, name_th, cover_image_r2_key, parent_skus_v2 ( cover_image_r2_key, brand_id )").in("code", codes);
  if (se) throw new Error(se.message);
  const byCode = new Map<string, Rec>();
  for (const r of (rows ?? []) as Rec[]) {
    const parent = r.parent_skus_v2 as { brand_id?: string | null } | { brand_id?: string | null }[] | null;
    const brand = (Array.isArray(parent) ? parent[0]?.brand_id : parent?.brand_id) ?? null;
    if (brand && brandIds.has(brand)) byCode.set(str(r.code), r);
  }
  return codes.filter((c) => byCode.has(c)).slice(0, count).map((c, i) => {
    const r = byCode.get(c) as Rec;
    return { mo_id: crypto.randomUUID(), mo_no: sampleMoNo(i), code: c, name: str(r.name_th) || c, waiting: 100, image_key: resolveSkuCover(r).key, sample: true };
  });
}

/** รูปให้ไลน์ (ไลน์ไม่รับ webp → ตัวเสิร์ฟรูปโหมด sq=1 = JPEG จัตุรัส) */
export const lineImg = (c: LineCandidate) => (c.image_key && !c.image_key.startsWith("drive:") ? `${appBaseUrl()}/api/r2-image?key=${encodeURIComponent(c.image_key)}&w=600&sq=1` : null);

export async function onlineQty(admin: Admin, code: string): Promise<number> {
  const [{ data: wh }, { data: sku }] = await Promise.all([
    admin.from("erp_playground_warehouses").select("id").eq("code", "WH-ONLINE").maybeSingle(),
    admin.from("skus_v2").select("id").eq("code", code).maybeSingle(),
  ]);
  if (!wh?.id || !sku?.id) return 0;
  const { data } = await admin.from("erp_playground_stock_balances").select("qty_on_hand").eq("warehouse_id", wh.id).eq("product_id", sku.id).maybeSingle();
  return Math.max(0, num((data as { qty_on_hand?: number } | null)?.qty_on_hand));
}

// ---------------------------------------------------------------- รายการที่ค้าง (ตาราง)

export const asSession = (r: Rec): Session => ({
  id: str(r.id), line_group_id: str(r.line_group_id), line_user_id: str(r.line_user_id), erp_user_id: str(r.erp_user_id) || null, sender_name: str(r.sender_name) || null,
  step: str(r.step) as Session["step"], good: num(r.good), bad: Array.isArray(r.bad) ? (r.bad as QcBad[]) : [],
  candidates: Array.isArray(r.candidates) ? (r.candidates as LineCandidate[]) : [], mo_id: str(r.mo_id) || null,
  attachments: Array.isArray(r.attachments) ? (r.attachments as string[]) : [], receipt_id: str(r.receipt_id) || null, updated_at: str(r.updated_at), is_trial: r.is_trial === true,
});
export async function loadSession(admin: Admin, id: string): Promise<Session | null> {
  const { data, error } = await admin.from(TABLE).select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? asSession(data as Rec) : null;
}
/** ช่วงย้อนหลังที่ใช้ค้นใบที่ยังแก้ได้ (ทั้งวัน = 36 ชม. แล้วกรองด้วย orlEditUntil) */
export const editWindowMs = (cfg: OrlSettings) => (cfg.edit_scope === "minutes" ? cfg.undo_minutes * 60_000 : 36 * 3600_000);
/** ใบที่บันทึกแล้วของคนนี้ภายในเวลายกเลิก (ล่าสุดก่อน) — ให้เลือกย้อนได้หลายใบ */
async function doneSessions(admin: Admin, gid: string, uid: string, windowMs: number): Promise<Session[]> {
  const since = new Date(Date.now() - windowMs).toISOString();
  const { data, error } = await admin.from(TABLE).select("*").eq("line_group_id", gid).eq("line_user_id", uid).eq("step", "done")
    .not("receipt_id", "is", null).gte("updated_at", since).order("updated_at", { ascending: false }).limit(13);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Rec[]).map(asSession);
}
/** ป้ายสั้นของใบ เช่น "WK44 +30" (ปุ่มเลือกย้อน) */
const sessionLabel = (s: Session) => {
  const c = s.candidates.find((x) => x.mo_id === s.mo_id);
  return `${s.is_trial ? "ทดลอง " : ""}${c?.code ?? "?"} +${s.good}`;
};
/** ⏰ ตอนนี้ใช้บอทได้ไหม · นอกเวลา: หัวหน้า (สิทธิ์ปรับสต็อก) / แอดมิน ผ่านได้ถ้าเปิดไว้ */
export async function orlAllowedNow(admin: Admin, cfg: OrlSettings, erpUserId: string | null): Promise<boolean> {
  if (orlOpenAt(cfg)) return true;
  if (!cfg.boss_anytime || !erpUserId) return false;
  return (await canUser(admin, erpUserId, "admin.users")) || (await canUser(admin, erpUserId, "stock.adjust"));
}
/** รายการล่าสุดของคนนี้ในกลุ่มนี้ ภายในเวลายกเลิก (ตามขั้นที่ขอ · ตั้งได้) */
async function latestSession(admin: Admin, gid: string, uid: string, steps: Session["step"][], windowMs: number): Promise<Session | null> {
  const since = new Date(Date.now() - windowMs).toISOString();
  const { data, error } = await admin.from(TABLE).select("*").eq("line_group_id", gid).eq("line_user_id", uid).in("step", steps)
    .gte("updated_at", since).order("updated_at", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const r = (data ?? [])[0] as Rec | undefined;
  return r ? asSession(r) : null;
}
/** เปลี่ยนขั้นแบบกันกดซ้ำ: อัปเดตเฉพาะเมื่อยังอยู่ขั้นเดิม · คืน false = มีคนกดไปก่อนแล้ว */
export async function moveStep(admin: Admin, id: string, from: Session["step"], patch: Rec): Promise<boolean> {
  const { data, error } = await admin.from(TABLE).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("step", from).select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

// ---------------------------------------------------------------- ค่าตั้ง (แก้ได้ในป๊อป "บอทไลน์รับของ")

export type OrlSettingsHistory = { at: string; by: string | null; settings: OrlSettings };
export async function loadOrlSettings(admin: Admin): Promise<{ current: OrlSettings; history: OrlSettingsHistory[]; saved: boolean }> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", ORL_SETTINGS_SKEY).maybeSingle();
  const v = ((data as Rec | null)?.sval ?? null) as { current?: unknown; history?: unknown } | null;
  const history = (Array.isArray(v?.history) ? (v?.history as unknown[]) : []).slice(0, 10).map((h) => {
    const o = (h ?? {}) as Rec;
    return { at: str(o.at), by: str(o.by) || null, settings: cleanOrlSettings(o.settings) };
  }).filter((h) => h.at);
  return { current: cleanOrlSettings(v?.current), history, saved: !!v?.current };
}
/** บันทึก · ค่าเดิมเข้าประวัติ (ย้อนได้ 10 รุ่น) · ลง audit ทุกช่องที่เปลี่ยน */
export async function saveOrlSettings(admin: Admin, next: unknown, actor: { id: string | null; name: string | null }): Promise<OrlSettings> {
  const cur = await loadOrlSettings(admin);
  const current = cleanOrlSettings(next);
  const errs = validateOrlSettings(current);
  if (errs.length) throw new Error(errs[0].th);
  const changes = diffOrlSettings(cur.current, current);
  if (!changes.length) return current;
  const now = new Date().toISOString();
  const history = [{ at: now, by: actor.name, settings: cur.current }, ...cur.history].slice(0, 10);
  const sval = { current, history };
  const { data: ex } = await admin.from("china_app_settings").select("id").eq("skey", ORL_SETTINGS_SKEY).maybeSingle();
  const { error } = ex
    ? await admin.from("china_app_settings").update({ sval, updated_at: now }).eq("skey", ORL_SETTINGS_SKEY)
    : await admin.from("china_app_settings").insert({ skey: ORL_SETTINGS_SKEY, sval, updated_at: now });
  if (error) throw new Error(error.message);
  await writeAudit(admin, { action: "update", entityType: "online_receive_line_bot", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { changes } });
  return current;
}

/** ประวัติข้อความที่บอทได้รับ (ข้อเสนอ 6) — พลาดไม่ล้มงานหลัก */
export async function logEvent(admin: Admin, ev: OrlEvent, row: { text?: string; trial?: boolean; outcome: string; detail?: string | null; name?: string | null }) {
  try {
    await admin.from("online_receive_line_log").insert({
      line_group_id: str(ev.source?.groupId) || null, line_user_id: str(ev.source?.userId) || null, sender_name: row.name ?? null,
      text: (row.text ?? str(ev.message?.text)).slice(0, 300) || null, is_trial: !!row.trial, outcome: row.outcome, detail: row.detail?.slice(0, 300) ?? null,
    });
  } catch { /* best-effort */ }
}
export const ORL_OUTCOME_LABEL: Record<string, { th: string; en: string }> = {
  no_trigger: { th: "ไม่มีคำเรียก — ไม่ตอบ", en: "No trigger — silent" },
  chat: { th: "ไม่ใช่ข้อความรับของ — ไม่ตอบ", en: "Not a receiving message — silent" },
  no_qty_silent: { th: "ลืมจำนวน (ปิดการเตือน) — ไม่ตอบ", en: "Missing qty (reminder off) — silent" },
  no_qty: { th: "ลืมจำนวน — บอกให้ใส่", en: "Missing qty — asked" },
  edit: { th: "แก้รายการหลังบันทึก", en: "Edited after saving" },
  edit_no_match: { th: "คำแก้ — ไม่เจอใบที่ตรง", en: "Edit word — no matching receipt" },
  trial_help: { th: "ทดลองอ่านไม่ออก — บอกรูปแบบ", en: "Trial unreadable — showed format" },
  not_linked: { th: "ยังไม่ผูกไลน์", en: "LINE not linked" },
  no_perm: { th: "ไม่มีสิทธิ์", en: "No permission" },
  not_found: { th: "ไม่เจอสินค้า", en: "Not found" },
  guess: { th: "เสนอตัวใกล้เคียง", en: "Suggested close matches" },
  pick: { th: "ให้เลือก", en: "Asked to pick" },
  confirm: { th: "ถามใช่ตัวนี้ไหม", en: "Asked to confirm" },
  over: { th: "กรอกเกิน", en: "Over quantity" },
  ask_sale: { th: "ถามเปิดขาย", en: "Asked to sell" },
  link: { th: "ส่งลิงก์จัดการ", en: "Sent manage link" },
  saved: { th: "บันทึกแล้ว", en: "Saved" },
  undo: { th: "ย้อนแล้ว", en: "Undone" },
  undo_pick: { th: "ให้เลือกใบที่จะย้อน", en: "Asked which receipt to undo" },
  renew: { th: "ขอลิงก์ใหม่", en: "Renewed link" },
  off_hours: { th: "นอกเวลา — ตอบข้อความนอกเวลา", en: "Outside hours — replied" },
  off_hours_silent: { th: "นอกเวลา — ไม่ตอบ", en: "Outside hours — silent" },
  error: { th: "ผิดพลาด", en: "Error" },
};
export async function loadOrlLog(admin: Admin, limit = 60) {
  const { data, error } = await admin.from("online_receive_line_log").select("created_at, sender_name, text, is_trial, outcome, detail").order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as { created_at: string; sender_name: string | null; text: string | null; is_trial: boolean; outcome: string; detail: string | null }[];
}
/** ลบประวัติเก่ากว่า 30 วัน (cron stock-daily) */
export async function pruneOrlLog(admin: Admin) {
  await admin.from("online_receive_line_log").delete().lt("created_at", new Date(Date.now() - 30 * 86400_000).toISOString());
}

// ---------------------------------------------------------------- 👀 พรีวิวหน้าเล็กในหน้าตั้งค่า (เจ้าของเลือก 2026-12-20 · แบบ A + ข้อเสนอ 1-3)

export type OrlPreview = {
  trial: boolean; good: number; bad: QcBad[]; confident: boolean;
  candidates: (LineCandidate & { image: string | null })[]; online: number | null; query: string;
};
/** ข้อความที่ลองพิมพ์ → บอทจะเปิดหน้าเล็กแบบไหน (อ่านอย่างเดียว · ใช้สินค้าจริงที่รอ QC) · ไม่มีคำค้น = ตัวที่รอ QC มากสุด */
export async function buildOrlPreview(admin: Admin, raw: string, cfg: OrlSettings, forceTrial = false): Promise<OrlPreview> {
  const noAt = str(raw).replace(/^@\S+\s*/, "");
  const sp = splitPrefixes(noAt, cfg);
  const trial = forceTrial || sp.trial;
  const parsed = parseReceiveText(str(sp.text), cfg);
  const q = parsed ?? receiveWithoutQty(str(sp.text), trial, cfg, true);
  const pool = [...(trial ? await loadSampleCandidates(admin, cfg.sample_count) : []), ...await loadLineCandidates(admin)];
  let list: LineCandidate[] = [];
  let confident = false;
  if (q) {
    const r = rankCandidates(q, pool, cfg.suggest_max);
    list = r.list.map(({ score: _s, matched: _m, ...c }) => c); confident = r.confident;
    if (!list.length && cfg.suggest_near) list = suggestCandidates(q, pool, cfg.suggest_max);
  }
  if (!list.length) { list = [...pool].sort((a, b) => b.waiting - a.waiting).slice(0, 1); confident = list.length === 1; }
  const shown = confident ? list.slice(0, 1) : list;
  const first = shown.length === 1 ? shown[0] : null;
  return {
    trial, good: parsed?.good ?? 0, bad: parsed?.bad ?? [], confident: shown.length === 1, query: q?.query ?? "",
    candidates: shown.map((c) => ({ ...c, image: lineImg(c) })),
    online: first && !first.sample ? await onlineQty(admin, first.code) : null,
  };
}
/** ส่งลิงก์หน้าเล็กแบบทดลองเข้ากลุ่มจริง (ไม่แตะสต็อก · ใช้โควตาข้อความไลน์ 1 ข้อความ) — แอดมินกดจากแท็บลองพิมพ์ */
export async function sendOrlTrialLink(admin: Admin, raw: string, cfg: OrlSettings, actor: { id: string | null; name: string | null }): Promise<{ sid: string }> {
  const line = await loadLineConfig(admin);
  const gid = str(line.groups?.[ONLINE_RECEIVE_LINE_SLOT]);
  if (!gid) throw new Error("ยังไม่ได้ผูกกลุ่มไลน์รับของ — ตั้งที่แท็บกลุ่มไลน์ก่อน");
  const p = await buildOrlPreview(admin, raw, cfg, true);
  if (!p.candidates.length) throw new Error("ยังไม่มีสินค้าให้ลอง");
  const { data: prof } = actor.id ? await admin.from("user_profiles").select("line_user_id, display_name").eq("id", actor.id).maybeSingle() : { data: null };
  const ins = await admin.from(TABLE).insert({
    line_group_id: gid, line_user_id: str((prof as Rec | null)?.line_user_id) || "settings-preview", erp_user_id: actor.id,
    sender_name: str((prof as Rec | null)?.display_name) || actor.name, raw_text: `(ส่งจากหน้าตั้งค่า) ${raw}`.slice(0, 300),
    step: p.good || p.bad.length ? (p.confident ? "confirm_qc" : "pick") : "need_qty", is_trial: true, good: p.good, bad: p.bad,
    candidates: p.candidates.map(({ image: _i, ...c }) => c), mo_id: p.confident ? p.candidates[0].mo_id : null,
  }).select("id").single();
  if (ins.error) throw new Error(ins.error.message);
  const sid = str((ins.data as { id: string }).id);
  const msg = linkCardMessage(orlMiniUrl(sid), p.candidates, p, p.candidates.length === 1 ? p.candidates[0].image : null, true, cfg);
  const r = await linePush(line, { to: gid, slot: ONLINE_RECEIVE_LINE_SLOT, messages: [msg as never] });
  if (!r.ok) { await admin.from(TABLE).update({ step: "cancelled" }).eq("id", sid); throw new Error(`ส่งเข้ากลุ่มไม่สำเร็จ: ${r.error ?? r.status}`); }
  await logEvent(admin, { source: { groupId: gid, userId: str((prof as Rec | null)?.line_user_id) } }, { text: raw || p.candidates[0].code, trial: true, outcome: "link", name: actor.name, detail: "ส่งจากหน้าตั้งค่า" });
  return { sid };
}

// ---------------------------------------------------------------- รับ event

/** เรียกจาก webhook ใน after() (ตอบ 200 ให้ไลน์ไปก่อนแล้ว) */
export async function handleOnlineReceiveEvents(admin: Admin, token: string, events: OrlEvent[]): Promise<void> {
  if (!token) return;
  const cfg = (await loadOrlSettings(admin)).current;
  for (const ev of events) {
    const reply = (msgs: Rec[]) => lineReplyMessages(token, ev.replyToken, msgs).then(() => undefined);
    try {
      if (ev.type === "postback") await handlePostback(admin, ev, reply, cfg);
      else if (ev.message?.type === "image") await handleImage(admin, token, ev, reply, cfg);
      else await handleText(admin, ev, reply, cfg);
    } catch (e) {
      console.error("[online-receive-line]", e);
      await logEvent(admin, ev, { outcome: "error", detail: String((e as Error).message ?? e) });
      await reply([{ type: "text", text: `ทำไม่สำเร็จ: ${(e as Error).message ?? e}`.slice(0, 500) }]).catch(() => undefined);
    }
  }
}

type Reply = (msgs: Rec[]) => Promise<void>;

async function checkCaller(admin: Admin, lineUserId: string, trial: boolean, cfg: OrlSettings): Promise<{ ok: true; userId: string; name: string } | { ok: false; text: string; outcome: string; name?: string }> {
  const r = await resolveLineErpUser(admin, lineUserId);
  if (!r.ok) return { ok: false, text: fillMsg(cfg.msgs.not_linked, { ลิงก์ผูก: `${appBaseUrl()}/account/line` }), outcome: "not_linked" };
  if (trial && cfg.trial_no_perm) return { ok: true, userId: r.user.userId, name: r.user.name };   // ทดลองได้ทุกคนที่ผูกไลน์ (ตั้งได้)
  if (!(await canUser(admin, r.user.userId, "qc.receive"))) return { ok: false, text: fillMsg(cfg.msgs.no_perm, { ชื่อ: r.user.name }), outcome: "no_perm", name: r.user.name };
  return { ok: true, userId: r.user.userId, name: r.user.name };
}

async function handleText(admin: Admin, ev: OrlEvent, reply: Reply, cfg: OrlSettings): Promise<void> {
  const gid = str(ev.source?.groupId), uid = str(ev.source?.userId);
  // แท็กบอท (@ชื่อบอท): ตัดชื่อออกก่อนอ่าน · นับเป็นคำเรียกถ้าเปิดไว้
  const mentioned = mentionsBot(ev.message);
  const raw = mentioned ? stripBotMention(ev.message) : str(ev.message?.text);
  const sp = splitPrefixes(raw, cfg);
  const { trial, text: body } = sp;
  const triggered = sp.triggered || (cfg.mention_trigger && mentioned);
  const text = str(body);
  const win = cfg.undo_minutes * 60_000;
  // คำแก้ในกลุ่ม "แก้ WK44 25" / "ย้าย WK44 WK45" (ไม่ต้องมีคำเรียก · ต้องเจอใบของคนพิมพ์เท่านั้นถึงตอบ)
  const editCmd = parseEditText(text, cfg);
  if (editCmd) {
    const { orlHandleEditText } = await import("@/lib/online-receive-line-mini");
    if (await orlHandleEditText(admin, { groupId: gid, userId: uid }, editCmd, cfg, reply)) return;
  }
  if (!triggered) { await logEvent(admin, ev, { outcome: "no_trigger" }); return; }
  if (isUndoText(text, cfg)) {   // ยกเลิก/ย้อน ทำได้ทุกเวลา (แก้ของที่ทำไปแล้ว)
    const done = (await doneSessions(admin, gid, uid, editWindowMs(cfg))).filter((d) => orlEditUntil(d.updated_at, cfg) > Date.now());
    if (done.length > 1) {   // หลายใบ → ให้เลือกใบที่จะย้อน (ข้อเสนอ 4)
      await reply([undoPickMessage(done.map((d) => ({ sid: d.id, label: sessionLabel(d) })), cfg)]);
      await logEvent(admin, ev, { outcome: "undo_pick", detail: done.map(sessionLabel).join(", ") });
      return;
    }
    const s = done[0] ?? null;
    if (!s?.receipt_id) {
      const open = await latestSession(admin, gid, uid, ["pick", "confirm_qc", "confirm_online", "need_qty"], win);
      if (open && await moveStep(admin, open.id, open.step, { step: "cancelled" })) { await reply([{ type: "text", text: "ยกเลิกรายการที่ค้างแล้วค่ะ" }]); return; }
      await reply([{ type: "text", text: `ไม่มีใบที่ย้อนได้ (ย้อนในไลน์ได้${orlEditWithin(cfg)} — เกินกว่านั้นให้หัวหน้าย้อนที่แท็บ "รับแล้ว" ${pageLink()})` }]);
      return;
    }
    await undoSession(admin, s, reply, cfg);
    return;
  }
  // ⏰ นอกช่วงเวลาที่ตั้ง → ตอบข้อความนอกเวลา / เงียบ (หัวหน้า/แอดมินผ่านได้ถ้าเปิดไว้) · เช็กเฉพาะข้อความรับของ — แชตทั่วไปยังเงียบเหมือนเดิม
  const offHoursStop = async (): Promise<boolean> => {
    if (orlOpenAt(cfg)) return false;
    const who = await resolveLineErpUser(admin, uid);
    if (await orlAllowedNow(admin, cfg, who.ok ? who.user.userId : null)) return false;
    if (cfg.off_mode === "reply") await reply([{ type: "text", text: orlOffHoursText(cfg) }]);
    await logEvent(admin, ev, { trial, outcome: cfg.off_mode === "reply" ? "off_hours" : "off_hours_silent", name: who.ok ? who.user.name : null });
    return true;
  };
  const qOnly = parseQtyOnly(text, cfg);
  if (qOnly) {
    const ns = await latestSession(admin, gid, uid, ["need_qty"], win);
    if (ns) { await continueWithQty(admin, ev, ns, qOnly, reply, cfg); return; }
  }
  const parsed = parseReceiveText(text, cfg);
  const badge = (msgs: Rec[]) => (trial ? [{ type: "text", text: cfg.msgs.trial_badge }, ...msgs] : msgs);
  const samples = async () => (trial ? await loadSampleCandidates(admin, cfg.sample_count) : []);
  if (!parsed) {
    // ลืมใส่จำนวน → บอกให้ใส่ (ตั้งได้) · ข้อความอื่น ๆ ในกลุ่ม = ไม่ตอบ
    const noQty = receiveWithoutQty(text, trial, cfg, cfg.require_trigger);
    if (!noQty) {
      if (trial) { await reply(badge([{ type: "text", text: cfg.msgs.trial_help }])); await logEvent(admin, ev, { trial, outcome: "trial_help" }); }
      else await logEvent(admin, ev, { outcome: "chat" });
      return;
    }
    if (!cfg.ask_qty) { await logEvent(admin, ev, { trial, outcome: "no_qty_silent" }); return; }
    if (await offHoursStop()) return;
    const who0 = await checkCaller(admin, uid, trial, cfg);
    if (!who0.ok) { await reply([{ type: "text", text: who0.text }]); await logEvent(admin, ev, { trial, outcome: who0.outcome, name: who0.name }); return; }
    const pool0 = [...await samples(), ...await loadLineCandidates(admin)];
    let { list: l0, confident: c0 } = rankCandidates(noQty, pool0, cfg.suggest_max);
    if (!l0.length && cfg.suggest_near) { l0 = suggestCandidates(noQty, pool0, cfg.suggest_max).map((c) => ({ ...c, score: 0, matched: 0 })); c0 = false; }
    if (!l0.length) {
      await reply(badge([{ type: "text", text: fillMsg(cfg.msgs.not_found, { คำค้น: noQty.query || text, จำนวนใบ: pool0.length }) }]));
      await logEvent(admin, ev, { trial, outcome: "not_found", name: who0.name, detail: noQty.query });
      return;
    }
    // ค้างไว้รอจำนวน: ตอบแค่ตัวเลข → บอทถามยืนยันต่อ
    await admin.from(TABLE).update({ step: "cancelled", updated_at: new Date().toISOString() }).eq("line_group_id", gid).eq("line_user_id", uid).in("step", ["pick", "confirm_qc", "confirm_online", "need_qty"]);
    const ins0 = await admin.from(TABLE).insert({
      line_group_id: gid, line_user_id: uid, erp_user_id: who0.userId, sender_name: who0.name, raw_text: raw.slice(0, 300),
      step: "need_qty", is_trial: trial, good: 0, bad: [], candidates: l0.map(({ score: _s, matched: _m, ...c }) => c), mo_id: c0 ? l0[0].mo_id : null,
    }).select("id").single();
    if (ins0.error) throw new Error(ins0.error.message);
    if (cfg.flow === "link") {
      const sid0 = str((ins0.data as { id: string } | null)?.id);
      const shown = c0 ? [l0[0]] : l0;
      await reply([linkCardMessage(orlMiniUrl(sid0), shown, { good: 0, bad: [] }, shown.length === 1 ? lineImg(shown[0]) : null, trial, cfg)]);
      await logEvent(admin, ev, { trial, outcome: "link", name: who0.name, detail: noQty.query });
      return;
    }
    const hint = c0 && l0[0] ? `\n${fillMsg(cfg.msgs.found_hint, { รหัส: l0[0].code, ใบสั่งงาน: l0[0].mo_no, รอ: l0[0].waiting })}` : "";
    await reply(badge([{ type: "text", text: fillMsg(cfg.msgs.no_qty, { คำค้น: noQty.query || "TTM131 ดำ", ทดลอง: trial ? `${cfg.trial_words[0]} ` : "" }) + hint, quickReply: { items: [{ type: "action", action: { type: "message", label: "ยกเลิก", text: cfg.undo_words[0] ?? "ยกเลิก" } }] } }]));
    await logEvent(admin, ev, { trial, outcome: "no_qty", name: who0.name, detail: noQty.query });
    return;
  }
  if (await offHoursStop()) return;
  const who = await checkCaller(admin, uid, trial, cfg);
  if (!who.ok) { await reply([{ type: "text", text: who.text }]); await logEvent(admin, ev, { trial, outcome: who.outcome, name: who.name }); return; }
  const pool = [...await samples(), ...await loadLineCandidates(admin)];
  let { list, confident } = rankCandidates(parsed, pool, cfg.suggest_max);
  let guessed = false;
  if (!list.length) {
    // รหัสผิด / ไม่มีในใบสั่งงานที่รอ QC → เดาตัวใกล้เคียงให้เลือก (ตั้งได้)
    const near = cfg.suggest_near ? suggestCandidates(parsed, pool, cfg.suggest_max) : [];
    if (!near.length) {
      await reply(badge([{ type: "text", text: fillMsg(cfg.msgs.not_found, { คำค้น: parsed.query || text, จำนวนใบ: pool.length }) }]));
      await logEvent(admin, ev, { trial, outcome: "not_found", name: who.name, detail: parsed.query });
      return;
    }
    list = near.map((c) => ({ ...c, score: 0, matched: 0 })); confident = false; guessed = true;
  }
  // รายการเก่าที่ค้างของคนนี้ = ยกเลิก (เริ่มใหม่)
  await admin.from(TABLE).update({ step: "cancelled", updated_at: new Date().toISOString() }).eq("line_group_id", gid).eq("line_user_id", uid).in("step", ["pick", "confirm_qc", "confirm_online", "need_qty"]);
  const pick = confident ? list[0] : null;
  const ins = await admin.from(TABLE).insert({
    line_group_id: gid, line_user_id: uid, erp_user_id: who.userId, sender_name: who.name, raw_text: raw.slice(0, 300),
    step: pick ? "confirm_qc" : "pick", is_trial: trial, good: parsed.good, bad: parsed.bad, candidates: list.map(({ score: _s, matched: _m, ...c }) => c), mo_id: pick?.mo_id ?? null,
  }).select("id").single();
  if (ins.error) throw new Error(ins.error.message);
  const sid = str((ins.data as { id: string }).id);
  if (cfg.flow === "link") {
    const shown = pick ? [pick] : list;
    await reply([linkCardMessage(orlMiniUrl(sid), shown, parsed, shown.length === 1 ? lineImg(shown[0]) : null, trial, cfg)]);
    await logEvent(admin, ev, { trial, outcome: "link", name: who.name, detail: shown.map((c) => c.code).join(", ") });
    return;
  }
  if (pick && !cfg.confirm_item) {   // ปิด "ใช่ตัวนี้ไหม" → ไปขั้นถัดไปเลย
    const s = await loadSession(admin, sid);
    if (s) { await afterConfirm(admin, s, pick, reply, cfg, badge); await logEvent(admin, ev, { trial, outcome: "ask_sale", name: who.name, detail: pick.code }); return; }
  }
  const card = pick ? confirmItemMessage(sid, pick, parsed, lineImg(pick), cfg) : pickItemMessage(sid, list, lineImg, parsed);
  const head = guessed ? [{ type: "text", text: fillMsg(cfg.msgs.pick_guess, { คำค้น: parsed.query || text }) }] : [];
  await reply(badge([...head, card]));
  await logEvent(admin, ev, { trial, outcome: guessed ? "guess" : pick ? "confirm" : "pick", name: who.name, detail: list.map((c) => c.code).join(", ") });
}

/** ตอบจำนวนแล้ว: ใส่จำนวน → ถามยืนยันตัวสินค้า (หรือให้เลือกถ้ายังไม่แน่ใจ) */
async function continueWithQty(admin: Admin, ev: OrlEvent, s: Session, q: { good: number; bad: QcBad[] }, reply: Reply, cfg: OrlSettings): Promise<void> {
  const badge = (msgs: Rec[]) => (s.is_trial ? [{ type: "text", text: cfg.msgs.trial_badge }, ...msgs] : msgs);
  const c = s.candidates.find((x) => x.mo_id === s.mo_id);
  if (c) {
    if (!(await moveStep(admin, s.id, "need_qty", { step: "confirm_qc", good: q.good, bad: q.bad }))) return;
    const next = { ...s, step: "confirm_qc" as const, good: q.good, bad: q.bad };
    if (!cfg.confirm_item) await afterConfirm(admin, next, c, reply, cfg, badge);
    else await reply(badge([confirmItemMessage(s.id, c, q, lineImg(c), cfg)]));
  } else {
    if (!(await moveStep(admin, s.id, "need_qty", { step: "pick", good: q.good, bad: q.bad }))) return;
    await reply(badge([pickItemMessage(s.id, s.candidates, lineImg, q)]));
  }
  await logEvent(admin, ev, { trial: s.is_trial, outcome: c ? "confirm" : "pick", name: s.sender_name, detail: `ตอบจำนวน ${qtyLine(q.good, q.bad)}` });
}

async function handleImage(admin: Admin, token: string, ev: OrlEvent, reply: Reply, cfg: OrlSettings): Promise<void> {
  const gid = str(ev.source?.groupId), uid = str(ev.source?.userId);
  const s = await latestSession(admin, gid, uid, ["pick", "confirm_qc", "confirm_online", "done"], cfg.undo_minutes * 60_000);
  if (!s) return;   // ไม่มีรายการค้าง — รูปทั่วไปในกลุ่ม ไม่ยุ่ง
  const img = await fetchLineImage(token, str(ev.message?.id));
  if (!img) return;
  const key = await putLineImage(ONLINE_RECEIVE_LINE_FOLDER, img.bytes, img.type);
  const attachments = [...s.attachments, key].slice(0, 20);
  await admin.from(TABLE).update({ attachments }).eq("id", s.id);
  if (s.receipt_id) {   // บันทึกไปแล้ว → แนบเข้าใบรับด้วย
    const { data: a } = await admin.from("audit_logs").select("action, metadata").eq("id", s.receipt_id).maybeSingle();
    if (a?.action === QC_RECEIPT_ACTION || a?.action === TRIAL_RECEIPT) await admin.from("audit_logs").update({ metadata: { ...(a.metadata as QcReceiptMeta), attachments } }).eq("id", s.receipt_id);
  }
  const c = s.candidates.find((x) => x.mo_id === s.mo_id);
  await reply([{ type: "text", text: `📷 แนบรูปแล้ว${c ? ` (${c.code})` : ""} · ${attachments.length} รูป` }]);
}

/** หลังยืนยันตัวสินค้า: เกิน → ปุ่มรับเท่าที่รอ · ไม่เกิน → ถามเปิดขาย (หรือบันทึกเลยถ้าปิดคำถามนี้) */
async function afterConfirm(admin: Admin, s: Session, c: LineCandidate, reply: Reply, cfg: OrlSettings, wrap: (m: Rec[]) => Rec[] = (m) => m): Promise<void> {
  if (s.good + s.bad.reduce((x, b) => x + b.qty, 0) > c.waiting) {
    if (!cfg.over_button) await moveStep(admin, s.id, s.step, { step: "cancelled" });
    await reply(wrap([overQtyMessage(s.id, c, s, cfg)]));
    return;
  }
  if (!(await moveStep(admin, s.id, s.step, { step: "confirm_online" }))) return;
  if (!cfg.ask_sale) {
    const op = s.bad.length ? "o" : cfg.default_sale === "checked" ? "c" : "o";
    await commit(admin, { ...s, step: "confirm_online" }, c, op, reply, cfg, wrap);
    return;
  }
  const online = c.sample ? 0 : await onlineQty(admin, c.code);
  await reply(wrap([askSaleMessage(s.id, c, s, online, cfg)]));
}

async function handlePostback(admin: Admin, ev: OrlEvent, reply: Reply, cfg: OrlSettings): Promise<void> {
  const pb = parseOrlData(ev.postback?.data);
  if (!pb) return;
  const s = await loadSession(admin, pb.sid);
  if (!s || s.line_group_id !== str(ev.source?.groupId)) return;
  if (s.line_user_id !== str(ev.source?.userId)) { await reply([{ type: "text", text: `ปุ่มนี้ของ ${s.sender_name ?? "คนที่พิมพ์"} ค่ะ — พิมพ์รายการของตัวเองได้เลย` }]); return; }
  const win = cfg.undo_minutes * 60_000;
  const fresh = Date.now() - Date.parse(s.updated_at) < win;

  if (pb.op === "u") { if (s.step === "done" && s.receipt_id) await undoSession(admin, s, reply, cfg); return; }
  if (s.step === "done" || s.step === "cancelled" || s.step === "undone") { await reply([{ type: "text", text: s.step === "done" ? "รายการนี้บันทึกไปแล้วค่ะ" : "รายการนี้ปิดไปแล้วค่ะ" }]); return; }
  if (!fresh) { await moveStep(admin, s.id, s.step, { step: "cancelled" }); await reply([{ type: "text", text: `หมดเวลา ${cfg.undo_minutes} นาที — พิมพ์ใหม่ได้เลยค่ะ` }]); return; }

  if (pb.op === "x" || pb.op === "n") {
    if (await moveStep(admin, s.id, s.step, { step: "cancelled" })) {
      await reply([{ type: "text", text: pb.op === "x" ? "ยกเลิกแล้วค่ะ" : "โอเค พิมพ์ใหม่ใส่รหัสสินค้า/สีให้ชัดขึ้น หรือเลขใบสั่งงาน (MO-…) ค่ะ" }]);
    }
    return;
  }
  if (pb.op === "p" && s.step === "pick") {
    const c = s.candidates[Number(pb.v)];
    if (!c) return;
    if (!(await moveStep(admin, s.id, "pick", { step: "confirm_qc", mo_id: c.mo_id }))) return;
    if (!cfg.confirm_item) { await afterConfirm(admin, { ...s, step: "confirm_qc", mo_id: c.mo_id }, c, reply, cfg); return; }
    await reply([confirmItemMessage(s.id, c, s, lineImg(c), cfg)]);
    return;
  }
  const c = s.candidates.find((x) => x.mo_id === s.mo_id);
  if (!c) return;
  if (pb.op === "y" && s.step === "confirm_qc") { await afterConfirm(admin, s, c, reply, cfg); return; }
  if (pb.op === "a" && s.step === "confirm_qc") {   // รับเท่าที่ช่างส่งคืนรอ QC
    const good = Math.max(0, c.waiting - s.bad.reduce((x, b) => x + b.qty, 0));
    if (good < 1) return;
    await admin.from(TABLE).update({ good }).eq("id", s.id).eq("step", "confirm_qc");
    await afterConfirm(admin, { ...s, good }, c, reply, cfg);
    return;
  }
  if ((pb.op === "o" || pb.op === "c" || pb.op === "k") && s.step === "confirm_online") await commit(admin, s, c, pb.op, reply, cfg);
}

/** บันทึกจริง (หรือใบทดลอง) — ล็อกขั้นก่อน กันกดซ้ำ · พลาดแล้วปลดให้กดใหม่ได้ */
async function commit(admin: Admin, s: Session, c: LineCandidate, op: "o" | "c" | "k", reply: Reply, cfg: OrlSettings, wrap: (m: Rec[]) => Rec[] = (m) => m): Promise<void> {
  const presale = op === "o" && !s.bad.length;
  if (s.is_trial) { await finishTrial(admin, s, c, op, presale, reply, cfg, wrap); return; }
  if (op !== "k" && !(s.erp_user_id && await canUser(admin, s.erp_user_id, "stock.adjust"))) {
    await reply(wrap([{ type: "text", text: `${s.sender_name ?? ""} ยังไม่มีสิทธิ์ปรับสต็อก (เปิดขาย) — กด "รับเข้า QC อย่างเดียว" หรือให้หัวหน้าทำในเว็บ ${pageLink()}` }]));
    return;
  }
  if (!(await moveStep(admin, s.id, "confirm_online", { step: "done" }))) return;
  const actor = { id: s.erp_user_id, name: s.sender_name };
  let r: Awaited<ReturnType<typeof qcReceiveToOnline>>;
  try {
    r = await qcReceiveToOnline(admin, actor, {
      mo_id: c.mo_id, good: s.good, bad: op === "c" ? [] : s.bad, to_online: op !== "k", source: "line",
      attachments: s.attachments, presale,
    });
  } catch (e) {
    await admin.from(TABLE).update({ step: "confirm_online" }).eq("id", s.id);
    throw e;
  }
  await admin.from(TABLE).update({ receipt_id: r.receipt_id }).eq("id", s.id);
  const m = r.meta;
  const vars = { รหัส: c.code, ดี: presale ? m.online_moved : m.good, จำนวน: qtyLine(m.good, m.bad) };
  const head = fillMsg(presale ? cfg.msgs.done_presale : op === "k" ? cfg.msgs.done_qc_only : cfg.msgs.done_qc_sale, vars);
  const warn = m.problems.length ? `\n⚠️ ${m.problems.slice(0, 2).join(" · ")}` : "";
  await reply(wrap([{ type: "text", text: `${head}${warn}\n${fillMsg(cfg.msgs.undo_hint, { นาที: cfg.undo_minutes, ภายใน: orlEditWithin(cfg), ลิงก์: pageLink() })}`, quickReply: undoQuick(s.id) }]));
  await logEvent(admin, { source: { groupId: s.line_group_id, userId: s.line_user_id } }, { text: `${c.code} ${qtyLine(m.good, m.bad)}`, outcome: "saved", name: s.sender_name, detail: op === "k" ? "QC" : presale ? "presale" : "qc+sale" });
}

async function undoSession(admin: Admin, s: Session, reply: Reply, cfg: OrlSettings): Promise<void> {
  if (!s.receipt_id) return;
  if (orlEditUntil(s.updated_at, cfg) < Date.now()) { await reply([{ type: "text", text: `เลยเวลาย้อนในไลน์แล้ว — ให้หัวหน้าย้อนที่แท็บ "รับแล้ว" ${pageLink()}` }]); return; }
  if (s.is_trial) {
    if (!(await moveStep(admin, s.id, "done", { step: "undone" }))) return;
    await trialClear(admin, [s.receipt_id]);
    await reply([{ type: "text", text: "↩️ (ทดลอง) ย้อนแล้ว — ล้างใบทดลองนี้ออก" }]);
    return;
  }
  if (!(s.erp_user_id && await canUser(admin, s.erp_user_id, "stock.adjust"))) { await reply([{ type: "text", text: `ย้อนต้องมีสิทธิ์ปรับสต็อก — ให้หัวหน้าย้อนที่แท็บ "รับแล้ว" ${pageLink()}` }]); return; }
  if (!(await moveStep(admin, s.id, "done", { step: "undone" }))) return;
  try {
    const r = await undoQcReceive(admin, { id: s.erp_user_id, name: s.sender_name }, s.receipt_id);
    await reply([{ type: "text", text: `${fillMsg(cfg.msgs.undone, { รหัส: r.meta.sku })}${r.problems.length ? `\n⚠️ ${r.problems.slice(0, 2).join(" · ")}` : ""}` }]);
    await logEvent(admin, { source: { groupId: s.line_group_id, userId: s.line_user_id } }, { text: r.meta.sku, outcome: "undo", name: s.sender_name });
  } catch (e) {
    await admin.from(TABLE).update({ step: "done" }).eq("id", s.id);
    throw e;
  }
}

/** จบรายการทดลอง: จดใบทดลอง (ไม่แตะสต็อก/QC/แจ้งเตือน) แล้วตอบเหมือนของจริง */
async function finishTrial(admin: Admin, s: Session, c: LineCandidate, op: string, presale: boolean, reply: Reply, cfg: OrlSettings, wrap: (m: Rec[]) => Rec[] = (m) => m): Promise<void> {
  if (!(await moveStep(admin, s.id, "confirm_online", { step: "done" }))) return;
  let r: Awaited<ReturnType<typeof trialReceive>>;
  try {
    r = await trialReceive(admin, { id: s.erp_user_id, name: s.sender_name }, {
      mo: { mo_id: c.mo_id, mo_no: c.mo_no, code: c.code, name: c.name, sample: c.sample },
      good: s.good, bad: op === "c" ? [] : s.bad, to_online: op !== "k", presale, source: "line", attachments: s.attachments,
    });
  } catch (e) {
    await admin.from(TABLE).update({ step: "confirm_online" }).eq("id", s.id);
    throw e;
  }
  await admin.from(TABLE).update({ receipt_id: r.receipt_id }).eq("id", s.id);
  const m = r.meta;
  const vars = { รหัส: c.code, ดี: m.online_moved || m.good, จำนวน: qtyLine(m.good, m.bad) };
  const head = `(ทดลอง) ${fillMsg(presale ? cfg.msgs.done_presale : op === "k" ? cfg.msgs.done_qc_only : cfg.msgs.done_qc_sale, vars)}`;
  await reply(wrap([{ type: "text", text: `${head}\n🧪 ไม่ได้แตะสต็อกจริง · ดูได้ที่แท็บ "ทดลอง" ${pageLink()}?tab=trial\n${fillMsg(cfg.msgs.undo_hint, { นาที: cfg.undo_minutes, ภายใน: orlEditWithin(cfg), ลิงก์: "" }).trim()}`, quickReply: undoQuick(s.id) }]));
  await logEvent(admin, { source: { groupId: s.line_group_id, userId: s.line_user_id } }, { text: `${c.code} ${qtyLine(m.good, m.bad)}`, trial: true, outcome: "saved", name: s.sender_name, detail: c.sample ? "sample" : null });
}
