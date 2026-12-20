/**
 * หน้าเล็ก "รับของเข้า" ในไลน์ (LIFF /a?orl=<sid>) — เจ้าของเลือก 2026-12-19: บอทตอบการ์ดเดียว "จัดการ ›" แล้วจัดการที่หน้านี้
 *   ไม่ใช้การล็อกอินเว็บ: ทุกคำขอมี id_token ของ LINE → ตรวจกับ LINE → บัญชี ERP ที่ผูกไลน์ (ไม่ผูก = gate)
 *   คนกด = คนทำรายการ (ลงชื่อในใบรับ) · สิทธิ์เหมือนบอท: qc.receive (ทดลองไม่ต้อง ถ้าตั้งไว้) · เปิดขาย = stock.adjust
 *   บันทึกใช้ตัวกลางเดิม (qcReceiveToOnline / trialReceive) · ย้อนได้ภายในเวลาที่ตั้ง (undoQcReceive / trialClear)
 *   สรุปเข้ากลุ่ม = หน้าเว็บส่งในชื่อพนักงานเอง (liff.sendMessages · ไม่กินโควตาบอท) — server แค่คืนข้อความ
 *   แก้หลังบันทึก (เจ้าของเลือก 2026-12-20): เพิ่ม / ลด / เปลี่ยนรหัส / ย้อนทั้งใบ — เฉพาะคนที่ลงรายการ · ถึงเที่ยงคืน (ตั้งได้) · ตัวกลาง lib/online-receive-edit
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { APPROVE_CHANNEL_ID } from "@/lib/approval-token";
import { verifyLineIdToken } from "@/lib/line-employee-portal-db";
import { resolveLineErpUser } from "@/lib/line-erp-user-server";
import { putLineImage } from "@/lib/line-intake";
import type { QcBad } from "@/lib/online-receive";
import { qcReceiveToOnline, undoQcReceive, trialReceive, trialClear } from "@/lib/online-receive-server";
import { ONLINE_RECEIVE_LINE_FOLDER, qtyLine, findCandidates, type LineCandidate, type OrlEditCommand } from "@/lib/online-receive-line";
import { fillMsg, orlEditUntil, orlLinkMinutes, orlOffHoursText, type OrlSettings } from "@/lib/online-receive-line-settings";
import { TABLE, asSession, canUser, editWindowMs, lineImg, orlAllowedNow, loadOrlSettings, loadSession, logEvent, moveStep, onlineQty, loadLineCandidates, loadSampleCandidates, orlMiniUrl, type Session } from "@/lib/online-receive-line-server";
import { appBaseUrl } from "@/lib/app-url";
import { loadReceiptInfo, reduceLimit, editAdd, editReduce, editMove, type EditResult } from "@/lib/online-receive-edit";

type Admin = ReturnType<typeof supabaseAdmin>;
export type OrlMiniGate = "not_linked" | "wait_hr" | "blocked";
export type OrlMiniCtx = { admin: Admin; userId: string; name: string; lineUserId: string; cfg: OrlSettings };
const OPEN: Session["step"][] = ["pick", "confirm_qc", "confirm_online", "need_qty"];
/** ลิงก์ใช้ได้นานแค่ไหนหลังพิมพ์ (นาที) — ตั้งได้ในหมวดเวลา (ไม่น้อยกว่าเวลายกเลิก) */
const linkMinutes = (cfg: OrlSettings) => orlLinkMinutes(cfg);

export async function orlMiniAuth(admin: Admin, idToken: unknown): Promise<{ ok: true; ctx: OrlMiniCtx } | { ok: false; gate: OrlMiniGate }> {
  const cfgP = loadOrlSettings(admin).then((x) => x.current);
  cfgP.catch(() => undefined);
  const prof = await verifyLineIdToken(idToken, undefined, APPROVE_CHANNEL_ID);
  const lineUserId = String(prof.sub ?? "");
  const [r, cfg] = await Promise.all([resolveLineErpUser(admin, lineUserId), cfgP]);
  if (!r.ok) return { ok: false, gate: r.gate === "wait_hr" ? "wait_hr" : r.gate === "blocked" ? "blocked" : "not_linked" };
  return { ok: true, ctx: { admin, userId: r.user.userId, name: r.user.name, lineUserId, cfg } };
}

type Fail = { ok: false; status: number; error: string };
const fail = (status: number, error: string): Fail => ({ ok: false, status, error });

