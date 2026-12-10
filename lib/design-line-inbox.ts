/**
 * ของกลาง — "งานออกแบบจากไลน์" (กล่องพัก design_sheet_line_inbox) · server เท่านั้น
 *
 * เส้นทาง: คนส่งข้อความ + รูปในกลุ่มไลน์ "ส่งงานออกแบบ" (slot design_intake)
 *   → webhook บอทเดิม (/api/china-pay/line-webhook) ส่งมาที่นี่ → รูปเก็บ R2 → ข้อความ/รูปของคนเดิมภายใน 5 นาที = ร่างเดียว
 *   → AI เดา ชื่องาน / แบรนด์ (เทียบรายชื่อแบรนด์ในระบบ) / กำหนดส่ง → บอทตอบกลับในกลุ่ม (reply = ฟรี ไม่นับโควตา)
 *   → ทีมออกแบบเปิดกล่อง "จากไลน์" บน Design Dashboard → กด "เปิดใบงาน" = ฟอร์มสร้างใบงานเดิม กรอกให้แล้ว
 *   → บันทึก = ได้ design_sheets จริง + รูปผูกเข้าใบงาน (ใช้ไฟล์เดิมใน R2 ไม่อัปซ้ำ)
 *
 * กติกา:
 *   - ผล AI เป็นแค่ "ร่าง" — ใบงานจริง (เลข DS) เกิดเมื่อคนกดบันทึกเท่านั้น
 *   - ยืนยันว่ารูปมาจากไลน์จริงด้วยการดึงรูปจากไลน์ด้วยโทเคนบอท (ของกลาง lib/line-intake)
 *   - ข้อความคุยเล่นล้วน (ไม่มีรูป) ที่ AI ว่าไม่ใช่งาน → บอทเงียบ + ย้ายไป "ไม่ใช่งาน" ให้เอง (กู้คืนได้)
 *   - หลายรูป: บอทตอบ 1 ครั้งต่อชุดที่ส่งติดกัน (รอเงียบ 6 วิ) บอกจำนวนรูปรวม · AI อ่านครั้งเดียวต่อชุด · ขึ้นต้น "งานใหม่" = เปิดร่างใหม่ทันที
 *   - ข้อความ (มักเป็นแชตลูกค้าที่ส่งต่อมา) ไปลงช่อง Note ของใบงานตอนเปิดใบงาน (หน้าแม่ทำ prefill.note)
 *     · รูปมาช้าเกิน 5 นาที / คนอื่นส่งช่วย → ในกล่องกด "รวมกับงาน…" (ร่างอื่น = mergeInboxInto · ใบงานที่มีแล้ว = attachInboxToSheet)
 *   - ไม่ push แจ้งเตือน (ประหยัดโควตาไลน์ — เจ้าของเลือก 2026-11-03) ตอบกลับแบบ reply เท่านั้น
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { imagesToDataUrls } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { appBaseUrl } from "@/lib/app-url";
import { auditDiff, writeAudit } from "@/lib/audit";
import { nameSimilarity } from "@/lib/text-similarity";
import {
  fetchLineImage, isLineMessageId, lineMemberName, lineReply, putLineImage, sha256Hex, type LineEvent,
} from "@/lib/line-intake";
import {
  fillFilePreviews, inboxFileNames, linkFileToInbox, linkInboxFilesToSheet, listInboxFiles, moveInboxFiles, storeLineFile, unlinkFile, type LineFileResult,
} from "@/lib/design-line-inbox-files";
import {
  cleanAiDate, decideDesignReply, fileReplyLines, sanitizeDesignAi, splitNewJobKeyword, todayBangkok,
  type AttachToSheetOptions, type AttachUndoToken, type ConvertOptions, type InboxBrand, type LineInboxDup, type LineInboxItem, type LineInboxTab,
} from "@/lib/design-line-inbox-shared";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;

export const DESIGN_INTAKE_SLOT = "design_intake";
export const INBOX_TABLE = "design_sheet_line_inbox";
/** ข้อความ/รูปของคนเดิมห่างกันไม่เกินเท่านี้ = งานเดียวกัน */
export const INBOX_WINDOW_SECONDS = 300;
const IMAGE_FOLDER = "design-inbox";
/** โมเดลอ่านข้อความสั่งงาน — งานสั้น ราคาถูก (เปลี่ยนได้ด้วย env) */
export const DESIGN_AI_MODEL = (process.env.OPENAI_DESIGN_MODEL || "gpt-4.1-mini").trim();

const str = (v: unknown) => String(v ?? "").trim();
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
const imgUrl = (key: string) => `/api/r2-image?key=${encodeURIComponent(key)}`;
export const inboxLink = () => `${appBaseUrl()}/master/design-dashboard?inbox=1`;

// ---------------------------------------------------------------- AI อ่านข้อความสั่งงาน

type Brand = InboxBrand;

async function loadBrands(admin: Admin): Promise<Brand[]> {
  const { data } = await admin.from("brands").select("id, name, is_active").order("name");
  return ((data ?? []) as Rec[]).filter((b) => b.is_active !== false && str(b.name)).map((b) => ({ id: String(b.id), name: str(b.name) }));
}

function aiSystem(today: string): string {
  return [
    "คุณช่วยทีมออกแบบสินค้า อ่านข้อความที่คนส่งงานในกลุ่มไลน์ แล้วสรุปเป็นใบงานออกแบบ ตอบเป็น JSON เท่านั้น:",
    '{"is_job": boolean, "name": string|null, "brand": string|null, "deadline": "YYYY-MM-DD"|null}',
    "- ข้อความอาจเป็นพนักงานพิมพ์สั่งงานเอง หรือเป็นแชตลูกค้าที่ส่งต่อมาทั้งก้อน (ลูกค้าขอสินค้า/ขอแบบ/ถามราคางานสั่งทำ ปนกับคำทักทาย)",
    "- is_job: เป็นการสั่ง/ขอให้ออกแบบ/แก้แบบ/ทำตัวอย่างงาน หรือลูกค้าขอสินค้าสั่งทำไหม (คุยเล่น ขอบคุณ รับทราบ ถามเรื่องอื่นล้วน ๆ = false)",
    "- name: ชื่องานสั้น ๆ ไม่เกิน 60 ตัวอักษร บอกว่าเป็นสินค้าอะไร เช่น \"กระเป๋าผ้าลายแมว\" — ไม่ใส่ชื่อแบรนด์ ไม่ใส่วันที่ ไม่ใส่คำทักทาย · ไม่รู้ = null",
    "- brand: ชื่อแบรนด์ที่ตรงกับรายชื่อแบรนด์ที่ให้ (คัดลอกตัวสะกดจากรายชื่อ) · ไม่ได้พูดถึงหรือไม่ตรงรายชื่อ = null",
    `- deadline: วันที่ต้องส่ง/นัดส่ง/วันนัดลูกค้า/วันนัดดูของ/วันที่ต้องได้ตัวอย่าง/ส่งลูกค้าดู/วันที่ลูกค้าต้องการ (ใบงานมีวันเดียว ถ้ามีหลายวันเลือกวันที่ทีมต้องส่งงานเร็วที่สุด) เป็นปีคริสต์ศักราช · วันนี้คือ ${today} · ไม่บอกปี = วันที่ข้างหน้าที่ใกล้ที่สุด · "พรุ่งนี้"/"ศุกร์นี้" ให้คำนวณจากวันนี้ · ไม่มี = null`,
  ].join("\n");
}

