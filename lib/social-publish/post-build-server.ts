// ============================================================
// 🧩 ประกอบ "โพสต์ที่จะส่งจริง" ฝั่งเซิร์ฟเวอร์ (ของกลาง) — ข้อความ + รูป/วิดีโอ + รูปแบบโพสต์ ของแต่ละแพลตฟอร์ม
//  ใช้ข้อมูลที่ "บันทึกแล้ว" ชุดเดียวกับหน้าเว็บ และสูตรประกอบชุดเดียวกัน (lib/content-caption-core)
//  → ผู้ช่วย AI (MCP publish_social_post) / ตัวเช็คความพร้อม / คำขออนุมัติ ได้ข้อความตรงกับปุ่ม 📋 ในลิ้นชักโพสต์
//  ลำดับรูป = เหมือนลิ้นชักโพสต์: รูปที่เลือกต่อแพลตฟอร์ม (platform_images) → ไม่เคยเลือก = ทุกไฟล์ (รูปแนบ + Drive + รูปจากงาน) ตามลำดับที่ลากไว้
// ============================================================
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadContentDetail } from "@/app/api/creative-content/shared";
import { loadProductShopLinks } from "@/lib/product-shop-links";
import { ensureShortLinks } from "@/lib/short-links-db";
import { replaceWithShortLinks, extractUrls } from "@/lib/short-links";
import { normalizeTplLinks, CAPTION_TPL_LINKS_KEY, type ShopLinkLite } from "@/lib/caption-links";
import type { ShopChannel } from "@/lib/caption-template";
import { PLATFORMS } from "@/lib/creative-tasks";
import {
  assembleCaption, buildCaptionVars, captionsForDetail, extrasFromDetail, varsInputFromDetail,
  type LabelFn, type SharedVars,
} from "@/lib/content-caption-core";
import type { CaptionConfig, CaptionTemplate, ContentDetail, ParentSkuChild, PlatformSettings } from "@/app/tasks/data";
import { DEFAULT_IG_FIT, type FitSpec } from "./fit";
import type { PostMedia } from "./media";

type Admin = SupabaseClient;

// ── ตัวโหลดข้อมูล (ชุดเดียวกับ API ที่หน้าเว็บเรียก) ───────────────
async function uiConfig<T>(admin: Admin, key: string, fallback: T): Promise<T> {
  const { data } = await admin.from("ui_config").select("value").eq("key", key).maybeSingle();
  return ((data as { value?: T } | null)?.value ?? fallback) as T;
}

/** ชื่อแพลตฟอร์ม (ไทย) จากตาราง erp_platforms — ไม่มี = ชื่อในโค้ด → รหัส */
export async function loadPlatformLabels(admin: Admin): Promise<LabelFn> {
  const map: Record<string, string> = Object.fromEntries(PLATFORMS.map((p) => [p.value, p.label]));
  const { data } = await admin.from("erp_platforms").select("code, name_th");
  for (const r of (data ?? []) as { code: string | null; name_th: string | null }[]) if (r.code && r.name_th) map[r.code] = r.name_th;
  return (k: string) => (k ? map[k] ?? k : "");
}

/** แม่แบบแคปชั่นที่ใช้จริงของแบรนด์ (แบรนด์มีของตัวเอง → ของแบรนด์ · ไม่งั้นค่ากลาง) + ช่องทางร้าน — ตัวเดียวกับ GET /api/creative-caption-templates */
export async function loadCaptionTemplatesServer(admin: Admin, brandId: string | null): Promise<{ templates: CaptionTemplate[]; shop_channels: ShopChannel[]; is_brand_specific: boolean }> {
  const COLS = "id, brand_id, key, label, body, sort_order";
  const [{ data: brandRows }, { data: globalRows }] = await Promise.all([
    brandId ? admin.from("erp_creative_caption_templates").select(COLS).eq("brand_id", brandId).eq("is_active", true).order("sort_order", { ascending: true }) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    admin.from("erp_creative_caption_templates").select(COLS).is("brand_id", null).eq("is_active", true).order("sort_order", { ascending: true }),
  ]);
  const brandT = (brandRows ?? []) as unknown as CaptionTemplate[];
  const globalT = (globalRows ?? []) as unknown as CaptionTemplate[];
  let shop_channels: ShopChannel[] = [];
  if (brandId) {
    const { data: b } = await admin.from("brands").select("shop_channels").eq("id", brandId).maybeSingle();
    shop_channels = ((b as { shop_channels?: ShopChannel[] } | null)?.shop_channels) ?? [];
  }
  return { templates: brandT.length ? brandT : globalT, shop_channels, is_brand_specific: brandT.length > 0 };
}

