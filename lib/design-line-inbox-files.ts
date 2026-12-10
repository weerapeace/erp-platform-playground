/**
 * ไฟล์งาน (AI / PDF / PSD / EPS / SVG ฯลฯ) ใน "งานจากไลน์" ของ Design Dashboard · server เท่านั้น
 *
 * ที่เก็บ (ใช้ของเดิม ไม่สร้างที่เก็บใหม่ — แบบเดียวกับหน้า SAMPLE Images / ไฟล์จากลูกค้า):
 *   - ต้นฉบับ → Google Drive โฟลเดอร์ "งานออกแบบจากไลน์ › <ปี-เดือน>" (ส่งเป็นช่วง ไม่โหลดทั้งก้อน — driveUploadStream)
 *   - แถวในคลังไฟล์กลาง `assets` (source "line_design") · r2_key = "drive:<id>" จนกว่าจะได้พรีวิว
 *   - รูปพรีวิว JPEG/PNG → R2 `design-inbox/previews/…` (ภาพที่ Drive ทำให้ — driveThumbnail) → assets.r2_key · preview_via "drive"
 *   - ผูกไฟล์กับร่างด้วยทะเบียนการใช้ไฟล์ `asset_usages` (module "design_line_inbox", record_id = id ร่าง)
 *     → ไม่ต้องเพิ่มคอลัมน์/ตารางใหม่ · รวมร่าง = ย้าย record_id · ส่งเข้าใบงาน/ตั๋ว = เพิ่มแถว usage (ชี้ไฟล์เดิม)
 *
 * ทางเข้า 2 ทาง: ไฟล์ที่ส่งในกลุ่มไลน์ (storeLineFile — webhook) · ลากไฟล์วางในเว็บ (startManualFileUpload + finishManualFile)
 * ทุกการเพิ่ม/เอาออก/คืน ลงประวัติ (audit) ที่ร่าง (entity design_sheet_line_inbox)
 * ส่งต่อ (รอบ 2): ใบงาน / ตั๋วงานช่าง = ทางลัด (shortcut) ใน Drive ชี้ไฟล์เดิม + แถว asset_usages · ไฟล์เดียวส่งได้หลายที่ · ย้อนกลับ = unlinkFile
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditDiff } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import {
  DRIVE_ROOT_FOLDER_ID, driveConfigured, driveCreateResumableSession, driveCreateShortcut, driveEnsureFolder, driveFileMeta, driveGetEntry,
  driveThumbnail, driveTrashFile, driveUploadStream,
} from "@/lib/google-drive";
import { ensureDesignSheetFolder, type DesignSheetDriveRow } from "@/lib/design-sheet-drive-server";
import { ensureTicketFolder, PATTERN_TABLE } from "@/lib/pattern-tickets-server";
import { safeDriveName } from "@/lib/content-drive";
import { openLineContent, type LineEvent } from "@/lib/line-intake";
import { LINE_FILE_MAX_BYTES, type LineFileLink, type LineInboxFile, type LineInboxFileTarget } from "@/lib/design-line-inbox-shared";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
type Actor = { id: string | null; name: string | null };

export const LINE_DESIGN_FILE_SOURCE = "line_design";
export const INBOX_FILE_MODULE = "design_line_inbox";
export const LINE_FILE_FIELD = "line_file";
const INBOX_TABLE = "design_sheet_line_inbox";
const DRIVE_PARENT = "งานออกแบบจากไลน์";
const MANUAL_MAX_BYTES = 5 * 1024 * 1024 * 1024;   // วางในเว็บได้ถึง 5GB (เท่ากล่องอัป Drive ของใบงาน)

const str = (v: unknown) => String(v ?? "").trim();
const thMonth = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
const extOf = (name: string) => (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "").toLowerCase();
const driveLink = (id: string) => `https://drive.google.com/file/d/${id}/view`;
const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf", ai: "application/postscript", eps: "application/postscript", ps: "application/postscript",
  psd: "image/vnd.adobe.photoshop", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  zip: "application/zip", dxf: "image/vnd.dxf", tif: "image/tiff", tiff: "image/tiff",
};
const mimeFor = (name: string, given = "") =>
  given && given !== "application/octet-stream" ? given : MIME_BY_EXT[extOf(name)] ?? "application/octet-stream";

async function inboxDriveFolder(): Promise<string> {
  const base = await driveEnsureFolder(DRIVE_PARENT, DRIVE_ROOT_FOLDER_ID);
  return driveEnsureFolder(thMonth(), base);
}

async function insertAsset(admin: Admin, f: { name: string; mime: string; size: number; driveId: string; driveUrl: string; uploadedBy: string | null }): Promise<string> {
  const ext = extOf(f.name) || null;
  const { data, error } = await admin.from("assets").insert({
    title: f.name.replace(/\.[^.]+$/, "") || f.name, file_name: f.name, r2_key: `drive:${f.driveId}`, asset_type: "design",
    content_type: f.mime, ext, size_bytes: f.size || null, status: "active", source: LINE_DESIGN_FILE_SOURCE,
    uploaded_by: f.uploadedBy, drive_file_id: f.driveId, master_url: f.driveUrl, preview_via: "none",
  }).select("id").single();
  if (error || !data) throw new Error(`ลงคลังไฟล์ไม่สำเร็จ: ${error?.message ?? ""}`);
  return String((data as Rec).id);
}

/** ผูกไฟล์เข้าร่าง (ต่อท้ายไฟล์เดิมของร่าง) */
export async function linkFileToInbox(admin: Admin, assetId: string, inboxId: string, label: string | null): Promise<void> {
  const { count } = await admin.from("asset_usages").select("id", { count: "exact", head: true }).eq("module", INBOX_FILE_MODULE).eq("record_id", inboxId);
  await admin.from("asset_usages").upsert({
    asset_id: assetId, module: INBOX_FILE_MODULE, record_id: inboxId, field: LINE_FILE_FIELD, record_label: label?.slice(0, 200) ?? null, sort_order: count ?? 0,
  }, { onConflict: "asset_id,module,record_id,field", ignoreDuplicates: true });
}