/** สิทธิ์ของคนกด: รับ QC ได้ไหม · เปิดขายได้ไหม */
async function perms(c: OrlMiniCtx, s: Session) {
  if (s.is_trial) return { receive: c.cfg.trial_no_perm || await canUser(c.admin, c.userId, "qc.receive"), sell: true };
  const [receive, sell] = await Promise.all([canUser(c.admin, c.userId, "qc.receive"), canUser(c.admin, c.userId, "stock.adjust")]);
  return { receive, sell };
}

export type OrlMiniView = {
  sid: string; step: Session["step"]; is_trial: boolean; sender: string | null; me: string;
  candidates: { mo_id: string; mo_no: string; code: string; name: string; waiting: number; image: string | null; sample: boolean }[];
  mo_id: string | null; good: number; bad: QcBad[]; attachments: number;
  can: { receive: boolean; sell: boolean }; expired: boolean; undo_until: string | null; online: number | null;
  /** หลังบันทึก: แก้ได้ไหม (มีเฉพาะตอนยืนยันไลน์แล้ว) */
  edit?: OrlMiniEdit | null;
};
export type OrlMiniEdit = {
  receipt_id: string; until: string; can: boolean; why: string | null;
  code: string; name: string; mo_no: string; qty: number; bad: number; presale: boolean; to_online: boolean;
  max_reduce: number; why_reduce: string | null; edits: { kind: string; from: number; to: number; to_code?: string; at: string }[];
};
export type OrlMiniCand = OrlMiniView["candidates"][number];
const candOut = (x: LineCandidate): OrlMiniCand => ({ mo_id: x.mo_id, mo_no: x.mo_no, code: x.code, name: x.name, waiting: x.waiting, image: lineImg(x), sample: !!x.sample });

function buildView(s: Session, cfg: OrlSettings, me: string, can: { receive: boolean; sell: boolean }, online: number | null): OrlMiniView {
  const chosen = chosenOf(s);
  return {
    sid: s.id, step: s.step, is_trial: s.is_trial, sender: s.sender_name, me,
    candidates: s.candidates.map(candOut),
    mo_id: chosen?.mo_id ?? null, good: s.good, bad: s.bad, attachments: s.attachments.length, can,
    expired: OPEN.includes(s.step) && Date.now() - Date.parse(s.updated_at) > linkMinutes(cfg) * 60_000,
    undo_until: s.step === "done" && s.receipt_id ? new Date(orlEditUntil(s.updated_at, cfg)).toISOString() : null,
    online,
  };
}
const chosenOf = (s: Session) => s.candidates.find((x) => x.mo_id === s.mo_id) ?? (s.candidates.length === 1 ? s.candidates[0] : null);

/** ดูก่อนยืนยันไลน์ (ให้หน้าขึ้นไว) — รหัสรายการเป็น uuid สุ่ม เดาไม่ได้ · คืนแค่สินค้า/จำนวน ไม่มีสิทธิ์ ไม่มีสต็อก · บันทึกยังต้องยืนยันไลน์เสมอ */
export async function orlMiniPeek(admin: Admin, sid: string): Promise<{ ok: true; view: OrlMiniView } | Fail> {
  const [s, cfg] = await Promise.all([loadSession(admin, sid), loadOrlSettings(admin).then((x) => x.current)]);
  if (!s) return fail(404, "ไม่พบรายการนี้ — พิมพ์ในกลุ่มใหม่ได้เลย");
  return { ok: true, view: buildView(s, cfg, "", { receive: false, sell: false }, null) };
}

export async function orlMiniLoad(c: OrlMiniCtx, sid: string): Promise<{ ok: true; view: OrlMiniView } | Fail> {
  const s = await loadSession(c.admin, sid);
  if (!s) return fail(404, "ไม่พบรายการนี้ — พิมพ์ในกลุ่มใหม่ได้เลย");
  const chosen = chosenOf(s);
  const [p, online, edit] = await Promise.all([perms(c, s), chosen && !chosen.sample ? onlineQty(c.admin, chosen.code) : Promise.resolve(null), editInfo(c, s)]);
  const view = buildView(s, c.cfg, c.name, p, online);
  if (edit) { view.edit = edit; view.undo_until = edit.until; }
  return { ok: true, view };
}