/** SKU ลูกของ Parent (เรียงตามรหัส) — รูปแบบเดียวกับ /api/pickers/skus?parent_sku_id= */
export async function loadParentChildren(admin: Admin, parentId: string): Promise<ParentSkuChild[]> {
  const { data } = await admin.from("skus_v2").select("id, code, name_th, color, color_th, list_price, fake_price, cover_image_r2_key")
    .eq("parent_sku_id", parentId).eq("is_active", true).order("code", { ascending: true }).limit(100);
  return ((data ?? []) as { id: string; code: string | null; name_th: string | null; color: string | null; color_th: string | null; list_price: number | null; fake_price: number | null; cover_image_r2_key: string | null }[])
    .map((r) => ({ id: r.id, code: r.code ?? "", name: r.name_th ?? r.code ?? "", color_en: r.color ?? null, color_th: r.color_th ?? null, list_price: r.list_price ?? null, fake_price: r.fake_price ?? null, image_key: r.cover_image_r2_key ?? null }));
}

/** ลิงก์ร้านของ Parent (ชิปร้าน) — ตัวเดียวกับ /api/creative-content/shop-links */
export async function loadShopLinksServer(admin: Admin, parentId: string | null, brandId: string | null): Promise<ShopLinkLite[]> {
  if (!parentId) return [];
  const { data: parent } = await admin.from("parent_skus_v2").select("id, code, brand_id").eq("id", parentId).maybeSingle();
  if (!parent) return [];
  const p = parent as { id: string; code: string | null; brand_id: string | null };
  try { return await loadProductShopLinks(admin, { id: p.id, code: p.code ?? "", brand_id: p.brand_id }, { preferBrandId: brandId }) as ShopLinkLite[]; } catch { return []; }
}

// ── ข้อความโพสต์ ─────────────────────────────────────────
export type ContentDetailLoaded = ContentDetail;

export async function loadDetail(admin: Admin, contentId: string): Promise<ContentDetail | null> {
  const r = await loadContentDetail(admin, contentId);
  return "error" in r ? null : (r.detail as unknown as ContentDetail);
}

/**
 * ข้อความที่จะโพสต์ของทุกแพลตฟอร์มในคอนเทนต์ — เหมือน loadCaptionTexts ฝั่งหน้าเว็บ (รวมย่อลิงก์ร้านอัตโนมัติ)
 * คืน { platform: ข้อความ } · แพลตฟอร์มที่ปิดแคปชั่นไว้ = ""
 */
export async function loadCaptionTextsServer(admin: Admin, detail: ContentDetail, opts: { userId?: string | null; shortLinks?: boolean; labelOf?: LabelFn } = {}): Promise<Record<string, string>> {
  const brandId = detail.brand_id ?? null;
  const [settings, cfg, tpl, children, extras, shopLinks, linkTplRaw, labelOf] = await Promise.all([
    uiConfig<PlatformSettings>(admin, "creative_platform_settings", {}),
    uiConfig<CaptionConfig>(admin, "creative_caption_config", {}),
    loadCaptionTemplatesServer(admin, brandId),
    detail.parent_sku_id ? loadParentChildren(admin, detail.parent_sku_id) : Promise.resolve([] as ParentSkuChild[]),
    Promise.all(extrasFromDetail(detail.products).map(async (e) => {
      if (!e.parent?.id) return e;
      const cs = await loadParentChildren(admin, e.parent.id);
      return { ...e, children: cs, childrenLoaded: true, sku: e.sku ? (cs.find((c) => c.id === e.sku!.id) ?? e.sku) : null };
    })),
    loadShopLinksServer(admin, detail.parent_sku_id ?? null, brandId),
    uiConfig<unknown>(admin, CAPTION_TPL_LINKS_KEY, null),
    opts.labelOf ? Promise.resolve(opts.labelOf) : loadPlatformLabels(admin),
  ]);
  const { vars: v0 } = buildCaptionVars({ ...varsInputFromDetail(detail), shopLinks, children, extras, shopChannels: tpl.shop_channels, priceSkuId: "" }, labelOf);
  const vars: SharedVars = { ...v0, link_tpl: normalizeTplLinks(linkTplRaw), brand_id: brandId };
  const out: Record<string, string> = {};
  for (const cap of captionsForDetail(detail, cfg)) out[cap.platform] = settings[cap.platform]?.use_caption === false ? "" : assembleCaption(cap, settings[cap.platform], tpl.templates, vars, labelOf).trim();
  if (opts.shortLinks !== false) {
    const urls = Object.values(out).flatMap(extractUrls);
    if (urls.length) {
      try {
        const { map } = await ensureShortLinks(admin, urls, { sourceModule: "content", sourceId: detail.id, label: detail.content_no ?? detail.title ?? null, userId: opts.userId ?? null });
        for (const k of Object.keys(out)) out[k] = replaceWithShortLinks(out[k], map);
      } catch { /* ย่อไม่ได้ = ใช้ลิงก์ยาว */ }
    }
  }
  return out;
}