// ---------------------------------------------------------------- จากกลุ่มไลน์

export type LineFileResult =
  | { ok: true; assetId: string; name: string }
  | { ok: false; name: string; reason: "too_big" | "failed"; detail: string };

/**
 * ไฟล์ 1 ไฟล์จากกลุ่มไลน์ → Drive (ส่งเป็นช่วง) + แถวในคลัง — ยังไม่ผูกกับร่าง (ผู้เรียกผูกหลังได้ id ร่างจาก RPC)
 * deadline = เวลาที่ต้องเลิก (webhook มีเวลา 300 วิ รวมทุกชิ้น)
 */
export async function storeLineFile(token: string, admin: Admin, ev: LineEvent, senderName: string | null, deadline: number): Promise<LineFileResult> {
  const msgId = str(ev.message?.id);
  const name = safeDriveName(str(ev.message?.fileName)) || `line-${msgId}`;
  const declared = Number(ev.message?.fileSize) || 0;
  if (declared > LINE_FILE_MAX_BYTES) return { ok: false, name, reason: "too_big", detail: `size ${declared}` };
  if (!driveConfigured()) return { ok: false, name, reason: "failed", detail: "drive not configured" };
  const content = await openLineContent(token, msgId);
  if (!content) return { ok: false, name, reason: "failed", detail: "line content unavailable" };
  const total = declared || content.size;
  if (!total) { void content.body.cancel().catch(() => {}); return { ok: false, name, reason: "failed", detail: "unknown size" }; }
  if (total > LINE_FILE_MAX_BYTES) { void content.body.cancel().catch(() => {}); return { ok: false, name, reason: "too_big", detail: `size ${total}` }; }
  const mime = mimeFor(name, content.type);
  try {
    const folder = await inboxDriveFolder();
    const t0 = Date.now();
    const up = await driveUploadStream(name, mime, content.body, total, folder, deadline);
    console.log(`[design-line-inbox] file ${name} ${total} bytes → Drive in ${Date.now() - t0}ms`);   // ไว้ดูความเร็วจริง (vercel logs)
    const assetId = await insertAsset(admin, { name, mime, size: total, driveId: up.id, driveUrl: up.webViewLink || driveLink(up.id), uploadedBy: senderName ?? "LINE" });
    return { ok: true, assetId, name };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.error("[design-line-inbox] file", name, total, detail);
    return { ok: false, name, reason: /หมดเวลา|timeout|aborted/i.test(detail) ? "too_big" : "failed", detail };
  }
}

// ---------------------------------------------------------------- วางเองในเว็บ (สำรองตอนไฟล์ใหญ่เกินที่ไลน์ส่ง)

