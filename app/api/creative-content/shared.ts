/** ของใช้ร่วมของ creative-content API (แยกจาก route.ts — route ต้อง export แค่ handler) */
import { employeeLabelMap } from "@/lib/creative-tasks-server";
import { r2ImageUrl } from "@/lib/r2-image";
import { MAX_REF_NOTES } from "@/lib/content-plan-refs";
import { friendlyDbError } from "../master-v2/[entity]/route";

// ── ตรวจข้อมูลคอนเทนต์ก่อนบันทึก (ใช้ทั้ง POST/PATCH) — คืนข้อความ error หรือ null ──
const CONTENT_STATUSES = new Set(["draft", "ready", "scheduled", "published", "cancelled"]);
const CONTENT_GOALS = new Set(["awareness", "sales", "education", "engagement"]);
export function validateContentFields(body: Record<string, unknown>): string | null {
  if (body.status != null && body.status !== "" && !CONTENT_STATUSES.has(String(body.status)))
    return "สถานะคอนเทนต์ไม่ถูกต้อง";
  if (body.scheduled_at != null && body.scheduled_at !== "" && (typeof body.scheduled_at !== "string" || Number.isNaN(Date.parse(body.scheduled_at))))
    return "รูปแบบวันเวลาตั้งโพสต์ไม่ถูกต้อง";
  if (body.discount_value != null && body.discount_value !== "") {
    const n = Number(body.discount_value);
    if (Number.isNaN(n) || n < 0) return "ส่วนลดต้องเป็นตัวเลขและไม่ติดลบ";
  }
  if (body.title != null && typeof body.title === "string" && body.title.length > 500)
    return "ชื่อคอนเทนต์ยาวเกินไป (ไม่เกิน 500 ตัวอักษร)";
  // ── ช่องฝั่งวางแผน (หน้า /marketing/content-plan) ──
  if (body.goal != null && body.goal !== "" && !CONTENT_GOALS.has(String(body.goal)))
    return "เป้าหมายคอนเทนต์ไม่ถูกต้อง";
  // บรีฟเก็บเป็น HTML จากกล่องพิมพ์จัดรูปแบบ (แท็กกินที่) — เผื่อไว้ 20,000
  if (body.brief != null && typeof body.brief === "string" && body.brief.length > 20000)
    return "บรีฟยาวเกินไป";
  if (body.ref_image_keys != null) {
    if (!Array.isArray(body.ref_image_keys) || body.ref_image_keys.some((k) => typeof k !== "string" || !k || k.length > 500))
      return "รูปอ้างอิงไม่ถูกต้อง";
    if (body.ref_image_keys.length > 12) return "รูปอ้างอิงได้สูงสุด 12 รูป";
  }
  if (body.ref_notes != null && (typeof body.ref_notes !== "object" || Array.isArray(body.ref_notes)))
    return "โน้ตรูปอ้างอิงไม่ถูกต้อง";
  if (body.ref_links != null && (!Array.isArray(body.ref_links) || body.ref_links.length > 12))
    return "ลิงก์อ้างอิงไม่ถูกต้อง (สูงสุด 12 ลิงก์)";
  // ลงที่ไหน แบบแบ่งประเภท "ประเภท:ช่องทาง" เช่น story:instagram
  if (body.placements != null) {
    if (!Array.isArray(body.placements) || body.placements.length > 60 || body.placements.some((k) => typeof k !== "string" || !/^[a-z0-9_-]{1,40}:[a-z0-9_-]{1,60}$/i.test(k)))
      return "ประเภทการลงไม่ถูกต้อง";
  }
  // แผน (การ์ดเส้นประในปฏิทิน) / ข้อเสนอ AI — lib/content-plan-cards
  if (body.plan_state != null && body.plan_state !== "" && body.plan_state !== "plan" && body.plan_state !== "proposal")
    return "สถานะแผนไม่ถูกต้อง";
  if (body.plan_reason != null && (typeof body.plan_reason !== "string" || body.plan_reason.length > 1000))
    return "เหตุผลของแผนยาวเกินไป";
  if (body.due_date != null && body.due_date !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.due_date)))
    return "วันส่งงานไม่ถูกต้อง";
  return null;
}

