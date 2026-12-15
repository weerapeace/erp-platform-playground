/**
 * แคปแชท → คำสั่งพิเศษ — /api/order-ops/chat-capture · คู่มือ docs/chat-capture.md
 *
 *   POST (body = ไฟล์รูป, Content-Type image/png|jpeg|webp) ?capture=<id>&source=desktop|paste
 *        → เก็บรูปลง R2 · ไม่มี capture / ชุดเดิมเพิ่มไม่ได้ = สร้างชุดใหม่ · ตอบ { id, count, appended, url }
 *        แอปปุ่มลัดบนเครื่อง (desktop) ส่งมาทางนี้ด้วย token ของแอปเอง (/desktop-link)
 *        &mode=add = ปุ่ม "เพิ่มรูป" (แชทยาว): ต่อเข้าชุด capture หรือชุดล่าสุดที่ยังไม่บันทึกของตัวเอง เท่านั้น
 *                    ต่อไม่ได้ = 409 ไม่สร้างชุดใหม่ (กันรูปไปเป็นงานลูกค้าคนอื่น)
 *   POST ?action=read  { id }   → ให้ AI อ่านทุกรูปในชุด (ค่าใช้จ่าย ai.chat_capture) · ตอบชุด + ออเดอร์ + คำสั่งเดิม
 *   GET  ?id=<id>                → ชุด + ออเดอร์ + คำสั่งเดิม
 *   GET  ?id=<id>&img=<n>        → ไฟล์รูปที่ n (ผ่านด่านสิทธิ์ — รูปแชทมีข้อมูลลูกค้า)
 *   PATCH { id, action: saved(instruction_ids) | discard | restore | remove_image(key) }
 *
 * สิทธิ์: ดู = order_ops.view · ส่งรูป/อ่าน/บันทึก = order_ops.edit · audit ทุกการเปลี่ยนสถานะ
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { whoAmI } from "@/lib/order-ops-server";
import { CAPTURE_MAX_BYTES, CAPTURE_MIMES, canAppendImage, type CaptureImage, type CaptureStatus } from "@/lib/chat-capture";
import {
  CAPTURE_ENTITY, CAPTURE_TABLE, captureContext, loadCaptureImageBytes, readCaptureImages, storeCaptureImage, type CaptureRow,
} from "@/lib/chat-capture-server";
import { AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

const uuidRe = /^[0-9a-f-]{36}$/i;
const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const noStore = { "Cache-Control": "no-store" };

async function loadRow(admin: ReturnType<typeof supabaseAdmin>, id: string): Promise<CaptureRow | null> {
  const { data } = await admin.from(CAPTURE_TABLE).select("*").eq("id", id).maybeSingle();
  return (data as CaptureRow | null) ?? null;
}

/** ส่งกลับหน้าจอ: ไม่ส่ง key รูป (ใช้เลขลำดับ ?img=n แทน) */
function publicRow(r: CaptureRow) {
  return { ...r, images: r.images.map((im, n) => ({ n, mime: im.mime, size: im.size, at: im.at })) };
}

export async function GET(request: Request) {
  const denied = await guardApi(request, "order_ops.view");
  if (denied) return denied;
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (!uuidRe.test(id)) return bad("ไม่พบชุดรูปแคป");
  const admin = supabaseAdmin();
  const row = await loadRow(admin, id);
  if (!row) return bad("ไม่พบชุดรูปแคป", 404);
  const img = url.searchParams.get("img");
  if (img !== null) {
    const im = row.images[Number(img)];
    if (!im) return bad("ไม่พบรูป", 404);
    const got = await loadCaptureImageBytes(im.key).catch(() => null);
    if (!got) return bad("โหลดรูปไม่ได้", 404);
    return new NextResponse(Buffer.from(got.bytes), { headers: { "Content-Type": got.mime, "Cache-Control": "private, max-age=600" } });
  }
  const ctx = await captureContext(admin, row.order_no ?? row.result?.order_no ?? null);
  return NextResponse.json({ capture: publicRow(row), ...ctx }, { headers: noStore });
}