/** ให้ AI อ่านร่าง (ข้อความทั้งหมด · ถ้าไม่มีข้อความ ใช้รูปแรกตั้งชื่อ) แล้วบันทึกผลลงร่าง — คืนแถวล่าสุด */
export async function readDraftWithAi(admin: Admin, id: string, imageDataUrl: string | null): Promise<Rec | null> {
  const row = await loadRaw(admin, id);
  if (!row) return null;
  const text = str(row.text_body);
  if (!text && !imageDataUrl && arr(row.image_keys).length) {
    imageDataUrl = (await imagesToDataUrls(arr(row.image_keys).slice(0, 1)))[0] ?? null;   // กด "อ่านใหม่" ร่างที่มีแต่รูป
  }
  if (!text && !imageDataUrl) return row;
  const now = new Date().toISOString();
  try {
    const brands = await loadBrands(admin);
    const content: unknown[] = [{
      type: "text",
      text: `รายชื่อแบรนด์ในระบบ: ${brands.map((b) => b.name).join(", ") || "(ไม่มี)"}\n\n` +
        (text ? `ข้อความที่ส่งมา:\n${text.slice(0, 4000)}` : "ไม่มีข้อความ มีแต่รูป — ถือว่าเป็นงาน (is_job=true) ตั้งชื่องานจากสิ่งที่เห็นในรูป"),
    }];
    if (!text && imageDataUrl) content.push({ type: "image_url", image_url: { url: imageDataUrl, detail: "low" } });
    const raw = await aiChat("ai.design_line", aiSystem(todayBangkok()), content, 300, DESIGN_AI_MODEL);
    const r = sanitizeDesignAi(raw, brands);
    // อ่านใหม่แล้วไม่เจอ (เช่น ข้อความ "ขอบคุณ" ตามหลังรูป) = เก็บค่าที่เคยอ่านได้ไว้ ไม่ล้างทิ้ง
    const { data } = await admin.from(INBOX_TABLE).update({
      ai_name: r.name ?? (str(row.ai_name) || null), ai_brand_id: r.brand_id ?? (str(row.ai_brand_id) || null),
      ai_deadline: r.deadline ?? (str(row.ai_deadline) || null),
      ai_is_job: text ? r.is_job : true,   // มีแต่รูป = งานเสมอ
      ai_raw: raw, ai_error: null, ai_read_at: now, updated_at: now,
    }).eq("id", id).select("*").maybeSingle();
    return (data as Rec | null) ?? row;
  } catch (e) {
    const { data } = await admin.from(INBOX_TABLE).update({
      ai_error: String((e as Error)?.message ?? e).slice(0, 300), ai_read_at: now, updated_at: now,
    }).eq("id", id).select("*").maybeSingle();
    return (data as Rec | null) ?? row;
  }
}

async function loadRaw(admin: Admin, id: string): Promise<Rec | null> {
  const { data } = await admin.from(INBOX_TABLE).select("*").eq("id", id).maybeSingle();
  return (data as Rec | null) ?? null;
}

// ---------------------------------------------------------------- LINE

type LineCfg = { token?: string; groups?: Record<string, string> } & Rec;

/** ข้อความ/รูป/ไฟล์งานในกลุ่มส่งงานออกแบบเท่านั้น (สติกเกอร์/วิดีโอ/เสียงไม่รับ) */
export function pickDesignEvents(cfg: LineCfg, events: LineEvent[]): LineEvent[] {
  const gid = str(cfg.groups?.[DESIGN_INTAKE_SLOT]);
  if (!gid || !str(cfg.token)) return [];
  return events.filter((e) =>
    e.type === "message" && e.source?.groupId === gid && isLineMessageId(e.message?.id) &&
    (e.message?.type === "image" || e.message?.type === "file" || (e.message?.type === "text" && !!str(e.message?.text))));
}

/** ตีตกเงียบ (ข้อความคุยเล่นที่ AI ว่าไม่ใช่งาน) — กู้คืนได้ที่แท็บ "ไม่ใช่งาน" */
async function autoReject(admin: Admin, id: string): Promise<void> {
  const now = new Date().toISOString();
  await admin.from(INBOX_TABLE).update({
    status: "rejected", rejected_by: "AI", rejected_at: now, reject_reason: "AI: ไม่ใช่ข้อความสั่งงาน", updated_at: now,
  }).eq("id", id).eq("status", "pending");
  await writeAudit(admin, {
    action: "reject", entityType: INBOX_TABLE, entityId: id, actorId: null, actorName: "AI",
    metadata: { actor: "AI", reason: "not_job", auto: true },
  });
}

const thaiDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });

/** ข้อความตอบกลับในกลุ่ม (ข้อความเดียว) — first = ตอบงานนี้ครั้งแรก · added = รูปที่เพิ่มจากตอบครั้งก่อน */
export function buildDesignReply(
  row: Rec, brandName: string | null, first = true, added = 0,
  files: { ok: string[]; failed: { name: string; reason: "too_big" | "failed" }[] } = { ok: [], failed: [] },
): string {
  const n = arr(row.image_keys).length;
  const lines = [first ? "📥 รับงานแล้ว (รอทีมออกแบบเปิดใบงาน)" : `📥 อัปเดตงานแล้ว${added > 0 ? ` · เพิ่ม +${added}` : ""}`];
  lines.push(str(row.ai_name) || "งานใหม่ (ยังไม่มีชื่อ)");
  lines.push(`แบรนด์ ${brandName ?? "ไม่ระบุ"} · ส่ง ${row.ai_deadline ? thaiDate(str(row.ai_deadline)) : "ไม่ระบุวัน"}`);
  lines.push(...fileReplyLines(files.ok, files.failed));
  lines.push(`รูป ${n}${files.ok.length ? ` · ไฟล์ ${files.ok.length}` : ""} · ส่งรูป/ไฟล์/ข้อความเพิ่มได้ภายใน ${Math.round(INBOX_WINDOW_SECONDS / 60)} นาที`);
  if (first) lines.push(`งานอื่นต่อเลย พิมพ์ "งานใหม่" นำหน้า`);
  lines.push(`ดูในระบบ 👉 ${inboxLink()}`);
  return lines.join("\n");
}

/** รอให้ "ชุดที่ส่งติดกัน" จบก่อนค่อยตอบ (เลือกหลายรูปส่งทีเดียว ไลน์ส่งมาทีละรูป) — ตอบครั้งเดียวพร้อมจำนวนรูปที่ถูก */
const REPLY_QUIET_MS = 6000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** เหตุการณ์ที่อาจต้องตอบ (ตัวล่าสุดของร่างนั้นในคำขอนี้) */
type ReplyCandidate = { id: string; msgId: string; replyToken: string | undefined; fileFails: { name: string; reason: "too_big" | "failed" }[] };
/** webhook มีเวลา 300 วิ (รวมทุกชิ้น) — ไฟล์ใหญ่ต้องส่งเข้า Drive ให้จบก่อนนี้ เหลือเวลาตอบกลับ */
const FILE_BUDGET_MS = 250_000;
const failReply = (fails: { name: string; reason: "too_big" | "failed" }[]) =>
  ["📎 รับไฟล์ไม่ได้", ...fileReplyLines([], fails), `ดูในระบบ 👉 ${inboxLink()}`].join("\n");