/** โน้ตสั้นต่อรูป/ลิงก์อ้างอิง { r2_key หรือ url: โน้ต } — ตัดค่าว่าง · โน้ต ≤200 ตัว · ไม่เกินเพดานรูป+ลิงก์ (lib/content-plan-refs) */
export function normalizeRefNotes(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_REF_NOTES) break;
    const note = typeof v === "string" ? v.trim().slice(0, 200) : "";
    if (k && k.length <= 1000 && note) out[k] = note;
  }
  return out;
}

/** แพลตฟอร์มที่ Parent SKU มีคอลัมน์เก็บลิงก์ร้าน (parent_skus_v2.<platform>_url) — ลิงก์สินค้าในคอนเทนต์จะบันทึกกลับเฉพาะชุดนี้ */
export const PARENT_LINK_PLATFORMS = ["shopee", "lazada", "tiktok"] as const;

export const SELECT = `id, content_no, title, task_id, campaign_id, brand_id, sku_id, parent_sku_id, product_name, post_type,
  platforms, status, approval_status, scheduled_at, published_at, published_url, product_links, posted_links, post_status, platform_images, platform_formats, story_settings, note,
  discount_value, discount_is_percent, color_source,
  is_template, template_icon, is_active, created_at, updated_at, assignee_id, assignee_ids,
  pillar_id, goal, brief, ref_image_keys, ref_links, ref_notes, job_type, placements, album_id, plan_state, plan_reason, due_date,
  brand:brands!brand_id(name, color, shop_channels),
  campaign:erp_creative_campaigns!campaign_id(name, kind),
  sku:skus_v2!sku_id(code, name_th, color, color_th, list_price, fake_price),
  parent:parent_skus_v2!parent_sku_id(code, name_th, cover_image_r2_key, shopee_url, lazada_url, tiktok_url),
  task:erp_creative_tasks!task_id(title, task_no, cover_image_r2_key),
  assignee:user_profiles!assignee_id(display_name, username, email)`;

export function flattenContent(r: Record<string, unknown>): Record<string, unknown> {
  const b = (Array.isArray(r.brand) ? r.brand[0] : r.brand) as { name?: string; color?: string | null; shop_channels?: { label: string; value: string }[] } | null;
  const c = (Array.isArray(r.campaign) ? r.campaign[0] : r.campaign) as { name?: string; kind?: string } | null;
  const s = (Array.isArray(r.sku) ? r.sku[0] : r.sku) as { code?: string; name_th?: string; color?: string | null; color_th?: string | null; list_price?: number | null; fake_price?: number | null } | null;
  const par = (Array.isArray(r.parent) ? r.parent[0] : r.parent) as { code?: string; name_th?: string; cover_image_r2_key?: string | null; shopee_url?: string | null; lazada_url?: string | null; tiktok_url?: string | null } | null;
  const tk = (Array.isArray(r.task) ? r.task[0] : r.task) as { title?: string; task_no?: string; cover_image_r2_key?: string | null } | null;
  const asg = (Array.isArray(r.assignee) ? r.assignee[0] : r.assignee) as { display_name?: string | null; username?: string | null; email?: string | null } | null;
  const out: Record<string, unknown> = { ...r };
  delete out.brand; delete out.campaign; delete out.sku; delete out.parent; delete out.task; delete out.assignee;
  out.task_label = tk?.title ?? null;
  out.task_no = tk?.task_no ?? null;
  out.task_cover_url = tk?.cover_image_r2_key ? r2ImageUrl(String(tk.cover_image_r2_key), 320) : null;
  out.assignee_label = asg ? (asg.display_name || asg.username || asg.email || "").trim() || null : null;
  out.brand_label = b?.name ?? null;
  out.brand_color = b?.color ?? null;
  out.brand_shop_channels = b?.shop_channels ?? [];
  out.parent_sku_code = par?.code ?? null;
  out.parent_sku_name = par?.name_th ?? null;
  out.parent_sku_image_url = par?.cover_image_r2_key ? r2ImageUrl(String(par.cover_image_r2_key), 480) : null;   // รูปปก Parent (การ์ดสินค้าใน drawer)
  // ลิงก์ร้านที่เก็บไว้ที่ Parent SKU (คอลัมน์ shopee_url/lazada_url/tiktok_url) — drawer ใช้เติม "ลิงก์สินค้า" ให้เมื่อคอนเทนต์ยังไม่มี
  out.parent_links = par ? PARENT_LINK_PLATFORMS.map((pf) => ({ platform: pf, url: (par[`${pf}_url` as "shopee_url"] ?? "").trim() })).filter((l) => l.url) : [];
  out.campaign_label = c?.name ?? null;
  out.campaign_kind = c?.kind ?? null;   // plan = มาจากแผนโปรโมท (หน้าวางแผน)
  out.ref_image_urls = Array.isArray(r.ref_image_keys) ? (r.ref_image_keys as string[]).map((k) => r2ImageUrl(String(k), 480)) : [];   // รูปอ้างอิง (บรีฟ)
  out.sku_code = s?.code ?? null;
  out.sku_name = s?.name_th ?? null;
  out.sku_color = (s?.color_th as string) ?? (s?.color as string) ?? null;
  out.sku_color_en = (s?.color as string) ?? null;   // สีภาษาอังกฤษ (color)
  out.sku_color_th = (s?.color_th as string) ?? null; // สีภาษาไทย (color_th)
  out.sku_price = s?.list_price ?? null;
  out.sku_fake_price = s?.fake_price ?? null;
  return out;
}

