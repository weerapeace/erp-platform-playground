/**
 * หน้าเล็ก "รับของเข้า" ในไลน์ (LIFF /a?orl=<sid>) — เจ้าของเลือก 2026-12-19: บอทตอบการ์ดเดียว "จัดการ ›" แล้วจัดการที่หน้านี้
 *   ไม่ใช้การล็อกอินเว็บ: ทุกคำขอมี id_token ของ LINE → ตรวจกับ LINE → บัญชี ERP ที่ผูกไลน์ (ไม่ผูก = gate)
 *   คนกด = คนทำรายการ (ลงชื่อในใบรับ) · สิทธิ์เหมือนบอท: qc.receive (ทดลองไม่ต้อง ถ้าตั้งไว้) · เปิดขาย = stock.adjust
 *   บันทึกใช้ตัวกลางเดิม (qcReceiveToOnline / trialReceive) · ย้อนได้ภายในเวลาที่ตั้ง (undoQcReceive / trialClear)
 *   สรุปเข้ากลุ่ม = หน้าเว็บส่งในชื่อพนักงานเอง (liff.sendMessages · ไม่กินโควตาบอท) — server แค่คืนข้อความ
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { APPROVE_CHANNEL_ID } from "@/lib/approval-token";
import { verifyLineIdToken } from "@/lib/line-employee-portal-db";
import { resolveLineErpUser } from "@/lib/line-erp-user-server";
import { putLineImage } from "@/lib/line-intake";
import type { QcBad } from "@/lib/online-receive";
import { qcReceiveToOnline, undoQcReceive, trialReceive, trialClear } from "@/lib/online-receive-server";
import { ONLINE_RECEIVE_LINE_FOLDER, qtyLine } from "@/lib/online-receive-line";
import { fillMsg, type OrlSettings } from "@/lib/online-receive-line-settings";
import { TABLE, canUser, lineImg, loadOrlSettings, loadSession, logEvent, moveStep, onlineQty, type Session } from "@/lib/online-receive-line-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type OrlMiniGate = "not_linked" | "wait_hr" | "blocked";
export type OrlMiniCtx = { admin: Admin; userId: string; name: string; lineUserId: string; cfg: OrlSettings };
const OPEN: Session["step"][] = ["pick", "confirm_qc", "confirm_online", "need_qty"];
/** ลิงก์ใช้ได้นานแค่ไหนหลังพิมพ์ (นาที) — ไม่น้อยกว่า 60 */
const linkMinutes = (cfg: OrlSettings) => Math.max(60, cfg.undo_minutes);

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
};

function buildView(s: Session, cfg: OrlSettings, me: string, can: { receive: boolean; sell: boolean }, online: number | null): OrlMiniView {
  const chosen = chosenOf(s);
  return {
    sid: s.id, step: s.step, is_trial: s.is_trial, sender: s.sender_name, me,
    candidates: s.candidates.map((x) => ({ mo_id: x.mo_id, mo_no: x.mo_no, code: x.code, name: x.name, waiting: x.waiting, image: lineImg(x), sample: !!x.sample })),
    mo_id: chosen?.mo_id ?? null, good: s.good, bad: s.bad, attachments: s.attachments.length, can,
    expired: OPEN.includes(s.step) && Date.now() - Date.parse(s.updated_at) > linkMinutes(cfg) * 60_000,
    undo_until: s.step === "done" && s.receipt_id ? new Date(Date.parse(s.updated_at) + cfg.undo_minutes * 60_000).toISOString() : null,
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
  const [p, online] = await Promise.all([perms(c, s), chosen && !chosen.sample ? onlineQty(c.admin, chosen.code) : Promise.resolve(null)]);
  return { ok: true, view: buildView(s, c.cfg, c.name, p, online) };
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
  return { ok: true, summary, undo_until: new Date(Date.parse(now) + c.cfg.undo_minutes * 60_000).toISOString() };
}

export async function orlMiniUndo(c: OrlMiniCtx, sid: string): Promise<{ ok: true; summary: string } | Fail> {
  const s = await loadSession(c.admin, sid);
  if (!s || s.step !== "done" || !s.receipt_id) return fail(409, "ไม่มีรายการให้ย้อน");
  if (Date.now() - Date.parse(s.updated_at) > c.cfg.undo_minutes * 60_000) return fail(410, `เกิน ${c.cfg.undo_minutes} นาทีแล้ว — ย้อนที่หน้าเว็บ แท็บ "รับแล้ว"`);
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