/** แก้หลังบันทึกได้ไหม: เฉพาะคนที่พิมพ์/คนที่บันทึก · ภายในเวลาแก้ · สิทธิ์เหมือนตอนบันทึก */
async function editInfo(c: OrlMiniCtx, s: Session): Promise<OrlMiniEdit | null> {
  if (s.step !== "done" || !s.receipt_id) return null;
  const r = await loadReceiptInfo(c.admin, s.receipt_id).catch(() => null);
  if (!r) return null;
  const until = orlEditUntil(r.at, c.cfg);
  const open = !r.undone && Date.now() < until;
  const mine = s.line_user_id === c.lineUserId || (!!r.actor_id && r.actor_id === c.userId);
  const [p, lim] = await Promise.all([perms(c, s), reduceLimit(c.admin, r)]);
  const can = open && mine && p.receive && (s.is_trial || !r.meta.online_moved || p.sell);
  const why = r.undone ? "ใบนี้ย้อนไปแล้ว" : !open ? "เลยเวลาแก้ในไลน์แล้ว — หัวหน้าแก้ได้ที่หน้าเว็บ แท็บ \"รับแล้ว\""
    : !mine ? "แก้ได้เฉพาะคนที่ลงรายการนี้ — หัวหน้าแก้ได้ที่หน้าเว็บ แท็บ \"รับแล้ว\"" : !can ? "ยังไม่มีสิทธิ์แก้ (ต้องมีสิทธิ์รับ QC + ปรับสต็อก)" : null;
  const m = r.meta;
  return {
    receipt_id: r.id, until: new Date(until).toISOString(), can, why,
    code: m.sku, name: m.name, mo_no: m.mo_no, qty: m.online_moved || m.good, bad: m.bad.reduce((x, b) => x + b.qty, 0), presale: !!m.presale, to_online: !!m.online_moved || m.to_online,
    max_reduce: lim.max, why_reduce: lim.why,
    edits: (m.edits ?? []).map((e) => ({ kind: e.kind, from: e.from, to: e.to, to_code: e.to_code, at: e.at })),
  };
}

/** ค้นตัวสำหรับ "เปลี่ยนรหัส" (ใบสั่งงานที่รอ QC · ทดลอง = รวมใบตัวอย่าง) */
export async function orlMiniSearch(c: OrlMiniCtx, sid: string, q: string): Promise<{ ok: true; list: OrlMiniCand[] } | Fail> {
  const s = await loadSession(c.admin, sid);
  if (!s) return fail(404, "ไม่พบรายการนี้");
  const pool = await movePool(c, s);
  return { ok: true, list: findCandidates(q, pool, 8).list.filter((x) => x.mo_id !== s.mo_id).map(candOut) };
}
const movePool = async (c: OrlMiniCtx, s: Session) => [...(s.is_trial ? await loadSampleCandidates(c.admin, c.cfg.sample_count) : []), ...await loadLineCandidates(c.admin)];

/** แก้หลังบันทึก: kind = add (เพิ่ม) · reduce (ลด) · move (เปลี่ยนรหัส → to_mo_id) → ข้อความสรุปให้พนักงานส่งเข้ากลุ่ม */
export async function orlMiniEdit(c: OrlMiniCtx, sid: string, body: Record<string, unknown>): Promise<{ ok: true; summary: string; view: OrlMiniView } | Fail> {
  const s = await loadSession(c.admin, sid);
  if (!s || s.step !== "done" || !s.receipt_id) return fail(409, "รายการนี้ยังไม่ได้บันทึก หรือย้อนไปแล้ว");
  const info = await editInfo(c, s);
  if (!info?.can) return fail(403, info?.why ?? "แก้ไม่ได้");
  const r = await orlApplyEdit(c, s, body);
  if (!r.ok) return r;
  const v = await orlMiniLoad(c, sid);
  if (!v.ok) return v;
  return { ok: true, summary: r.summary, view: v.view };
}