// ผู้รับผิดชอบหลายคน (m2m) — เติม assignees:[{id,name}] ให้ทุก item (batch resolve ชื่อ) + ป้ายเดี่ยว fallback
export async function attachAssignees(admin: Parameters<typeof employeeLabelMap>[0], items: Record<string, unknown>[]): Promise<void> {
  const allIds = [...new Set(items.flatMap((it) => ((it.assignee_ids as string[]) ?? [])))].filter(Boolean) as string[];
  const map = allIds.length ? await employeeLabelMap(admin, allIds) : new Map<string, string>();
  for (const it of items) {
    const ids = (((it.assignee_ids as string[]) ?? []).filter(Boolean));
    it.assignees = ids.map((id) => ({ id, name: map.get(String(id)) ?? "" }));
    if (!it.assignee_label && ids.length) it.assignee_label = map.get(String(ids[0])) ?? null;
  }
}

// ── สินค้าหลายตัวต่อคอนเทนต์ (erp_creative_content_products) ──────────────────────────────────────
// ตารางนี้มาจาก migration 202610081200 (รอเจ้าของรัน) → ทุกฟังก์ชันที่นี่ "ทน" ต่อการที่ตารางยังไม่มี:
// อ่านไม่ได้ = ถือว่าไม่มีสินค้าเพิ่มเติม · เขียนไม่ได้ = ข้าม (ตัวหลักยังอยู่ที่คอลัมน์ sku_id/parent_sku_id เสมอ)
type Admin = Parameters<typeof employeeLabelMap>[0];
export type ProductInput = { parent_sku_id: string | null; sku_id: string | null; sku_ids: string[] };   // sku_ids = สีลูกที่เลือกหลายสี (ว่าง = ทุกสี · sku_id = สีเดียว)
const PRODUCTS_TABLE = "erp_creative_content_products";
const PRODUCT_SELECT = `id, content_id, parent_sku_id, sku_id, sku_ids, sort_order, is_primary,
  parent:parent_skus_v2!parent_sku_id(code, name_th, cover_image_r2_key, shopee_url, lazada_url, tiktok_url),
  sku:skus_v2!sku_id(code, name_th, color, color_th, list_price, fake_price)`;

