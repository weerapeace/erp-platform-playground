/**
 * บอทไลน์รับของเข้าออนไลน์ — ฝั่ง server (webhook) · กติกาล้วน lib/online-receive-line.ts · คู่มือ docs/online-receive.md
 *   เจ้าของเลือก 2026-12-19: แบบ B · ยืนยัน 2 ครั้ง · ข้อเสนอ 1-5 + เปิดขายก่อนตรวจ QC (ข้อเสนอ 6)
 *
 * webhook (app/api/china-pay/line-webhook) ส่ง event ของกลุ่ม slot online_receive มาที่ handleOnlineReceiveEvents ใน after():
 *   ข้อความรับของ → เช็กคน (ผูกไลน์ + สิทธิ์ qc.receive) → หาใบสั่งงานที่ช่างส่งคืนรอ QC (2 แบรนด์ออนไลน์)
 *     → ชัดเจน = "ใช่ตัวนี้ไหม" · ไม่แน่ใจ = ให้เลือก 3 ตัวพร้อมรูป
 *   ปุ่ม "ใช่" → ถามครั้งที่ 2 (เปิดขายเลยไหม) → บันทึกผ่านขั้นกลาง lib/online-receive-server (ตัวเดียวกับหน้าเว็บ)
 *   รูป = แนบกับรายการที่ค้างอยู่ของคนนั้น · "ยกเลิก" ภายใน 10 นาที = ย้อนใบล่าสุดของตัวเอง
 *   🧪 โหมดทดลอง (แบบ A): ขึ้นต้น "ทดลอง" = ทุกขั้นเหมือนจริงแต่บันทึกเป็นใบทดลอง (trialReceive) ไม่แตะสต็อก · ใครผูกไลน์ก็ลองได้ · มีใบตัวอย่าง MO-ทดลอง-…
 *   ตอบด้วย reply เท่านั้น (ฟรี ไม่กินโควตา) · ขั้นที่ค้างจำในตาราง online_receive_line_sessions
 * 🔒 กันของปลอม: กลุ่มต้องตรงกับที่ตั้ง · คนพิมพ์ต้องผูกไลน์กับบัญชี ERP + มีสิทธิ์ · ปุ่มอ้างรายการด้วย uuid + กลุ่มตรง + คนกดต้องเป็นคนพิมพ์
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchLineImage, isLineMessageId, lineReplyMessages, putLineImage } from "@/lib/line-intake";
import type { LineConfig } from "@/lib/line-send";
import { resolveLineErpUser } from "@/lib/line-erp-user-server";
import { resolveSkuCover } from "@/lib/sku-cover";
import { appBaseUrl } from "@/lib/app-url";
import { ONLINE_RECEIVE_BRANDS, type QcBad } from "@/lib/online-receive";
import { qcReceiveToOnline, undoQcReceive, trialReceive, trialClear, QC_RECEIPT_ACTION, TRIAL_RECEIPT, type QcReceiptMeta } from "@/lib/online-receive-server";
import {
  ONLINE_RECEIVE_LINE_FOLDER, ONLINE_RECEIVE_LINE_MINUTES, ONLINE_RECEIVE_LINE_SLOT, askSaleMessage, confirmItemMessage, isUndoText,
  overQtyMessage, parseOrlData, parseReceiveText, pickItemMessage, qtyLine, rankCandidates, receiveWithoutQty, sampleMoNo, splitTrial, suggestCandidates, TRIAL_BADGE, undoQuick, type LineCandidate,
} from "@/lib/online-receive-line";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
const TABLE = "online_receive_line_sessions";
const str = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const chunks = <T,>(a: T[], n: number) => { const out: T[][] = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
const WINDOW_MS = ONLINE_RECEIVE_LINE_MINUTES * 60_000;
const pageLink = () => `${appBaseUrl()}/master/online-receive`;

export type OrlEvent = {
  type?: string; replyToken?: string;
  deliveryContext?: { isRedelivery?: boolean };
  source?: { type?: string; groupId?: string; userId?: string };
  message?: { id?: string; type?: string; text?: string };
  postback?: { data?: string };
};
type Session = {
  id: string; line_group_id: string; line_user_id: string; erp_user_id: string | null; sender_name: string | null;
  step: "pick" | "confirm_qc" | "confirm_online" | "done" | "cancelled" | "undone";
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

async function canUser(admin: Admin, userId: string, perm: string): Promise<boolean> {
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
export async function loadSampleCandidates(admin: Admin): Promise<LineCandidate[]> {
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
  return codes.filter((c) => byCode.has(c)).slice(0, 5).map((c, i) => {
    const r = byCode.get(c) as Rec;
    return { mo_id: crypto.randomUUID(), mo_no: sampleMoNo(i), code: c, name: str(r.name_th) || c, waiting: 100, image_key: resolveSkuCover(r).key, sample: true };
  });
}

/** รูปให้ไลน์ (ไลน์ไม่รับ webp → ตัวเสิร์ฟรูปโหมด sq=1 = JPEG จัตุรัส) */
const lineImg = (c: LineCandidate) => (c.image_key && !c.image_key.startsWith("drive:") ? `${appBaseUrl()}/api/r2-image?key=${encodeURIComponent(c.image_key)}&w=600&sq=1` : null);