export async function POST(request: Request) {
  const denied = await guardApi(request, "order_ops.edit");
  if (denied) return denied;
  const url = new URL(request.url);
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);

  // ── ให้ AI อ่าน ──
  if (url.searchParams.get("action") === "read") {
    const body = await request.json().catch(() => ({})) as { id?: string };
    const id = String(body.id ?? "");
    if (!uuidRe.test(id)) return bad("ไม่พบชุดรูปแคป");
    const row = await loadRow(admin, id);
    if (!row || row.deleted_at) return bad("ไม่พบชุดรูปแคป", 404);
    if (!row.images.length) return bad("ยังไม่มีรูปในชุดนี้");
    await admin.from(CAPTURE_TABLE).update({ status: "reading", error: null, updated_at: new Date().toISOString() }).eq("id", id);
    try {
      const result = await readCaptureImages(admin, row.images, { request, place: null });
      const patch = { result, status: (row.status === "saved" ? "saved" : "ready") as CaptureStatus, read_images: row.images.length, order_no: result.order_no ?? row.order_no, error: null, updated_at: new Date().toISOString() };
      await admin.from(CAPTURE_TABLE).update(patch).eq("id", id);
      const next = { ...row, ...patch } as CaptureRow;
      const ctx = await captureContext(admin, next.order_no);
      if (ctx.order && ctx.order.id !== row.platform_order_id) await admin.from(CAPTURE_TABLE).update({ platform_order_id: ctx.order.id }).eq("id", id);
      return NextResponse.json({ capture: publicRow(next), ...ctx }, { headers: noStore });
    } catch (e) {
      const msg = e instanceof ServiceOffError ? "ผู้ดูแลปิด AI อ่านรูปแชทไว้ — กรอกเองได้ตามปกติ"
        : e instanceof BudgetExceededError ? "งบ AI เดือนนี้ครบแล้ว — กรอกเองได้ตามปกติ"
        : e instanceof AccessDeniedError ? "บัญชีนี้ยังไม่ได้รับสิทธิ์ใช้ AI อ่านรูปแชท"
        : "อ่านรูปไม่สำเร็จ — ลองกดอ่านใหม่ หรือกรอกเอง";
      console.error("[chat-capture] read failed:", e instanceof Error ? e.message : e);
      await admin.from(CAPTURE_TABLE).update({ status: row.status === "saved" ? "saved" : "failed", error: msg, updated_at: new Date().toISOString() }).eq("id", id);
      return NextResponse.json({ error: msg }, { status: e instanceof AccessDeniedError ? 403 : 502 });
    }
  }

  // ── รับรูป ──
  const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!(CAPTURE_MIMES as readonly string[]).includes(mime)) return bad("รับเฉพาะรูป PNG / JPG / WEBP");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.byteLength) return bad("ไม่มีรูปมาด้วย");
  if (bytes.byteLength > CAPTURE_MAX_BYTES) return bad("รูปใหญ่เกินไป — ย่อรูปแล้วลองใหม่", 413);
  const source = url.searchParams.get("source") === "paste" ? "paste" : "desktop";

  let row: CaptureRow | null = null;
  const addOnly = url.searchParams.get("mode") === "add";
  const want = url.searchParams.get("capture") ?? "";
  if (addOnly) {
    let cur = uuidRe.test(want) ? await loadRow(admin, want) : null;
    if (!cur || cur.created_by !== me.id) {
      // แอปเพิ่งเปิดใหม่/ไม่รู้ชุด → ชุดล่าสุดของตัวเอง (ภายใน 1 วัน)
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data } = await admin.from(CAPTURE_TABLE).select("*").eq("created_by", me.id).gte("created_at", since)
        .order("created_at", { ascending: false }).limit(1);
      cur = ((data ?? [])[0] as CaptureRow | undefined) ?? null;
    }
    if (!cur) return bad("ยังไม่มีชุดรูปให้เพิ่ม — กดปุ่มแคปแชทก่อน", 409);
    const why = canAppendImage(cur);
    if (why) return bad(`${why} — กดปุ่มแคปแชทเพื่อเริ่มชุดใหม่`, 409);
    row = cur;
  }
  if (!addOnly && uuidRe.test(want)) {
    const cur = await loadRow(admin, want);
    // เพิ่มลงชุดเดิมได้เฉพาะชุดของตัวเองที่ยังไม่บันทึก/ไม่ทิ้ง · ไม่ได้ = เริ่มชุดใหม่ (แอปบอกคนใช้เอง)
    if (cur && cur.created_by === me.id && !canAppendImage(cur)) row = cur;
  }
  let appended = !!row;
  if (!row) {
    const { data, error } = await admin.from(CAPTURE_TABLE).insert({ source, status: "new", created_by: me.id, created_by_name: me.name }).select("*").single();
    if (error || !data) { console.error("[chat-capture] insert:", error?.message); return bad("สร้างชุดรูปไม่สำเร็จ — ลองใหม่", 500); }
    row = data as CaptureRow;
    appended = false;
    await writeAudit(admin, { action: "create", entityType: CAPTURE_ENTITY, entityId: row.id, actorId: me.id, actorName: me.name, metadata: { source } });
  }
  let image: CaptureImage;
  try { image = await storeCaptureImage(row.id, row.images.length + 1, bytes, mime); }
  catch (e) { console.error("[chat-capture] r2:", e instanceof Error ? e.message : e); return bad("เก็บรูปไม่สำเร็จ — ลองใหม่", 500); }
  const images = [...row.images, image];
  await admin.from(CAPTURE_TABLE).update({ images, status: row.status === "failed" ? "ready" : row.status, updated_at: new Date().toISOString() }).eq("id", row.id);
  return NextResponse.json({ id: row.id, count: images.length, appended, url: `/order-ops/instructions?capture=${row.id}` }, { headers: noStore });
}