/** เปิดช่องส่งไฟล์เข้า Drive (เบราว์เซอร์ส่งทีละชิ้นผ่าน /api/drive/upload-chunk · กล่องของกลาง DriveUploadBox) */
export async function startManualFileUpload(name: string, mime: string, size: number): Promise<{ upload_url: string; folder_url: string }> {
  if (!driveConfigured()) throw new Error("ยังไม่ได้ต่อ Google Drive");
  if (!(size > 0)) throw new Error("ไฟล์ว่าง");
  if (size > MANUAL_MAX_BYTES) throw new Error("ไฟล์ใหญ่เกิน 5GB");
  const folder = await inboxDriveFolder();
  const upload_url = await driveCreateResumableSession(safeDriveName(name) || "file", mimeFor(name, mime), folder);
  return { upload_url, folder_url: `https://drive.google.com/drive/folders/${folder}` };
}

/**
 * ไฟล์ขึ้น Drive ครบแล้ว → แถวในคลัง + ผูกเข้าร่าง (ไม่ส่ง inboxId = เปิดร่างใหม่แบบ "วางเอง")
 * ตรวจกับ Drive ว่าไฟล์มีจริงก่อนลงคลัง
 */
export async function finishManualFile(
  admin: Admin, input: { driveFileId: string; name: string; mime: string; size: number; inboxId: string | null; actor: Actor },
): Promise<{ inbox_id: string; asset_id: string }> {
  if (!/^[\w-]{10,}$/.test(input.driveFileId)) throw new Error("ยังไม่ได้เก็บไฟล์ต้นฉบับ");
  const meta = await driveFileMeta(input.driveFileId);
  if (!meta) throw new Error("ไม่พบไฟล์ใน Drive");
  const name = safeDriveName(input.name || meta.name) || meta.name || "file";
  let inboxId = input.inboxId;
  if (inboxId) {
    const { data } = await admin.from(INBOX_TABLE).select("id, status").eq("id", inboxId).maybeSingle();
    if (!data || (data as Rec).status !== "pending") throw new Error("งานนี้ไม่ได้รอเปิดใบงานแล้ว — แนบไฟล์เข้าไม่ได้");
  }
  const assetId = await insertAsset(admin, {
    name, mime: mimeFor(name, input.mime || meta.mimeType), size: Number(meta.size) || input.size, driveId: input.driveFileId,
    driveUrl: driveLink(input.driveFileId), uploadedBy: input.actor.name,
  });
  if (!inboxId) {
    const { data: ins, error } = await admin.from(INBOX_TABLE).insert({
      source: "manual", status: "pending", text_body: null, image_keys: [], image_hashes: [],
      sender_name: input.actor.name, created_by: input.actor.name, ai_name: name.replace(/\.[^.]+$/, "").slice(0, 80) || null,
    }).select("id").single();
    if (error || !ins) throw new Error(error?.message || "เปิดร่างไม่สำเร็จ");
    inboxId = String((ins as Rec).id);
    await writeAudit(admin, {
      action: "create", entityType: INBOX_TABLE, entityId: inboxId, actorId: input.actor.id, actorName: input.actor.name,
      metadata: { source: "manual", files: 1 },
    });
  }
  await linkFileToInbox(admin, assetId, inboxId, input.actor.name);
  await admin.from(INBOX_TABLE).update({ updated_at: new Date().toISOString() }).eq("id", inboxId);
  await writeAudit(admin, {
    action: "file_add", entityType: INBOX_TABLE, entityId: inboxId, actorId: input.actor.id, actorName: input.actor.name,
    metadata: { asset_id: assetId, file: name, size: Number(meta.size) || input.size, via: "web", drive_file_id: input.driveFileId },
  });
  return { inbox_id: inboxId, asset_id: assetId };
}

// ---------------------------------------------------------------- รายการ / พรีวิว

const r2Url = (key: string) => `/api/r2-image?key=${encodeURIComponent(key)}`;