/**
 * รับข้อความ/รูปจากไลน์ทีละเหตุการณ์ (เรียกจาก webhook ใน after() — ตอบ 200 ให้ไลน์ไปก่อนแล้ว)
 * ทีละชิ้น: เก็บรูป/ข้อความเข้าร่างเท่านั้น · จบชุด (รอเงียบ REPLY_QUIET_MS แล้วชิ้นของเรายังเป็นชิ้นล่าสุดของร่าง)
 *   → AI อ่านครั้งเดียว → ตีตกคุยเล่น / คืนร่างที่ AI เคยตีตก → ตอบ (decideDesignReply)
 *   ส่งต่อแชตลูกค้า 10 ข้อความ = AI อ่านรอบเดียว ตอบครั้งเดียว · ไม่ใช่ชิ้นล่าสุด = มีชิ้นใหม่ตามมา ให้ตัวนั้นทำแทน
 */
export async function handleDesignEvents(admin: Admin, cfg: LineCfg, events: LineEvent[]): Promise<void> {
  const token = str(cfg.token);
  const deadline = Date.now() + FILE_BUDGET_MS;
  const names = new Map<string, string | null>();
  const candidates = new Map<string, ReplyCandidate>();
  /** ไฟล์ที่รับไม่ได้ (ไม่เกิดร่าง) → ตอบพร้อมร่างของคนเดิมในชุดนี้ หรือตอบแยก */
  const fails: { userId: string; replyToken: string | undefined; fail: { name: string; reason: "too_big" | "failed" } }[] = [];
  // ข้อความ/รูปก่อน (เร็ว) แล้วค่อยไฟล์ (ส่งเข้า Drive นาน) — ไฟล์ตามเข้าร่างเดียวกัน
  const ordered = [...events.filter((e) => e.message?.type !== "file"), ...events.filter((e) => e.message?.type === "file")];
  const userOfMsg = new Map<string, string>();
  for (const ev of ordered) {
    try {
      const r = await handleOne(admin, token, ev, names, deadline);
      if (r && "fail" in r) fails.push({ userId: str(ev.source?.userId), replyToken: ev.replyToken, fail: r.fail });
      else if (r) {
        userOfMsg.set(r.msgId, str(ev.source?.userId));
        candidates.set(r.id, { ...r, fileFails: candidates.get(r.id)?.fileFails ?? [] });
      }
    } catch (e) { console.error("[design-line-inbox] handle event", e); }
  }
  for (const f of fails) {
    const c = [...candidates.values()].find((x) => userOfMsg.get(x.msgId) === f.userId);
    if (c) c.fileFails.push(f.fail);
    else await lineReply(token, f.replyToken, failReply([f.fail]));
  }
  if (candidates.size === 0) return;
  await sleep(REPLY_QUIET_MS);
  for (const c of candidates.values()) {
    try { await finishBatchIfDone(admin, token, c); }
    catch (e) { console.error("[design-line-inbox] finish batch", e); }
  }
}

async function finishBatchIfDone(admin: Admin, token: string, c: ReplyCandidate): Promise<void> {
  let row = await loadRaw(admin, c.id);
  if (!row) return;
  const aiRejected = row.status === "rejected" && row.rejected_by === "AI";
  if (row.status !== "pending" && !aiRejected) return;   // เปิดใบงาน/รวม/คนตีตกไปแล้ว
  const ids = arr(row.line_message_ids);
  if (ids[ids.length - 1] !== c.msgId) {
    // มีข้อความ/รูปใหม่ตามมา → ตัวนั้นทำแทน · แต่ไฟล์ที่พลาดในชุดนี้ต้องบอกเอง (ตัวที่ตามมาไม่รู้)
    if (c.fileFails.length) await lineReply(token, c.replyToken, failReply(c.fileFails));
    return;
  }

  // ไฟล์งานของร่าง (ชื่อไว้ตอบ) + ขอภาพพรีวิวจาก Drive (ไฟล์เพิ่งขึ้น Drive อาจยังไม่มีภาพ — กล่องขอใหม่ตอนเปิดดู)
  const files = await inboxFileNames(admin, c.id);
  if (files.assetIds.length) await fillFilePreviews(admin, files.assetIds, 3).catch(() => 0);

  // AI อ่านครั้งเดียวต่อชุด: มีข้อความใหม่หลัง AI อ่านครั้งล่าสุด · หรือร่างที่มีแต่รูปและยังไม่เคยอ่าน (ตั้งชื่อจากรูปแรก)
  const hasText = !!str(row.text_body);
  const readAt = Date.parse(str(row.ai_read_at)) || 0;
  const lastMsgAt = Date.parse(str(row.last_message_at)) || 0;
  if (hasText ? lastMsgAt > readAt : (!readAt && arr(row.image_keys).length > 0)) {
    row = (await readDraftWithAi(admin, c.id, null)) ?? row;
  }
  // ร่างที่มีแต่ไฟล์ (ไม่มีข้อความ/รูป) — ตั้งชื่องานจากชื่อไฟล์แรก (ไม่เรียก AI)
  if (!hasText && arr(row.image_keys).length === 0 && files.names.length && !str(row.ai_name)) {
    const nm = files.names[0].replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80) || null;
    const { data } = await admin.from(INBOX_TABLE).update({ ai_name: nm, ai_is_job: true, updated_at: new Date().toISOString() }).eq("id", c.id).select("*").maybeSingle();
    row = (data as Rec | null) ?? row;
  }
  const n = arr(row.image_keys).length + files.names.length;   // รูป + ไฟล์งาน
  if (n === 0 && row.ai_is_job === false) {
    if (row.status === "pending") await autoReject(admin, c.id);
    return;   // คุยเล่น → บอทเงียบ
  }
  if (aiRejected) {
    // ร่างที่ AI เคยตีตก กลับมาเป็นงาน (มีรูป/ข้อความสั่งงานตามมา) → คืนเข้ากล่อง + ตอบใหม่เหมือนงานใหม่
    const now = new Date().toISOString();
    await admin.from(INBOX_TABLE).update({
      status: "pending", rejected_by: null, rejected_at: null, reject_reason: null, replied_at: null, replied_images: null, updated_at: now,
    }).eq("id", c.id).eq("status", "rejected");
    row = { ...row, status: "pending", replied_at: null, replied_images: null };
  }
  const d = decideDesignReply({
    replied_at: str(row.replied_at) || null, replied_images: row.replied_images == null ? null : Number(row.replied_images),
    replied_text: row.replied_text === true, image_count: n, has_text: hasText,
  });
  if (!d.reply) {
    if (c.fileFails.length) await lineReply(token, c.replyToken, failReply(c.fileFails));
    return;
  }
  let brandName: string | null = null;
  if (row.ai_brand_id) {
    const { data: b } = await admin.from("brands").select("name").eq("id", String(row.ai_brand_id)).maybeSingle();
    brandName = str((b as Rec | null)?.name) || null;
  }
  await lineReply(token, c.replyToken, buildDesignReply(row, brandName, d.first, d.added, { ok: files.names, failed: c.fileFails }));
  await admin.from(INBOX_TABLE).update({ replied_at: new Date().toISOString(), replied_images: n, replied_text: hasText }).eq("id", c.id);
}