// ── รูป/วิดีโอที่จะโพสต์ ─────────────────────────────────────
export type PostImage = { key: string; label: string | null; type: "image" | "video"; original?: string };

/** ไฟล์ที่ลงโพสต์ได้ของคอนเทนต์ — รูป/วิดีโอแนบ (+ต้นฉบับ Drive) → ไฟล์บน Drive → รูปจากงานย่อยของงานที่ผูก · ตัดซ้ำ · เรียงตามที่ลากไว้ (_order) */
export async function loadPostImages(admin: Admin, detail: ContentDetail): Promise<PostImage[]> {
  const { data: atts } = await admin.from("erp_creative_attachments").select("kind, r2_key, url, label, file_name, drive_file_id, created_at").eq("content_id", detail.id).order("created_at", { ascending: true });
  type Att = { kind: string | null; r2_key: string | null; url: string | null; label: string | null; file_name: string | null; drive_file_id: string | null };
  const list = (atts ?? []) as Att[];
  const seen = new Set<string>(); const out: PostImage[] = [];
  for (const a of list) if ((a.kind === "image" || a.kind === "video") && a.r2_key && !seen.has(a.r2_key)) {
    seen.add(a.r2_key);
    out.push({ key: a.r2_key, label: a.label ?? a.file_name ?? null, type: a.kind === "video" ? "video" : "image", ...(a.kind === "image" && a.drive_file_id ? { original: `drive:${a.drive_file_id}` } : {}) });
  }
  for (const a of list) if ((a.kind === "image" || a.kind === "video") && !a.r2_key && (a.url ?? "").startsWith("drive:") && !seen.has(a.url as string)) {
    seen.add(a.url as string); out.push({ key: a.url as string, label: a.label ?? a.file_name ?? null, type: a.kind === "video" ? "video" : "image" });
  }
  if (detail.task_id) {
    const { data: subs } = await admin.from("erp_creative_subtasks").select("id, title, status, image_sync_targets, sort_order").eq("task_id", detail.task_id).order("sort_order", { ascending: true });
    const subList = (subs ?? []) as { id: string; title: string | null; status: string | null; image_sync_targets: { sku_images?: Record<string, string[]> } | null }[];
    const ids = subList.map((s) => s.id);
    const attBy = new Map<string, { kind: string | null; r2_key: string | null }[]>();
    if (ids.length) {
      const { data: sa } = await admin.from("erp_creative_attachments").select("subtask_id, kind, r2_key, created_at").in("subtask_id", ids).order("created_at", { ascending: true });
      for (const a of (sa ?? []) as { subtask_id: string; kind: string | null; r2_key: string | null }[]) { const arr = attBy.get(a.subtask_id) ?? []; arr.push(a); attBy.set(a.subtask_id, arr); }
    }
    // "อนุมัติแล้ว" ขึ้นก่อน (เหมือนลิ้นชักโพสต์)
    const ordered = [...subList].sort((a, b) => (a.status === "approved" ? 0 : 1) - (b.status === "approved" ? 0 : 1));
    for (const s of ordered) {
      for (const a of attBy.get(s.id) ?? []) if (a.kind === "image" && a.r2_key && !seen.has(a.r2_key)) { seen.add(a.r2_key); out.push({ key: a.r2_key, label: s.title, type: "image" }); }
      for (const arr of Object.values(s.image_sync_targets?.sku_images ?? {})) for (const k of arr ?? []) if (k && !seen.has(k)) { seen.add(k); out.push({ key: k, label: s.title, type: "image" }); }
    }
  }
  const order = ((detail.platform_images as Record<string, string[]> | null | undefined)?._order) ?? [];
  if (order.length) out.sort((a, b) => { const ia = order.indexOf(a.key), ib = order.indexOf(b.key); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); });
  return out;
}

