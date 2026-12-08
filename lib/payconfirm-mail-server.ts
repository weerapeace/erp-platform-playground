/**
 * PayConfirm เฟส 2 — ดึงเมลแจ้งโอนจากธนาคารเข้าเป็นรายการ (ฝั่ง server เท่านั้น)
 *   อ่าน Gmail ผ่านการเชื่อม Gmail ของกลาง (lib/gmail-api · ตาราง gmail_connections · อ่านอย่างเดียว) — ไม่มีตัวดึงเมลแยก
 *   1 เมล = 1 แถว payment_matches (channel email · กันซ้ำด้วย mail_box + mail_message_id)
 *   อ่านยอด: รูปสลิปที่แนบมา → ตัวอ่านสลิปเดิม · ไม่มีรูป → ตัวอ่านธรรมดา (lib/payconfirm-mail) → ไม่ได้ยอด → AI อ่านข้อความ (cf.mail_read)
 *   เมลเงินเข้า → สถานะ incoming (แท็บแยก ไม่จับคู่ ไม่ตัด) · เมลเงินออก → หาคู่ + ตัดเองถ้าตรงชัด (เหมือนสลิป)
 *   ดึงอัตโนมัติ (สวิตช์ เริ่มปิด) = ต่อท้ายรอบ cron เดิม ทุก ~30 นาที — รอบอัตโนมัติไม่ตัดยอดเอง (API ต้นทางต้องการสิทธิ์ผู้ใช้) แค่หาคู่รอคนกด
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getGmailToken, gmailGetMessage, gmailGetMessageContent, gmailAttachmentBytes, gmailSearchAll, normEmail } from "@/lib/gmail-api";
import { aiAvailable, aiChat } from "@/lib/paid-services-server";
import { writeAuditFor } from "@/lib/audit";
import { RECORD_FILES_BUCKET } from "@/lib/record-files";
import { parseSlipAiText } from "@/lib/payconfirm";
import {
  cleanMailSettings, mailQuery, mailRange, bankOfSender, parseBankMail, mailBodyText, mailAiDirection, MAIL_READ_SYSTEM,
  type PayConfirmMailSettings, type MailRangePreset,
} from "@/lib/payconfirm-mail";
import { getRow, applySlipRead, ocrSlipFile, type ReadResult } from "@/lib/payconfirm-actions-server";

type Admin = SupabaseClient;
export const MAIL_SETTINGS_KEY = "payconfirm_mail_settings";
const MAIL_RUN_KEY = "payconfirm_mail_run";
const IMG_MAX = 8 * 1024 * 1024;
const AUTO_EVERY_MS = 28 * 60_000;

const todayBkk = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

async function readSetting(admin: Admin, key: string): Promise<unknown> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", key).maybeSingle();
  let raw: unknown = data?.sval ?? null;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = null; } }
  return raw;
}

export async function loadMailSettings(admin: Admin): Promise<PayConfirmMailSettings> {
  return cleanMailSettings(await readSetting(admin, MAIL_SETTINGS_KEY));
}

export async function saveMailSettings(admin: Admin, s: PayConfirmMailSettings): Promise<string | null> {
  const { error } = await admin.from("china_app_settings").upsert({ skey: MAIL_SETTINGS_KEY, sval: s, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  return error ? error.message : null;
}

export type MailRunInfo = { at: string; auto: boolean; imported: number; errors: string[] } | null;
export async function loadMailRun(admin: Admin): Promise<MailRunInfo> {
  const r = await readSetting(admin, MAIL_RUN_KEY);
  return r && typeof r === "object" && "at" in r ? (r as MailRunInfo) : null;
}
async function saveMailRun(admin: Admin, info: NonNullable<MailRunInfo>) {
  await admin.from("china_app_settings").upsert({ skey: MAIL_RUN_KEY, sval: info, updated_at: new Date().toISOString() }, { onConflict: "skey" });
}

export type MailRangeInput = { preset: MailRangePreset; month?: string; from?: string; to?: string };

type BoxScan = { email: string; error: string; reconnect: boolean; found: number; known: number; fresh: string[] };

/** ค้นเมลในแต่ละกล่อง + ตัดฉบับที่เคยนำเข้า — ยังไม่อ่านเนื้อเมล */
async function scanBoxes(admin: Admin, settings: PayConfirmMailSettings, boxes: string[], range: { from: string; to: string }): Promise<BoxScan[]> {
  const q = mailQuery(settings.banks, range);
  const out: BoxScan[] = [];
  for (const raw of boxes) {
    const email = normEmail(raw);
    if (!q) { out.push({ email, error: "ยังไม่ได้ตั้งผู้ส่งของธนาคาร", reconnect: false, found: 0, known: 0, fresh: [] }); continue; }
    const tok = await getGmailToken(admin, email);
    if ("error" in tok) { out.push({ email, error: tok.message, reconnect: tok.error === "reconnect" || tok.error === "not_connected", found: 0, known: 0, fresh: [] }); continue; }
    const s = await gmailSearchAll(tok.token, q, 300);
    if (s.error) { out.push({ email, error: `ค้นเมลไม่สำเร็จ: ${s.error}`, reconnect: false, found: 0, known: 0, fresh: [] }); continue; }
    const known = new Set<string>();
    for (let i = 0; i < s.ids.length; i += 200) {
      const { data } = await admin.from("payment_matches").select("mail_message_id").eq("mail_box", email).in("mail_message_id", s.ids.slice(i, i + 200));
      for (const r of data ?? []) known.add(String(r.mail_message_id));
    }
    out.push({ email, error: "", reconnect: false, found: s.ids.length, known: known.size, fresh: s.ids.filter((id) => !known.has(id)).reverse() }); // เก่า → ใหม่
  }
  return out;
}