/** ลงมือแก้ + อัปเดตรายการในไลน์ + จดประวัติบอท (ใช้ร่วมกับคำพิมพ์ในกลุ่ม) */
export async function orlApplyEdit(c: OrlMiniCtx, s: Session, body: Record<string, unknown>): Promise<{ ok: true; summary: string; result: EditResult } | Fail> {
  const kind = String(body.kind ?? "");
  const actor = { id: c.userId, name: c.name };
  const rid = s.receipt_id as string;
  let res: EditResult;
  try {
    if (kind === "add") res = await editAdd(c.admin, actor, rid, Number(body.qty));
    else if (kind === "reduce") res = await editReduce(c.admin, actor, rid, Number(body.qty));
    else if (kind === "move") {
      const to = (await movePool(c, s)).find((x) => x.mo_id === String(body.to_mo_id ?? ""));
      if (!to) return fail(400, "เลือกรหัสที่ถูกก่อน (ต้องเป็นใบสั่งงานที่รอ QC)");
      res = await editMove(c.admin, actor, rid, to, body.qty == null ? undefined : Number(body.qty));
      const cands = [to, ...s.candidates.filter((x) => x.mo_id !== to.mo_id)].slice(0, 10);
      await c.admin.from(TABLE).update({ receipt_id: res.receipt_id, mo_id: to.mo_id, candidates: cands, good: res.meta.good }).eq("id", s.id);
    } else return fail(400, "ไม่รู้จักการแก้นี้");
  } catch (e) { return fail(400, (e as Error).message || "แก้ไม่สำเร็จ"); }
  if (kind !== "move") await c.admin.from(TABLE).update({ good: res.meta.good }).eq("id", s.id);
  const pre = s.is_trial ? "(ทดลอง) " : "";
  const summary = (kind === "move"
    ? `${pre}${fillMsg(c.cfg.msgs.moved, { รหัสเดิม: res.from_code ?? "", รหัส: res.code, จำนวน: res.to })}`
    : `${pre}${fillMsg(c.cfg.msgs.edited, { รหัส: res.code, เดิม: res.from, ใหม่: res.to })}`) + (res.problems.length ? `\n⚠️ ${res.problems.slice(0, 2).join(" · ")}` : "");
  await logEvent(c.admin, { source: { groupId: s.line_group_id, userId: c.lineUserId } }, { text: summary.slice(0, 200), trial: s.is_trial, outcome: "edit", name: c.name, detail: kind });
  return { ok: true, summary: summary.slice(0, 900), result: res };
}

const cleanBad = (v: unknown): QcBad[] => (Array.isArray(v) ? v : []).slice(0, 10).map((b) => {
  const o = (b ?? {}) as Record<string, unknown>;
  return { reason: String(o.reason ?? "").trim().slice(0, 80) || "ไม่ระบุ", qty: Math.max(0, Math.floor(Number(o.qty) || 0)) };
}).filter((b) => b.qty > 0);