/** ไฟล์ของแต่ละร่าง (เรียงตามลำดับที่ส่ง) + ส่งไปที่ไหนแล้วบ้าง */
export async function listInboxFiles(admin: Admin, inboxIds: string[]): Promise<Map<string, LineInboxFile[]>> {
  const out = new Map<string, LineInboxFile[]>();
  if (!inboxIds.length) return out;
  const { data: us } = await admin.from("asset_usages").select("asset_id, record_id, sort_order")
    .eq("module", INBOX_FILE_MODULE).eq("field", LINE_FILE_FIELD).in("record_id", inboxIds).order("sort_order");
  const usages = (us ?? []) as Rec[];
  const assetIds = [...new Set(usages.map((u) => String(u.asset_id)))];
  if (!assetIds.length) return out;
  const [{ data: as }, { data: sent }] = await Promise.all([
    admin.from("assets").select("id, file_name, ext, size_bytes, r2_key, drive_file_id, master_url, status").in("id", assetIds),
    admin.from("asset_usages").select("asset_id, module, record_id, record_label").in("asset_id", assetIds)
      .in("module", ["design_sheet", "pattern_ticket"]).eq("field", LINE_FILE_FIELD),
  ]);
  const sentBy = new Map<string, LineInboxFileTarget[]>();
  for (const s of (sent ?? []) as Rec[]) {
    const list = sentBy.get(String(s.asset_id)) ?? [];
    list.push({ kind: s.module === "pattern_ticket" ? "pattern_ticket" : "design_sheet", id: String(s.record_id), label: str(s.record_label) || "-" });
    sentBy.set(String(s.asset_id), list);
  }
  const byId = new Map(((as ?? []) as Rec[]).filter((a) => a.status !== "trashed" && str(a.drive_file_id)).map((a) => [String(a.id), a]));
  for (const u of usages) {
    const a = byId.get(String(u.asset_id));
    if (!a) continue;
    const key = str(a.r2_key);
    const driveId = str(a.drive_file_id);
    const list = out.get(String(u.record_id)) ?? [];
    list.push({
      asset_id: String(a.id), name: str(a.file_name) || "file", ext: str(a.ext) || null, size: a.size_bytes == null ? null : Number(a.size_bytes),
      drive_file_id: driveId, drive_url: str(a.master_url) || driveLink(driveId),
      preview_url: key && !key.startsWith("drive:") ? r2Url(key) : null,
      sent_to: sentBy.get(String(a.id)) ?? [],
    });
    out.set(String(u.record_id), list);
  }
  return out;
}

/**
 * ไฟล์ที่ยังไม่มีพรีวิว → ขอภาพที่ Drive ทำให้ (ไม่โหลดไฟล์ทั้งก้อน) เก็บ R2 · Drive ยังไม่ทำภาพ (ไฟล์เพิ่งขึ้น) = ข้าม ลองรอบหน้า
 * คืนจำนวนที่ได้พรีวิว · max = ทำไม่เกินกี่ไฟล์ต่อครั้ง (กันคำขอช้า)
 */
export async function fillFilePreviews(admin: Admin, assetIds: string[], max = 4): Promise<number> {
  if (!assetIds.length) return 0;
  const { data } = await admin.from("assets").select("id, r2_key, drive_file_id, preview_via")
    .in("id", assetIds.slice(0, 200)).eq("source", LINE_DESIGN_FILE_SOURCE).eq("preview_via", "none").not("drive_file_id", "is", null);
  let done = 0;
  for (const a of ((data ?? []) as Rec[]).slice(0, max)) {
    const th = await driveThumbnail(str(a.drive_file_id), 1600).catch(() => null);
    if (!th || !th.bytes.byteLength) continue;
    const ext = th.contentType.includes("png") ? "png" : "jpg";
    const key = `design-inbox/previews/${thMonth()}/${crypto.randomUUID()}.${ext}`;
    try { await r2PutObject(key, th.bytes, th.contentType.includes("png") ? "image/png" : "image/jpeg"); } catch { continue; }
    await admin.from("assets").update({ r2_key: key, preview_via: "drive", updated_at: new Date().toISOString() }).eq("id", String(a.id)).eq("preview_via", "none");
    await writeAudit(admin, {
      action: "update", entityType: "asset", entityId: String(a.id), actorId: null, actorName: "ระบบ",
      metadata: { kind: "line_design_preview", changes: auditDiff({ preview_via: "none" }, { preview_via: "drive" }) },
    });
    done++;
  }
  return done;
}

// ---------------------------------------------------------------- รวมร่าง / เอาออก / คืน

