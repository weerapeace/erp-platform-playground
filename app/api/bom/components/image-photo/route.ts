/**
 * "ใช้รูปนี้เป็นรูปของรหัสนี้" — รูปที่คนถ่ายตอนค้นด้วยรูป เก็บเป็นรูปอ้างอิงของ SKU (ครั้งหน้าค้นเจอ)
 *
 * POST   /api/bom/components/image-photo (multipart: sku_id, image)
 *   → เก็บรูปลง R2 (product_skus/<id>/…-scan.jpg) + ทำลายนิ้วมือ · SKU ยังไม่มีรูปปก = ตั้งเป็นปกด้วย
 *   → { id, image_key, set_cover }
 * DELETE /api/bom/components/image-photo?id=   → เอารูปอ้างอิงออก (ลบแบบเก็บไว้ก่อน · ปกที่ตั้งจากรูปนี้คืนเป็นว่าง)
 * PATCH  /api/bom/components/image-photo {id}  → กู้คืนรูปที่เพิ่งเอาออก (ปุ่ม "ย้อนกลับ")
 *
 * สิทธิ์: products.edit หรือ attachments.upload · ทุกครั้งลง audit log (entity skus_v2)
 * ไฟล์ใน R2 ไม่ลบ (กู้คืนได้เสมอ)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { r2PutObject } from "@/lib/r2";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { embedImage, ImageSearchNotReady, IMAGE_EMBED_MODEL, toEmbedJpeg, toPgVector } from "@/lib/image-embed-server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

const UUID = /^[0-9a-f-]{36}$/i;

async function canEdit(request: NextRequest): Promise<boolean> {
  return (await apiCan(request, "products.edit")) || (await apiCan(request, "attachments.upload"));
}
const deny = () => NextResponse.json({ error: "ไม่มีสิทธิ์ตั้งรูปวัตถุดิบ (ต้องมีสิทธิ์แก้สินค้าหรืออัปโหลดรูป)" }, { status: 403 });

type EmbRow = { id: string; sku_id: string; image_key: string; set_cover: boolean; deleted_at: string | null };

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!(await canEdit(request))) return deny();
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "ส่งรูปไม่ถูกต้อง" }, { status: 400 }); }
  const skuId = String(form.get("sku_id") ?? "");
  const file = form.get("image");
  if (!UUID.test(skuId)) return NextResponse.json({ error: "ยังไม่ได้เลือกรหัส" }, { status: 400 });
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "ยังไม่ได้แนบรูป" }, { status: 400 });
  if (file.size > 12 * 1024 * 1024) return NextResponse.json({ error: "รูปใหญ่เกิน 12MB" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: sku } = await admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key").eq("id", skuId).maybeSingle();
  if (!sku) return NextResponse.json({ error: "ไม่พบรหัสนี้" }, { status: 404 });

  const jpeg = await toEmbedJpeg(await file.arrayBuffer(), 1024);
  let vector: number[];
  try { vector = await embedImage(jpeg, { request }); }
  catch (e) {
    if (e instanceof ImageSearchNotReady) return NextResponse.json({ error: e.message }, { status: 503 });
    return NextResponse.json({ error: "อ่านรูปไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 502 });
  }

  const day = new Date().toISOString().slice(0, 10);
  const key = `product_skus/${skuId}/${day}-scan-${Math.random().toString(36).slice(2, 8)}.jpg`;
  await r2PutObject(key, jpeg, "image/jpeg");

  const setCover = !sku.cover_image_r2_key;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser().catch(() => ({ data: { user: null } }));
  const { data: row, error } = await admin.from("sku_image_embeddings").insert({
    sku_id: skuId, image_key: key, source: "scan", model: IMAGE_EMBED_MODEL, embedding: toPgVector(vector), set_cover: setCover, created_by: user?.id ?? null,
  }).select("id").single();
  if (error || !row) return NextResponse.json({ error: "บันทึกรูปไม่สำเร็จ" }, { status: 500 });
  if (setCover) await admin.from("skus_v2").update({ cover_image_r2_key: key }).eq("id", skuId);

  await writeAuditFor(request, admin, {
    action: "image_scan_add", entityType: "skus_v2", entityId: skuId,
    metadata: { code: sku.code, name: sku.name_th, image_key: key, embedding_id: row.id,
      changes: setCover ? auditDiff({ cover_image_r2_key: null }, { cover_image_r2_key: key }) : [] },
  });
  return NextResponse.json({ id: row.id, image_key: key, set_cover: setCover });
}

/** เอาออก (soft) หรือกู้คืน — ปกที่ตั้งจากรูปนี้: เอาออก = คืนว่าง (ถ้ายังเป็นรูปนี้อยู่) · กู้คืน = ตั้งกลับ (ถ้าปกยังว่าง) */
async function toggle(request: NextRequest, id: string, remove: boolean): Promise<NextResponse> {
  if (!(await canEdit(request))) return deny();
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data } = await admin.from("sku_image_embeddings").select("id, sku_id, image_key, set_cover, deleted_at").eq("id", id).maybeSingle();
  const row = data as EmbRow | null;
  if (!row) return NextResponse.json({ error: "ไม่พบรูปนี้" }, { status: 404 });
  await admin.from("sku_image_embeddings").update({ deleted_at: remove ? new Date().toISOString() : null }).eq("id", id);

  const { data: sku } = await admin.from("skus_v2").select("code, cover_image_r2_key").eq("id", row.sku_id).maybeSingle();
  let changes: ReturnType<typeof auditDiff> = [];
  if (row.set_cover && sku) {
    const cur = (sku.cover_image_r2_key as string | null) ?? null;
    const next = remove ? (cur === row.image_key ? null : cur) : (cur ? cur : row.image_key);
    if (next !== cur) {
      await admin.from("skus_v2").update({ cover_image_r2_key: next }).eq("id", row.sku_id);
      changes = auditDiff({ cover_image_r2_key: cur }, { cover_image_r2_key: next });
    }
  }
  await writeAuditFor(request, admin, {
    action: remove ? "image_scan_remove" : "image_scan_restore", entityType: "skus_v2", entityId: row.sku_id,
    metadata: { code: sku?.code ?? null, image_key: row.image_key, embedding_id: id, changes },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  return toggle(request, new URL(request.url).searchParams.get("id") ?? "", true);
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  return toggle(request, String(body.id ?? ""), false);
}