async function handleOne(
  admin: Admin, token: string, ev: LineEvent, names: Map<string, string | null>, deadline: number,
): Promise<Omit<ReplyCandidate, "fileFails"> | { fail: { name: string; reason: "too_big" | "failed" } } | null> {
  const msgId = str(ev.message?.id);
  const groupId = str(ev.source?.groupId);
  const userId = str(ev.source?.userId) || null;
  const isText = ev.message?.type === "text";
  const isFile = ev.message?.type === "file";
  // ขึ้นต้น "งานใหม่" = เปิดร่างใหม่ทันที (ตัดคำนำออกจากข้อความที่เก็บ)
  const kw = splitNewJobKeyword(isText ? str(ev.message?.text) : "");
  const text = kw.text.slice(0, 4000);

  // ไลน์ส่งซ้ำ (redelivery) — เช็กก่อนดึงรูป (ตัวรวมใน DB กันซ้ำอีกชั้น)
  const { data: seen } = await admin.from(INBOX_TABLE).select("id").filter("line_message_ids", "cs", JSON.stringify([msgId])).limit(1);
  if ((seen ?? []).length > 0) return null;

  // ไฟล์งาน: ส่งต่อเข้า Drive (เป็นช่วง) + ลงคลังก่อน แล้วค่อยเข้าร่าง — ไฟล์พลาด = ไม่เกิดร่างเปล่า
  let file: LineFileResult | null = null;
  if (isFile) {
    const k0 = userId ?? "";
    if (!names.has(k0)) names.set(k0, await lineMemberName(token, groupId, userId ?? undefined));
    file = await storeLineFile(token, admin, ev, names.get(k0) ?? null, deadline);
    if (!file.ok) {
      console.warn("[design-line-inbox] file not stored", file.name, file.reason, file.detail);
      return { fail: { name: file.name, reason: file.reason } };
    }
  }

  let key: string | null = null, hash: string | null = null;
  if (!isText && !isFile) {
    const img = await fetchLineImage(token, msgId);
    if (!img) return null;   // ดึงไม่ได้ = ข้อความปลอม/หมดอายุ → ไม่บันทึก
    key = await putLineImage(IMAGE_FOLDER, img.bytes, img.type);
    hash = await sha256Hex(img.bytes);
  }
  const nameKey = userId ?? "";
  if (!names.has(nameKey)) names.set(nameKey, await lineMemberName(token, groupId, userId ?? undefined));
  const senderName = names.get(nameKey) ?? null;
  // ข้อความดึงจากไลน์ซ้ำไม่ได้เหมือนรูป → ยืนยันด้วย "คนส่งเป็นสมาชิกกลุ่มจริง" แทน (ถามไลน์ไม่ได้ = ไม่บันทึก)
  if (isText && !senderName) return null;

  const { data, error } = await admin.rpc("design_line_inbox_ingest", {
    p_group: groupId, p_sender: userId, p_sender_name: senderName, p_message_id: msgId,
    p_text: text || null, p_image_key: key, p_image_hash: hash, p_window_seconds: INBOX_WINDOW_SECONDS,
    p_force_new: kw.forceNew,
  });
  if (error) { console.error("[design-line-inbox] ingest", error.message); return null; }
  const r = ((data ?? []) as Rec[])[0];
  if (!r || r.duplicate) return null;
  if (file?.ok) {
    await linkFileToInbox(admin, file.assetId, String(r.inbox_id), senderName);
    await writeAudit(admin, {
      action: "file_add", entityType: INBOX_TABLE, entityId: String(r.inbox_id), actorId: null, actorName: senderName ?? "LINE",
      metadata: { asset_id: file.assetId, file: file.name, size: Number(ev.message?.fileSize) || null, via: "line" },
    });
  }
  // AI / ตีตก / ตอบ ทำทีเดียวตอนจบชุด (finishBatchIfDone)
  return { id: String(r.inbox_id), msgId, replyToken: ev.replyToken };
}

// ---------------------------------------------------------------- อัปเอง (สำรอง/ทดสอบ จากหน้าเว็บ)

/** ร่างจากหน้าเว็บ (วางข้อความ + รูปเอง) — ไม่ตีตกอัตโนมัติ เพราะคนวางตั้งใจส่งมาเอง */
export async function createManualDraft(
  admin: Admin,
  input: { text: string; images: { bytes: Uint8Array; type: string }[]; actor: { id: string | null; name: string | null } },
): Promise<Rec | null> {
  const keys: string[] = [], hashes: string[] = [];
  for (const im of input.images) {
    keys.push(await putLineImage(IMAGE_FOLDER, im.bytes, im.type));
    hashes.push(await sha256Hex(im.bytes));
  }
  const text = input.text.trim().slice(0, 4000) || null;
  const { data: ins, error } = await admin.from(INBOX_TABLE).insert({
    source: "manual", status: "pending", text_body: text, image_keys: keys, image_hashes: hashes,
    sender_name: input.actor.name, created_by: input.actor.name,
  }).select("id").single();
  if (error || !ins) throw new Error(error?.message || "บันทึกไม่สำเร็จ");
  const id = String((ins as Rec).id);
  await writeAudit(admin, {
    action: "create", entityType: INBOX_TABLE, entityId: id, actorId: input.actor.id, actorName: input.actor.name,
    metadata: { source: "manual", images: keys.length },
  });
  const first = input.images[0];
  return readDraftWithAi(admin, id, !text && first ? `data:${first.type};base64,${Buffer.from(first.bytes).toString("base64")}` : null);
}

// ---------------------------------------------------------------- รายการในกล่อง

/** แปลงแถว DB → ข้อมูลหน้าจอ (ยังไม่มีป้ายซ้ำ) */
function toItem(r: Rec, brandName: Map<string, string>, sheets: Map<string, { code: string | null; name: string | null }>): LineInboxItem {
  const sheetId = str(r.sheet_id) || null;
  const s = sheetId ? sheets.get(sheetId) : undefined;
  return {
    id: String(r.id), status: r.status as LineInboxItem["status"], source: (r.source === "manual" ? "manual" : "line"),
    text: str(r.text_body) || null, images: arr(r.image_keys).map(imgUrl),
    sender_name: str(r.sender_name) || null, created_at: String(r.created_at), last_message_at: String(r.last_message_at),
    name: str(r.ai_name) || null, brand_id: str(r.ai_brand_id) || null,
    brand_name: r.ai_brand_id ? brandName.get(String(r.ai_brand_id)) ?? null : null,
    // ร่างเก่าที่ AI แยกวันนัดไว้ (ai_raw.appointment) ใช้เป็นวันส่งงานถ้ายังไม่มี — รวมช่อง 2026-12-10
    deadline: str(r.ai_deadline) || cleanAiDate((r.ai_raw as Rec | null)?.appointment, str(r.created_at).slice(0, 10) || undefined),
    appointment: null,
    ai_error: str(r.ai_error) || null,
    sheet: sheetId ? { id: sheetId, code: s?.code ?? null, name: s?.name ?? null } : null,
    converted_by_name: str(r.converted_by_name) || null, converted_at: str(r.converted_at) || null,
    rejected_by: str(r.rejected_by) || null, rejected_at: str(r.rejected_at) || null, reject_reason: str(r.reject_reason) || null,
    dups: [],
    files: [],
  };
}