export async function PATCH(request: Request) {
  const denied = await guardApi(request, "order_ops.edit");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const body = await request.json().catch(() => ({})) as { id?: string; action?: string; instruction_ids?: unknown; key?: unknown; n?: unknown };
  const id = String(body.id ?? "");
  if (!uuidRe.test(id)) return bad("ไม่พบชุดรูปแคป");
  const row = await loadRow(admin, id);
  if (!row) return bad("ไม่พบชุดรูปแคป", 404);
  const now = new Date().toISOString();
  const audit = (action: string, metadata: Record<string, unknown>) =>
    writeAudit(admin, { action, entityType: CAPTURE_ENTITY, entityId: id, actorId: me.id, actorName: me.name, metadata });

  if (body.action === "saved") {
    const ids = (Array.isArray(body.instruction_ids) ? body.instruction_ids : []).map(String).filter((x) => uuidRe.test(x)).slice(0, 20);
    if (!ids.length) return bad("ไม่มีคำสั่งพิเศษที่บันทึก");
    const merged = [...new Set([...(row.instruction_ids ?? []), ...ids])];
    await admin.from(CAPTURE_TABLE).update({ status: "saved", instruction_ids: merged, saved_at: now, updated_at: now, deleted_at: null }).eq("id", id);
    await audit("update", { name: row.order_no ?? undefined, changes: { status: { from: row.status, to: "saved" }, instruction_ids: { from: row.instruction_ids, to: merged } } });
    // ประวัติของคำสั่งพิเศษ: บอกว่ามาจากรูปแชทชุดไหน
    for (const insId of ids) await writeAudit(admin, { action: "chat_capture", entityType: "order_instructions", entityId: insId, actorId: me.id, actorName: me.name, metadata: { capture_id: id, images: row.images.length } });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "discard" || body.action === "restore") {
    const discard = body.action === "discard";
    if (discard && row.status === "saved") return bad("ชุดนี้บันทึกเป็นคำสั่งพิเศษแล้ว — ลบที่คำสั่งพิเศษแทน");
    const to = discard ? "discarded" : (row.result ? "ready" : "new");
    await admin.from(CAPTURE_TABLE).update({ status: to, deleted_at: discard ? now : null, updated_at: now }).eq("id", id);
    await audit(discard ? "delete" : "restore", { name: row.order_no ?? undefined, changes: { status: { from: row.status, to } } });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "remove_image") {
    if (row.status === "saved") return bad("ชุดนี้บันทึกแล้ว — เอารูปออกไม่ได้");
    const n = Number(body.n);
    if (!Number.isInteger(n) || !row.images[n]) return bad("ไม่พบรูป");
    const images = row.images.filter((_, i) => i !== n);
    // รูปใน R2 ยังเก็บไว้ (กดย้อนกลับได้) — ย้อนกลับ = action restore_image
    await admin.from(CAPTURE_TABLE).update({ images, read_images: Math.min(row.read_images, images.length), updated_at: now }).eq("id", id);
    await audit("update", { name: row.order_no ?? undefined, changes: { images: { from: row.images.length, to: images.length } }, removed: row.images[n].key });
    return NextResponse.json({ ok: true, removed: row.images[n], count: images.length });
  }
  if (body.action === "restore_image") {
    const im = body.key && typeof body.key === "object" ? body.key as CaptureImage : null;
    if (!im || typeof im.key !== "string" || !im.key.startsWith(`order-chat/`) || !im.key.includes(`/${id}/`)) return bad("ไม่พบรูป");
    if (row.images.some((x) => x.key === im.key)) return NextResponse.json({ ok: true });
    const n = Math.max(0, Math.min(row.images.length, Number(body.n) || 0));
    const images = [...row.images.slice(0, n), { key: im.key, mime: String(im.mime || "image/png"), size: Number(im.size) || 0, at: String(im.at || now) }, ...row.images.slice(n)];
    await admin.from(CAPTURE_TABLE).update({ images, updated_at: now }).eq("id", id);
    await audit("update", { name: row.order_no ?? undefined, changes: { images: { from: row.images.length, to: images.length } } });
    return NextResponse.json({ ok: true });
  }
  return bad("ไม่รู้จักคำสั่งนี้");
}