/** บันทึก (mode: o = เปิดขายเลย / มีของเสีย = QC+เปิดขาย · c = ตรวจแล้ว ดีหมด · k = รับเข้า QC อย่างเดียว) → คืนข้อความสรุปให้พนักงานส่งเข้ากลุ่ม */
export async function orlMiniSave(c: OrlMiniCtx, sid: string, body: Record<string, unknown>): Promise<{ ok: true; summary: string; undo_until: string } | Fail> {
  const [s, p] = await Promise.all([loadSession(c.admin, sid), perms(c, { is_trial: false } as Session)]);
  if (!s) return fail(404, "ไม่พบรายการนี้");
  if (!OPEN.includes(s.step)) return fail(409, s.step === "done" ? "รายการนี้บันทึกไปแล้ว" : "รายการนี้ปิดไปแล้ว — พิมพ์ในกลุ่มใหม่ได้เลย");
  if (Date.now() - Date.parse(s.updated_at) > linkMinutes(c.cfg) * 60_000) return fail(410, "ลิงก์หมดเวลาแล้ว — พิมพ์ในกลุ่มใหม่ได้เลย");
  const cand = s.candidates.find((x) => x.mo_id === String(body.mo_id ?? ""));
  if (!cand) return fail(400, "เลือกสินค้าก่อน");
  const op = body.mode === "c" || body.mode === "k" ? body.mode : "o";
  const good = Math.max(0, Math.floor(Number(body.good) || 0));
  const bad = op === "c" ? [] : cleanBad(body.bad);
  if (good + bad.reduce((x, b) => x + b.qty, 0) < 1) return fail(400, "ใส่จำนวนอย่างน้อย 1 ชิ้น");
  if (s.is_trial) Object.assign(p, await perms(c, s));
  if (!p.receive) return fail(403, `${c.name} ยังไม่มีสิทธิ์รับของเข้า QC — ขอสิทธิ์จากหัวหน้าก่อน`);
  if (op !== "k" && !p.sell) return fail(403, `${c.name} ยังไม่มีสิทธิ์ปรับสต็อก (เปิดขาย) — กด "QC อย่างเดียว" หรือให้หัวหน้าทำ`);
  const presale = op === "o" && !bad.length;
  if (!(await moveStep(c.admin, s.id, s.step, { step: "done", mo_id: cand.mo_id, good, bad }))) return fail(409, "มีคนบันทึกรายการนี้ไปแล้ว");
  const actor = { id: c.userId, name: c.name };
  let receiptId: string | null; let goodOut: number; let qtyText: string;
  try {
    if (s.is_trial) {
      const r = await trialReceive(c.admin, actor, {
        mo: { mo_id: cand.mo_id, mo_no: cand.mo_no, code: cand.code, name: cand.name, sample: cand.sample },
        good, bad, to_online: op !== "k", presale, source: "line", attachments: s.attachments,
      });
      receiptId = r.receipt_id; goodOut = r.meta.online_moved || r.meta.good; qtyText = qtyLine(r.meta.good, r.meta.bad);
    } else {
      const r = await qcReceiveToOnline(c.admin, actor, { mo_id: cand.mo_id, good, bad, to_online: op !== "k", source: "line", attachments: s.attachments, presale });
      receiptId = r.receipt_id; goodOut = presale ? r.meta.online_moved : r.meta.good; qtyText = qtyLine(r.meta.good, r.meta.bad);
    }
  } catch (e) {
    await c.admin.from(TABLE).update({ step: s.step }).eq("id", s.id);
    return fail(400, (e as Error).message || "บันทึกไม่สำเร็จ");
  }
  const now = new Date().toISOString();
  await c.admin.from(TABLE).update({ receipt_id: receiptId, updated_at: now }).eq("id", s.id);
  const tpl = presale ? c.cfg.msgs.done_presale : op === "k" ? c.cfg.msgs.done_qc_only : c.cfg.msgs.done_qc_sale;
  const summary = `${s.is_trial ? "(ทดลอง) " : ""}${fillMsg(tpl, { รหัส: cand.code, ดี: goodOut, จำนวน: qtyText })}`.slice(0, 900);
  await logEvent(c.admin, { source: { groupId: s.line_group_id, userId: c.lineUserId } }, { text: `${cand.code} ${qtyText}`, trial: s.is_trial, outcome: "saved", name: c.name, detail: `หน้าเล็ก · ${op === "k" ? "QC" : presale ? "presale" : "qc+sale"}` });
  return { ok: true, summary, undo_until: new Date(orlEditUntil(now, c.cfg)).toISOString() };
}

export async function orlMiniUndo(c: OrlMiniCtx, sid: string): Promise<{ ok: true; summary: string } | Fail> {
  const s = await loadSession(c.admin, sid);
  if (!s || s.step !== "done" || !s.receipt_id) return fail(409, "ไม่มีรายการให้ย้อน");
  const info = await editInfo(c, s);
  if (info && !info.can && info.why && !info.why.startsWith("ยังไม่มีสิทธิ์")) return fail(410, info.why.replace("แก้", "ย้อน"));
  const code = s.candidates.find((x) => x.mo_id === s.mo_id)?.code ?? "";
  if (!s.is_trial && !(await canUser(c.admin, c.userId, "stock.adjust"))) return fail(403, "ย้อนต้องมีสิทธิ์ปรับสต็อก — ให้หัวหน้าย้อนที่หน้าเว็บ");
  if (!(await moveStep(c.admin, s.id, "done", { step: "undone" }))) return fail(409, "รายการนี้ย้อนไปแล้ว");
  try {
    if (s.is_trial) await trialClear(c.admin, [s.receipt_id]);
    else { const u = await undoQcReceive(c.admin, { id: c.userId, name: c.name }, s.receipt_id); if (!u.ok) throw new Error(u.problems.join(" · ") || "ย้อนไม่สำเร็จ"); }
  } catch (e) {
    await c.admin.from(TABLE).update({ step: "done" }).eq("id", s.id);
    return fail(400, (e as Error).message || "ย้อนไม่สำเร็จ");
  }
  await logEvent(c.admin, { source: { groupId: s.line_group_id, userId: c.lineUserId } }, { text: code, trial: s.is_trial, outcome: "undo", name: c.name, detail: "หน้าเล็ก" });
  return { ok: true, summary: `${s.is_trial ? "(ทดลอง) " : ""}${fillMsg(c.cfg.msgs.undone, { รหัส: code })}` };
}

