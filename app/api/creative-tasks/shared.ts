/** ของใช้ร่วมของ creative-tasks API (แยกจาก route.ts — route ต้อง export แค่ handler) */

// ── ตรวจข้อมูลงานก่อนบันทึก (ใช้ทั้ง POST สร้าง + PATCH แก้) — คืนข้อความ error หรือ null ──
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PRIORITIES = new Set(["urgent", "high", "normal", "low"]);
export function validateTaskFields(body: Record<string, unknown>): string | null {
  for (const k of ["start_date", "due_date"] as const) {
    const v = body[k];
    if (v != null && v !== "" && (typeof v !== "string" || !DATE_RE.test(v) || Number.isNaN(Date.parse(v))))
      return `รูปแบบ${k === "start_date" ? "วันที่สั่ง" : "กำหนดส่ง"}ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)`;
  }
  if (body.priority != null && body.priority !== "" && !PRIORITIES.has(String(body.priority)))
    return "ค่าความสำคัญไม่ถูกต้อง";
  if (body.progress_percent != null && body.progress_percent !== "") {
    const n = Number(body.progress_percent);
    if (Number.isNaN(n) || n < 0 || n > 100) return "เปอร์เซ็นต์ความคืบหน้าต้องอยู่ระหว่าง 0-100";
  }
  if (body.title != null && typeof body.title === "string" && body.title.length > 500)
    return "ชื่องานยาวเกินไป (ไม่เกิน 500 ตัวอักษร)";
  return null;
}

export const SELECT = `id, task_no, title, description, task_type, brand_id, campaign_id, sku_id, parent_sku_id,
  product_name, priority, status, progress_percent, readiness_done, readiness_total, readiness_at, readiness_core_ok, auto_review_at, listing_done, listing_total, listing_at, assignee_id, reviewer_id, approver_id, assigned_by_id,
  start_date, due_date, completed_at, approval_status, asset_status, platforms,
  drive_folder_url, final_asset_url, published_url, blocker_status, blocker_reason,
  cover_image_r2_key, reference_html, reference_images,
  is_active, created_by, created_at, updated_at,
  brand:brands!brand_id(name, color),
  campaign:erp_creative_campaigns!campaign_id(name),
  sku:skus_v2!sku_id(code, name_th, color, color_th, list_price, standard_price, cover_image_r2_key),
  parent:parent_skus_v2!parent_sku_id(code, name_th, cover_image_r2_key)`;

/** map แถวดิบ + join → flat object พร้อม label (ของกลางใน module นี้) */
export function flattenTask(r: Record<string, unknown>, empMap: Map<string, string>): Record<string, unknown> {
  const b = (Array.isArray(r.brand) ? r.brand[0] : r.brand) as { name?: string; color?: string | null } | null;
  const c = (Array.isArray(r.campaign) ? r.campaign[0] : r.campaign) as { name?: string } | null;
  const s = (Array.isArray(r.sku) ? r.sku[0] : r.sku) as Record<string, unknown> | null;
  const par = (Array.isArray(r.parent) ? r.parent[0] : r.parent) as { code?: string; name_th?: string; cover_image_r2_key?: string | null } | null;
  const out: Record<string, unknown> = { ...r };
  delete out.brand; delete out.campaign; delete out.sku; delete out.parent;
  out.parent_sku_code = par?.code ?? null;
  out.parent_sku_name = par?.name_th ?? null;
  out.parent_sku_image_key = par?.cover_image_r2_key ?? null;
  out.brand_label = b?.name ?? null;
  out.brand_color = b?.color ?? null;
  out.campaign_label = c?.name ?? null;
  out.sku_code = s?.code ?? null;
  out.sku_name = s?.name_th ?? null;
  out.sku_color = (s?.color_th as string) ?? (s?.color as string) ?? null;
  out.sku_price = (s?.list_price as number) ?? (s?.standard_price as number) ?? null;
  out.sku_image_key = (s?.cover_image_r2_key as string) ?? null;
  out.assignee_label = r.assignee_id ? empMap.get(String(r.assignee_id)) ?? null : null;
  out.reviewer_label = r.reviewer_id ? empMap.get(String(r.reviewer_id)) ?? null : null;
  out.approver_label = r.approver_id ? empMap.get(String(r.approver_id)) ?? null : null;
  out.assigned_by_label = r.assigned_by_id ? empMap.get(String(r.assigned_by_id)) ?? null : null;
  return out;
}