/** ทำความสะอาด payload `products` จากฟอร์ม — null = ไม่ได้ส่งมา (ไม่แตะ) · แถวแรก = ตัวหลัก */
export function normalizeProducts(raw: unknown): ProductInput[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>(); const out: ProductInput[] = [];
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const p = typeof o.parent_sku_id === "string" && o.parent_sku_id ? o.parent_sku_id : null;
    const sk = typeof o.sku_id === "string" && o.sku_id ? o.sku_id : null;
    if (!p && !sk) continue;
    const k = `${p ?? ""}|${sk ?? ""}`; if (seen.has(k)) continue; seen.add(k);
    // สีที่เลือกหลายสี — มีเฉพาะตอนเลือกแบบ Parent (sku_id ว่าง) · ตัด id เพี้ยน/ซ้ำ · ไม่เกิน 50
    const ids = !sk && Array.isArray(o.sku_ids) ? [...new Set((o.sku_ids as unknown[]).filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 50) : [];
    out.push({ parent_sku_id: p, sku_id: sk, sku_ids: ids });
    if (out.length >= 30) break;
  }
  return out;
}

function flattenProduct(r: Record<string, unknown>): Record<string, unknown> {
  const par = (Array.isArray(r.parent) ? r.parent[0] : r.parent) as { code?: string; name_th?: string; cover_image_r2_key?: string | null; shopee_url?: string | null; lazada_url?: string | null; tiktok_url?: string | null } | null;
  const s = (Array.isArray(r.sku) ? r.sku[0] : r.sku) as { code?: string; name_th?: string; color?: string | null; color_th?: string | null; list_price?: number | null; fake_price?: number | null } | null;
  return {
    id: r.id, parent_sku_id: r.parent_sku_id ?? null, sku_id: r.sku_id ?? null, sku_ids: Array.isArray(r.sku_ids) ? r.sku_ids : [], sort_order: r.sort_order ?? 0, is_primary: !!r.is_primary,
    parent_code: par?.code ?? null, parent_name: par?.name_th ?? null,
    parent_image_url: par?.cover_image_r2_key ? r2ImageUrl(String(par.cover_image_r2_key), 160) : null,
    parent_links: par ? PARENT_LINK_PLATFORMS.map((pf) => ({ platform: pf, url: (par[`${pf}_url` as "shopee_url"] ?? "").trim() })).filter((l) => l.url) : [],
    sku_code: s?.code ?? null, sku_name: s?.name_th ?? null, sku_color_th: s?.color_th ?? null, sku_color_en: s?.color ?? null, sku_price: s?.list_price ?? null, sku_fake_price: s?.fake_price ?? null,
  };
}

/** สินค้าทุกตัวของคอนเทนต์หลายใบ → Map(content_id → แถว) · ตารางยังไม่มี/อ่านพลาด = Map ว่าง */
export async function loadContentProducts(admin: Admin, contentIds: string[]): Promise<Map<string, Record<string, unknown>[]>> {
  const map = new Map<string, Record<string, unknown>[]>();
  if (!contentIds.length) return map;
  const { data, error } = await admin.from(PRODUCTS_TABLE).select(PRODUCT_SELECT).in("content_id", contentIds).order("sort_order", { ascending: true });
  if (error || !data) return map;
  for (const r of data as unknown as Record<string, unknown>[]) {
    const k = String(r.content_id);
    (map.get(k) ?? map.set(k, []).get(k)!).push(flattenProduct(r));
  }
  return map;
}
export async function attachProducts(admin: Admin, items: Record<string, unknown>[]): Promise<void> {
  const m = await loadContentProducts(admin, items.map((it) => String(it.id)));
  for (const it of items) it.products = m.get(String(it.id)) ?? [];
}

/** เรียงไฟล์ตามลำดับที่ทีมลากไว้ · ตัวที่ไม่อยู่ในลำดับต่อท้ายตามเดิม */
function byOrder<T>(list: T[], platformImages: unknown, keyOf: (x: T) => string): T[] {
  const order = (platformImages as Record<string, string[]> | null | undefined)?._order ?? [];
  const at = (x: T) => { const i = order.indexOf(keyOf(x)); return i < 0 ? 1e9 : i; };
  return order.length ? [...list].sort((a, b) => at(a) - at(b)) : list;
}
/**
 * ความพร้อมของโพสต์ (ไว้โชว์บนการ์ดปฏิทิน/quick view โดยไม่ต้องเปิด drawer):
 *   caption_platforms = แพลตฟอร์มที่มีแคปชั่นแล้ว (ข้อความไม่ว่าง) · image_keys = รูปแนบ (r2_key) สูงสุด 6 · image_count = จำนวนรูป/วิดีโอทั้งหมด
 * อ่านพลาด = ไม่ใส่ (การ์ดถือว่าไม่รู้)
 */