export type MailPreviewItem = { box: string; id: string; subject: string; from: string; date: string | null; bank: string; amount: number | null; direction: "in" | "out" | null };

/** สรุปก่อนดึง (ข้อ 5.2): เจอกี่ฉบับ · เคยนำเข้ากี่ฉบับ (ข้าม) · ใหม่กี่ฉบับ + ตัวอย่างหัวเมล */
export async function previewMail(admin: Admin, boxes: string[], input: MailRangeInput) {
  const settings = await loadMailSettings(admin);
  const range = mailRange(input.preset, todayBkk(), input);
  if ("error" in range) return { error: range.error };
  const scans = await scanBoxes(admin, settings, boxes, range);
  const items: MailPreviewItem[] = [];
  for (const sc of scans) {
    if (sc.error || items.length >= 30) continue;
    const tok = await getGmailToken(admin, sc.email);
    if ("error" in tok) continue;
    for (const id of [...sc.fresh].reverse().slice(0, 30 - items.length)) {   // ใหม่สุดก่อน
      const m = await gmailGetMessage(tok.token, id);
      if (!m) continue;
      const r = parseBankMail({ subject: m.subject, text: m.snippet });
      items.push({ box: sc.email, id, subject: m.subject, from: m.from, date: m.date, bank: bankOfSender(m.from, settings.banks)?.label ?? "", amount: r.amount, direction: r.direction });
    }
  }
  return {
    error: null, range,
    boxes: scans.map((s) => ({ email: s.email, error: s.error, reconnect: s.reconnect, found: s.found, known: s.known, fresh: s.fresh.length })),
    total: { found: scans.reduce((a, s) => a + s.found, 0), known: scans.reduce((a, s) => a + s.known, 0), fresh: scans.reduce((a, s) => a + s.fresh.length, 0) },
    items,
  };
}

const safeName = (n: string) => n.replace(/[^\w.\-ก-๙]+/g, "_").slice(-80) || "slip";

/** เก็บรูปสลิปที่แนบมากับเมลเข้าไฟล์แนบกลางของแถวนี้ */
async function storeAttachment(admin: Admin, rowId: string, name: string, mime: string, bytes: Uint8Array, actor: string | null): Promise<string | null> {
  const path = `payment_matches/${rowId}/${Date.now()}-${safeName(name)}`;
  const up = await admin.storage.from(RECORD_FILES_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) return null;
  const { data, error } = await admin.from("erp_record_files").insert({
    entity_type: "payment_matches", entity_id: rowId, bucket: RECORD_FILES_BUCKET, storage_path: path,
    file_name: name || "slip", content_type: mime, size_bytes: bytes.length, sort_order: 0, uploaded_by: actor,
  }).select("id").single();
  if (error || !data) { await admin.storage.from(RECORD_FILES_BUCKET).remove([path]); return null; }
  return String(data.id);
}

