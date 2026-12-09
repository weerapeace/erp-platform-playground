/**
 * 📥 ไฟล์จากลูกค้า — ตัวทำงานฝั่งเซิร์ฟเวอร์ (ไม่ผูกช่องทาง · ช่องทางส่ง "ตัวดึงไฟล์" มาให้)
 *   กติกา = lib/customer-files · LINE = lib/customer-files-line · ลองใหม่ = /api/cron/customer-files
 *   ขั้นตอน: queueCustomerFile (จด log ก่อน กันไลน์ส่งซ้ำ) → processCustomerFile (ดึงไฟล์ → R2 หรือ Drive → แถว assets → อัลบั้ม)
 *            → finishCustomerFileBatch (ส่งรัวจบแล้ว → ตอบในกลุ่ม 1 ครั้ง + กระดิ่ง + Discord 1 ครั้งต่ออัลบั้ม)
 *   Drive พัง → เก็บไฟล์พักไว้ใน R2 (ยังเห็นในคลัง) แล้ว cron ลองขึ้น Drive ใหม่ + แจ้งทีม — ไฟล์ลูกค้าห้ามหาย
 *   ⚠️ ไม่เปิด/ไม่รันไฟล์ — ดูแค่ไบต์หัวไฟล์ว่าเป็นโปรแกรมไหม (กันไฟล์ปลอมนามสกุล)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { r2DeleteObject, r2GetObject, r2PutObject } from "@/lib/r2";
import { DRIVE_ROOT_FOLDER_ID, driveConfigured, driveCreateResumableSession, driveAccessToken, driveEnsureFolder } from "@/lib/google-drive";
import { usersWithPerms } from "@/lib/perm-holders";
import { bellAllowed } from "@/lib/bell-switch";
import { enqueueDiscordEvent } from "@/lib/discord-events-server";
import { absoluteUrl } from "@/lib/app-url";
import {
  CUSTOMER_FILES_BELL_EVENT, CUSTOMER_FILES_SETTINGS_KEY, CUSTOMER_FILES_UNLINKED_BELL, CUSTOMER_FILE_SOURCE,
  MIME_FOR_EXT, albumTitle, assetTypeOf, decideFile, extOf, fileSizeText, normalizeCustomerFilesSettings, safeFileName,
  type CustomerFilesSettings, type CustomerFileSource, type CustomerItemType,
} from "@/lib/customer-files";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
const s = (v: unknown) => String(v ?? "").trim();

export const CUSTOMER_FILES_LINK = "/master/assets?source=customer_files";

export async function loadCustomerFilesSettings(admin: Admin): Promise<CustomerFilesSettings> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", CUSTOMER_FILES_SETTINGS_KEY).maybeSingle();
  return normalizeCustomerFilesSettings(data?.sval);
}

export async function saveCustomerFilesSettings(admin: Admin, next: CustomerFilesSettings): Promise<string | null> {
  const clean = normalizeCustomerFilesSettings(next);
  const { data } = await admin.from("china_app_settings").select("id").eq("skey", CUSTOMER_FILES_SETTINGS_KEY).maybeSingle();
  const r = data?.id
    ? await admin.from("china_app_settings").update({ sval: clean }).eq("id", data.id)
    : await admin.from("china_app_settings").insert({ skey: CUSTOMER_FILES_SETTINGS_KEY, sval: clean });
  return r.error?.message ?? null;
}

export type CustomerFileGroup = {
  id: string; channel: string; bot_key: string | null; external_id: string; name: string | null;
  partner_id: string | null; so_order_id: string | null; reply_on: boolean; active: boolean;
  /** 'intake' = กลุ่มรับไฟล์ของทีม (เก็บ) · 'customer' = กลุ่มอื่น (เห็นในรายการ แต่ไม่เก็บไฟล์) */
  kind: "customer" | "intake";
};