/** จำนวนร่างที่รอเปิดใบงาน (ป้ายบนปุ่ม) */
export async function countPending(admin: Admin): Promise<number> {
  const { count } = await admin.from(INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "pending");
  return count ?? 0;
}

/**
 * รายการตามแท็บ + จำนวนแต่ละแท็บ · แท็บรอเปิดใบงานติดป้าย "อาจซ้ำ"
 *   - รูปเดียวกัน (sha256) กับร่างอื่น/ใบที่เปิดแล้ว ใน 90 วัน
 *   - ชื่อคล้ายใบงานที่สร้างใน 90 วัน (≥ 0.75) หรือร่างอื่นที่ยังรอ (≥ 0.8)
 */
export async function listInbox(admin: Admin, tab: LineInboxTab): Promise<{ items: LineInboxItem[]; counts: Record<LineInboxTab, number> }> {
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  let q = admin.from(INBOX_TABLE).select("*").eq("status", tab).order("last_message_at", { ascending: false }).limit(100);
  if (tab !== "pending") q = q.gte("updated_at", since30);
  const [{ data }, pending, rejected, converted] = await Promise.all([
    q,
    admin.from(INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "pending"),
    admin.from(INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "rejected").gte("updated_at", since30),
    admin.from(INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "converted").gte("updated_at", since30),
  ]);
  const rows = (data ?? []) as Rec[];
  const counts = { pending: pending.count ?? 0, rejected: rejected.count ?? 0, converted: converted.count ?? 0 };

  const brandIds = [...new Set(rows.map((r) => str(r.ai_brand_id)).filter(Boolean))];
  const brandName = new Map<string, string>();
  if (brandIds.length) {
    const { data: bs } = await admin.from("brands").select("id, name").in("id", brandIds);
    for (const b of (bs ?? []) as Rec[]) brandName.set(String(b.id), str(b.name));
  }

  const since90 = new Date(Date.now() - 90 * 86400000).toISOString();
  const sheets = new Map<string, { code: string | null; name: string | null }>();
  const linkedIds = [...new Set(rows.map((r) => str(r.sheet_id)).filter(Boolean))];
  const recentSheets: { id: string; code: string; name: string }[] = [];
  if (tab === "pending") {
    const { data: ss } = await admin.from("design_sheets").select("id, code, name").eq("is_active", true).gte("created_at", since90).limit(500);
    for (const s of (ss ?? []) as Rec[]) recentSheets.push({ id: String(s.id), code: str(s.code), name: str(s.name) });
  }
  if (linkedIds.length) {
    const { data: ls } = await admin.from("design_sheets").select("id, code, name").in("id", linkedIds);
    for (const s of (ls ?? []) as Rec[]) sheets.set(String(s.id), { code: str(s.code) || null, name: str(s.name) || null });
  }

  const items = rows.map((r) => toItem(r, brandName, sheets));
  if (items.length) {
    let files = await listInboxFiles(admin, items.map((i) => i.id));
    // ไฟล์ที่ยังไม่มีพรีวิว (Drive ทำภาพเสร็จทีหลัง) → ขอใหม่ทีละนิด แล้วโหลดรายการไฟล์อีกรอบ
    const noPreview = [...files.values()].flat().filter((f) => !f.preview_url).map((f) => f.asset_id);
    if (tab === "pending" && noPreview.length && (await fillFilePreviews(admin, noPreview, 3).catch(() => 0)) > 0) {
      files = await listInboxFiles(admin, items.map((i) => i.id));
    }
    for (const it of items) it.files = files.get(it.id) ?? [];
  }
  if (tab !== "pending" || items.length === 0) return { items, counts };

  // ---- ป้ายอาจซ้ำ ----
  const { data: others } = await admin.from(INBOX_TABLE).select("id, status, ai_name, image_hashes, sheet_id")
    .in("status", ["pending", "converted"]).gte("created_at", since90).limit(500);
  const otherRows = (others ?? []) as Rec[];
  const otherSheetIds = [...new Set(otherRows.map((o) => str(o.sheet_id)).filter((x) => x && !sheets.has(x)))];
  if (otherSheetIds.length) {
    const { data: os } = await admin.from("design_sheets").select("id, code, name").in("id", otherSheetIds);
    for (const s of (os ?? []) as Rec[]) sheets.set(String(s.id), { code: str(s.code) || null, name: str(s.name) || null });
  }
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  for (const it of items) {
    const me = byId.get(it.id)!;
    const myHashes = new Set(arr(me.image_hashes));
    const dups: LineInboxDup[] = [];
    for (const o of otherRows) {
      if (String(o.id) === it.id || !arr(o.image_hashes).some((h) => myHashes.has(h))) continue;
      const sid = str(o.sheet_id) || null;
      const code = sid ? sheets.get(sid)?.code : null;
      dups.push({ kind: "image", label: code ? `รูปเดียวกับใบงาน ${code}` : `รูปเดียวกับร่าง "${str(o.ai_name) || "อีกงาน"}"`, sheet_id: sid, inbox_id: sid ? null : String(o.id) });
      if (dups.length >= 2) break;
    }
    if (it.name) {
      const best = recentSheets
        .map((s) => ({ s, score: nameSimilarity(it.name as string, s.name) }))
        .filter((x) => x.score >= 0.75).sort((a, b) => b.score - a.score)[0];
      if (best && !dups.some((d) => d.sheet_id === best.s.id)) {
        dups.push({ kind: "name", label: `ชื่อคล้ายใบงาน ${best.s.code} "${best.s.name}"`, sheet_id: best.s.id, inbox_id: null });
      }
      const twin = items.find((x) => x.id !== it.id && x.name && nameSimilarity(it.name as string, x.name) >= 0.8);
      if (twin && !dups.some((d) => d.inbox_id === twin.id)) {
        dups.push({ kind: "name", label: `ชื่อคล้ายร่าง "${twin.name}" ในกล่อง`, sheet_id: null, inbox_id: twin.id });
      }
    }
    it.dups = dups;
  }
  return { items, counts };
}

// ---------------------------------------------------------------- เปิดใบงาน / ไม่ใช่งาน / กู้คืน

type Actor = { id: string | null; name: string | null };

/**
 * จองร่างก่อนสร้างใบงาน (กันสองคนกดพร้อมกัน / กดซ้ำ) — pending → converted (ยังไม่มี sheet_id)
 * สร้างใบงานไม่สำเร็จ ให้เรียก releaseInboxClaim คืนสถานะ
 */