/** ลิงก์หมดเวลา → "ขอลิงก์ใหม่" (ข้อเสนอ 3 · 2026-12-20): นับเวลาใหม่ให้รายการที่ยังค้าง · ต้องรับ QC ได้ + อยู่ในเวลาที่บอทตอบ (หัวหน้า/แอดมินผ่านได้ตามตั้ง) */
export async function orlMiniRenew(c: OrlMiniCtx, sid: string): Promise<{ ok: true } | Fail> {
  const s = await loadSession(c.admin, sid);
  if (!s) return fail(404, "ไม่พบรายการนี้ — พิมพ์ในกลุ่มใหม่ได้เลย");
  if (!OPEN.includes(s.step)) return fail(409, s.step === "done" ? "รายการนี้บันทึกไปแล้ว" : "รายการนี้ปิดไปแล้ว — พิมพ์ในกลุ่มใหม่ได้เลย");
  if (!(await perms(c, s)).receive) return fail(403, "ยังไม่มีสิทธิ์รับของเข้า QC");
  if (!(await orlAllowedNow(c.admin, c.cfg, c.userId))) return fail(403, orlOffHoursText(c.cfg));
  if (!(await moveStep(c.admin, s.id, s.step, {}))) return fail(409, "รายการเปลี่ยนไปแล้ว — เปิดใหม่อีกครั้ง");
  await logEvent(c.admin, { source: { groupId: s.line_group_id, userId: c.lineUserId } }, { text: s.candidates.map((x) => x.code).join(", ").slice(0, 100), trial: s.is_trial, outcome: "renew", name: c.name, detail: "หน้าเล็ก" });
  return { ok: true };
}

