/**
 * /api/design-sheets/line-inbox — กล่อง "งานจากไลน์" ของ Design Dashboard
 *
 * GET  ?tab=pending|rejected|converted → { items, counts }   (ร่างที่บอทรับจากกลุ่มไลน์ส่งงานออกแบบ)
 * GET  ?count=1                        → { pending, latest }  (ป้ายตัวเลขบนปุ่ม + ป๊อปเตือน — เบา)
 * GET  ?setup=1                        → (แอดมิน) กลุ่มไลน์ที่บอทอยู่ ให้กด "ใช้กลุ่มนี้" (ตั้งผ่าน /api/admin/line-console)
 * POST (multipart: text + images[])    → วางเอง (สำรองตอนไลน์มีปัญหา / ทดสอบ) → AI อ่าน → คืนร่างใหม่
 * POST JSON { step:"file_start", name, mime, size }  → { upload_url, folder_url }  ไฟล์งานลากวางในเว็บ (กล่องของกลาง DriveUploadBox)
 * POST JSON { step:"file_finish", drive_file_id, name, mime, size, inbox_id? } → { inbox_id, asset_id }  ไม่ส่ง inbox_id = เปิดร่างใหม่
 * PATCH { id, action: file_remove | file_restore, asset_id }   เอาไฟล์ออกจากร่าง (ย้อนกลับได้) / คืนไฟล์
 * PATCH { id, action: file_send, asset_id, target: "sheet"|"ticket", target_id } → { link }   ส่งไฟล์เข้าใบงาน / ตั๋วงานช่าง (ทางลัด Drive ชี้ไฟล์เดิม)
 * PATCH { id, action: file_unsend, link }   ย้อนกลับการส่งไฟล์ (ปุ่มในแจ้งผล)
 *   สิทธิ์ส่งเข้าตั๋ว = ผู้สั่ง/ช่าง/ผู้จัดการตั๋ว หรือ pattern.create (เหมือนแนบไฟล์ในตั๋ว)
 * PATCH { id, action: reject|restore|reread, reason? }
 * PATCH { id, action: merge, target_inbox_id | target_sheet_id, options? }   "รวมกับงาน…" (ร่างอื่นที่รอ / ใบงานที่มีแล้ว)
 *        options (เฉพาะใบงานที่มีแล้ว) = ปลายทางรูปรายรูป · ข้อความเป็น Comment ลูกค้า · ลง Deadline / วันนัด → คืน undo
 * PATCH { id, action: undo_attach, undo }   ย้อนกลับการแนบเข้าใบงาน (ปุ่มในแจ้งผล)
 * GET  ?sheet_dates=<id>               → { deadline, appointment_date } ของใบงาน (โชว์ค่าเดิมก่อนทับ)
 *
 * เปิดใบงานจากร่าง = POST /api/design-sheets พร้อม line_inbox_id (สร้างใบ + แนบรูป + ผูกร่าง ในคำขอเดียว)
 * สิทธิ์: ดู = products.view · แก้/วางเอง = products.edit (เท่าปุ่ม "เพิ่มงาน" เดิม)
 * ของกลางที่ใช้: lib/design-line-inbox · lib/line-intake · writeAudit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { loadLineGroupSetup } from "@/lib/line-intake";
import {
  DESIGN_INTAKE_SLOT, INBOX_TABLE, attachInboxToSheet, countPending, createManualDraft, listInbox, mergeInboxInto, readDraftWithAi,
  rejectInbox, restoreInbox, sheetDates, undoAttachInbox,
} from "@/lib/design-line-inbox";
import { cleanAttachOptions, cleanFileLinks, type AttachUndoToken, type LineInboxTab } from "@/lib/design-line-inbox-shared";
import {
  finishManualFile, linkFileToSheet, linkFileToTicket, removeInboxFile, restoreInboxFile, startManualFileUpload, unlinkFile,
} from "@/lib/design-line-inbox-files";
import { canWorkOn } from "@/lib/pattern-tickets";
import { loadActor, PATTERN_TABLE } from "@/lib/pattern-tickets-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;   // วางเอง = รอ AI อ่านจบในคำขอเดียว

const str = (v: unknown) => String(v ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS: LineInboxTab[] = ["pending", "rejected", "converted"];

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();

  if (sp.has("setup")) {
    const deniedAdmin = await guardApi(request, "admin.users"); if (deniedAdmin) return deniedAdmin;
    // กลุ่มที่ใช้กับระบบอื่นอยู่แล้วทุกกลุ่ม = เตือน (ทุกข้อความในกลุ่มนี้จะเข้ากล่อง)
    return NextResponse.json({ ...(await loadLineGroupSetup(admin, DESIGN_INTAKE_SLOT, "any")), error: null });
  }

  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  if (sp.has("sheet_dates")) {
    const sid = str(sp.get("sheet_dates"));
    if (!UUID.test(sid)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
    const d = await sheetDates(admin, sid);
    return d ? NextResponse.json({ ...d, error: null }) : NextResponse.json({ error: "ไม่พบใบงานนี้" }, { status: 404 });
  }
  if (sp.has("count")) {
    const [pending, cfg, newest] = await Promise.all([
      countPending(admin),
      admin.from("china_app_settings").select("sval").eq("skey", "line_config").maybeSingle(),
      // งานใหม่สุดที่ยังรอ — ป๊อปเตือนบนแดชบอร์ดดูว่า "มีงานใหม่หลังกดไม่ต้องเตือนวันนี้" ไหม
      admin.from(INBOX_TABLE).select("last_message_at").eq("status", "pending").order("last_message_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const groups = ((cfg.data as { sval?: { groups?: Record<string, string> } } | null)?.sval?.groups) ?? {};
    const latest = (newest.data as { last_message_at?: string } | null)?.last_message_at ?? null;
    return NextResponse.json({ pending, latest, group_ready: !!str(groups[DESIGN_INTAKE_SLOT]), error: null });
  }
  const tab = (TABS as string[]).includes(str(sp.get("tab"))) ? (str(sp.get("tab")) as LineInboxTab) : "pending";
  try {
    return NextResponse.json({ ...(await listInbox(admin, tab)), error: null });
  } catch (e) {
    return NextResponse.json({ items: [], error: e instanceof Error ? e.message : "โหลดกล่องงานจากไลน์ไม่สำเร็จ" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  if ((request.headers.get("content-type") ?? "").includes("application/json")) return postFile(request);
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const text = str(form.get("text")).slice(0, 4000);
  const files = form.getAll("images").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f).slice(0, 6);
  if (!text && files.length === 0) return NextResponse.json({ error: "ใส่ข้อความหรือรูปอย่างน้อย 1 อย่าง" }, { status: 400 });
  for (const f of files) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) return NextResponse.json({ error: `"${f.name}" ไม่ใช่รูป jpg/png/webp` }, { status: 400 });
    if (f.size > 4 * 1024 * 1024) return NextResponse.json({ error: `"${f.name}" ใหญ่เกิน 4MB` }, { status: 400 });
  }
  const actor = await requestActor(supabaseFromRequest(request));
  try {
    const images = await Promise.all(files.map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()), type: f.type })));
    const row = await createManualDraft(supabaseAdmin(), { text, images, actor: { id: actor.id, name: actor.name } });
    return NextResponse.json({ id: row?.id ?? null, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" }, { status: 500 });
  }
}

/** ไฟล์งานลากวางในเว็บ: เปิดช่องส่งเข้า Drive → (เบราว์เซอร์ส่งทีละชิ้น) → ลงคลัง + ผูกเข้าร่าง */
async function postFile(request: NextRequest): Promise<NextResponse> {
  let body: { step?: string; name?: string; mime?: string; size?: number; drive_file_id?: string; inbox_id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const size = Number(body.size);
  try {
    if (body.step === "file_start") {
      return NextResponse.json({ data: await startManualFileUpload(str(body.name), str(body.mime), size), error: null });
    }
    if (body.step === "file_finish") {
      const inboxId = str(body.inbox_id);
      if (inboxId && !UUID.test(inboxId)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
      const actor = await requestActor(supabaseFromRequest(request));
      const r = await finishManualFile(supabaseAdmin(), {
        driveFileId: str(body.drive_file_id), name: str(body.name), mime: str(body.mime), size, inboxId: inboxId || null,
        actor: { id: actor.id, name: actor.name },
      });
      return NextResponse.json({ ...r, error: null });
    }
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ" }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  let body: { id?: string; action?: string; reason?: string; target_inbox_id?: string; target_sheet_id?: string; options?: unknown; undo?: unknown; asset_id?: string; target?: string; target_id?: string; link?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const id = str(body.id);
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const who = { id: actor.id, name: actor.name };

  if (body.action === "reject") {
    const ok = await rejectInbox(admin, id, who, str(body.reason) || null);
    return ok ? NextResponse.json({ ok: true, error: null }) : NextResponse.json({ error: "งานนี้ไม่ได้อยู่ในสถานะรอเปิดใบงานแล้ว" }, { status: 409 });
  }
  if (body.action === "restore") {
    const ok = await restoreInbox(admin, id, who);
    return ok ? NextResponse.json({ ok: true, error: null }) : NextResponse.json({ error: "กู้คืนไม่ได้ — งานนี้ไม่ได้อยู่ในแท็บไม่ใช่งาน" }, { status: 409 });
  }
  if (body.action === "reread") {
    const row = await readDraftWithAi(admin, id, null);
    if (!row) return NextResponse.json({ error: "ไม่พบงานนี้" }, { status: 404 });
    return NextResponse.json({ ok: true, ai_error: row.ai_error ?? null, error: null });
  }
  if (body.action === "merge") {
    const toInbox = str(body.target_inbox_id), toSheet = str(body.target_sheet_id);
    if (!!toInbox === !!toSheet || !UUID.test(toInbox || toSheet)) return NextResponse.json({ error: "เลือกงานที่จะรวมก่อน" }, { status: 400 });
    let opts;
    if (!toInbox && body.options) {
      const { data: src } = await admin.from("design_sheet_line_inbox").select("image_keys").eq("id", id).maybeSingle();
      const keys = (src as { image_keys?: unknown } | null)?.image_keys;
      opts = cleanAttachOptions(body.options, Array.isArray(keys) ? keys.length : 0);
    }
    const r = toInbox ? await mergeInboxInto(admin, id, toInbox, who) : await attachInboxToSheet(admin, id, toSheet, who, opts);
    return r.ok ? NextResponse.json({ ...r, error: null }) : NextResponse.json({ error: r.error }, { status: 409 });
  }
  if (body.action === "file_remove" || body.action === "file_restore") {
    const assetId = str(body.asset_id);
    if (!UUID.test(assetId)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 400 });
    const r = body.action === "file_remove" ? await removeInboxFile(admin, id, assetId, who) : await restoreInboxFile(admin, id, assetId, who);
    return r.ok ? NextResponse.json({ ...r, error: null }) : NextResponse.json({ error: r.error }, { status: 409 });
  }
  if (body.action === "file_send" || body.action === "file_unsend") {
    const asTicket = body.action === "file_send" ? body.target === "ticket" : cleanFileLinks([body.link])[0]?.kind === "pattern_ticket";
    const ticketId = body.action === "file_send" ? str(body.target_id) : cleanFileLinks([body.link])[0]?.record_id ?? "";
    if (asTicket) {
      const { data: t } = await admin.from(PATTERN_TABLE).select("status, requester_id, assignee_id").eq("id", ticketId).maybeSingle();
      const pa = await loadActor(request, admin);
      if (!t) return NextResponse.json({ error: "ไม่พบตั๋วนี้" }, { status: 404 });
      if (!canWorkOn(t, pa) && !pa.canCreate) return NextResponse.json({ error: "คุณแนบไฟล์ในตั๋วนี้ไม่ได้" }, { status: 403 });
    }
    if (body.action === "file_unsend") {
      const link = cleanFileLinks([body.link])[0];
      if (!link) return NextResponse.json({ error: "ข้อมูลย้อนกลับไม่ถูกต้อง" }, { status: 400 });
      const r = await unlinkFile(admin, link, who);
      return r.ok ? NextResponse.json({ ok: true, error: null }) : NextResponse.json({ error: r.error }, { status: 409 });
    }
    const assetId = str(body.asset_id), targetId = str(body.target_id);
    if (!UUID.test(assetId) || !UUID.test(targetId)) return NextResponse.json({ error: "เลือกปลายทางก่อน" }, { status: 400 });
    // ไฟล์ต้องเป็นของร่างนี้ (กันส่งไฟล์อื่นในคลังผ่านช่องนี้)
    const { data: own } = await admin.from("asset_usages").select("id").eq("asset_id", assetId).eq("module", "design_line_inbox").eq("record_id", id).maybeSingle();
    if (!own) return NextResponse.json({ error: "ไม่พบไฟล์นี้ในงาน" }, { status: 404 });
    const r = asTicket ? await linkFileToTicket(admin, assetId, targetId, who) : await linkFileToSheet(admin, assetId, targetId, who);
    return r.ok ? NextResponse.json({ link: r.link, error: null }) : NextResponse.json({ error: r.error }, { status: 409 });
  }
  if (body.action === "undo_attach") {
    const u = (body.undo ?? {}) as Partial<AttachUndoToken>;
    if (str(u.inbox_id) !== id || !UUID.test(str(u.sheet_id))) return NextResponse.json({ error: "ข้อมูลย้อนกลับไม่ถูกต้อง" }, { status: 400 });
    const ISO = /^\d{4}-\d{2}-\d{2}$/;
    const ids = (Array.isArray(u.attachment_ids) ? u.attachment_ids : []).map(String).filter((x) => UUID.test(x));
    const cid = str(u.comment_id);
    const dates = (Array.isArray(u.dates) ? u.dates : [])
      .filter((d) => d && (d.field === "deadline" || d.field === "appointment_date") && ISO.test(str(d.new)))
      .map((d) => ({ field: d.field, old: ISO.test(str(d.old)) ? str(d.old) : null, new: str(d.new) }));
    const r = await undoAttachInbox(admin, { inbox_id: id, sheet_id: str(u.sheet_id), attachment_ids: ids, comment_id: UUID.test(cid) ? cid : null, dates, file_links: cleanFileLinks(u.file_links) }, who);
    return r.ok ? NextResponse.json({ ok: true, error: null }) : NextResponse.json({ error: r.error }, { status: 409 });
  }
  return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
}
