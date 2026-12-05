import { NextRequest, NextResponse } from "next/server";
import { r2PutObject, isR2Configured } from "@/lib/r2";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { captureImageAdd, editContextFromRequest, VERSIONED_TABLES } from "@/lib/record-versions";
import { guardApi } from "@/lib/api-auth";

// ---- Types ----

export type Attachment = {
  id:           string;
  entity_type:  string;
  entity_id:    string;
  file_name:    string;
  file_path:    string;
  public_url:   string;
  content_type: string | null;
  size_bytes:   number | null;
  is_primary:   boolean;
  sort_order:   number;
  uploaded_by:  string | null;
  created_at:   string;
};

export type AttachmentsResponse = { data: Attachment[]; error: string | null };

const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024;
const IMAGE_GALLERY_MAX_FILE_BYTES = 2 * 1024 * 1024;
// เก็บต้นฉบับ (กฎขนาดรูปตอนอัป · keep_original=1) = เพดานทางส่งผ่าน ERP ~4 MB
const IMAGE_GALLERY_ORIGINAL_MAX_BYTES = 4 * 1024 * 1024;
const IMAGE_GALLERY_MAX_ITEMS = 10;   // เพดานสูงสุดฝั่งเซิร์ฟเวอร์ (Parent 10 รูป · 2026-12-01) — แต่ละหน้าส่ง max_items ของตัวเองมา (SKU = 9)
const IMAGE_GALLERY_DEFAULT_ITEMS = 9; // ไม่ส่ง max_items มา = 9 เหมือนเดิม

// ชื่อหมวด/รหัสรายการถูกใช้เป็นโฟลเดอร์ใน R2 → รับเฉพาะตัวอักษรปลอดภัย (กัน "../" เขียนข้ามโฟลเดอร์/bucket)
// ตรวจกับไฟล์แนบเดิม 9,388 ไฟล์แล้วเข้ากฎนี้ครบ (2026-10-21)
const SAFE_ENTITY_TYPE = /^[a-z0-9_]{1,64}$/;
const SAFE_ENTITY_ID = /^[A-Za-z0-9_-]{1,80}$/;
const SAFE_EXT = /^[a-z0-9]{1,10}$/;

function readPositiveInt(value: FormDataEntryValue | null, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

// ---- GET /api/attachments?entity_type=..&entity_id=.. ----

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const entityType = searchParams.get("entity_type");
  const entityId   = searchParams.get("entity_id");
  // หลายระเบียนทีเดียว (?entity_ids=a,b,c) — ตาราง SKU ลูกโหมดรูปภาพ · คืน { by_entity: { id: Attachment[] } } (เรียง is_primary → sort_order)
  const entityIds = (searchParams.get("entity_ids") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 200);
  if (entityType && entityIds.length) {
    const denied = await guardApi(request, "products.view");
    if (denied) return denied;
    const { data, error } = await supabaseAdmin().from("erp_playground_attachments")
      .select("id, entity_type, entity_id, file_name, file_path, public_url, content_type, size_bytes, is_primary, sort_order, uploaded_by, created_at")
      .eq("entity_type", entityType).in("entity_id", entityIds)
      .order("is_primary", { ascending: false }).order("sort_order", { ascending: true }).order("created_at", { ascending: true });
    if (error) return NextResponse.json({ by_entity: {}, error: error.message }, { status: 500 });
    const by: Record<string, Attachment[]> = {};
    for (const a of (data ?? []) as Attachment[]) (by[a.entity_id] ??= []).push(a);
    return NextResponse.json({ by_entity: by, error: null });
  }
  if (!entityType || !entityId) {
    return NextResponse.json({ data: [], error: "entity_type & entity_id required" }, { status: 400 });
  }
  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_attachments_list", {
    p_entity_type: entityType, p_entity_id: entityId,
  });
  if (error) {
    return NextResponse.json({ data: [], error: error.message } satisfies AttachmentsResponse, { status: 500 });
  }
  return NextResponse.json({ data: (data as Attachment[]) ?? [], error: null } satisfies AttachmentsResponse);
}

// ---- POST /api/attachments (multipart: file + entity_type + entity_id + actor) ----
// upload ไป R2 → บันทึก metadata ใน Supabase → คืน attachment row