/** อ่านข้อความเมลด้วย AI (ข้อ 2) — ใช้เมื่อตัวอ่านธรรมดาหายอดไม่เจอ · ปิดบริการ = คืน null */
async function aiReadMail(request: Request, subject: string, body: string): Promise<(ReadResult & { direction: "in" | "out" | null }) | null> {
  const ctx = { request, place: "payconfirm" };
  if (!(await aiAvailable("cf.mail_read", ctx))) return null;
  try {
    const j = await aiChat("cf.mail_read", MAIL_READ_SYSTEM, [{ type: "text", text: `หัวเรื่อง: ${subject}\n\n${body}` }], 300, undefined, ctx);
    const r = parseSlipAiText(JSON.stringify(j));
    return { ...r, direction: mailAiDirection(j) };
  } catch { return null; }
}

type ImportOne = { status: "imported" | "incoming" | "skipped" | "failed"; id?: string; error?: string; auto?: boolean };

async function importOne(request: Request, admin: Admin, token: string, box: string, msgId: string, settings: PayConfirmMailSettings, actor: string | null, allowAuto: boolean): Promise<ImportOne> {
  const content = await gmailGetMessageContent(token, msgId);
  if (!content) return { status: "failed", error: "อ่านเมลไม่สำเร็จ" };
  const body = mailBodyText(content.text, content.html);
  const bank = bankOfSender(content.from, settings.banks);
  const { data: ins, error } = await admin.from("payment_matches").insert({
    evidence_kind: "email", channel: "email", status: "waiting", mail_box: box, mail_message_id: msgId,
    mail_subject: content.subject.slice(0, 300), mail_from: content.from.slice(0, 200), mail_body: body,
    file_name: content.subject.slice(0, 200), from_bank: bank?.label ?? "", paid_at: content.date, created_by: actor, updated_by: actor,
  }).select("id").single();
  if (error) return error.code === "23505" ? { status: "skipped" } : { status: "failed", error: error.message };
  const id = String(ins.id);
  const row = await getRow(admin, id);
  if (!row) return { status: "failed", error: "บันทึกไม่สำเร็จ" };

  // ① รูปสลิปที่แนบมา → ตัวอ่านสลิปเดิม
  let read: (ReadResult & { direction?: "in" | "out" | null }) | null = null;
  let note = "";
  let fileId: string | null = null;
  const msg = await gmailGetMessage(token, msgId);
  const img = msg?.attachments.find((a) => /^image\/(jpe?g|png|webp)$/i.test(a.mimeType) && a.size <= IMG_MAX);
  if (msg && img) {
    const bytes = await gmailAttachmentBytes(token, msgId, img);
    if (bytes) fileId = await storeAttachment(admin, id, img.filename, img.mimeType, bytes, actor);
    if (fileId) { const r = await ocrSlipFile(request, admin, id, fileId); read = r.read; note = r.note; }
  }
  // ② ตัวอ่านธรรมดา → ③ AI อ่านข้อความ
  const plain = parseBankMail({ subject: content.subject, text: content.text, html: content.html });
  if (!read || read.amount == null) {
    if (plain.amount != null) { read = { ...plain, paidAt: plain.paidAt ?? content.date }; note = ""; }
    else {
      const ai = await aiReadMail(request, content.subject, body);
      if (ai && ai.amount != null) { read = { ...ai, paidAt: ai.paidAt ?? content.date }; note = ""; }
      else note = ai ? "อ่านยอดเงินจากเมลไม่ได้ — กรอกยอดเอง" : "อ่านยอดเงินจากเมลไม่ได้ (AI อ่านเมลปิดอยู่) — กรอกยอดเอง";
    }
  }
  const direction = plain.direction ?? read?.direction ?? null;
  const extra: Record<string, unknown> = { direction: direction === "in" ? "in" : "out" };
  if (fileId) extra.slip_file_id = fileId;

  if (direction === "in") {   // ข้อ 5: เงินเข้า → แท็บแยก ไม่จับคู่
    await admin.from("payment_matches").update({
      ...extra, status: "incoming", amount: read?.amount ?? null, to_name: read?.toName ?? "", ref_no: read?.refNo ?? "",
      paid_at: read?.paidAt ?? content.date, match_reason: "เมลเงินเข้า — เก็บไว้ดูแยก ไม่จับคู่กับรายการต้องจ่าย", updated_at: new Date().toISOString(),
    }).eq("id", id);
    await writeAuditFor(request, admin, { action: "payconfirm.mail_import", entityType: "payment_matches", entityId: id, metadata: { box, subject: content.subject, direction: "in", amount: read?.amount ?? null } });
    return { status: "incoming", id };
  }
  const res = await applySlipRead(request, admin, row, read, { note, actor, extra, allowAuto, auditAction: "payconfirm.mail_import" });
  return { status: "imported", id, auto: !!res.auto?.ok };
}