export async function claimInboxForSheet(admin: Admin, id: string, actor: Actor): Promise<{ ok: true; row: Rec } | { ok: false; error: string }> {
  const now = new Date().toISOString();
  const { data } = await admin.from(INBOX_TABLE).update({
    status: "converted", converted_at: now, converted_by: actor.id, converted_by_name: actor.name, updated_at: now,
  }).eq("id", id).eq("status", "pending").select("*").maybeSingle();
  if (data) return { ok: true, row: data as Rec };
  const cur = await loadRaw(admin, id);
  if (!cur) return { ok: false, error: "ไม่พบงานนี้ในกล่องจากไลน์" };
  if (cur.status === "converted") {
    let code = "";
    if (cur.sheet_id) {
      const { data: s } = await admin.from("design_sheets").select("code").eq("id", String(cur.sheet_id)).maybeSingle();
      code = str((s as Rec | null)?.code);
    }
    return { ok: false, error: `งานนี้เปิดใบงานไปแล้ว${code ? ` (${code})` : ""}${cur.converted_by_name ? ` โดย ${cur.converted_by_name}` : ""}` };
  }
  return { ok: false, error: "งานนี้ถูกย้ายไป \"ไม่ใช่งาน\" แล้ว — กู้คืนก่อนถ้าจะเปิดใบงาน" };
}

export async function releaseInboxClaim(admin: Admin, id: string): Promise<void> {
  await admin.from(INBOX_TABLE).update({
    status: "pending", converted_at: null, converted_by: null, converted_by_name: null, updated_at: new Date().toISOString(),
  }).eq("id", id).eq("status", "converted").is("sheet_id", null);
}

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

/**
 * ผูกร่างกับใบงาน + แนบรูปเข้าใบงาน (ใช้ไฟล์เดิมใน R2 ไม่อัปซ้ำ) + บันทึกประวัติ — คืนจำนวนรูปที่แนบ
 * ใช้ทั้งตอนเปิดใบงานใหม่ และตอน "รวมกับงาน…" เข้าใบงานที่มีอยู่แล้ว (attachToExisting = true → ไม่ตั้งรูปหลักทับของเดิม)
 */
export async function finishInboxConvert(
  admin: Admin, row: Rec, sheet: { id: string; code: string }, actor: Actor, attachToExisting = false, opts?: ConvertOptions,
): Promise<number> {
  const id = String(row.id);
  await admin.from(INBOX_TABLE).update({ sheet_id: sheet.id, updated_at: new Date().toISOString() }).eq("id", id);
  const allKeys = arr(row.image_keys);
  // เลือกรายรูปตอนเปิดใบงาน: รูปที่ติ๊ก "คอมเมนต์" ไปเป็นรูปใน Comment ลูกค้าใหม่ (พร้อมข้อความถ้าเลือก) · ที่เหลือเข้ารูปงานตามเดิม
  const keys = opts ? allKeys.filter((_, i) => opts.image_dest[i] !== "comment") : allKeys;
  const commentKeys = opts ? allKeys.filter((_, i) => opts.image_dest[i] === "comment") : [];
  if (opts && (commentKeys.length || opts.comment_text)) {
    const { data: c, error } = await admin.from("design_sheet_comments").insert({
      sheet_id: sheet.id, comment_date: todayBangkok(), body: opts.comment_text || "รูปจากไลน์", created_by: actor.id,
    }).select("id").single();
    if (error) console.error("[design-line-inbox] convert comment", error.message);
    else {
      const cid = String((c as Rec).id);
      let commentImages = 0;
      if (commentKeys.length) {
        const { data: ins, error: e2 } = await admin.from("erp_playground_attachments").insert(commentKeys.map((k, i) => {
          const ext = (k.split(".").pop() || "jpg").toLowerCase();
          return {
            entity_type: "design_sheet_comment", entity_id: cid, file_name: `line-c${i + 1}.${ext}`, file_path: k, public_url: imgUrl(k),
            content_type: MIME[ext] ?? "image/jpeg", size_bytes: null, uploaded_by: actor.name ?? "line", is_primary: i === 0, sort_order: i,
          };
        })).select("id");
        if (e2) console.error("[design-line-inbox] convert comment images", e2.message);
        else commentImages = (ins ?? []).length;
      }
      await writeAudit(admin, {
        action: "comment_add", entityType: "design_sheet", entityId: sheet.id, actorId: actor.id, actorName: actor.name,
        metadata: { comment_id: cid, body: (opts.comment_text ?? "").slice(0, 200), images: commentImages, from: "line_inbox", inbox_id: id },
      });
    }
  }
  let attached = 0;
  if (keys.length) {
    const { count } = await admin.from("erp_playground_attachments").select("id", { count: "exact", head: true })
      .eq("entity_type", "design_sheet").eq("entity_id", sheet.id);
    const base = count ?? 0;   // ใบที่มีรูปอยู่แล้ว → รูปจากไลน์ต่อท้าย ไม่ตั้งรูปหลักทับ
    const rows = keys.map((k, i) => {
      const ext = (k.split(".").pop() || "jpg").toLowerCase();
      return {
        entity_type: "design_sheet", entity_id: sheet.id, file_name: `line-${i + 1}.${ext}`, file_path: k, public_url: imgUrl(k),
        content_type: MIME[ext] ?? "image/jpeg", size_bytes: null, uploaded_by: actor.name ?? "line",
        is_primary: base + i === 0, sort_order: base + i,
      };
    });
    const { error } = await admin.from("erp_playground_attachments").insert(rows);
    if (error) console.error("[design-line-inbox] attach", error.message);
    else attached = rows.length;
  }
  // ไฟล์งาน → โฟลเดอร์ Drive ของใบงาน (ทางลัดชี้ไฟล์เดิม)
  const fileLinks = await linkInboxFilesToSheet(admin, id, sheet.id, actor).catch(() => []);
  await writeAudit(admin, {
    action: "convert", entityType: INBOX_TABLE, entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { sheet_id: sheet.id, code: sheet.code, images: attached, files: fileLinks.length, source: row.source, ...(attachToExisting ? { mode: "attach_existing" } : {}) },
  });
  if (attached) {
    await writeAudit(admin, {
      action: "attach", entityType: "design_sheet", entityId: sheet.id, actorId: actor.id, actorName: actor.name,
      metadata: { from: "line_inbox", inbox_id: id, count: attached },
    });
  }
  return attached;
}

/** ไม่ใช่งาน (กู้คืนได้) */
export async function rejectInbox(admin: Admin, id: string, actor: Actor, reason: string | null): Promise<boolean> {
  const now = new Date().toISOString();
  const { data } = await admin.from(INBOX_TABLE).update({
    status: "rejected", rejected_by: actor.name ?? "ผู้ใช้", rejected_at: now, reject_reason: reason?.slice(0, 300) || null, updated_at: now,
  }).eq("id", id).eq("status", "pending").select("id").maybeSingle();
  if (!data) return false;
  await writeAudit(admin, { action: "reject", entityType: INBOX_TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { reason } });
  return true;
}

/** กู้คืนจาก "ไม่ใช่งาน" กลับเข้ากล่องรอเปิดใบงาน */
export async function restoreInbox(admin: Admin, id: string, actor: Actor): Promise<boolean> {
  const now = new Date().toISOString();
  const { data } = await admin.from(INBOX_TABLE).update({
    status: "pending", rejected_by: null, rejected_at: null, reject_reason: null, updated_at: now,
  }).eq("id", id).eq("status", "rejected").select("id").maybeSingle();
  if (!data) return false;
  await writeAudit(admin, { action: "restore", entityType: INBOX_TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: {} });
  return true;
}

// ---------------------------------------------------------------- รวมกับงาน… (รูปส่งช้าเกิน 5 นาที / คนอื่นส่งรูปช่วย)

