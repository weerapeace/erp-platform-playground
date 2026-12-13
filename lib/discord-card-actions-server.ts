/**
 * 💬 ปุ่มในการ์ด Discord ของตัวแก้การ์ดกลาง (ฝั่งเซิร์ฟเวอร์ · เรียกจาก app/api/discord/interactions · custom_id "fc:" / "fcm:")
 *   ยืนยัน  "fc:c:<doc>:<id>:<status>" → เปลี่ยนสถานะผ่านประตูเดิม (CHAIN_RPC ผ่าน erp_rpc_as_user ในนามคนกด → ฐานข้อมูลเช็กสิทธิ์เอง)
 *   รับทราบ "fc:a:<doc>:<id>"          → จดว่าใครรับทราบ
 *   ตอบกลับ "fc:r:<doc>:<id>"          → เด้งกล่องพิมพ์ → "fcm:<doc>:<id>" → ลงช่องความเห็นของใบ (ถ้าใบมี) + จด
 *   ทุกปุ่มต้องผูกบัญชี Discord กับ ERP (erp_discord_links) · ลง audit (via discord) · แก้การ์ดเดิมเป็น "✓ ยืนยันโดย X เวลา"
 *   ห้ามแก้สถานะตรง ๆ — ผ่านประตูเท่านั้น (กติกา /master/automation)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { rpcAsUser, type AsUserFn } from "@/lib/rpc-as-user";
import { CHAIN_RPC, CHAIN_DOCS, NOTE_DOCS, chainTarget, isChainDoc } from "@/lib/automation-chain";
import { EV_DOCS, docNo, evStatusLabel, type EvDoc } from "@/lib/doc-events";
import { cardAfterAction, replyModalId, thaiStamp, type CardEmbed } from "@/lib/discord-card";

type Admin = ReturnType<typeof supabaseAdmin>;
type Me = { id: string; name: string };
export type CardMsg = { content?: string; embeds?: CardEmbed[]; components?: { type: number; components: Record<string, unknown>[] }[] };
export type CardResult = { ok: true; edit: ReturnType<typeof cardAfterAction>; note?: string } | { ok: false; error: string };

const EPH = "บัญชี ERP ของคุณ";
/** ข้อความผิดพลาดภาษาคน (ไม่โชว์ error ดิบของฐานข้อมูล) */
export function gateErrorText(raw: string): string {
  const s = raw.toLowerCase();
  if (/permission|สิทธิ์|not allowed|forbidden|denied/.test(s)) return `${EPH}ไม่มีสิทธิ์เปลี่ยนสถานะเอกสารนี้ — ติดต่อแอดมิน`;
  if (/status|สถานะ|transition|invalid/.test(s)) return "เปลี่ยนสถานะจากสถานะตอนนี้ไม่ได้ (อาจมีคนเปลี่ยนไปแล้ว) — เปิดเอกสารดูในระบบ";
  if (/lock|ล็อก|printed/.test(s)) return "เอกสารนี้ถูกล็อกแล้ว (พิมพ์ไปแล้ว) — แก้ในระบบ";
  return "เปลี่ยนสถานะไม่สำเร็จ — ลองเปิดเอกสารในระบบ";
}

