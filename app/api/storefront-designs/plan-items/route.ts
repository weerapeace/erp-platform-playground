/**
 * 🏪 แผนคอนเทนต์ที่เอามาทำบล็อกหน้าร้านได้ (docs/storefront-designer.md · อ่านอย่างเดียว)
 *
 * GET ?brand_id=<uuid>    แผนของแบรนด์นี้ + แผนที่ไม่ระบุแบรนด์ (ไม่ส่ง = ทุกแบรนด์) → { data: StorefrontPlanItem[] }
 * GET ?content_id=<uuid>  แผนนี้อยู่ในหน้าร้านเวอร์ชันไหนแล้ว → { used_in: PlanUse[] }
 *
 * ของกลาง: guardApi (tasks.view) · loadContentProducts · lib/storefront-plan
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import { isStorefrontPlan, planShops, planUsage, PLAN_SHOP, type StorefrontPlanItem } from "@/lib/storefront-plan";
import type { StorefrontPlatform } from "@/lib/storefront-blocks";
import { loadContentProducts } from "../../creative-content/shared";
import { friendlyDbError } from "../../master-v2/[entity]/route";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { headers: { "Cache-Control": "no-store" } };
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const keysOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
type DesignRow = { id: string; name: string | null; name_en: string | null; status: string | null; blocks: unknown };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  const fail = (m: string) => NextResponse.json({ data: [], error: friendlyDbError(m) }, { status: 500 });
  const designs = () => admin.from("erp_storefront_designs").select("id, name, name_en, status, blocks").is("deleted_at", null);

  const contentId = sp.get("content_id") ?? "";
  if (contentId) {
    if (!UUID_RE.test(contentId)) return NextResponse.json({ used_in: [] }, NO_STORE);
    const { data, error } = await designs().contains("blocks", JSON.stringify([{ plan_content_id: contentId }]));
    if (error) return fail(error.message);
    return NextResponse.json({ used_in: planUsage((data ?? []) as DesignRow[]).get(contentId) ?? [] }, NO_STORE);
  }

  const brandId = sp.get("brand_id") ?? "";
  let q = admin.from("erp_creative_content")
    .select("id, content_no, title, post_type, job_type, platforms, platform_images, ref_image_keys, scheduled_at, due_date, brand_id, brand:brands!brand_id(name), campaign:erp_creative_campaigns!campaign_id(name)")
    .eq("is_active", true).not("is_template", "is", true).neq("status", "cancelled").or(NOT_PROPOSAL_OR)
    .or(`platforms.ov.{${Object.keys(PLAN_SHOP).join(",")}},job_type.eq.shop_banner`)
    .order("created_at", { ascending: false }).limit(200);
  if (UUID_RE.test(brandId)) q = q.or(`brand_id.eq.${brandId},brand_id.is.null`);
  const [{ data, error }, used] = await Promise.all([q, designs().limit(500)]);
  if (error || used.error) return fail((error ?? used.error)!.message);
  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).filter((r) => isStorefrontPlan(r as Parameters<typeof isStorefrontPlan>[0]));
  const ids = rows.map((r) => String(r.id));
  if (!ids.length) return NextResponse.json({ data: [] }, NO_STORE);

  const [prodMap, atts] = await Promise.all([
    loadContentProducts(admin, ids),
    admin.from("erp_creative_attachments").select("content_id, kind, r2_key, url").in("content_id", ids).order("created_at", { ascending: true }),
  ]);
  const parentIds = [...new Set([...prodMap.values()].flat().flatMap((p) => (p.parent_sku_id ? [String(p.parent_sku_id)] : [])))];
  const cover = new Map<string, string | null>();
  for (let i = 0; i < parentIds.length; i += 100) {
    const { data: ps } = await admin.from("parent_skus_v2").select("id, cover_image_r2_key").in("id", parentIds.slice(i, i + 100));
    for (const p of (ps ?? []) as { id: string; cover_image_r2_key: string | null }[]) cover.set(p.id, p.cover_image_r2_key);
  }
  const imgs = new Map<string, string[]>();
  const video = new Map<string, string>();
  for (const a of (atts.data ?? []) as { content_id: string; kind: string | null; r2_key: string | null; url: string | null }[]) {
    const kind = a.kind ?? "image";
    if (kind === "image") {
      const key = a.r2_key || (a.url?.startsWith("drive:") ? a.url : null);
      if (key) (imgs.get(a.content_id) ?? imgs.set(a.content_id, []).get(a.content_id)!).push(key);
    } else if (kind.includes("video") && /^https?:\/\//i.test(a.url ?? "") && !video.has(a.content_id)) video.set(a.content_id, a.url!);
  }
  const usage = planUsage((used.data ?? []) as DesignRow[]);

  const out = rows.map((r): StorefrontPlanItem => {
    const id = String(r.id);
    const pi = (r.platform_images && typeof r.platform_images === "object" ? r.platform_images : {}) as Record<string, unknown>;
    const mine = imgs.get(id) ?? [];
    const order = keysOf(pi._order).filter((k) => mine.includes(k));
    const shopImages: Partial<Record<StorefrontPlatform, string[]>> = {};
    for (const [code, shop] of Object.entries(PLAN_SHOP)) { const k = keysOf(pi[code]); if (k.length) shopImages[shop] = k.slice(0, 20); }
    const seen = new Set<string>();
    return {
      id, content_no: (r.content_no as string) ?? null, title: String(r.title ?? ""), post_type: (r.post_type as string) ?? null, job_type: (r.job_type as string) ?? null,
      brand_id: (r.brand_id as string) ?? null, brand_label: one(r.brand as { name?: string } | null)?.name ?? null, campaign_label: one(r.campaign as { name?: string } | null)?.name ?? null,
      date: (r.scheduled_at as string) ?? (r.due_date as string) ?? null,
      shops: planShops(r.platforms),
      images: [...order, ...mine.filter((k) => !order.includes(k))].slice(0, 20), ref_images: keysOf(r.ref_image_keys).slice(0, 12), shop_images: shopImages,
      products: (prodMap.get(id) ?? []).flatMap((p) => {
        const pid = p.parent_sku_id ? String(p.parent_sku_id) : "";
        if (!pid || seen.has(pid)) return [];
        seen.add(pid);
        return [{ parent_sku_id: pid, code: String(p.parent_code ?? ""), name: String(p.parent_name ?? ""), image_key: cover.get(pid) ?? null }];
      }),
      video_url: video.get(id) ?? null,
      used_in: usage.get(id) ?? [],
    };
  });
  return NextResponse.json({ data: out }, NO_STORE);
}