/** คีย์ไฟล์ที่ใช้กับแพลตฟอร์มนี้ — เลือกไว้ต่อแพลตฟอร์ม → ไม่งั้นทุกไฟล์ (เหมือน selectedFor ในลิ้นชักโพสต์) */
export function selectedKeysFor(detail: ContentDetail, images: PostImage[], platform: string): string[] {
  const pi = (detail.platform_images as Record<string, string[]> | null | undefined) ?? {};
  const all = images.map((m) => m.key);
  const picked = (pi[platform] ?? []).filter((k) => all.includes(k));
  return picked.length ? picked : all;
}

/** คีย์ → สื่อที่ส่งให้แพลตฟอร์ม (เหมือน toPostMedia ในลิ้นชักโพสต์): มีวิดีโอ = วิดีโอตัวแรกตัวเดียว · รูป = ใช้ต้นฉบับ Drive ถ้ามี (รูปย่อเป็นสำรอง) */
export function toPostMedia(keys: string[], images: PostImage[], fit?: FitSpec | null, useOriginal = true): PostMedia[] {
  const typeOf = (k: string) => images.find((m) => m.key === k)?.type ?? "image";
  const videoKey = keys.find((k) => typeOf(k) === "video");
  if (videoKey) return [{ key: videoKey, type: "video" }];
  return keys.map((k) => {
    const orig = useOriginal ? images.find((m) => m.key === k)?.original : undefined;
    return { key: orig ?? k, type: "image", ...(fit ? { fit } : {}), ...(orig ? { fallback: k } : {}) };
  });
}

/** ค่าปรับขอบเริ่มต้นต่อแพลตฟอร์ม/รูปแบบ — เหมือนค่าเริ่มของป๊อปยืนยัน: IG ฟีด = เติมขอบเฉพาะรูปที่ไม่ผ่าน · Story/Reels/FB = ไม่ปรับ */
export function defaultFitFor(platform: string, format: string): FitSpec | null {
  if (platform === "instagram" && format !== "reels" && format !== "story") return DEFAULT_IG_FIT;
  return null;
}

// ── รวมเป็นแผนโพสต์ต่อแพลตฟอร์ม ─────────────────────────────
export type PlatformPostPlan = { platform: string; format: string; caption: string; keys: string[]; media: PostMedia[]; hasVideo: boolean };
export type PostPlan = { detail: ContentDetail; images: PostImage[]; texts: Record<string, string>; plans: PlatformPostPlan[]; labelOf: LabelFn };

export async function buildPostPlan(admin: Admin, contentId: string, platforms: string[], opts: { userId?: string | null; format?: string | null; detail?: ContentDetail | null } = {}): Promise<PostPlan | { error: string }> {
  const detail = opts.detail ?? await loadDetail(admin, contentId);
  if (!detail) return { error: "ไม่พบคอนเทนต์" };
  const labelOf = await loadPlatformLabels(admin);
  const [texts, images] = await Promise.all([loadCaptionTextsServer(admin, detail, { userId: opts.userId, labelOf }), loadPostImages(admin, detail)]);
  const formats = (detail.platform_formats as Record<string, string> | null | undefined) ?? {};
  const plans = platforms.map((platform): PlatformPostPlan => {
    const format = (opts.format ?? formats[platform] ?? "").trim();
    const keys = selectedKeysFor(detail, images, platform);
    const media = toPostMedia(keys, images, defaultFitFor(platform, format), true);
    return { platform, format, caption: texts[platform] ?? "", keys, media, hasVideo: media[0]?.type === "video" };
  });
  return { detail, images, texts, plans, labelOf };
}