async function docRow(admin: Admin, doc: EvDoc, id: string): Promise<Record<string, unknown> | null> {
  const { data } = await admin.from(EV_DOCS[doc].table).select("*").eq("id", id).maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

/** ยืนยัน = เปลี่ยนสถานะผ่านประตูเดิม */
export async function confirmFromCard(admin: Admin, me: Me, doc: EvDoc, id: string, status: string, msg: CardMsg): Promise<CardResult> {
  const fn = isChainDoc(doc) ? CHAIN_RPC[doc] : undefined, tg = isChainDoc(doc) ? chainTarget(doc, status) : undefined;
  if (!fn || !tg) return { ok: false, error: "ปุ่มยืนยันนี้ใช้กับเอกสารชนิดนี้ไม่ได้แล้ว" };
  const row = await docRow(admin, doc, id);
  if (!row) return { ok: false, error: "ไม่พบเอกสารนี้แล้ว (อาจถูกลบ)" };
  const label = isChainDoc(doc) ? CHAIN_DOCS[doc].statuses[status]?.th ?? status : status;
  const before = String(row.status ?? "");
  if (before === status) return { ok: false, error: `เอกสารนี้เป็น “${label}” อยู่แล้ว` };
  if (!tg.from.includes(before)) return { ok: false, error: `เปลี่ยนจาก “${evStatusLabel(before)}” เป็น “${label}” ไม่ได้ — เปิดเอกสารดูในระบบ` };
  const { error } = await rpcAsUser(admin, me.id)(fn as AsUserFn, { p_id: id, p_action: tg.action, p_actor: `${me.name} (Discord)`.slice(0, 120), p_reason: tg.reason ? "ยืนยันจากการ์ด Discord" : null });
  if (error) return { ok: false, error: gateErrorText(error.message) };
  await writeAudit(admin, {
    action: "discord_card.confirm", entityType: EV_DOCS[doc].table, entityId: id, actorId: me.id, actorName: `${me.name} (Discord)`,
    metadata: { via: "discord", doc, no: docNo(doc, row), field: "status", old_value: before, new_value: status, gate: fn, changes: { status: { old: before, new: status } } },
  });
  return { ok: true, edit: cardAfterAction(msg, `✓ ยืนยัน → ${label} โดย ${me.name} · ${thaiStamp()}`, "fc:c:") };
}

/** รับทราบ */
export async function ackFromCard(admin: Admin, me: Me, doc: EvDoc, id: string, msg: CardMsg): Promise<CardResult> {
  const row = await docRow(admin, doc, id);
  await writeAudit(admin, { action: "discord_card.ack", entityType: EV_DOCS[doc].table, entityId: id, actorId: me.id, actorName: `${me.name} (Discord)`, metadata: { via: "discord", doc, no: row ? docNo(doc, row) : null } });
  return { ok: true, edit: cardAfterAction(msg, `👍 รับทราบโดย ${me.name} · ${thaiStamp()}`) };
}

/** กล่องพิมพ์ตอบกลับ (Discord modal) */
export function replyModal(doc: EvDoc, id: string) {
  return {
    custom_id: replyModalId(doc, id), title: "ตอบกลับ",
    components: [{ type: 1, components: [{ type: 4, custom_id: "text", style: 2, label: NOTE_DOCS[doc] ? "ข้อความ (ลงช่องความเห็นของเอกสารด้วย)" : "ข้อความ", required: true, max_length: 500 }] }],
  };
}

/** ส่งกล่องตอบกลับ → ลงความเห็นของใบ (ถ้าใบมีช่องความเห็น) + จด + ต่อท้ายการ์ด */
export async function replyFromCard(admin: Admin, me: Me, doc: EvDoc, id: string, text: string, msg: CardMsg): Promise<CardResult> {
  const body = text.trim().slice(0, 500);
  if (!body) return { ok: false, error: "ยังไม่ได้พิมพ์ข้อความ" };
  const spec = NOTE_DOCS[doc];
  let comment: string | null = null, note: string | undefined;
  if (spec) {
    const row: Record<string, unknown> = { [spec.idCol]: id, body: `💬 (Discord) ${body}`, ...(spec.extra ?? {}) };
    if (doc === "ds") Object.assign(row, { created_by: me.id, source: "staff" });
    if (doc === "task") Object.assign(row, { author_id: me.id, author_name: `${me.name} (Discord)` });
    if (doc === "pt") Object.assign(row, { user_id: me.id });
    const { data, error } = await admin.from(spec.table).insert(row).select("id").single();
    if (error || !data) note = "ลงช่องความเห็นของเอกสารไม่สำเร็จ — ข้อความอยู่ในการ์ดนี้แล้ว";
    else comment = String((data as { id: string }).id);
  }
  await writeAudit(admin, { action: "discord_card.reply", entityType: EV_DOCS[doc].table, entityId: id, actorId: me.id, actorName: `${me.name} (Discord)`, metadata: { via: "discord", doc, text: body, comment_id: comment, table: spec?.table ?? null } });
  return { ok: true, edit: cardAfterAction(msg, `💬 ${me.name}: ${body.replace(/\s+/g, " ").slice(0, 200)} · ${thaiStamp()}`), ...(note ? { note } : {}) };
}