export async function attachReadiness(admin: Admin, items: Record<string, unknown>[]): Promise<void> {
  const ids = items.map((it) => String(it.id)); if (!ids.length) return;
  const [{ data: caps }, { data: atts }] = await Promise.all([
    admin.from("erp_creative_content_captions").select("content_id, platform, caption").in("content_id", ids),
    admin.from("erp_creative_attachments").select("content_id, kind, r2_key, url, created_at").in("content_id", ids).order("created_at", { ascending: true }),
  ]);
  const capMap = new Map<string, Set<string>>();
  for (const c of (caps ?? []) as { content_id: string; platform: string; caption: string | null }[]) {
    if (!(c.caption ?? "").trim()) continue;
    (capMap.get(c.content_id) ?? capMap.set(c.content_id, new Set()).get(c.content_id)!).add(c.platform);
  }
  const imgMap = new Map<string, { keys: string[]; count: number }>();
  const fileCount = new Map<string, number>();   // ไฟล์แนบทุกชนิด (รูป/วิดีโอ/วิดีโอ Drive/ลิงก์) — 0 = ยังไม่มีไฟล์ (Story ที่ลงแผนไว้ก่อน)
  for (const a of (atts ?? []) as { content_id: string; kind: string | null; r2_key: string | null; url: string | null }[]) {
    if (a.r2_key || (a.url ?? "").trim()) fileCount.set(a.content_id, (fileCount.get(a.content_id) ?? 0) + 1);
    // รูปจาก Google Drive (kind image + url drive:<id> · ไม่มีสำเนาใน R2) นับเป็นรูปด้วย — คีย์ drive:<id> ใช้กับ r2ImageUrl ได้
    const key = a.r2_key || ((a.kind ?? "image") === "image" && (a.url ?? "").startsWith("drive:") ? (a.url as string) : null);
    if ((a.kind ?? "image") === "link" || !key) continue;
    const e = imgMap.get(a.content_id) ?? imgMap.set(a.content_id, { keys: [], count: 0 }).get(a.content_id)!;
    e.count++; e.keys.push(key);
  }
  for (const it of items) {
    const id = String(it.id);
    it.caption_platforms = [...(capMap.get(id) ?? [])];
    // ลำดับที่ทีมลากไว้ (platform_images._order) มาก่อน — รูปแรก = ปกบนการ์ด
    it.image_keys = byOrder(imgMap.get(id)?.keys ?? [], it.platform_images, (k) => k).slice(0, 6);
    it.image_count = imgMap.get(id)?.count ?? 0;
    it.file_count = fileCount.get(id) ?? 0;
  }
}