/** แนบรูปเข้ารายการ (ก่อนหรือหลังบันทึก) */
export async function orlMiniPhoto(c: OrlMiniCtx, sid: string, file: { bytes: Uint8Array; type: string }): Promise<{ ok: true; count: number } | Fail> {
  const s = await loadSession(c.admin, sid);
  if (!s || s.step === "cancelled" || s.step === "undone") return fail(404, "ไม่พบรายการนี้");
  if (s.attachments.length >= 20) return fail(400, "แนบได้สูงสุด 20 รูป");
  if (!/^image\//.test(file.type) || file.bytes.length > 10 * 1024 * 1024) return fail(400, "แนบได้เฉพาะรูป ไม่เกิน 10MB");
  const key = await putLineImage(ONLINE_RECEIVE_LINE_FOLDER, file.bytes, file.type);
  const attachments = [...s.attachments, key];
  await c.admin.from(TABLE).update({ attachments }).eq("id", s.id);
  if (s.receipt_id) {
    const { data: a } = await c.admin.from("audit_logs").select("metadata").eq("id", s.receipt_id).maybeSingle();
    if (a) await c.admin.from("audit_logs").update({ metadata: { ...((a.metadata ?? {}) as Record<string, unknown>), attachments } }).eq("id", s.receipt_id);
  }
  return { ok: true, count: attachments.length };
}

/**
 * คำพิมพ์แก้ในกลุ่ม (เจ้าของเลือก 2026-12-20 ข้อ 6) — ตอบด้วย reply token (ฟรี ไม่กินโควตา)
 *   หาเฉพาะใบของคนพิมพ์ในกลุ่มนี้ที่ยังอยู่ในเวลาแก้ · ไม่เจอใบเลย = เงียบ (คืน false ให้บอทอ่านแบบปกติต่อ)
 *   ย้ายรหัส: เจอตัวใหม่ชัด 1 ตัว = ย้ายเลย · ไม่ชัด = ส่งลิงก์หน้าเล็กให้เลือก
 */
export async function orlHandleEditText(admin: Admin, src: { groupId: string; userId: string }, cmd: OrlEditCommand, cfg: OrlSettings, reply: (m: Record<string, unknown>[]) => Promise<void>): Promise<boolean> {
  const since = new Date(Date.now() - editWindowMs(cfg)).toISOString();
  const { data, error } = await admin.from(TABLE).select("*").eq("line_group_id", src.groupId).eq("line_user_id", src.userId).eq("step", "done")
    .not("receipt_id", "is", null).gte("updated_at", since).order("updated_at", { ascending: false }).limit(20);
  if (error) throw new Error(error.message);
  const list = ((data ?? []) as Record<string, unknown>[]).map(asSession).filter((x) => orlEditUntil(x.updated_at, cfg) > Date.now());
  if (!list.length) return false;
  const ev = { source: src };
  if (cmd.kind === "set" && !cmd.code) {   // กันพิมพ์คุยทั่วไป "แก้ 3 ชิ้น" แล้วไปแก้ใบจริง — ต้องมีรหัสเสมอ
    await reply([{ type: "text", text: `ใส่รหัสด้วยค่ะ เช่น "แก้ ${chosenOf(list[0])?.code ?? "WK44"} ${cmd.qty}"` }]);
    return true;
  }
  let s: Session | undefined = list[0];
  if (cmd.code) {
    const chosen = list.map((x) => chosenOf(x)).filter((x): x is LineCandidate => !!x);
    const hit = findCandidates(cmd.code, chosen, 1).list[0];
    s = hit ? list.find((x) => chosenOf(x)?.mo_id === hit.mo_id) : undefined;
    if (!s) {
      await reply([{ type: "text", text: `ไม่เจอใบของคุณวันนี้ที่เป็น "${cmd.code}" ค่ะ — ใบที่แก้ได้: ${list.slice(0, 4).map((x) => chosenOf(x)?.code ?? "?").join(", ")}` }]);
      await logEvent(admin, ev, { outcome: "edit_no_match", detail: cmd.code });
      return true;
    }
  }
  const who = await resolveLineErpUser(admin, src.userId);
  if (!who.ok) { await reply([{ type: "text", text: fillMsg(cfg.msgs.not_linked, { ลิงก์ผูก: `${appBaseUrl()}/account/line` }) }]); return true; }
  const c: OrlMiniCtx = { admin, userId: who.user.userId, name: who.user.name, lineUserId: src.userId, cfg };
  const info = await editInfo(c, s);
  if (!info?.can) { await reply([{ type: "text", text: info?.why ?? "แก้ไม่ได้ค่ะ" }]); return true; }
  const manage = `${orlMiniUrl(s.id)}`;
  if (cmd.kind === "set") {
    if (cmd.qty === info.qty) { await reply([{ type: "text", text: `${info.code} เป็น ${info.qty} ชิ้นอยู่แล้วค่ะ` }]); return true; }
    if (cmd.qty < info.qty && info.qty - cmd.qty > info.max_reduce) {
      await reply([{ type: "text", text: `${info.code}: ${info.why_reduce ?? `ลดได้สูงสุด ${info.max_reduce} ชิ้น (เหลืออย่างน้อย ${info.qty - info.max_reduce})`}${info.max_reduce ? `\nลดได้ต่ำสุดถึง ${info.qty - info.max_reduce} ชิ้น` : ""}` }]);
      return true;
    }
    const r = await orlApplyEdit(c, s, { kind: cmd.qty > info.qty ? "add" : "reduce", qty: Math.abs(cmd.qty - info.qty) });
    await reply([{ type: "text", text: r.ok ? `${r.summary}\nแก้ต่อ/ย้อน: ${manage}` : `แก้ไม่สำเร็จ: ${r.error}` }]);
    return true;
  }
  const pool = (await movePool(c, s)).filter((x) => x.mo_id !== s!.mo_id);
  const f = findCandidates(cmd.to, pool, 5);
  if (f.confident && f.list[0]) {
    const r = await orlApplyEdit(c, s, { kind: "move", to_mo_id: f.list[0].mo_id });
    await reply([{ type: "text", text: r.ok ? `${r.summary}\nแก้ต่อ/ย้อน: ${manage}` : `ย้ายไม่สำเร็จ: ${r.error}` }]);
    return true;
  }
  await reply([{ type: "text", text: `${f.list.length ? `"${cmd.to}" มีหลายตัว` : `ไม่เจอ "${cmd.to}" ในใบที่รอ QC`} — เลือกรหัสที่ถูกในหน้าจัดการค่ะ\n${manage}&fix=move&to=${encodeURIComponent(cmd.to)}` }]);
  await logEvent(admin, ev, { outcome: "link", name: c.name, detail: `ย้าย → ${cmd.to}` });
  return true;
}