/** กลุ่มแชต (สร้างให้เองครั้งแรกที่บอทเห็นไฟล์/ข้อความ · กลุ่มใหม่ยังไม่ผูกลูกค้า → แจ้งทีม) */
export async function ensureCustomerFileGroup(admin: Admin, g: { channel: string; botKey: string | null; externalId: string; name?: string | null }): Promise<{ group: CustomerFileGroup; created: boolean } | null> {
  const cols = "id, channel, bot_key, external_id, name, partner_id, so_order_id, reply_on, active, kind";
  const { data: found } = await admin.from("customer_file_groups").select(cols).eq("channel", g.channel).eq("external_id", g.externalId).maybeSingle();
  if (found) {
    if (g.name && !s(found.name)) await admin.from("customer_file_groups").update({ name: g.name, updated_at: new Date().toISOString() }).eq("id", found.id);
    return { group: found as CustomerFileGroup, created: false };
  }
  const { data, error } = await admin.from("customer_file_groups")
    .upsert({ channel: g.channel, bot_key: g.botKey, external_id: g.externalId, name: g.name ?? null }, { onConflict: "channel,external_id", ignoreDuplicates: true })
    .select(cols).maybeSingle();
  if (error) { console.error("[customer-files] group", error.message); return null; }
  if (!data) {
    const again = await admin.from("customer_file_groups").select(cols).eq("channel", g.channel).eq("external_id", g.externalId).maybeSingle();
    return again.data ? { group: again.data as CustomerFileGroup, created: false } : null;
  }
  return { group: data as CustomerFileGroup, created: true };
}

/** กลุ่มนี้ "ผูกออเดอร์" ไหม = ผูกใบสั่งขายไว้ หรือ ลูกค้าของกลุ่มมีใบสั่งขายที่ยังไม่ส่ง (confirmed) */
export async function groupHasOrder(admin: Admin, g: Pick<CustomerFileGroup, "so_order_id" | "partner_id">): Promise<boolean> {
  if (g.so_order_id) return true;
  if (!g.partner_id) return false;
  const { count } = await admin.from("so_orders").select("id", { count: "exact", head: true }).eq("customer_id", g.partner_id).eq("status", "confirmed");
  return (count ?? 0) > 0;
}

export type QueueInput = {
  channel: string;
  group: CustomerFileGroup;
  externalMessageId: string;
  messageType: string;
  originalName: string | null;
  ext: string;
  mime: string | null;
  sizeBytes: number | null;
  senderRef: string | null;
  senderName: string | null;
  messageText: string | null;
  replyToken: string | null;
  fromStaff: boolean;
  forceNew: boolean;
  /** กลุ่มรับไฟล์: อัลบั้มแยกตามคนส่ง + ลูกค้าที่พนักงานพิมพ์ไว้ */
  intake?: { partnerId: string | null; soOrderId: string | null };
};

export type IntakeTarget = { partner_id: string | null; so_order_id: string | null; label: string };

/**
 * กลุ่มรับไฟล์: หาลูกค้าจากคำที่พนักงานพิมพ์ — เลขใบสั่งขาย → รหัสลูกค้า → ชื่อลูกค้าตรงเป๊ะ → ชื่อที่มีคำนี้ (ต้องเจอคนเดียว)
 *   ไม่เจอ / เจอหลายคน = null (ไฟล์ไป "ไม่ระบุลูกค้า" ให้เลือกทีหลัง)
 */
export async function matchIntakeTarget(admin: Admin, query: string): Promise<IntakeTarget | null> {
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return null;
  const like = q.replace(/[%_\\]/g, (c) => "\\" + c);
  const pName = (p: Rec) => s(p.display_name) || s(p.code) || "ลูกค้า";
  const { data: so } = await admin.from("so_orders").select("id, order_no, customer_id, partners_v2(display_name, code)").ilike("order_no", like).neq("status", "cancelled").limit(2);
  if (so?.length === 1 && so[0].customer_id) {
    const p = (Array.isArray(so[0].partners_v2) ? so[0].partners_v2[0] : so[0].partners_v2) as Rec | null;
    return { partner_id: so[0].customer_id as string, so_order_id: so[0].id as string, label: `${p ? pName(p) : "ลูกค้า"} (${s(so[0].order_no)})` };
  }
  // รหัสตรงเป๊ะ → ชื่อตรงเป๊ะ → ชื่อมีคำนี้ · แต่ละขั้นต้องเจอคนเดียว (เจอหลายคน = ไม่เดา)
  for (const [col, pat] of [["code", like], ["display_name", like], ["display_name", `%${like}%`]] as const) {
    const { data } = await admin.from("partners_v2").select("id, display_name, code, is_active").ilike(col, pat).limit(3);
    const rows = ((data ?? []) as Rec[]).filter((p) => p.is_active !== false);
    if (rows.length > 1) return null;
    if (rows.length === 1) return { partner_id: rows[0].id as string, so_order_id: null, label: pName(rows[0]) };
  }
  return null;
}