async function onlineQty(admin: Admin, code: string): Promise<number> {
  const [{ data: wh }, { data: sku }] = await Promise.all([
    admin.from("erp_playground_warehouses").select("id").eq("code", "WH-ONLINE").maybeSingle(),
    admin.from("skus_v2").select("id").eq("code", code).maybeSingle(),
  ]);
  if (!wh?.id || !sku?.id) return 0;
  const { data } = await admin.from("erp_playground_stock_balances").select("qty_on_hand").eq("warehouse_id", wh.id).eq("product_id", sku.id).maybeSingle();
  return Math.max(0, num((data as { qty_on_hand?: number } | null)?.qty_on_hand));
}

// ---------------------------------------------------------------- รายการที่ค้าง (ตาราง)

const asSession = (r: Rec): Session => ({
  id: str(r.id), line_group_id: str(r.line_group_id), line_user_id: str(r.line_user_id), erp_user_id: str(r.erp_user_id) || null, sender_name: str(r.sender_name) || null,
  step: str(r.step) as Session["step"], good: num(r.good), bad: Array.isArray(r.bad) ? (r.bad as QcBad[]) : [],
  candidates: Array.isArray(r.candidates) ? (r.candidates as LineCandidate[]) : [], mo_id: str(r.mo_id) || null,
  attachments: Array.isArray(r.attachments) ? (r.attachments as string[]) : [], receipt_id: str(r.receipt_id) || null, updated_at: str(r.updated_at), is_trial: r.is_trial === true,
});
async function loadSession(admin: Admin, id: string): Promise<Session | null> {
  const { data, error } = await admin.from(TABLE).select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? asSession(data as Rec) : null;
}
/** รายการล่าสุดของคนนี้ในกลุ่มนี้ ภายใน 10 นาที (ตามขั้นที่ขอ) */
async function latestSession(admin: Admin, gid: string, uid: string, steps: Session["step"][]): Promise<Session | null> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const { data, error } = await admin.from(TABLE).select("*").eq("line_group_id", gid).eq("line_user_id", uid).in("step", steps)
    .gte("updated_at", since).order("updated_at", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const r = (data ?? [])[0] as Rec | undefined;
  return r ? asSession(r) : null;
}
/** เปลี่ยนขั้นแบบกันกดซ้ำ: อัปเดตเฉพาะเมื่อยังอยู่ขั้นเดิม · คืน false = มีคนกดไปก่อนแล้ว */
async function moveStep(admin: Admin, id: string, from: Session["step"], patch: Rec): Promise<boolean> {
  const { data, error } = await admin.from(TABLE).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("step", from).select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

// ---------------------------------------------------------------- รับ event

/** เรียกจาก webhook ใน after() (ตอบ 200 ให้ไลน์ไปก่อนแล้ว) */
export async function handleOnlineReceiveEvents(admin: Admin, token: string, events: OrlEvent[]): Promise<void> {
  if (!token) return;
  for (const ev of events) {
    const reply = (msgs: Rec[]) => lineReplyMessages(token, ev.replyToken, msgs).then(() => undefined);
    try {
      if (ev.type === "postback") await handlePostback(admin, ev, reply);
      else if (ev.message?.type === "image") await handleImage(admin, token, ev, reply);
      else await handleText(admin, ev, reply);
    } catch (e) {
      console.error("[online-receive-line]", e);
      await reply([{ type: "text", text: `ทำไม่สำเร็จ: ${(e as Error).message ?? e}`.slice(0, 500) }]).catch(() => undefined);
    }
  }
}

type Reply = (msgs: Rec[]) => Promise<void>;

async function checkCaller(admin: Admin, lineUserId: string, trial = false): Promise<{ ok: true; userId: string; name: string } | { ok: false; text: string }> {
  const r = await resolveLineErpUser(admin, lineUserId);
  if (!r.ok) return { ok: false, text: `ยังไม่ได้ผูกไลน์กับบัญชี ERP — ผูกที่ ${appBaseUrl()}/account/line แล้วพิมพ์ใหม่ครับ` };
  if (trial) return { ok: true, userId: r.user.userId, name: r.user.name };   // ข้อเสนอ 5: ทดลองได้ทุกคนที่ผูกไลน์
  if (!(await canUser(admin, r.user.userId, "qc.receive"))) return { ok: false, text: `${r.user.name} ยังไม่มีสิทธิ์รับของเข้า QC — ขอสิทธิ์จากหัวหน้าก่อนครับ` };
  return { ok: true, userId: r.user.userId, name: r.user.name };
}

async function handleText(admin: Admin, ev: OrlEvent, reply: Reply): Promise<void> {
  const gid = str(ev.source?.groupId), uid = str(ev.source?.userId);
  const { trial, text: body } = splitTrial(str(ev.message?.text));
  const text = str(body);
  if (isUndoText(text)) {
    const s = await latestSession(admin, gid, uid, ["done"]);
    if (!s?.receipt_id) {
      const open = await latestSession(admin, gid, uid, ["pick", "confirm_qc", "confirm_online"]);
      if (open && await moveStep(admin, open.id, open.step, { step: "cancelled" })) { await reply([{ type: "text", text: "ยกเลิกรายการที่ค้างแล้วครับ" }]); return; }
      await reply([{ type: "text", text: `ไม่มีใบที่ย้อนได้ (ย้อนในไลน์ได้ภายใน ${ONLINE_RECEIVE_LINE_MINUTES} นาที — เกินกว่านั้นย้อนที่แท็บ "รับแล้ว" ${pageLink()})` }]);
      return;
    }
    await undoSession(admin, s, reply);
    return;
  }
  const parsed = parseReceiveText(text);
  const badge = (msgs: Rec[]) => (trial ? [{ type: "text", text: TRIAL_BADGE }, ...msgs] : msgs);
  if (!parsed) {
    // ลืมใส่จำนวน → บอกให้ใส่ (ไม่เงียบ) · ข้อความอื่น ๆ ในกลุ่ม = ไม่ตอบ
    const noQty = receiveWithoutQty(text, trial);
    if (!noQty) { if (trial) await reply(badge([{ type: "text", text: `ยังอ่านไม่ออกครับ — พิมพ์แบบนี้: "ทดลอง TTM131 ดำ เข้า 50" หรือ "ทดลอง TTM131 เข้า49 เสีย1 ด้ายหลุด"` }])); return; }
    const who0 = await checkCaller(admin, uid, trial);
    if (!who0.ok) { await reply([{ type: "text", text: who0.text }]); return; }
    const pool0 = await loadLineCandidates(admin);
    const { list: l0, confident: c0 } = rankCandidates(noQty, trial ? [...await loadSampleCandidates(admin), ...pool0] : pool0);
    const hint = c0 && l0[0] ? `\nเจอ ${l0[0].code} (${l0[0].mo_no}) ช่างส่งคืนรอ QC ${l0[0].waiting} ชิ้น` : "";
    await reply(badge([{ type: "text", text: `ลืมใส่จำนวนครับ — พิมพ์ใหม่พร้อมจำนวน เช่น "${trial ? "ทดลอง " : ""}${noQty.query || "TTM131 ดำ"} เข้า 50"${hint}` }]));
    return;
  }
  const who = await checkCaller(admin, uid, trial);
  if (!who.ok) { await reply([{ type: "text", text: who.text }]); return; }
  const pool = trial ? [...await loadSampleCandidates(admin), ...await loadLineCandidates(admin)] : await loadLineCandidates(admin);
  let { list, confident } = rankCandidates(parsed, pool);
  let guessed = false;
  if (!list.length) {
    // รหัสผิด / ไม่มีในใบสั่งงานที่รอ QC → เดาตัวใกล้เคียงให้เลือก
    const near = suggestCandidates(parsed, pool);
    if (!near.length) {
      await reply(badge([{ type: "text", text: `ไม่เจอ "${parsed.query || text}" ในใบสั่งงานที่ช่างส่งคืนรอ QC (${pool.length} ใบ)\nเช็กรหัสสินค้าอีกครั้ง หรือพิมพ์เลขใบสั่งงาน (MO-…) · ถ้าช่างยังไม่ส่งคืน ต้องให้ส่งคืนก่อนครับ` }]));
      return;
    }
    list = near.map((c) => ({ ...c, score: 0, matched: 0 })); confident = false; guessed = true;
  }
  // รายการเก่าที่ค้างของคนนี้ = ยกเลิก (เริ่มใหม่)
  await admin.from(TABLE).update({ step: "cancelled", updated_at: new Date().toISOString() }).eq("line_group_id", gid).eq("line_user_id", uid).in("step", ["pick", "confirm_qc", "confirm_online"]);
  const pick = confident ? list[0] : null;
  const ins = await admin.from(TABLE).insert({
    line_group_id: gid, line_user_id: uid, erp_user_id: who.userId, sender_name: who.name, raw_text: text.slice(0, 300),
    step: pick ? "confirm_qc" : "pick", is_trial: trial, good: parsed.good, bad: parsed.bad, candidates: list.map(({ score: _s, matched: _m, ...c }) => c), mo_id: pick?.mo_id ?? null,
  }).select("id").single();
  if (ins.error) throw new Error(ins.error.message);
  const sid = str((ins.data as { id: string }).id);
  const card = pick ? confirmItemMessage(sid, pick, parsed, lineImg(pick)) : pickItemMessage(sid, list, lineImg, parsed);
  const head = guessed ? [{ type: "text", text: `ไม่เจอ "${parsed.query || text}" ตรง ๆ — หมายถึงตัวไหนครับ? (ใกล้เคียงที่รอ QC)` }] : [];
  await reply(badge([...head, card]));
}

async function handleImage(admin: Admin, token: string, ev: OrlEvent, reply: Reply): Promise<void> {
  const gid = str(ev.source?.groupId), uid = str(ev.source?.userId);
  const s = await latestSession(admin, gid, uid, ["pick", "confirm_qc", "confirm_online", "done"]);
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

async function handlePostback(admin: Admin, ev: OrlEvent, reply: Reply): Promise<void> {
  const pb = parseOrlData(ev.postback?.data);
  if (!pb) return;
  const s = await loadSession(admin, pb.sid);
  if (!s || s.line_group_id !== str(ev.source?.groupId)) return;
  if (s.line_user_id !== str(ev.source?.userId)) { await reply([{ type: "text", text: `ปุ่มนี้ของ ${s.sender_name ?? "คนที่พิมพ์"} ครับ — พิมพ์รายการของตัวเองได้เลย` }]); return; }
  const actor = { id: s.erp_user_id, name: s.sender_name };
  const fresh = Date.now() - Date.parse(s.updated_at) < WINDOW_MS;

  if (pb.op === "u") { if (s.step === "done" && s.receipt_id) await undoSession(admin, s, reply); return; }
  if (s.step === "done" || s.step === "cancelled" || s.step === "undone") { await reply([{ type: "text", text: s.step === "done" ? "รายการนี้บันทึกไปแล้วครับ" : "รายการนี้ปิดไปแล้วครับ" }]); return; }
  if (!fresh) { await moveStep(admin, s.id, s.step, { step: "cancelled" }); await reply([{ type: "text", text: `หมดเวลา ${ONLINE_RECEIVE_LINE_MINUTES} นาที — พิมพ์ใหม่ได้เลยครับ` }]); return; }

  if (pb.op === "x" || pb.op === "n") {
    if (await moveStep(admin, s.id, s.step, { step: "cancelled" })) {
      await reply([{ type: "text", text: pb.op === "x" ? "ยกเลิกแล้วครับ" : "โอเค พิมพ์ใหม่ใส่รหัสสินค้า/สีให้ชัดขึ้น หรือเลขใบสั่งงาน (MO-…) ครับ" }]);
    }
    return;
  }
  if (pb.op === "p" && s.step === "pick") {
    const c = s.candidates[Number(pb.v)];
    if (!c) return;
    if (await moveStep(admin, s.id, "pick", { step: "confirm_qc", mo_id: c.mo_id })) await reply([confirmItemMessage(s.id, c, s, lineImg(c))]);
    return;
  }
  const c = s.candidates.find((x) => x.mo_id === s.mo_id);
  if (!c) return;
  if (pb.op === "y" && s.step === "confirm_qc") {
    if (s.good + s.bad.reduce((x, b) => x + b.qty, 0) > c.waiting) {   // กรอกเกิน → เสนอ "รับเท่าที่รอ" (ปุ่ม a)
      await reply([overQtyMessage(s.id, c, s)]);
      return;
    }
    const online = c.sample ? 0 : await onlineQty(admin, c.code);
    if (await moveStep(admin, s.id, "confirm_qc", { step: "confirm_online" })) await reply([askSaleMessage(s.id, c, s, online)]);
    return;
  }
  if (pb.op === "a" && s.step === "confirm_qc") {   // รับเท่าที่ช่างส่งคืนรอ QC
    const good = Math.max(0, c.waiting - s.bad.reduce((x, b) => x + b.qty, 0));
    if (good < 1) return;
    const online = c.sample ? 0 : await onlineQty(admin, c.code);
    if (await moveStep(admin, s.id, "confirm_qc", { step: "confirm_online", good })) await reply([askSaleMessage(s.id, c, { good, bad: s.bad }, online)]);
    return;
  }
  if ((pb.op === "o" || pb.op === "c" || pb.op === "k") && s.step === "confirm_online") {
    if (!s.is_trial && pb.op !== "k" && !(s.erp_user_id && await canUser(admin, s.erp_user_id, "stock.adjust"))) {
      await reply([{ type: "text", text: `${s.sender_name ?? ""} ยังไม่มีสิทธิ์ปรับสต็อก (เปิดขาย) — กด "รับเข้า QC อย่างเดียว" หรือให้หัวหน้าทำในเว็บ ${pageLink()}`, quickReply: undefined }]);
      return;
    }
    // ล็อกก่อนบันทึก (กันกดซ้ำ 2 ครั้ง) — พลาดแล้วปลดกลับให้กดใหม่ได้
    if (!(await moveStep(admin, s.id, "confirm_online", { step: "done" }))) return;
    const presale = pb.op === "o" && !s.bad.length;
    if (s.is_trial) { await finishTrial(admin, s, c, pb.op, presale, reply); return; }
    let r: Awaited<ReturnType<typeof qcReceiveToOnline>>;
    try {
      r = await qcReceiveToOnline(admin, actor, {
        mo_id: c.mo_id, good: s.good, bad: pb.op === "c" ? [] : s.bad, to_online: pb.op !== "k", source: "line",
        attachments: s.attachments, presale,
      });
    } catch (e) {
      await admin.from(TABLE).update({ step: "confirm_online" }).eq("id", s.id);
      throw e;
    }
    await admin.from(TABLE).update({ receipt_id: r.receipt_id }).eq("id", s.id);
    const m = r.meta;
    const head = presale ? `✅ เปิดขายแล้ว ${c.code} +${m.online_moved} (ของยังอยู่ที่ QC — รอตรวจในเว็บ)`
      : pb.op === "k" ? `✅ รับเข้า QC แล้ว ${c.code} · ${qtyLine(m.good, m.bad)}\nของดีอยู่คลังสินค้าสำเร็จ — ย้ายเข้าออนไลน์ได้ที่หน้าเว็บ`
      : `✅ บันทึก QC + เปิดขายแล้ว ${c.code} · ${qtyLine(m.good, m.bad)} · ออนไลน์ +${m.online_moved}`;
    const warn = m.problems.length ? `\n⚠️ ${m.problems.slice(0, 2).join(" · ")}` : "";
    await reply([{ type: "text", text: `${head}${warn}\nพิมพ์ "ยกเลิก" ภายใน ${ONLINE_RECEIVE_LINE_MINUTES} นาทีเพื่อย้อน · ${pageLink()}`, quickReply: undoQuick(s.id) }]);
  }
}

async function undoSession(admin: Admin, s: Session, reply: Reply): Promise<void> {
  if (!s.receipt_id) return;
  if (Date.now() - Date.parse(s.updated_at) > WINDOW_MS) { await reply([{ type: "text", text: `เกิน ${ONLINE_RECEIVE_LINE_MINUTES} นาทีแล้ว — ย้อนที่แท็บ "รับแล้ว" ${pageLink()}` }]); return; }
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
    await reply([{ type: "text", text: `↩️ ย้อนแล้ว ${r.meta.sku} — ของกลับไปรอ QC รับ${r.problems.length ? `\n⚠️ ${r.problems.slice(0, 2).join(" · ")}` : ""}` }]);
  } catch (e) {
    await admin.from(TABLE).update({ step: "done" }).eq("id", s.id);
    throw e;
  }
}

/** จบรายการทดลอง: จดใบทดลอง (ไม่แตะสต็อก/QC/แจ้งเตือน) แล้วตอบเหมือนของจริง */
async function finishTrial(admin: Admin, s: Session, c: LineCandidate, op: string, presale: boolean, reply: Reply): Promise<void> {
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
  const head = presale ? `✅ (ทดลอง) เปิดขาย ${c.code} +${m.online_moved}`
    : op === "k" ? `✅ (ทดลอง) รับเข้า QC ${c.code} · ${qtyLine(m.good, m.bad)}`
    : `✅ (ทดลอง) บันทึก QC + เปิดขาย ${c.code} · ${qtyLine(m.good, m.bad)}`;
  await reply([{ type: "text", text: `${head}\n🧪 ไม่ได้แตะสต็อกจริง · ดูได้ที่แท็บ "ทดลอง" ${pageLink()}?tab=trial\nพิมพ์ "ยกเลิก" ภายใน ${ONLINE_RECEIVE_LINE_MINUTES} นาทีเพื่อลองย้อน`, quickReply: undoQuick(s.id) }]);
}
