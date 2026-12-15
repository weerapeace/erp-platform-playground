/**
 * สร้างโพสต์ในปฏิทินคอนเทนต์ (ของกลาง · ฝั่งเซิร์ฟเวอร์) — ตัวเดียวที่ทุกทางใช้
 *   ปุ่มสร้างในเว็บ (POST /api/creative-content) · Claude create_content_post (lib/mcp/erp-content-create-tools-server)
 *   → เลขเอกสาร / สินค้าหลายตัว / แคปชั่นเริ่มต้น / แนบไฟล์จากอัลบั้ม / audit เหมือนกันทุกทาง
 * ผู้เรียกเช็กสิทธิ์ (tasks.create) เอง
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "../master-v2/[entity]/route";
import { nextContentNo } from "@/lib/creative-tasks-server";
import { normalizeTaskLinks } from "@/lib/record-tasks";
import { attachAlbumFilesToContent } from "@/lib/content-albums-server";
import { validateContentFields, normalizeProducts, normalizeRefNotes, replaceContentProducts } from "./shared";
import { notifyContentAssignees } from "@/lib/content-assign-notify-server";

type Caption = { platform: string; caption?: string | null; hashtags?: string | null; caption_type?: string | null };
export type ContentCreateBody = {
  title?: string; task_id?: string | null; campaign_id?: string | null; brand_id?: string | null; sku_id?: string | null; parent_sku_id?: string | null; product_name?: string | null;
  post_type?: string | null; platforms?: string[]; platform_formats?: Record<string, string>; status?: string; scheduled_at?: string | null;
  product_links?: { platform: string; url: string }[]; note?: string | null; captions?: Caption[]; is_template?: boolean; template_icon?: string | null;
  discount_value?: number | null; discount_is_percent?: boolean; assignee_id?: string | null; assignee_ids?: string[];
  products?: { parent_sku_id?: string | null; sku_id?: string | null }[];   // สินค้าหลายตัว — แถวแรก = ตัวหลัก (ทับ sku_id/parent_sku_id)
  pillar_id?: string | null; goal?: string | null; brief?: string | null; ref_image_keys?: string[];   // ฝั่งวางแผน (หน้า /marketing/content-plan)
  ref_links?: unknown;
  ref_notes?: unknown;
  job_type?: string | null;   // ประเภทงาน (lib/content-job-types)     // โน้ตสั้นต่อรูปอ้างอิง { r2_key: โน้ต }     // ลิงก์ Ref ของบรีฟ [{url,label?}]
  placements?: string[];   // ลงที่ไหน แบบแบ่งประเภท "ประเภท:ช่องทาง"
  album_id?: string | null;        // สร้างจากอัลบั้ม Contents (คลังไฟล์) — สถานะอัลบั้มคิดจากโพสต์พวกนี้
  album_asset_ids?: string[];
  plan_state?: "plan" | "proposal" | null;   // แผน (การ์ดเส้นประ) / ข้อเสนอ AI — null = โพสต์จริง
  plan_reason?: string | null;               // เหตุผลที่ AI เสนอ
  due_date?: string | null;                  // วันส่งงาน (แผนที่มอบให้พนักงาน) — ต่างจาก scheduled_at = วันโพสต์
  notify_assignees?: boolean;                // แจ้งกระดิ่งคนที่ถูกมอบ (lib/content-assign-notify-server)      // ไฟล์ในอัลบั้มที่จะแนบเข้าโพสต์ (ชี้ไฟล์เดิม ไม่ก๊อป · lib/content-albums-server)
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ContentCreateResult = { ok: true; id: string; content_no: string; album_files: number; warning: string | null } | { ok: false; error: string; status: number };

export async function runContentCreate(admin: SupabaseClient, body: ContentCreateBody, actor: { id: string | null; name: string | null }, auditExtra: Record<string, unknown> = {}): Promise<ContentCreateResult> {
  const title = (body.title ?? "").trim();
  if (!title) return { ok: false, error: "กรุณาใส่ชื่อคอนเทนต์", status: 400 };
  const vErr = validateContentFields(body as Record<string, unknown>);
  if (vErr) return { ok: false, error: vErr, status: 400 };

  const albumId = body.album_id && UUID_RE.test(body.album_id) ? body.album_id : null;
  if (albumId) {
    const { data: al } = await admin.from("content_albums").select("id").eq("id", albumId).is("trashed_at", null).maybeSingle();
    if (!al) return { ok: false, error: "ไม่พบอัลบั้มที่จะผูก (อาจถูกลบไปแล้ว)", status: 400 };
  }
  // สินค้าหลายตัว: แถวแรก = ตัวหลัก → ลงคอลัมน์เดิมด้วย (ของเดิมทุกจุดอ่านคอลัมน์นี้)
  const prods = normalizeProducts(body.products);
  const prim = prods?.[0] ?? null;
  const primarySku = prim ? prim.sku_id : (body.sku_id || null);
  const primaryParent = prim ? prim.parent_sku_id : (body.parent_sku_id || null);
  const row = (no: string) => ({
    content_no: no, title, task_id: body.task_id || null, campaign_id: body.campaign_id || null, brand_id: body.brand_id || null,
    sku_id: primarySku, parent_sku_id: primaryParent, product_name: body.product_name?.trim() || null, post_type: body.post_type || null,
    platforms: body.platforms ?? [], status: body.status || "draft", scheduled_at: body.scheduled_at || null,
    platform_formats: body.platform_formats ?? {},   // รูปแบบโพสต์ต่อแพลตฟอร์ม (มาจากค่าเริ่มต้นของแบรนด์)
    product_links: body.product_links ?? [], note: body.note?.trim() || null, is_template: !!body.is_template, template_icon: body.template_icon || null, created_by: actor.id,
    discount_value: body.discount_value ?? null, discount_is_percent: !!body.discount_is_percent,
    assignee_ids: Array.isArray(body.assignee_ids) ? body.assignee_ids : (body.assignee_id ? [body.assignee_id] : []),
    assignee_id: (Array.isArray(body.assignee_ids) ? body.assignee_ids[0] : body.assignee_id) || null,
    pillar_id: body.pillar_id || null, goal: body.goal || null, brief: body.brief?.trim() || null,
    ref_image_keys: Array.isArray(body.ref_image_keys) ? body.ref_image_keys : [],
    ref_links: normalizeTaskLinks(body.ref_links),
    ref_notes: normalizeRefNotes(body.ref_notes),
    job_type: typeof body.job_type === "string" && /^[a-z0-9_-]{1,40}$/i.test(body.job_type) ? body.job_type : null,   // เฉพาะ http/https ตัดซ้ำ (ตัวทำความสะอาดลิงก์กลาง)
    placements: Array.isArray(body.placements) ? body.placements : [],
    ...(albumId ? { album_id: albumId } : {}),
    ...(body.plan_state ? { plan_state: body.plan_state, plan_reason: body.plan_reason?.trim() || null } : {}),
    ...(body.due_date ? { due_date: body.due_date } : {}),
  });

  let no = await nextContentNo(admin);
  let { data: created, error } = await admin.from("erp_creative_content").insert(row(no)).select("id, content_no").single();
  if (error && /duplicate|unique/i.test(error.message)) {
    no = await nextContentNo(admin);
    ({ data: created, error } = await admin.from("erp_creative_content").insert(row(no)).select("id, content_no").single());
  }
  if (error || !created) return { ok: false, error: friendlyDbError(error?.message ?? "insert failed"), status: 400 };

  // รายการสินค้าในโพสต์ (ตัวหลัก + เพิ่มเติม) — ไม่ได้ส่ง products มา แต่มีสินค้าหลัก → ลง 1 แถวให้ตารางตรงกัน
  const productRows = prods ?? ((primaryParent || primarySku) ? [{ parent_sku_id: primaryParent, sku_id: primarySku, sku_ids: [] as string[] }] : []);
  if (productRows.length) await replaceContentProducts(admin, created.id, productRows);

  // captions เริ่มต้น (ถ้าส่งมา)
  if (Array.isArray(body.captions) && body.captions.length > 0) {
    const caps = body.captions.filter((c) => c?.platform).map((c, i) => ({ content_id: created!.id, platform: c.platform, caption: c.caption ?? null, hashtags: c.hashtags ?? null, caption_type: c.caption_type ?? "short", sort_order: i }));
    if (caps.length) await admin.from("erp_creative_content_captions").insert(caps);
  }

  // ไฟล์จากอัลบั้ม → ไฟล์แนบของโพสต์ (ชี้ไฟล์เดิม) · แนบไม่สำเร็จ = โพสต์ยังอยู่ บอกให้แนบเองในป๊อปโพสต์
  let albumFiles = 0; let albumFileError: string | null = null;
  if (albumId && Array.isArray(body.album_asset_ids) && body.album_asset_ids.length) {
    try {
      albumFiles = await attachAlbumFilesToContent(admin, { contentId: created.id, contentNo: no, albumId, assetIds: body.album_asset_ids.filter((x) => UUID_RE.test(String(x))).slice(0, 50), userId: actor.id });
    } catch (e) { albumFileError = `สร้างโพสต์แล้ว แต่แนบไฟล์จากอัลบั้มไม่สำเร็จ: ${(e as Error).message}`; }
  }

  await writeAudit(admin, { action: "create", entityType: "creative_content", entityId: created.id, actorId: actor.id, actorName: actor.name, metadata: { content_no: no, title, ...(body.plan_state ? { plan_state: body.plan_state } : {}), ...auditExtra, ...(albumId ? { album_id: albumId, album_files: albumFiles } : {}) } });
  if (body.notify_assignees) {
    const ids = Array.isArray(body.assignee_ids) ? body.assignee_ids : (body.assignee_id ? [body.assignee_id] : []);
    await notifyContentAssignees(admin, { contentId: created.id, title, dueDate: body.due_date ?? null, planned: body.plan_state === "plan", before: [], after: ids, actorId: actor.id });
  }
  if (albumId) await writeAudit(admin, { action: "post_create", entityType: "content_album", entityId: albumId, actorId: actor.id, actorName: actor.name, metadata: { content_id: created.id, content_no: no, title, files: albumFiles } });
  return { ok: true, id: created.id, content_no: no, album_files: albumFiles, warning: albumFileError };
}