export async function POST(request: NextRequest) {
  // ตรวจสิทธิ์ก่อนรับไฟล์ — เดิมเก็บไฟล์ลง R2 ก่อนแล้วค่อยรู้ว่าไม่มีสิทธิ์ (คนนอกยัดไฟล์ได้)
  const denied = await guardApi(request, "files.upload"); if (denied) return denied;
  if (!(await isR2Configured())) {
    return NextResponse.json(
      { error: "ยังไม่ได้ตั้งค่า Cloudflare R2 (binding R2_IMAGES ไม่พร้อม)" },
      { status: 503 }
    );
  }

  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "ต้องเป็น multipart/form-data" }, { status: 400 }); }

  const file       = form.get("file") as File | null;
  const entityType = String(form.get("entity_type") ?? "");
  const entityId   = String(form.get("entity_id") ?? "");
  const actor      = form.get("actor") ? String(form.get("actor")) : null;
  const attachmentKind = String(form.get("attachment_kind") ?? "file");
  const imageOnly = attachmentKind === "image_gallery" || String(form.get("image_only") ?? "") === "1";
  const galleryCap = String(form.get("keep_original") ?? "") === "1" ? IMAGE_GALLERY_ORIGINAL_MAX_BYTES : IMAGE_GALLERY_MAX_FILE_BYTES;
  const maxFileBytes = imageOnly
    ? Math.min(readPositiveInt(form.get("max_size_bytes"), galleryCap), galleryCap)
    : readPositiveInt(form.get("max_size_bytes"), DEFAULT_MAX_FILE_BYTES);
  const maxItems = attachmentKind === "image_gallery"
    ? Math.min(readPositiveInt(form.get("max_items"), IMAGE_GALLERY_DEFAULT_ITEMS), IMAGE_GALLERY_MAX_ITEMS)
    : readPositiveInt(form.get("max_items"), 0);

  if (!file || !entityType || !entityId) {
    return NextResponse.json({ error: "ต้องมี file, entity_type, entity_id" }, { status: 400 });
  }
  if (!SAFE_ENTITY_TYPE.test(entityType) || !SAFE_ENTITY_ID.test(entityId)) {
    return NextResponse.json({ error: "entity_type / entity_id ไม่ถูกต้อง" }, { status: 400 });
  }
  if (imageOnly && !(file.type || "").startsWith("image/")) {
    return NextResponse.json({ error: "รับเฉพาะไฟล์รูปภาพเท่านั้น" }, { status: 400 });
  }
  if (file.size > maxFileBytes) {
    const mb = Math.round((maxFileBytes / 1024 / 1024) * 10) / 10;
    return NextResponse.json({ error: `ไฟล์ใหญ่เกิน ${mb}MB` }, { status: 400 });
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 10MB" }, { status: 400 });
  }

  // สร้าง path: entityType/entityId/timestamp-random.ext
  const db = supabaseFromRequest(request);
  if (maxItems > 0) {
    const { data: existing, error: listError } = await db.rpc("erp_playground_attachments_list", {
      p_entity_type: entityType, p_entity_id: entityId,
    });
    if (listError) {
      return NextResponse.json({ error: listError.message }, { status: 500 });
    }
    const currentCount = Array.isArray(existing) ? existing.length : 0;
    if (currentCount >= maxItems) {
      return NextResponse.json({ error: `เพิ่มได้สูงสุด ${maxItems} รูป` }, { status: 400 });
    }
  }

  const rawExt = (file.name.split(".").pop() || "").toLowerCase();
  const ext  = SAFE_EXT.test(rawExt) ? rawExt : "bin";
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${entityType}/${entityId}/${Date.now()}-${rand}.${ext}`;

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    await r2PutObject(path, buffer, file.type || "application/octet-stream");
  } catch (err: unknown) {
    console.error("[api/attachments] R2 upload", err);
    return NextResponse.json({ error: "อัปโหลดไป R2 ไม่สำเร็จ: " + (err instanceof Error ? err.message : "") }, { status: 500 });
  }

  // F21: ใช้ proxy /api/r2-image แทน public URL (private bucket, ไม่มี R2_PUBLIC_URL)
  const publicUrl = `/api/r2-image?key=${encodeURIComponent(path)}`;

  // บันทึก metadata
  const { data, error } = await db.rpc("erp_playground_attachments_add", {
    p_entity_type: entityType, p_entity_id: entityId,
    p_file_name: file.name, p_file_path: path, p_public_url: publicUrl,
    p_content_type: file.type || null, p_size_bytes: file.size, p_uploaded_by: actor,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // 🔁 เพิ่มรูปเข้าแกลเลอรีสินค้า "จากในงาน" (โหมดใหม่) → จดไว้ให้การ์ดงานสรุปสิ่งที่แก้ (แก้จากหน้า SKU ตรง ๆ ไม่จด)
  const ctx = editContextFromRequest(request);
  if (ctx.taskId && VERSIONED_TABLES.includes(entityType) && (file.type || "").startsWith("image/")) {
    const { data: { user } } = await db.auth.getUser();
    await captureImageAdd(supabaseAdmin(), {
      table: entityType, id: entityId, fieldKey: "gallery", r2Key: path, meta: { file_name: file.name },
      actorId: user?.id ?? null, actorName: actor || user?.email || null, ...ctx,
    });
  }
  // public_url ระดับบนสุด — ให้ฝั่ง client (เช่น Tiptap แทรกรูป) ใช้ได้ทันทีไม่ต้อง re-fetch
  return NextResponse.json({ data, public_url: publicUrl, error: null });
}