type MergeResult =
  | { ok: true; images: number; target_label: string; comment_images?: number; comment?: boolean; dates?: string[]; files?: number; undo?: AttachUndoToken }
  | { ok: false; error: string };

/** รวมร่างนี้เข้าร่างอื่นที่ยังรอเปิดใบงาน — ร่างนี้ปิดเป็น merged (หายจากกล่อง) · มีข้อความติดมา = AI อ่านร่างปลายทางใหม่ */
export async function mergeInboxInto(admin: Admin, sourceId: string, targetId: string, actor: Actor): Promise<MergeResult> {
  const { data, error } = await admin.rpc("design_line_inbox_merge", {
    p_source: sourceId, p_target: targetId, p_actor_id: actor.id, p_actor_name: actor.name,
  });
  if (error) return { ok: false, error: "รวมงานไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const r = ((data ?? []) as Rec[])[0];
  if (!r?.ok) return { ok: false, error: str(r?.error) || "รวมงานไม่สำเร็จ" };
  const images = Number(r.images) || 0;
  const files = await moveInboxFiles(admin, sourceId, targetId);
  const target = r.had_text === true ? await readDraftWithAi(admin, targetId, null) : await loadRaw(admin, targetId);
  const label = str(target?.ai_name) || "งานในกล่อง";
  await writeAudit(admin, {
    action: "merge", entityType: INBOX_TABLE, entityId: sourceId, actorId: actor.id, actorName: actor.name,
    metadata: { into_inbox: targetId, images, files, text: r.had_text === true },
  });
  await writeAudit(admin, {
    action: "merge_in", entityType: INBOX_TABLE, entityId: targetId, actorId: actor.id, actorName: actor.name,
    metadata: { from_inbox: sourceId, images, files, text: r.had_text === true },
  });
  return { ok: true, images, target_label: label };
}

/** วันที่ปัจจุบันของใบงาน — ให้หน้าต่าง "รวมกับงาน…" โชว์ค่าเดิมก่อนทับ */
export async function sheetDates(admin: Admin, sheetId: string): Promise<{ deadline: string | null; appointment_date: string | null } | null> {
  const { data } = await admin.from("design_sheets").select("deadline, appointment_date, is_active").eq("id", sheetId).maybeSingle();
  const r = data as Rec | null;
  if (!r || r.is_active === false) return null;
  return { deadline: str(r.deadline) || null, appointment_date: str(r.appointment_date) || null };
}

/**
 * แนบร่างนี้เข้าใบงานที่มีอยู่แล้ว — ร่างย้ายไป "เปิดใบงานแล้ว" ผูกกับใบนั้น
 *   ไม่ส่ง opts = แบบเดิม (รูปทั้งหมดเข้า "รูปภาพงานออกแบบ" · ข้อความไม่แตะใบงาน)
 *   ส่ง opts = เลือกเอง: รูปรายรูปไปไฟล์แนบ หรือรูปประกอบ Comment ลูกค้า · ข้อความเป็น Comment ลูกค้า · ลง Deadline / วันนัด
 *   คืน undo = ของที่เพิ่งใส่ (ให้ปุ่ม "ย้อนกลับ" ในแจ้งผลเรียก undoAttachInbox)
 */
export async function attachInboxToSheet(
  admin: Admin, sourceId: string, sheetId: string, actor: Actor, opts?: AttachToSheetOptions,
): Promise<MergeResult> {
  const { data: s } = await admin.from("design_sheets").select("id, code, is_active, deadline, appointment_date").eq("id", sheetId).maybeSingle();
  const sheet = s as Rec | null;
  if (!sheet || sheet.is_active === false) return { ok: false, error: "ไม่พบใบงานนี้ (อาจถูกลบไปแล้ว)" };
  const src = await loadRaw(admin, sourceId);
  const keys = arr(src?.image_keys);
  const code = str(sheet.code);
  const fileCount = ((await listInboxFiles(admin, [sourceId])).get(sourceId) ?? []).length;
  if (!opts) {
    if (src && keys.length === 0 && fileCount === 0) return { ok: false, error: "งานนี้ไม่มีรูป/ไฟล์ให้แนบ — ใช้ \"ไม่ใช่งาน\" หรือรวมกับร่างอื่นแทน" };
    const claim = await claimInboxForSheet(admin, sourceId, actor);
    if (!claim.ok) return claim;
    const images = await finishInboxConvert(admin, claim.row, { id: sheetId, code }, actor, true);
    return { ok: true, images, target_label: code || "ใบงาน" };
  }

  const attachKeys = keys.filter((_, i) => opts.image_dest[i] !== "comment");
  const commentKeys = keys.filter((_, i) => opts.image_dest[i] === "comment");
  const wantComment = !!opts.comment_text || commentKeys.length > 0;
  const datePatch: Record<string, string> = {};
  if (opts.deadline) datePatch.deadline = opts.deadline;
  if (opts.appointment_date) datePatch.appointment_date = opts.appointment_date;
  const wantFiles = fileCount > 0 && (opts.file_ids === null || opts.file_ids.length > 0);
  if (!keys.length && !wantComment && !Object.keys(datePatch).length && !wantFiles) {
    return { ok: false, error: "ยังไม่ได้เลือกว่าจะใส่อะไรเข้าใบงาน — ติ๊กข้อความหรือวันที่อย่างน้อย 1 อย่าง" };
  }
  const claim = await claimInboxForSheet(admin, sourceId, actor);
  if (!claim.ok) return claim;
  const now = new Date().toISOString();
  await admin.from(INBOX_TABLE).update({ sheet_id: sheetId, updated_at: now }).eq("id", sourceId);

  const undo: AttachUndoToken = { inbox_id: sourceId, sheet_id: sheetId, attachment_ids: [], comment_id: null, dates: [], file_links: [] };
  const imgRow = (entityType: string, entityId: string, k: string, i: number, sort: number, primary: boolean) => {
    const ext = (k.split(".").pop() || "jpg").toLowerCase();
    return {
      entity_type: entityType, entity_id: entityId, file_name: `line-${i + 1}.${ext}`, file_path: k, public_url: imgUrl(k),
      content_type: MIME[ext] ?? "image/jpeg", size_bytes: null, uploaded_by: actor.name ?? "line", is_primary: primary, sort_order: sort,
    };
  };

  // 1) รูปไปไฟล์แนบ / รูปภาพงานออกแบบ (ต่อท้ายของเดิม ไม่ตั้งรูปหลักทับ)
  if (attachKeys.length) {
    const { count } = await admin.from("erp_playground_attachments").select("id", { count: "exact", head: true })
      .eq("entity_type", "design_sheet").eq("entity_id", sheetId);
    const base = count ?? 0;
    const { data: ins, error } = await admin.from("erp_playground_attachments")
      .insert(attachKeys.map((k, i) => imgRow("design_sheet", sheetId, k, i, base + i, base + i === 0))).select("id");
    if (error) console.error("[design-line-inbox] attach", error.message);
    else undo.attachment_ids.push(...((ins ?? []) as Rec[]).map((r) => String(r.id)));
  }
  const attached = undo.attachment_ids.length;

  // 2) Comment ลูกค้า (ข้อความ + รูปประกอบ)
  let commentImages = 0;
  if (wantComment) {
    const { data: c, error } = await admin.from("design_sheet_comments").insert({
      sheet_id: sheetId, comment_date: todayBangkok(), body: opts.comment_text || "รูปจากไลน์", created_by: actor.id,
    }).select("id").single();
    if (error) console.error("[design-line-inbox] comment", error.message);
    else {
      undo.comment_id = String((c as Rec).id);
      if (commentKeys.length) {
        const { data: ins, error: e2 } = await admin.from("erp_playground_attachments")
          .insert(commentKeys.map((k, i) => imgRow("design_sheet_comment", undo.comment_id as string, k, i, i, i === 0))).select("id");
        if (e2) console.error("[design-line-inbox] comment images", e2.message);
        else commentImages = (ins ?? []).length;
      }
      await writeAudit(admin, {
        action: "comment_add", entityType: "design_sheet", entityId: sheetId, actorId: actor.id, actorName: actor.name,
        metadata: { comment_id: undo.comment_id, body: (opts.comment_text ?? "").slice(0, 200), images: commentImages, from: "line_inbox", inbox_id: sourceId },
      });
    }
  }

  // 2.5) ไฟล์งาน → โฟลเดอร์ Drive ของใบงาน (ทางลัดชี้ไฟล์เดิม · เลือกรายไฟล์ได้)
  if (wantFiles) undo.file_links = await linkInboxFilesToSheet(admin, sourceId, sheetId, actor, opts.file_ids).catch(() => []);

  // 3) วันที่ของใบงาน (Deadline ส่งงาน / วันนัด / ได้ตัวอย่าง)
  const before = { deadline: str(sheet.deadline) || null, appointment_date: str(sheet.appointment_date) || null };
  const changes = auditDiff(before, datePatch);
  if (changes.length) {
    const { error } = await admin.from("design_sheets").update({ ...datePatch, updated_at: now }).eq("id", sheetId);
    if (error) console.error("[design-line-inbox] dates", error.message);
    else {
      for (const f of ["deadline", "appointment_date"] as const) {
        if (datePatch[f] && datePatch[f] !== before[f]) undo.dates.push({ field: f, old: before[f], new: datePatch[f] });
      }
      await writeAudit(admin, {
        action: "update", entityType: "design_sheet", entityId: sheetId, actorId: actor.id, actorName: actor.name,
        metadata: { from: "line_inbox", inbox_id: sourceId, changes },
      });
    }
  }

  await writeAudit(admin, {
    action: "convert", entityType: INBOX_TABLE, entityId: sourceId, actorId: actor.id, actorName: actor.name,
    metadata: { sheet_id: sheetId, code, images: attached, files: undo.file_links?.length ?? 0, comment_images: commentImages, comment: !!undo.comment_id, dates: undo.dates.map((d) => d.field), source: claim.row.source, mode: "attach_existing" },
  });
  if (attached) {
    await writeAudit(admin, {
      action: "attach", entityType: "design_sheet", entityId: sheetId, actorId: actor.id, actorName: actor.name,
      metadata: { from: "line_inbox", inbox_id: sourceId, count: attached },
    });
  }
  return {
    ok: true, images: attached, target_label: code || "ใบงาน", comment_images: commentImages, comment: !!undo.comment_id,
    dates: undo.dates.map((d) => d.field), files: undo.file_links?.length ?? 0, undo,
  };
}

/**
 * ย้อนกลับ "แนบเข้าใบงาน" — เอารูป/คอมเมนต์ที่เพิ่งใส่ออก · คืนวันที่เดิม (เฉพาะช่องที่ยังเป็นค่าที่ใส่ ไม่ทับที่คนแก้ทีหลัง)
 *   แล้วร่างกลับไป "รอเปิดใบงาน" · ตรวจซ้ำทุกอย่างกับ DB (ไม่เชื่อ token จากหน้าจอล้วน ๆ)
 */
export async function undoAttachInbox(admin: Admin, token: AttachUndoToken, actor: Actor): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await loadRaw(admin, token.inbox_id);
  if (!row || row.status !== "converted" || str(row.sheet_id) !== token.sheet_id) {
    return { ok: false, error: "ย้อนกลับไม่ได้ — งานนี้ถูกเปลี่ยนไปแล้ว" };
  }
  const keys = new Set(arr(row.image_keys));
  let removedImages = 0;
  if (token.attachment_ids.length) {
    const { data: atts } = await admin.from("erp_playground_attachments").select("id, file_path")
      .eq("entity_type", "design_sheet").eq("entity_id", token.sheet_id).in("id", token.attachment_ids.slice(0, 50));
    const ids = ((atts ?? []) as Rec[]).filter((a) => keys.has(str(a.file_path))).map((a) => String(a.id));
    if (ids.length) { await admin.from("erp_playground_attachments").delete().in("id", ids); removedImages = ids.length; }
  }
  let removedComment = false;
  if (token.comment_id) {
    const { data: c } = await admin.from("design_sheet_comments").select("id").eq("id", token.comment_id).eq("sheet_id", token.sheet_id).maybeSingle();
    if (c) {
      const { data: catts } = await admin.from("erp_playground_attachments").select("id, file_path")
        .eq("entity_type", "design_sheet_comment").eq("entity_id", token.comment_id);
      const cids = ((catts ?? []) as Rec[]).filter((a) => keys.has(str(a.file_path))).map((a) => String(a.id));
      if (cids.length) await admin.from("erp_playground_attachments").delete().in("id", cids);
      await admin.from("design_sheet_comments").delete().eq("id", token.comment_id).eq("sheet_id", token.sheet_id);
      removedComment = true;
    }
  }
  let removedFiles = 0;
  for (const l of (token.file_links ?? []).filter((x) => x.kind === "design_sheet" && x.record_id === token.sheet_id)) {
    if ((await unlinkFile(admin, l, actor)).ok) removedFiles++;
  }
  const { data: s } = await admin.from("design_sheets").select("deadline, appointment_date").eq("id", token.sheet_id).maybeSingle();
  const cur = (s ?? {}) as Rec;
  const restore: Record<string, string | null> = {};
  for (const d of token.dates ?? []) {
    if ((d.field === "deadline" || d.field === "appointment_date") && str(cur[d.field]) === d.new) restore[d.field] = d.old;
  }
  const changes = auditDiff({ deadline: str(cur.deadline) || null, appointment_date: str(cur.appointment_date) || null }, restore);
  const now = new Date().toISOString();
  if (changes.length) await admin.from("design_sheets").update({ ...restore, updated_at: now }).eq("id", token.sheet_id);
  await admin.from(INBOX_TABLE).update({
    status: "pending", sheet_id: null, converted_at: null, converted_by: null, converted_by_name: null, updated_at: now,
  }).eq("id", token.inbox_id).eq("status", "converted");
  await writeAudit(admin, {
    action: "undo_attach", entityType: "design_sheet", entityId: token.sheet_id, actorId: actor.id, actorName: actor.name,
    metadata: { from: "line_inbox", inbox_id: token.inbox_id, removed_images: removedImages, removed_files: removedFiles, removed_comment: removedComment, changes },
  });
  await writeAudit(admin, {
    action: "undo_convert", entityType: INBOX_TABLE, entityId: token.inbox_id, actorId: actor.id, actorName: actor.name,
    metadata: { sheet_id: token.sheet_id, changes: [{ field: "status", old: "converted", new: "pending" }] },
  });
  return { ok: true };
}