/** รวมร่าง: ไฟล์ของร่างต้นทางย้ายไปต่อท้ายร่างปลายทาง — คืนจำนวนไฟล์ที่ย้าย */
export async function moveInboxFiles(admin: Admin, fromId: string, toId: string): Promise<number> {
  const { data } = await admin.from("asset_usages").select("id, asset_id").eq("module", INBOX_FILE_MODULE).eq("record_id", fromId);
  const rows = (data ?? []) as Rec[];
  if (!rows.length) return 0;
  const { count } = await admin.from("asset_usages").select("id", { count: "exact", head: true }).eq("module", INBOX_FILE_MODULE).eq("record_id", toId);
  let i = count ?? 0;
  for (const r of rows) await admin.from("asset_usages").update({ record_id: toId, sort_order: i++ }).eq("id", String(r.id));
  return rows.length;
}

/** จำนวนไฟล์ของร่าง (ใช้กับข้อความตอบกลับ/ป้าย) + ชื่อไฟล์ */
export async function inboxFileNames(admin: Admin, inboxId: string): Promise<{ names: string[]; assetIds: string[] }> {
  const files = (await listInboxFiles(admin, [inboxId])).get(inboxId) ?? [];
  return { names: files.map((f) => f.name), assetIds: files.map((f) => f.asset_id) };
}

/**
 * เอาไฟล์ออกจากร่าง (ย้อนกลับได้) — ตัดการผูกกับร่าง · ไฟล์ที่ไม่ได้ส่งไปไหนเลย ย้ายเข้าถังขยะของคลัง (ต้นฉบับใน Drive ไม่ถูกลบ)
 */
export async function removeInboxFile(admin: Admin, inboxId: string, assetId: string, actor: Actor): Promise<{ ok: true; trashed: boolean } | { ok: false; error: string }> {
  const { data: u } = await admin.from("asset_usages").select("id, sort_order, record_label").eq("module", INBOX_FILE_MODULE)
    .eq("record_id", inboxId).eq("asset_id", assetId).maybeSingle();
  if (!u) return { ok: false, error: "ไม่พบไฟล์นี้ในงาน" };
  await admin.from("asset_usages").delete().eq("id", String((u as Rec).id));
  const { count } = await admin.from("asset_usages").select("id", { count: "exact", head: true }).eq("asset_id", assetId);
  let trashed = false;
  if (!count) {
    const now = new Date().toISOString();
    const { data: t } = await admin.from("assets").update({ status: "trashed", trashed_at: now, updated_at: now })
      .eq("id", assetId).eq("source", LINE_DESIGN_FILE_SOURCE).eq("status", "active").select("id").maybeSingle();
    trashed = !!t;
  }
  const { data: a } = await admin.from("assets").select("file_name").eq("id", assetId).maybeSingle();
  await writeAudit(admin, {
    action: "file_remove", entityType: INBOX_TABLE, entityId: inboxId, actorId: actor.id, actorName: actor.name,
    metadata: { asset_id: assetId, file: str((a as Rec | null)?.file_name), trashed, sort_order: (u as Rec).sort_order ?? null },
  });
  return { ok: true, trashed };
}

/** คืนไฟล์เข้าร่าง (ปุ่ม "ย้อนกลับ" หลังเอาออก) */
export async function restoreInboxFile(admin: Admin, inboxId: string, assetId: string, actor: Actor): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: a } = await admin.from("assets").select("id, file_name, source, status").eq("id", assetId).maybeSingle();
  if (!a || (a as Rec).source !== LINE_DESIGN_FILE_SOURCE) return { ok: false, error: "ไม่พบไฟล์นี้" };
  const { data: row } = await admin.from(INBOX_TABLE).select("id").eq("id", inboxId).maybeSingle();
  if (!row) return { ok: false, error: "ไม่พบงานนี้" };
  if ((a as Rec).status === "trashed") {
    await admin.from("assets").update({ status: "active", trashed_at: null, updated_at: new Date().toISOString() }).eq("id", assetId);
  }
  await linkFileToInbox(admin, assetId, inboxId, actor.name);
  await writeAudit(admin, {
    action: "file_restore", entityType: INBOX_TABLE, entityId: inboxId, actorId: actor.id, actorName: actor.name,
    metadata: { asset_id: assetId, file: str((a as Rec).file_name) },
  });
  return { ok: true };
}

// ---------------------------------------------------------------- ส่งไฟล์ต่อ: ใบงาน / ตั๋วงานช่าง (ชี้ไฟล์เดิม ไม่ก๊อปซ้ำ)

/** สิ่งที่สร้างตอนส่งไฟล์ไปที่หนึ่ง — ใช้ "ย้อนกลับ" (ทางลัดใน Drive + แถวทะเบียนการใช้ไฟล์) */
export type FileLink = LineFileLink;