/** นำเข้าเมลใหม่ (ข้ามที่เคยนำเข้า) ทีละไม่เกิน max ฉบับ — เหลือ = remaining (กดต่อได้) */
export async function importMail(request: Request, admin: Admin, opt: { boxes: string[]; range: MailRangeInput; actor: string | null; max?: number; allowAuto: boolean; auto?: boolean }) {
  const settings = await loadMailSettings(admin);
  const range = mailRange(opt.range.preset, todayBkk(), opt.range);
  if ("error" in range) return { error: range.error, imported: 0, incoming: 0, autoCut: 0, failed: 0, remaining: 0, errors: [] as string[] };
  const scans = await scanBoxes(admin, settings, opt.boxes, range);
  let budget = Math.max(1, Math.min(opt.max ?? 15, 40));
  let imported = 0, incoming = 0, autoCut = 0, failed = 0, remaining = 0;
  const errors: string[] = scans.filter((s) => s.error).map((s) => `${s.email}: ${s.error}`);
  for (const sc of scans) {
    if (sc.error) continue;
    const tok = await getGmailToken(admin, sc.email);
    if ("error" in tok) { errors.push(`${sc.email}: ${tok.message}`); continue; }
    for (const id of sc.fresh) {
      if (budget <= 0) { remaining++; continue; }
      budget--;
      const r = await importOne(request, admin, tok.token, sc.email, id, settings, opt.actor, opt.allowAuto);
      if (r.status === "imported") { imported++; if (r.auto) autoCut++; }
      else if (r.status === "incoming") incoming++;
      else if (r.status === "failed") { failed++; if (errors.length < 10) errors.push(`${sc.email}: ${r.error}`); }
    }
  }
  await saveMailRun(admin, { at: new Date().toISOString(), auto: !!opt.auto, imported: imported + incoming, errors: errors.slice(0, 5) });
  return { error: null, imported, incoming, autoCut, failed, remaining, errors };
}

/** รอบอัตโนมัติ (ข้อ 3) — เรียกจาก cron เดิม · ปิดสวิตช์/ไม่มีกล่อง/ยังไม่ครบ 30 นาที = ไม่ทำอะไร · ไม่ throw */
export async function runPayConfirmAutoPull(request: Request, admin: Admin): Promise<{ ran: boolean; imported?: number; error?: string }> {
  try {
    const s = await loadMailSettings(admin);
    if (!s.autoPull || !s.boxes.length) return { ran: false };
    const last = await loadMailRun(admin);
    if (last?.auto && Date.now() - Date.parse(last.at) < AUTO_EVERY_MS) return { ran: false };
    const today = todayBkk();
    const from = new Date(Date.parse(`${today}T00:00:00Z`) - 86400_000).toISOString().slice(0, 10);
    const r = await importMail(request, admin, { boxes: s.boxes, range: { preset: "custom", from, to: today }, actor: null, max: 20, allowAuto: false, auto: true });
    return { ran: true, imported: r.imported + r.incoming, error: r.error ?? (r.errors[0] || undefined) };
  } catch (e) { return { ran: true, error: String((e as Error).message ?? e).slice(0, 200) }; }
}