/** จด log ไฟล์ 1 ชิ้น + ตัดสินว่าเก็บไหม · ไลน์ส่งซ้ำ (id เดิม) = คืน null · เก็บ = เปิด/ต่ออัลบั้มให้ */
export async function queueCustomerFile(admin: Admin, s0: CustomerFilesSettings, q: QueueInput): Promise<{ itemId: string; keep: boolean; submissionId: string | null } | null> {
  const hasOrder = q.fromStaff || q.intake ? false : await groupHasOrder(admin, q.group);
  const d = decideFile(s0, { ext: q.ext, sizeBytes: q.sizeBytes, isImageMessage: q.messageType === "image", fromStaff: q.fromStaff, groupHasOrder: hasOrder, intake: !!q.intake });
  const row = {
    channel: q.channel, group_id: q.group.id, external_message_id: q.externalMessageId, message_type: q.messageType,
    original_name: q.originalName, ext: q.ext || null, mime: q.mime, size_bytes: q.sizeBytes,
    sender_ref: q.senderRef, sender_name: q.senderName, message_text: q.messageText, reply_token: q.replyToken,
    status: d.keep ? "queued" : "skipped", storage: d.keep ? d.storage : null, reason: d.reason,
  };
  const { data, error } = await admin.from("customer_file_items").upsert(row, { onConflict: "channel,external_message_id", ignoreDuplicates: true }).select("id").maybeSingle();
  if (error) { console.error("[customer-files] queue", error.message); return null; }
  if (!data?.id) return null;   // ส่งซ้ำ
  if (!d.keep) return { itemId: data.id as string, keep: false, submissionId: null };
  const { data: sub, error: e2 } = await admin.rpc("customer_file_submission_for", {
    p_group: q.group.id, p_window_min: s0.burst_min, p_force_new: q.forceNew, p_sender: q.senderName ?? "", p_text: q.messageText ?? "",
    ...(q.intake ? { p_sender_ref: q.senderRef ?? "", p_partner: q.intake.partnerId, p_so: q.intake.soOrderId } : {}),
  });
  if (e2) console.error("[customer-files] submission", e2.message);
  const submissionId = (sub as string | null) ?? null;
  if (submissionId) await admin.from("customer_file_items").update({ submission_id: submissionId }).eq("id", data.id);
  await admin.from("customer_file_groups").update({ last_file_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", q.group.id);
  return { itemId: data.id as string, keep: true, submissionId };
}

/** ไบต์หัวไฟล์บอกว่าเป็นโปรแกรม (Windows/Linux/Mac/สคริปต์) — ไม่เปิดไฟล์ ดูแค่ 4 ไบต์แรก */
export function looksExecutable(b: Uint8Array): boolean {
  if (b.length < 2) return false;
  if (b[0] === 0x4d && b[1] === 0x5a) return true;   // MZ (exe/dll)
  if (b.length >= 4 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46) return true;   // ELF
  if (b.length >= 4 && ((b[0] === 0xcf && b[1] === 0xfa && b[2] === 0xed && b[3] === 0xfe) || (b[0] === 0xfe && b[1] === 0xed && b[2] === 0xfa))) return true;   // Mach-O
  if (b[0] === 0x23 && b[1] === 0x21) return true;   // #! script
  return false;
}

type ItemRow = {
  id: string; channel: string; group_id: string | null; submission_id: string | null; external_message_id: string; message_type: string | null;
  original_name: string | null; ext: string | null; mime: string | null; size_bytes: number | null; sender_name: string | null;
  message_text: string | null; status: string; storage: "r2" | "drive" | null; temp_r2_key: string | null; asset_id: string | null; attempts: number;
};
const ITEM_COLS = "id, channel, group_id, submission_id, external_message_id, message_type, original_name, ext, mime, size_bytes, sender_name, message_text, status, storage, temp_r2_key, asset_id, attempts";

/** ตัวดึงไฟล์ของช่องทาง (LINE = ดึงจาก api-data.line.me ด้วยโทเคนบอท) · null = ดึงไม่ได้ */
export type CustomerFileFetcher = (item: { channel: string; group_id: string | null; external_message_id: string }) => Promise<{ bytes: Uint8Array; type: string } | null>;

/** โฟลเดอร์ Drive: [ฐาน] › [ชื่อลูกค้า] › [YYYY-MM] */
async function driveFolderFor(admin: Admin, st: CustomerFilesSettings, partnerName: string): Promise<string> {
  const base = st.drive_folder_id || await driveEnsureFolder("ไฟล์จากลูกค้า", DRIVE_ROOT_FOLDER_ID);
  const cust = await driveEnsureFolder(safeFileName(partnerName, "ยังไม่ระบุลูกค้า"), base);
  const ym = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  return driveEnsureFolder(ym, cust);
}

/** อัปไฟล์ขึ้น Drive แบบ resumable (ไฟล์ใหญ่ได้ · ส่งจากเซิร์ฟเวอร์ ไม่ติดลิมิต body ของ Vercel) */
async function driveUploadBig(name: string, mime: string, bytes: Uint8Array, parentId: string): Promise<{ id: string; webViewLink: string }> {
  const loc = await driveCreateResumableSession(name, mime, parentId);
  const token = await driveAccessToken();
  const res = await fetch(`${loc}${loc.includes("?") ? "&" : "?"}fields=id,webViewLink`, {
    method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": mime || "application/octet-stream" }, body: Buffer.from(bytes),
    signal: AbortSignal.timeout(240_000),
  });
  const j = (await res.json().catch(() => ({}))) as { id?: string; webViewLink?: string; error?: { message?: string } };
  if (!res.ok || !j.id) throw new Error(`อัปขึ้น Drive ไม่สำเร็จ: ${j.error?.message || res.status}`);
  return { id: j.id, webViewLink: j.webViewLink || `https://drive.google.com/file/d/${j.id}/view` };
}

async function readR2(key: string): Promise<Uint8Array | null> {
  try {
    const obj = await r2GetObject(key);
    if (!obj) return null;
    return new Uint8Array(await new Response(obj.body).arrayBuffer());
  } catch { return null; }
}

async function partnerNameOf(admin: Admin, groupId: string | null, submissionId: string | null): Promise<string> {
  // อัลบั้มมีลูกค้าของตัวเอง (กลุ่มรับไฟล์ = ลูกค้าตามที่พนักงานพิมพ์) → ใช้ชื่อนั้นก่อน
  if (submissionId) {
    const { data: sub } = await admin.from("customer_file_submissions").select("partner_id, partners_v2(display_name, code)").eq("id", submissionId).maybeSingle();
    const sp = (Array.isArray(sub?.partners_v2) ? sub?.partners_v2[0] : sub?.partners_v2) as Rec | null | undefined;
    if (sp) return s(sp.display_name) || s(sp.code) || "";
    if (sub) return "";
  }
  if (!groupId) return "";
  const { data } = await admin.from("customer_file_groups").select("name, partner_id, partners_v2(display_name, code)").eq("id", groupId).maybeSingle();
  const p = (Array.isArray(data?.partners_v2) ? data?.partners_v2[0] : data?.partners_v2) as Rec | null | undefined;
  return s(p?.display_name) || s(p?.code) || "";
}

/**
 * เก็บไฟล์ 1 ชิ้นจริง (เรียกซ้ำได้ · cron เรียกตอนลองใหม่) — คืนสถานะสุดท้าย
 *   queued → ดึงไฟล์ → R2 (stored) หรือ Drive (drive) · Drive พัง → พักใน R2 (pending_drive) ให้ cron ลองใหม่
 */
export async function processCustomerFile(admin: Admin, itemId: string, fetcher: CustomerFileFetcher): Promise<string> {
  const now = new Date().toISOString();
  const { data: claimed } = await admin.from("customer_file_items")
    .update({ status: "processing", updated_at: now }).eq("id", itemId).in("status", ["queued", "pending_drive"]).select(ITEM_COLS).maybeSingle();
  if (!claimed) return "busy";
  const it = claimed as ItemRow;
  const wasPending = it.temp_r2_key != null;
  const attempts = (it.attempts ?? 0) + 1;
  const st = await loadCustomerFilesSettings(admin);
  const fail = async (status: "queued" | "failed" | "pending_drive" | "skipped", err: string, extra: Rec = {}) => {
    await admin.from("customer_file_items").update({ status, last_error: err.slice(0, 500), attempts, updated_at: new Date().toISOString(), ...extra }).eq("id", it.id);
    return status;
  };

  // 1) ได้ไบต์ไฟล์: จากที่พักใน R2 (ลองขึ้น Drive ใหม่) หรือดึงจากช่องทาง
  let bytes: Uint8Array | null = null;
  let type = it.mime || "";
  if (it.temp_r2_key) bytes = await readR2(it.temp_r2_key);
  else {
    const got = await fetcher(it).catch(() => null);
    if (got) { bytes = got.bytes; type = type || got.type; }
  }
  if (!bytes || bytes.byteLength === 0) {
    return fail(attempts >= 3 ? "failed" : (wasPending ? "pending_drive" : "queued"), wasPending ? "อ่านไฟล์ที่พักไว้ไม่ได้" : "ดึงไฟล์จากแชตไม่ได้ (ไฟล์อาจหมดเวลาเก็บของแชตแล้ว)");
  }
  if (looksExecutable(bytes)) return fail("skipped", "หัวไฟล์เป็นโปรแกรม — ไม่เก็บเพื่อความปลอดภัย", { reason: "ไฟล์ปลอมนามสกุล (เป็นโปรแกรม)" });

  // ขนาดจริง (รูปไลน์ไม่บอกขนาดล่วงหน้า) → ตัดสินที่เก็บซ้ำ
  const size = bytes.byteLength;
  const ext = it.ext || extOf(it.original_name) || "";
  if (size > st.max_mb * 1024 * 1024) return fail("skipped", `ไฟล์ใหญ่ ${fileSizeText(size)} เกินที่ตั้งไว้`, { size_bytes: size, reason: `ใหญ่เกิน ${st.max_mb} MB` });
  let storage: "r2" | "drive" = it.storage ?? "r2";
  if (storage === "r2" && size > st.drive_cutoff_mb * 1024 * 1024) storage = "drive";
  const mime = type || MIME_FOR_EXT[ext] || "application/octet-stream";
  const name = safeFileName(it.original_name, `${it.external_message_id}.${ext || "bin"}`);
  const partnerName = await partnerNameOf(admin, it.group_id, it.submission_id);

  // 2) เก็บ
  let r2Key: string | null = it.temp_r2_key;
  let driveId: string | null = null;
  let driveUrl: string | null = null;
  let driveErr: string | null = null;
  if (storage === "drive") {
    if (!driveConfigured()) driveErr = "ยังไม่ได้ต่อ Google Drive";
    else {
      try {
        const folder = await driveFolderFor(admin, st, partnerName);
        const up = await driveUploadBig(name, mime, bytes, folder);
        driveId = up.id; driveUrl = up.webViewLink;
      } catch (e) { driveErr = e instanceof Error ? e.message : String(e); }
    }
  }
  if (!driveId && !r2Key) {
    // เก็บใน R2 (ไฟล์เล็ก) หรือพักไว้ใน R2 เพราะ Drive พัง — ไฟล์ต้องไม่หาย
    const ym = new Date().toISOString().slice(0, 7);
    r2Key = `customer-files/${storage === "drive" ? "pending/" : ""}${ym}/${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
    try { await r2PutObject(r2Key, bytes, mime); }
    catch (e) { return fail(attempts >= 5 ? "failed" : "queued", `เก็บไฟล์ไม่สำเร็จ: ${e instanceof Error ? e.message : e}`); }
  }

  // 3) แถวในคลัง (assets) — Drive ใช้ r2_key "drive:<id>" (รูปย่อจาก Drive ผ่าน /api/drive/thumb · ทำพรีวิวไม่ได้ = ไอคอน)
  const assetKey = driveId ? `drive:${driveId}` : r2Key!;
  const desc = [it.sender_name ? `ส่งโดย ${it.sender_name}` : "", it.message_text ? `ข้อความ: ${it.message_text}` : ""].filter(Boolean).join("\n") || null;
  let assetId = it.asset_id;
  if (assetId) {
    await admin.from("assets").update({ r2_key: assetKey, master_url: driveUrl ?? undefined, drive_file_id: driveId ?? undefined, updated_at: new Date().toISOString() }).eq("id", assetId);
  } else {
    const { data: a, error } = await admin.from("assets").insert({
      title: name.replace(/\.[^.]+$/, ""), file_name: name, r2_key: assetKey, asset_type: assetTypeOf(ext), content_type: mime, ext: ext || null,
      size_bytes: size, status: "active", uploaded_by: `บอท ${it.channel.toUpperCase()}`, source: CUSTOMER_FILE_SOURCE,
      description: desc, keywords: partnerName || null, master_url: driveUrl, drive_file_id: driveId,
    }).select("id").single();
    if (error) return fail(attempts >= 5 ? "failed" : (wasPending ? "pending_drive" : "queued"), `ลงคลังไม่สำเร็จ: ${error.message}`, { temp_r2_key: r2Key });
    assetId = a.id as string;
  }

  if (driveId && wasPending && it.temp_r2_key) await r2DeleteObject(it.temp_r2_key).catch(() => {});   // ขึ้น Drive แล้ว ลบตัวพัก
  const status = driveId ? "drive" : storage === "drive" ? "pending_drive" : "stored";
  await admin.from("customer_file_items").update({
    status, asset_id: assetId, size_bytes: size, mime, storage, drive_file_id: driveId, drive_url: driveUrl,
    temp_r2_key: status === "pending_drive" ? r2Key : null, last_error: driveErr, attempts, updated_at: new Date().toISOString(),
  }).eq("id", it.id);
  if (status === "pending_drive" && !wasPending) await notifyDriveProblem(admin, partnerName, name, driveErr ?? "");
  return status;
}

async function notifyBell(admin: Admin, eventType: string, title: string, body: string | null, link: string, entityId: string | null): Promise<void> {
  if (!(await bellAllowed(admin, eventType))) return;
  const to = await usersWithPerms(admin, ["customer_files.view"]);
  if (!to.length) return;
  await admin.from("erp_notifications").insert(to.slice(0, 50).map((uid) => ({
    user_id: uid, event_type: eventType, title: title.slice(0, 120), body: body?.slice(0, 200) || null,
    link_url: link, entity_type: "customer_file_submission", entity_id: entityId, priority: "normal",
  })));
}

async function notifyDriveProblem(admin: Admin, customer: string, file: string, err: string): Promise<void> {
  await notifyBell(admin, CUSTOMER_FILES_BELL_EVENT, `ไฟล์ลูกค้าขึ้น Drive ไม่ได้ — พักไว้ในคลังแล้ว (${customer || "ยังไม่ระบุลูกค้า"})`, `${file} · ${err}`.slice(0, 200), CUSTOMER_FILES_LINK, null).catch(() => {});
}

/** กลุ่มใหม่ที่ยังไม่ผูกลูกค้า → แจ้งทีมให้ไปผูก (ครั้งเดียวตอนบอทเจอกลุ่มนี้ครั้งแรก) */
export async function notifyUnlinkedGroup(admin: Admin, groupName: string | null): Promise<void> {
  const st = await loadCustomerFilesSettings(admin);
  if (!st.notify_bell) return;
  await notifyBell(admin, CUSTOMER_FILES_UNLINKED_BELL, `บอทเข้ากลุ่มแชตใหม่: ${groupName || "(ไม่มีชื่อกลุ่ม)"}`, "ถ้าเป็นกลุ่มรับไฟล์ของทีม กดแล้วเลือก \"ตั้งเป็นกลุ่มรับไฟล์\" — ยังไม่ตั้ง = บอทไม่เก็บไฟล์จากกลุ่มนี้", `${CUSTOMER_FILES_LINK}&setup=1`, null).catch(() => {});
}

/**
 * ส่งรัวจบแล้ว (ชิ้นนี้เป็นชิ้นล่าสุดของอัลบั้ม) → ตอบในกลุ่ม 1 ครั้ง + แจ้งทีม 1 ครั้งต่ออัลบั้ม
 *   reply: ช่องทางส่งฟังก์ชันตอบกลับมา (LINE = reply token · ฟรี)
 */
export async function finishCustomerFileBatch(admin: Admin, submissionId: string, myItemId: string, reply: ((text: string) => Promise<void>) | null): Promise<void> {
  const { data: last } = await admin.from("customer_file_items").select("id").eq("submission_id", submissionId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last?.id !== myItemId) return;   // มีชิ้นใหม่ตามมา — ให้ชิ้นนั้นสรุป
  const [{ data: sub }, { data: items }] = await Promise.all([
    admin.from("customer_file_submissions").select("id, group_id, partner_id, sender_name, message_text, replied_count, notified_at, started_at, title, customer_file_groups(name, reply_on, kind), partners_v2(display_name, code)").eq("id", submissionId).maybeSingle(),
    admin.from("customer_file_items").select("original_name, status").eq("submission_id", submissionId),
  ]);
  if (!sub) return;
  const kept = (items ?? []).filter((x) => ["stored", "drive", "pending_drive", "queued", "processing"].includes(String(x.status)));
  const n = kept.length;
  if (!n) return;
  const st = await loadCustomerFilesSettings(admin);
  const grp = (Array.isArray(sub.customer_file_groups) ? sub.customer_file_groups[0] : sub.customer_file_groups) as Rec | null;
  const p = (Array.isArray(sub.partners_v2) ? sub.partners_v2[0] : sub.partners_v2) as Rec | null;
  const customer = s(p?.display_name) || s(p?.code) || "ยังไม่ระบุลูกค้า";

  if (reply && st.reply_on && grp?.reply_on !== false && n > Number(sub.replied_count ?? 0)) {
    const url = absoluteUrl(`${CUSTOMER_FILES_LINK}&cfalbum=${submissionId}`);
    const text = grp?.kind === "intake"
      ? (sub.partner_id ? `รับ ${n} ไฟล์แล้ว → ${customer}\nเปิดใน ERP: ${url}` : `รับ ${n} ไฟล์แล้ว · ยังไม่ระบุลูกค้า\nกดเลือกลูกค้า: ${url}\n(ครั้งหน้าพิมพ์ชื่อลูกค้าก่อนส่งไฟล์)`)
      : `รับไฟล์ ${n} ไฟล์แล้ว ทีมงานจะดูให้นะคะ`;
    await reply(text).catch(() => {});
    await admin.from("customer_file_submissions").update({ replied_count: n }).eq("id", submissionId);
  }
  if (sub.notified_at) return;
  await admin.from("customer_file_submissions").update({ notified_at: new Date().toISOString() }).eq("id", submissionId);
  const link = `${CUSTOMER_FILES_LINK}&cfalbum=${submissionId}`;
  const files = kept.map((x) => s(x.original_name) || "รูป").slice(0, 6).join(", ") + (n > 6 ? ` +${n - 6}` : "");
  const title = albumTitle({ title: sub.title as string | null, partner_name: customer, started_at: String(sub.started_at) });
  if (st.notify_bell) await notifyBell(admin, CUSTOMER_FILES_BELL_EVENT, `${customer} ส่งไฟล์ ${n} ไฟล์`, `${files}${sub.message_text ? ` · "${s(sub.message_text).slice(0, 80)}"` : ""}`, link, submissionId).catch(() => {});
  await enqueueDiscordEvent(admin, "customer_files", {
    vars: { customer, count: String(n), files, sender: s(sub.sender_name) || "-", text: s(sub.message_text).slice(0, 300) || "-", album: title },
    link: absoluteUrl(link), dedupeKey: `customer_files:${submissionId}`,
  }).catch(() => null);
}

// ── บันทึกไฟล์ที่อยู่ในคลังแล้วลงหมวด "ไฟล์จากลูกค้า" (ส่งจากหน้าระบบ · SAMPLE Images รอบ 4 2026-12-09) ──
//   ลิงก์ ไม่ทำสำเนา: 1 ครั้ง = 1 อัลบั้ม (customer_file_submissions ไม่มีกลุ่มแชต) + แถว customer_file_items ชี้ assets เดิม
//   ไฟล์ต้นฉบับอยู่ Drive (assets.drive_file_id) = แถว storage "drive" · ไม่งั้น "r2" · ใช้ได้ทุกหน้า (ใบเสนอราคา/ใบสั่งขาย/ใบงาน)
//   ไฟล์ใหม่จากเครื่อง → ลงคลังก่อน (เช่น /api/assets หรือ /api/sample-images/design) แล้วค่อยส่ง id มาที่นี่
export type SaveToCustomerFilesInput = {
  assetIds: string[];
  partnerId: string | null;
  soOrderId?: string | null;
  docNo?: string | null;
  itemType?: CustomerItemType | null;
  source: CustomerFileSource;
  actorName?: string | null;
  note?: string | null;
};

export async function saveToCustomerFiles(admin: Admin, input: SaveToCustomerFilesInput): Promise<{ submissionId: string; itemIds: string[]; assetIds: string[] }> {
  const ids = [...new Set(input.assetIds.filter(Boolean))].slice(0, 500);
  if (!ids.length) throw new Error("ไม่มีไฟล์ให้บันทึก");
  const { data: assets, error: aErr } = await admin.from("assets").select("id, file_name, ext, size_bytes, content_type, drive_file_id, master_url, status").in("id", ids);
  if (aErr) throw new Error(aErr.message);
  const rows = ((assets ?? []) as Rec[]).filter((a) => s(a.status) !== "trashed");
  if (!rows.length) throw new Error("ไม่พบไฟล์ในคลัง");
  const now = new Date().toISOString();
  const { data: sub, error: sErr } = await admin.from("customer_file_submissions").insert({
    group_id: null, partner_id: input.partnerId, so_order_id: input.soOrderId ?? null, channel: "erp", source: input.source,
    sender_name: input.actorName ?? null, message_text: input.note?.slice(0, 2000) || null, started_at: now, last_at: now, file_count: rows.length,
  }).select("id").single();
  if (sErr || !sub) throw new Error(sErr?.message ?? "สร้างอัลบั้มไม่สำเร็จ");
  const submissionId = sub.id as string;
  const { data: items, error: iErr } = await admin.from("customer_file_items").insert(rows.map((a) => {
    const drive = !!s(a.drive_file_id);
    return {
      submission_id: submissionId, group_id: null, asset_id: a.id, channel: "erp", external_message_id: `${input.source}:${submissionId}:${a.id}`,
      message_type: "file", original_name: s(a.file_name) || null, ext: s(a.ext) || extOf(s(a.file_name)) || null, mime: s(a.content_type) || null,
      size_bytes: (a.size_bytes as number | null) ?? null, sender_name: input.actorName ?? null, message_text: input.note?.slice(0, 2000) || null,
      status: drive ? "drive" : "stored", storage: drive ? "drive" : "r2", drive_file_id: s(a.drive_file_id) || null, drive_url: s(a.master_url) || null,
      item_type: input.itemType ?? null, doc_no: input.docNo?.slice(0, 60) || null,
    };
  })).select("id, asset_id");
  if (iErr) {
    await admin.from("customer_file_submissions").update({ deleted_at: new Date().toISOString() }).eq("id", submissionId);
    throw new Error(iErr.message);
  }
  return { submissionId, itemIds: (items ?? []).map((i) => i.id as string), assetIds: (items ?? []).map((i) => i.asset_id as string) };
}

/** ย้อนกลับการบันทึก = ซ่อนอัลบั้มนั้น (ลบแบบเก็บไว้ · ไฟล์ในคลังไม่แตะ) · source กันไปซ่อนอัลบั้มของช่องทางอื่น */
export async function unsaveCustomerFiles(admin: Admin, submissionId: string, source: CustomerFileSource): Promise<boolean> {
  const { data } = await admin.from("customer_file_submissions").update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", submissionId).eq("source", source).is("deleted_at", null).select("id");
  return (data ?? []).length > 0;
}
