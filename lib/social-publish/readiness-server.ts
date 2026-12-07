// ============================================================
// ✅ เช็คความพร้อมก่อนโพสต์ — ตัวโหลดฝั่งเซิร์ฟเวอร์ (รวมข้อมูลจริง แล้วให้ readiness.ts ตัดสิน)
//  ใช้ที่: GET /api/creative-content/[id]/readiness (กล่องในลิ้นชัก + ปุ่มบนการ์ดปฏิทิน) · MCP check_post_readiness / publish_social_post
// ============================================================
import type { SupabaseClient } from "@supabase/supabase-js";
import { appBaseUrl } from "@/lib/app-url";
import { capsOf } from "./capabilities";
import { isCaptionPlatform, normalizeCaptionRules, resolveCaptionRules, CAPTION_RULES_KEY } from "@/lib/caption-platform-rules";
import { buildPostPlan, loadDetail, loadParentChildren, loadShopLinksServer, type PostPlan } from "./post-build-server";
import { checkMetaReady, isMetaAutoPlatform } from "./meta";
import { checkReadiness, READY_SHOPS_DEFAULT, type Readiness, type ReadinessProduct, type ReadyItem } from "./readiness";
import type { ContentDetail } from "@/app/tasks/data";

type Admin = SupabaseClient;

/** แพลตฟอร์มโซเชียล/มีช่องแคปชั่นของคอนเทนต์ (ตัดร้านค้าอย่าง Shopee/Lazada ออก) */
export function postPlatformsOf(detail: Pick<ContentDetail, "platforms">): string[] {
  return (detail.platforms ?? []).filter((p) => capsOf(p)?.kind === "social" || isCaptionPlatform(p));
}

async function productsOf(admin: Admin, detail: ContentDetail): Promise<{ products: ReadinessProduct[]; mainParentId: string | null }> {
  const colorEn = detail.color_source === "en";
  const out: ReadinessProduct[] = [];
  const entries: { parentId: string | null; skuId: string | null; skuIds: string[] }[] = [];
  const prods = (detail.products ?? []) as { parent_sku_id: string | null; sku_id: string | null; sku_ids?: string[]; is_primary?: boolean }[];
  const prim = prods.find((p) => p.is_primary);
  if (detail.parent_sku_id || detail.sku_id) entries.push({ parentId: (detail.parent_sku_id as string | null) ?? null, skuId: (detail.sku_id as string | null) ?? null, skuIds: detail.sku_id ? [] : (prim?.sku_ids ?? []) });
  for (const p of prods.filter((x) => !x.is_primary)) entries.push({ parentId: p.parent_sku_id, skuId: p.sku_id, skuIds: p.sku_id ? [] : (p.sku_ids ?? []) });
  for (const e of entries) {
    type ParentRow = { code: string | null; name_th: string | null; cover_image_r2_key: string | null };
    const parent: ParentRow | null = e.parentId
      ? ((await admin.from("parent_skus_v2").select("code, name_th, cover_image_r2_key").eq("id", e.parentId).maybeSingle()).data as ParentRow | null)
      : null;
    let kids = e.parentId ? await loadParentChildren(admin, e.parentId) : [];
    if (e.skuId) {
      const one = kids.find((k) => k.id === e.skuId);
      if (one) kids = [one];
      else {
        const { data } = await admin.from("skus_v2").select("id, code, name_th, color, color_th, list_price, fake_price, cover_image_r2_key").eq("id", e.skuId).maybeSingle();
        const s = data as { id: string; code: string | null; name_th: string | null; color: string | null; color_th: string | null; list_price: number | null; fake_price: number | null; cover_image_r2_key: string | null } | null;
        kids = s ? [{ id: s.id, code: s.code ?? "", name: s.name_th ?? s.code ?? "", color_en: s.color, color_th: s.color_th, list_price: s.list_price, fake_price: s.fake_price, image_key: s.cover_image_r2_key }] : [];
      }
    } else if (e.skuIds.length) kids = kids.filter((k) => e.skuIds.includes(k.id));
    out.push({
      code: parent?.code ?? kids[0]?.code ?? "", name: parent?.name_th ?? kids[0]?.name ?? "",
      skuCount: kids.length,
      noPrice: kids.filter((k) => !(Number(k.list_price) > 0)).map((k) => k.code),
      noColor: kids.filter((k) => !((colorEn ? k.color_en : k.color_th) ?? "").trim()).map((k) => k.code),
      hasImage: !!parent?.cover_image_r2_key || kids.some((k) => !!k.image_key),
    });
  }
  return { products: out, mainParentId: entries[0]?.parentId ?? null };
}

export type ReadinessResult = {
  readiness: Readiness & { items: (ReadyItem & { fix_link?: string })[] };
  plan: PostPlan;
  platforms: string[];
};

/** เช็คความพร้อมของคอนเทนต์ · platforms = แพลตฟอร์มที่จะโพสต์ (ไม่ใส่ = ทุกแพลตฟอร์มโซเชียลของคอนเทนต์) */
export async function loadReadiness(admin: Admin, contentId: string, opts: { platforms?: string[]; userId?: string | null } = {}): Promise<ReadinessResult | { error: string }> {
  const d0 = await loadDetail(admin, contentId);
  if (!d0) return { error: "ไม่พบคอนเทนต์" };
  const platforms = opts.platforms?.length ? opts.platforms : postPlatformsOf(d0);
  const plan = await buildPostPlan(admin, contentId, platforms, { userId: opts.userId, detail: d0 });
  if ("error" in plan) return plan;
  const detail = plan.detail;
  const [{ products, mainParentId }, rulesRaw] = await Promise.all([
    productsOf(admin, detail),
    admin.from("ui_config").select("value").eq("key", CAPTION_RULES_KEY).maybeSingle().then((r) => (r.data as { value?: unknown } | null)?.value ?? null),
  ]);
  const links = await loadShopLinksServer(admin, mainParentId, detail.brand_id ?? null);
  const shopLinks: Record<string, string | null> = Object.fromEntries(links.map((l) => [l.platform, l.url]));
  const posts = await Promise.all(plan.plans.map(async (p) => {
    const auto = isMetaAutoPlatform(p.platform);
    const problem = auto ? await checkMetaReady(admin, contentId, p.platform) : null;
    return { platform: p.platform, caption: p.caption, media: p.media, format: p.format, auto, connected: auto ? !problem : null, connectProblem: problem };
  }));
  const r = checkReadiness({ products, shopLinks, shops: [...READY_SHOPS_DEFAULT], posts, rules: resolveCaptionRules(normalizeCaptionRules(rulesRaw)), labelOf: plan.labelOf });
  const base = appBaseUrl();
  const fixLink = (it: ReadyItem): string | undefined =>
    it.fix === "post" ? `${base}/tasks/content-calendar?content=${contentId}`
      : it.fix === "product" ? (mainParentId ? `${base}/master/parent-skus?open=${mainParentId}` : `${base}/tasks/content-calendar?content=${contentId}`)
        : it.fix === "accounts" ? `${base}/admin/platform-accounts${detail.brand_id ? `?brand=${detail.brand_id}` : ""}` : undefined;
  return { readiness: { ...r, items: r.items.map((it) => ({ ...it, ...(it.fix ? { fix_link: fixLink(it) } : {}) })) }, plan, platforms };
}