/** แทนที่รายการสินค้าทั้งชุด (แถวแรก = ตัวหลัก) · คืน false ถ้าเขียนไม่ได้ (เช่น ตารางยังไม่มี) */
export async function replaceContentProducts(admin: Admin, contentId: string, products: ProductInput[]): Promise<boolean> {
  const { error: dErr } = await admin.from(PRODUCTS_TABLE).delete().eq("content_id", contentId);
  if (dErr) return false;
  if (!products.length) return true;
  const rows = products.map((p, i) => ({ content_id: contentId, parent_sku_id: p.parent_sku_id, sku_id: p.sku_id, sku_ids: p.sku_ids ?? [], sort_order: i, is_primary: i === 0 }));
  const { error } = await admin.from(PRODUCTS_TABLE).insert(rows);
  return !error;
}
/** อัปเดตเฉพาะ "ตัวหลัก" ให้ตรงกับคอลัมน์ sku_id/parent_sku_id (ผู้เรียกที่ส่งแค่ sku_id/parent_sku_id มา ไม่ได้ส่ง products) — ไม่แตะสินค้าเพิ่มเติม */
export async function syncPrimaryProduct(admin: Admin, contentId: string, parentSkuId: string | null, skuId: string | null): Promise<void> {
  // คง "สีที่เลือกหลายสี" ของตัวหลักไว้ ถ้ายังเป็น Parent เดิมและไม่ได้เลือกสีเดียว
  const { data: prev } = await admin.from(PRODUCTS_TABLE).select("parent_sku_id, sku_ids").eq("content_id", contentId).eq("is_primary", true).maybeSingle();
  const keepIds = !skuId && prev && prev.parent_sku_id === parentSkuId && Array.isArray(prev.sku_ids) ? prev.sku_ids : [];
  const { error } = await admin.from(PRODUCTS_TABLE).delete().eq("content_id", contentId).eq("is_primary", true);
  if (error) return;
  if (!parentSkuId && !skuId) return;
  await admin.from(PRODUCTS_TABLE).insert({ content_id: contentId, parent_sku_id: parentSkuId, sku_id: skuId, sku_ids: keepIds, sort_order: 0, is_primary: true });
}

// รูปหน้าปกของคอนเทนต์ (ให้การ์ดบนกระดานแคมเปญโชว์รูป) — ลำดับ: สื่อที่แนบ(รูป) → รูป SKU → รูปงานที่ผูก
async function resolveContentCover(admin: Admin, contentId: string, flat: Record<string, unknown>): Promise<string | null> {
  const { data: att } = await admin.from("erp_creative_attachments").select("r2_key").eq("content_id", contentId).eq("kind", "image").not("r2_key", "is", null).order("created_at", { ascending: true }).limit(50);
  const first = byOrder(att ?? [], flat.platform_images, (a) => String(a.r2_key))[0];
  if (first?.r2_key) return r2ImageUrl(String(first.r2_key), 480);
  const skuId = flat.sku_id as string | null;
  if (skuId) { const { data: sk } = await admin.from("skus_v2").select("cover_image_r2_key").eq("id", skuId).maybeSingle(); if (sk?.cover_image_r2_key) return r2ImageUrl(String(sk.cover_image_r2_key), 480); }
  const taskId = flat.task_id as string | null;
  if (taskId) { const { data: tk } = await admin.from("erp_creative_tasks").select("cover_image_r2_key").eq("id", taskId).maybeSingle(); if (tk?.cover_image_r2_key) return r2ImageUrl(String(tk.cover_image_r2_key), 480); }
  return null;
}

/**
 * คอนเทนต์ 1 ชิ้นแบบเต็ม (ตัวเดียวกับ GET /api/creative-content/[id]) — แคปชั่น + ผู้รับผิดชอบ + รูปปก + สินค้าทุกตัว
 * ใช้ทั้ง API ของหน้าเว็บ และตัวประกอบโพสต์ฝั่งเซิร์ฟเวอร์ (lib/social-publish/post-build-server)
 */
export async function loadContentDetail(admin: Admin, id: string): Promise<{ detail: Record<string, unknown> & { captions: Record<string, unknown>[]; products: Record<string, unknown>[] } } | { error: string; status: number }> {
  const { data, error } = await admin.from("erp_creative_content").select(SELECT).eq("id", id).maybeSingle();
  if (error) return { error: friendlyDbError(error.message), status: 500 };
  if (!data) return { error: "ไม่พบคอนเทนต์", status: 404 };
  const { data: caps } = await admin.from("erp_creative_content_captions").select("*").eq("content_id", id).order("sort_order", { ascending: true });
  const flat = flattenContent(data as Record<string, unknown>);
  await attachAssignees(admin, [flat]);
  const cover_image_url = await resolveContentCover(admin, id, flat);
  const products = (await loadContentProducts(admin, [id])).get(id) ?? [];   // สินค้าทุกตัวในโพสต์ (ตัวหลัก + เพิ่มเติม)
  return { detail: { ...flat, captions: (caps ?? []) as Record<string, unknown>[], cover_image_url, products } };
}