async function loadLineFile(admin: Admin, assetId: string): Promise<{ id: string; name: string; driveId: string } | null> {
  const { data } = await admin.from("assets").select("id, file_name, drive_file_id, source, status").eq("id", assetId).maybeSingle();
  const a = data as Rec | null;
  if (!a || a.source !== LINE_DESIGN_FILE_SOURCE || a.status === "trashed" || !str(a.drive_file_id)) return null;
  return { id: String(a.id), name: str(a.file_name) || "file", driveId: str(a.drive_file_id) };
}

async function alreadySent(admin: Admin, assetId: string, module: string, recordId: string): Promise<boolean> {
  const { data } = await admin.from("asset_usages").select("id").eq("asset_id", assetId).eq("module", module).eq("record_id", recordId).eq("field", LINE_FILE_FIELD).maybeSingle();
  return !!data;
}

/**
 * ไฟล์ → โฟลเดอร์ Drive ของใบงาน (ทางลัดชี้ไฟล์เดิม · โชว์ในส่วน "ไฟล์งาน" ของใบงาน) + ทะเบียนการใช้ไฟล์ + ประวัติใบงาน
 *   ส่งซ้ำใบเดิม = แจ้งว่าอยู่แล้ว (ไม่สร้างทางลัดซ้ำ)
 */
export async function linkFileToSheet(admin: Admin, assetId: string, sheetId: string, actor: Actor, via = "line_inbox"): Promise<{ ok: true; link: FileLink } | { ok: false; error: string }> {
  const f = await loadLineFile(admin, assetId);
  if (!f) return { ok: false, error: "ไม่พบไฟล์นี้ (อาจถูกเอาออกไปแล้ว)" };
  const { data: s } = await admin.from("design_sheets").select("id, code, name, brand_id, drive_link, is_active").eq("id", sheetId).maybeSingle();
  const sheet = s as (DesignSheetDriveRow & { is_active?: boolean }) | null;
  if (!sheet || sheet.is_active === false) return { ok: false, error: "ไม่พบใบงานนี้ (อาจถูกลบไปแล้ว)" };
  const label = str(sheet.code) || "ใบงาน";
  if (await alreadySent(admin, assetId, "design_sheet", sheetId)) return { ok: false, error: `ไฟล์นี้อยู่ในใบงาน ${label} แล้ว` };
  let shortcutId: string;
  try {
    const folder = await ensureDesignSheetFolder(admin, sheet);
    shortcutId = (await driveCreateShortcut(f.driveId, f.name, folder.id)).id;
  } catch (e) { return { ok: false, error: `ใส่ไฟล์ในโฟลเดอร์ Drive ของใบงานไม่สำเร็จ: ${e instanceof Error ? e.message : e}` }; }
  await admin.from("asset_usages").upsert({ asset_id: assetId, module: "design_sheet", record_id: sheetId, field: LINE_FILE_FIELD, record_label: label, sort_order: 0 },
    { onConflict: "asset_id,module,record_id,field", ignoreDuplicates: true });
  await writeAudit(admin, {
    action: "file_attach", entityType: "design_sheet", entityId: sheetId, actorId: actor.id, actorName: actor.name,
    metadata: { from: via, asset_id: assetId, file: f.name, drive_file_id: f.driveId, shortcut_id: shortcutId },
  });
  return { ok: true, link: { asset_id: assetId, kind: "design_sheet", record_id: sheetId, shortcut_id: shortcutId, label } };
}

