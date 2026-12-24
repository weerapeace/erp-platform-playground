/**
 * ตัวแก้โพสต์คอนเทนต์ (ปฏิทิน) (ย้ายจาก PATCH ./route.ts · 2026-12-03) — หน้าเว็บกับประตู Claude ใช้ตัวเดียวกัน · ตัวตรวจสิทธิ์หลักอยู่ที่ผู้เรียก
 *   ใช้ที่: PATCH ./route.ts · lib/mcp/erp-content-edit-tools-server
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditChangeMeta } from "@/lib/audit";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { SELECT, flattenContent, validateContentFields, PARENT_LINK_PLATFORMS, loadContentProducts, normalizeProducts, normalizeRefNotes, replaceContentProducts, syncPrimaryProduct } from "../shared";
import { normalizeTaskLinks } from "@/lib/record-tasks";
import { notifyContentAssignees } from "@/lib/content-assign-notify-server";

export const EDITABLE = new Set(["title", "task_id", "campaign_id", "brand_id", "sku_id", "parent_sku_id", "product_name", "post_type", "platforms", "status", "scheduled_at", "published_url", "posted_links", "post_status", "platform_images", "platform_formats", "note", "discount_value", "discount_is_percent", "color_source", "template_icon", "assignee_id", "assignee_ids", "pillar_id", "goal", "brief", "ref_image_keys", "ref_links", "ref_notes", "job_type", "placements", "plan_state", "plan_reason", "due_date"]);
type RunResult = { status: number; body: Record<string, unknown> };
const J = (body: Record<string, unknown>, init?: { status?: number; headers?: Record<string, string> }): RunResult => ({ status: init?.status ?? 200, body });

export async function runContentPatch(id: string, body: Record<string, unknown>, user: { id: string; email?: string | null } | null, can: (perm: string) => boolean | Promise<boolean>): Promise<RunResult> {
  void can;

  const admin = supabaseAdmin();
  // ── ล็อกคอนเทนต์ที่ "เผยแพร่แล้ว" — แก้เนื้อหาหลักไม่ได้ (แก้ได้เฉพาะสถานะโพสต์/ลิงก์/โน้ต) จนกว่าจะย้อนสถานะ ──
  const LOCKED_WHEN_PUBLISHED = ["title", "brand_id", "campaign_id", "sku_id", "parent_sku_id", "product_name", "products", "post_type", "platforms", "discount_value", "discount_is_percent", "captions", "color_source"];
  const { data: curC } = await admin.from("erp_creative_content").select("*").eq("id", id).maybeSingle();   // แถวเต็ม = ค่าเดิมไว้จดประวัติด้วย
  const curStatus = (curC as { status?: string } | null)?.status ?? "";
  const unlocking = "status" in body && body.status !== "published";   // กำลังย้อนสถานะออกจากเผยแพร่ = ปลดล็อก
  if (curStatus === "published" && !unlocking) {
    const touched = LOCKED_WHEN_PUBLISHED.filter((k) => k in body);
    if (touched.length) return J({ error: "คอนเทนต์นี้เผยแพร่แล้ว — แก้เนื้อหาไม่ได้ ต้องเปลี่ยนสถานะกลับก่อน" }, { status: 400 });
  }
  // ── ตรวจข้อมูลก่อนบันทึก ──
  const cErr = validateContentFields(body);
  if (cErr) return J({ error: cErr }, { status: 400 });
  // เปลี่ยนแบรนด์ = เปลี่ยนเพจที่ใช้โพสต์ → มีคิวโพสต์ค้างอยู่ห้ามเปลี่ยน (ตัวยิงคิวอ่านแบรนด์ตอนโพสต์จริง = ลงผิดเพจ)
  const oldBrand = (curC as { brand_id?: string | null } | null)?.brand_id ?? null;
  if ("brand_id" in body && oldBrand && (body.brand_id || null) !== oldBrand) {
    const { data: pending, error: qErr } = await admin.from("social_publish_jobs").select("id").eq("content_id", id).in("status", ["queued", "running", "processing"]).limit(1);
    if (qErr) return J({ error: "ตรวจคิวโพสต์ไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
    if (pending?.length) return J({ error: "โพสต์นี้มีคิวโพสต์อัตโนมัติอยู่ — ยกเลิกคิวก่อน แล้วค่อยเปลี่ยนแบรนด์" }, { status: 400 });
  }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(body)) if (EDITABLE.has(k)) patch[k] = v === "" ? null : v;
  if (Array.isArray(body.product_links)) patch.product_links = body.product_links;
  if (body.restore === true) patch.is_active = true;   // กู้คืนหลังลบ (ปุ่ม "ย้อนกลับ" ในแจ้งผล — ปฏิทินคอนเทนต์ลบแผน)
  if ("job_type" in body) patch.job_type = typeof body.job_type === "string" && /^[a-z0-9_-]{1,40}$/i.test(body.job_type) ? body.job_type : null;   // ประเภทงาน
  if ("ref_notes" in body) patch.ref_notes = normalizeRefNotes(body.ref_notes);   // โน้ตสั้นต่อรูปอ้างอิง
  if ("ref_links" in body) patch.ref_links = normalizeTaskLinks(body.ref_links);   // ลิงก์อ้างอิงบรีฟ — เฉพาะ http/https ตัดซ้ำ (ตัวทำความสะอาดลิงก์กลาง)
  // สินค้าหลายตัว: แถวแรก = ตัวหลัก → ทับคอลัมน์ sku_id/parent_sku_id ให้ตรงกันเสมอ
  const prods = normalizeProducts(body.products);
  if (prods) { patch.parent_sku_id = prods[0]?.parent_sku_id ?? null; patch.sku_id = prods[0]?.sku_id ?? null; }
  // m2m ผู้รับผิดชอบ: ตั้ง assignee_id (เดี่ยว) = คนแรก ให้ back-compat
  if (Array.isArray((body as { assignee_ids?: string[] }).assignee_ids)) { const arr = (body as { assignee_ids: string[] }).assignee_ids; patch.assignee_ids = arr; patch.assignee_id = arr[0] ?? null; }
  if (patch.status === "published" && !("published_url" in patch && !patch.published_url)) patch.published_at = new Date().toISOString();
  // ── สถานะตามการติ๊ก "โพสต์แล้ว" รายแพลตฟอร์ม — ติ๊กครบทุกแพลตฟอร์ม (ข้ามได้) = เผยแพร่แล้ว · เอาติ๊กออก = กลับเป็นพร้อมโพสต์ ──
  //    (เดิมติ๊กโพสต์ครบแล้วสถานะยังเป็น "ร่าง" ตลอด → ปฏิทิน/แผน/รายงานนับว่ายังไม่ได้โพสต์) · ส่ง status มาเองด้วย = เชื่อค่าที่ส่ง
  if (patch.post_status && typeof patch.post_status === "object" && !("status" in body)) {
    const plats = ((Array.isArray(patch.platforms) ? patch.platforms : (curC as { platforms?: string[] } | null)?.platforms) ?? []).filter(Boolean) as string[];
    const ps = patch.post_status as Record<string, string>;
    const allDone = plats.length > 0 && plats.every((p) => ps[p] === "posted" || ps[p] === "skip");
    const anyPosted = plats.some((p) => ps[p] === "posted");
    if (allDone && anyPosted && curStatus !== "published" && curStatus !== "cancelled") { patch.status = "published"; patch.published_at = new Date().toISOString(); }
    else if (!allDone && curStatus === "published") patch.status = "ready";
  }

  if (Object.keys(patch).length > 1 || !body.captions) {
    const { error } = await admin.from("erp_creative_content").update(patch).eq("id", id);
    if (error) return J({ error: friendlyDbError(error.message) }, { status: 400 });
  }
  // 🔔 มอบคนเพิ่ม + ติ๊ก "แจ้งเตือน" → แจ้งเฉพาะคนที่เพิ่งถูกเพิ่ม (lib/content-assign-notify-server)
  if (body.notify_assignees === true && Array.isArray(patch.assignee_ids)) {
    const cur = (curC ?? {}) as { title?: string; assignee_ids?: string[] | null; due_date?: string | null; plan_state?: string | null };
    await notifyContentAssignees(admin, { contentId: id, title: String(patch.title ?? cur.title ?? ""), dueDate: ("due_date" in patch ? patch.due_date : cur.due_date) as string | null,
      planned: ("plan_state" in patch ? patch.plan_state : cur.plan_state) === "plan", before: cur.assignee_ids ?? [], after: patch.assignee_ids as string[], actorId: user?.id ?? null });
  }

  // ลิงก์สินค้า → บันทึกกลับ Parent SKU (parent_skus_v2.shopee_url/lazada_url/tiktok_url) ให้คอนเทนต์ครั้งหน้าของสินค้าเดิมมีลิงก์ทันที
  // เขียนเฉพาะแพลตฟอร์มที่คอนเทนต์นี้มีลิงก์ (ไม่ล้างค่าเดิมของแพลตฟอร์มที่ไม่ได้ส่งมา) · ค่าเท่าเดิมไม่เขียนซ้ำ
  let parentLinksSynced: string[] = [];
  if (Array.isArray(body.product_links)) {
    const parentId = (typeof patch.parent_sku_id === "string" && patch.parent_sku_id) ? patch.parent_sku_id : ((curC as { parent_sku_id?: string | null } | null)?.parent_sku_id ?? null);
    if (parentId) {
      const want: Record<string, string> = {};
      for (const l of body.product_links) { const pf = String(l?.platform ?? "").toLowerCase(); const url = String(l?.url ?? "").trim(); if (url && (PARENT_LINK_PLATFORMS as readonly string[]).includes(pf) && !want[pf]) want[pf] = url; }
      if (Object.keys(want).length) {
        const { data: pr } = await admin.from("parent_skus_v2").select("shopee_url, lazada_url, tiktok_url").eq("id", parentId).maybeSingle();
        const cur = (pr ?? {}) as Record<string, string | null>;
        const upd: Record<string, string> = {};
        for (const [pf, url] of Object.entries(want)) if ((cur[`${pf}_url`] ?? "") !== url) upd[`${pf}_url`] = url;
        if (Object.keys(upd).length) {
          const { error: pErr } = await admin.from("parent_skus_v2").update(upd).eq("id", parentId);
          if (!pErr) {
            parentLinksSynced = Object.keys(upd);
            await writeAudit(admin, { action: "update", entityType: "parent_skus_v2", entityId: parentId, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { changes: parentLinksSynced, source: "creative_content", content_id: id } });
          }
        }
      }
    }
  }

  // แทนที่ captions ทั้งชุด (ถ้าส่งมา)
  if (Array.isArray(body.captions)) {
    await admin.from("erp_creative_content_captions").delete().eq("content_id", id);
    const caps = body.captions.filter((c) => c?.platform).map((c, i) => ({ content_id: id, platform: c.platform, caption: c.caption ?? null, hashtags: c.hashtags ?? null, caption_type: c.caption_type ?? "short", sort_order: i }));
    if (caps.length) { const { error: cErr } = await admin.from("erp_creative_content_captions").insert(caps); if (cErr) return J({ error: friendlyDbError(cErr.message) }, { status: 400 }); }
  }

  // จดค่าเดิม → ใหม่ (curC = แถวก่อนแก้) · ลิงก์/สินค้าหลายตัว/แคปชัน = ชุดข้อมูล จดแค่ว่า "แก้รายละเอียด"
  const cur = curC as Record<string, unknown> | null;
  const chMeta = auditChangeMeta(cur, patch, { opaque: ["product_links", "ref_links", "products", "ref_notes"], onlyKnown: true });
  if (Array.isArray(body.captions)) chMeta.changed_detail = [...(chMeta.changed_detail ?? []), "captions"];
  await writeAudit(admin, {
    action: "update", entityType: "creative_content", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { content_no: (cur?.content_no as string | undefined) ?? null, title: (cur?.title as string | undefined) ?? null, ...chMeta },
  });

  // รายการสินค้าในโพสต์: ส่ง products มา = แทนที่ทั้งชุด · ส่งแค่ sku_id/parent_sku_id = อัปเดตเฉพาะตัวหลัก (ไม่แตะสินค้าเพิ่มเติม)
  if (prods) await replaceContentProducts(admin, id, prods);
  else if ("sku_id" in body || "parent_sku_id" in body) {
    const { data: cur2 } = await admin.from("erp_creative_content").select("parent_sku_id, sku_id").eq("id", id).maybeSingle();
    const c2 = (cur2 ?? {}) as { parent_sku_id?: string | null; sku_id?: string | null };
    await syncPrimaryProduct(admin, id, c2.parent_sku_id ?? null, c2.sku_id ?? null);
  }

  const { data: fresh } = await admin.from("erp_creative_content").select(SELECT).eq("id", id).maybeSingle();
  const { data: caps2 } = await admin.from("erp_creative_content_captions").select("*").eq("content_id", id).order("sort_order", { ascending: true });
  const products = (await loadContentProducts(admin, [id])).get(id) ?? [];
  return J({ data: fresh ? { ...flattenContent(fresh as Record<string, unknown>), captions: caps2 ?? [], products } : null, parent_links_synced: parentLinksSynced, error: null });
}