/** ไฟล์ → โฟลเดอร์ Drive ของตั๋วงานช่าง Pattern (ทางลัดชี้ไฟล์เดิม) — ผู้เรียกเช็กสิทธิ์ตั๋วเอง (canWorkOn / pattern.create) */
export async function linkFileToTicket(admin: Admin, assetId: string, ticketId: string, actor: Actor): Promise<{ ok: true; link: FileLink } | { ok: false; error: string }> {
  const f = await loadLineFile(admin, assetId);
  if (!f) return { ok: false, error: "ไม่พบไฟล์นี้ (อาจถูกเอาออกไปแล้ว)" };
  const { data: t } = await admin.from(PATTERN_TABLE).select("id, ticket_no, title, drive_folder_id, drive_folder_url").eq("id", ticketId).maybeSingle();
  const ticket = t as { id: string; ticket_no: string | null; title: string; drive_folder_id: string | null; drive_folder_url: string | null } | null;
  if (!ticket) return { ok: false, error: "ไม่พบตั๋วนี้" };
  const label = str(ticket.ticket_no) || "ตั๋วงานช่าง";
  if (await alreadySent(admin, assetId, "pattern_ticket", ticketId)) return { ok: false, error: `ไฟล์นี้อยู่ในตั๋ว ${label} แล้ว` };
  let shortcutId: string;
  try {
    const folder = await ensureTicketFolder(admin, ticket);
    shortcutId = (await driveCreateShortcut(f.driveId, f.name, folder.folderId)).id;
  } catch (e) { return { ok: false, error: `ใส่ไฟล์ในโฟลเดอร์ Drive ของตั๋วไม่สำเร็จ: ${e instanceof Error ? e.message : e}` }; }
  await admin.from("asset_usages").upsert({ asset_id: assetId, module: "pattern_ticket", record_id: ticketId, field: LINE_FILE_FIELD, record_label: label, sort_order: 0 },
    { onConflict: "asset_id,module,record_id,field", ignoreDuplicates: true });
  await writeAudit(admin, {
    action: "pattern.attach", entityType: PATTERN_TABLE, entityId: ticketId, actorId: actor.id, actorName: actor.name,
    metadata: { from: "line_inbox", asset_id: assetId, file: f.name, drive_file_id: f.driveId, shortcut_id: shortcutId, ticket_no: ticket.ticket_no },
  });
  return { ok: true, link: { asset_id: assetId, kind: "pattern_ticket", record_id: ticketId, shortcut_id: shortcutId, label } };
}

/**
 * ย้อนกลับการส่งไฟล์ — ทิ้งทางลัด (ตรวจกับ Drive ก่อนว่าชี้ไฟล์นี้จริง · ต้นฉบับไม่ถูกแตะ) + เอาแถวทะเบียนการใช้ไฟล์ออก + ประวัติ
 */
export async function unlinkFile(admin: Admin, link: FileLink, actor: Actor): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: a } = await admin.from("assets").select("drive_file_id, file_name, source").eq("id", link.asset_id).maybeSingle();
  if (!a || (a as Rec).source !== LINE_DESIGN_FILE_SOURCE) return { ok: false, error: "ไม่พบไฟล์นี้" };
  const module = link.kind;
  const { data: u } = await admin.from("asset_usages").select("id").eq("asset_id", link.asset_id).eq("module", module).eq("record_id", link.record_id).eq("field", LINE_FILE_FIELD).maybeSingle();
  if (!u) return { ok: false, error: "ย้อนกลับไม่ได้ — ไฟล์นี้ถูกเอาออกไปแล้ว" };
  if (/^[\w-]{10,}$/.test(link.shortcut_id)) {
    const e = await driveGetEntry(link.shortcut_id).catch(() => null);
    if (e && e.shortcutTargetId === str((a as Rec).drive_file_id)) await driveTrashFile(link.shortcut_id).catch(() => false);
  }
  await admin.from("asset_usages").delete().eq("id", String((u as Rec).id));
  await writeAudit(admin, {
    action: module === "pattern_ticket" ? "pattern.detach" : "file_detach", entityType: module === "pattern_ticket" ? PATTERN_TABLE : "design_sheet",
    entityId: link.record_id, actorId: actor.id, actorName: actor.name,
    metadata: { from: "line_inbox", asset_id: link.asset_id, file: str((a as Rec).file_name), shortcut_id: link.shortcut_id, undo: true },
  });
  return { ok: true };
}

/** ส่งไฟล์ของร่างทั้งหมด (หรือเฉพาะที่เลือก) เข้าใบงาน — ใช้ตอนเปิดใบงาน / รวมกับใบงานที่มีแล้ว · คืนสิ่งที่สร้าง (ไว้ย้อนกลับ) */
export async function linkInboxFilesToSheet(admin: Admin, inboxId: string, sheetId: string, actor: Actor, only?: string[] | null): Promise<FileLink[]> {
  const files = (await listInboxFiles(admin, [inboxId])).get(inboxId) ?? [];
  const pick = only ? files.filter((f) => only.includes(f.asset_id)) : files;
  const out: FileLink[] = [];
  for (const f of pick) {
    const r = await linkFileToSheet(admin, f.asset_id, sheetId, actor);
    if (r.ok) out.push(r.link);
    else console.warn("[design-line-inbox] file → sheet", f.name, r.error);
  }
  return out;
}
