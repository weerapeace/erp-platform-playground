/**
 * GET /api/promo-video/images?sku_id=<uuid> — รูปทุกแหล่งของสินค้า 1 ชิ้น ให้เลือกใช้ในวิดีโอ (เรื่อง ค · 2026-12-16)
 *   → { data: { sku: {id, code, parent_id, parent_code}, groups: [{ key, label, label_en, images: [{ key, title }] }] } }
 *   กลุ่ม (เรียงตามความใกล้): สีนี้ (SKU) · รูปรุ่น (Parent) · สีอื่นในรุ่น · รูปคำอธิบาย · รูปบนเว็บ (แยกร้าน)
 *   ตัดรูปซ้ำข้ามกลุ่มด้วย r2 key (กลุ่มแรกที่เจอชนะ) · key = r2 key ใส่เป็นรูปสินค้า (image_key) ได้ตรง ๆ
 *   ของกลาง: app/api/assets/gallery (galleryFor/usageGallery — ตัวเดียวกับคลังไฟล์ดูตามแบรนด์) · lib/brand-album-web (รูปบนเว็บ)
 *   สิทธิ์ tasks.view (เท่าสตูดิโอ) · อ่านอย่างเดียว ไม่ลง audit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { webAlbumForParent } from "@/lib/brand-album-web";
import { isUuid } from "@/lib/promo-video/server";
import { keyFromImageUrl, mergeImageGroups, type ImageGroup } from "@/lib/promo-video/image-sources";
import { galleryFor, usageGallery } from "../../assets/gallery";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_SIBLINGS = 24;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const skuId = new URL(request.url).searchParams.get("sku_id") ?? "";
  if (!isUuid(skuId)) return NextResponse.json({ data: null, error: "ไม่พบสินค้า" }, { status: 400 });
  const admin = supabaseAdmin();
  try {
    const { data: sku } = await admin.from("skus_v2").select("id, code, color_th, color, parent_sku_id").eq("id", skuId).maybeSingle();
    if (!sku) return NextResponse.json({ data: null, error: "ไม่พบสินค้า" }, { status: 404 });
    const s = sku as { id: string; code: string; color_th: string | null; color: string | null; parent_sku_id: string | null };
    const parentId = s.parent_sku_id;

    const [own, parentRow, parentImgs, desc, web, sibs] = await Promise.all([
      galleryFor(admin, "skus_v2", s.id, "product_sku"),
      parentId ? admin.from("parent_skus_v2").select("code").eq("id", parentId).maybeSingle().then((r) => (r.data as { code?: string } | null)?.code ?? null) : Promise.resolve(null),
      parentId ? galleryFor(admin, "parent_skus_v2", parentId, "parent_sku") : Promise.resolve([]),
      parentId ? usageGallery(admin, "parent_sku_description", parentId) : Promise.resolve([]),
      parentId ? webAlbumForParent(admin, parentId) : Promise.resolve([]),
      parentId
        ? admin.from("skus_v2").select("id, code, color_th, color").eq("parent_sku_id", parentId).neq("id", s.id).order("code").limit(MAX_SIBLINGS)
          .then((r) => (r.data ?? []) as { id: string; code: string; color_th: string | null; color: string | null }[])
        : Promise.resolve([]),
    ]);
    const sibImgs = await Promise.all(sibs.map((x) => galleryFor(admin, "skus_v2", x.id, "product_sku")));

    const pick = (imgs: { key: string; title: string }[]) => imgs.map((i) => ({ key: i.key, title: i.title }));
    const groups: ImageGroup[] = [
      { key: "sku", label: `สีนี้ · ${s.code}`, label_en: `This color · ${s.code}`, images: pick(own) },
      { key: "parent", label: "รูปรุ่น", label_en: "Model photos", images: pick(parentImgs) },
      ...sibs.map((x, i) => ({ key: `sib:${x.id}`, label: `สีอื่น · ${x.code}`, label_en: `Other color · ${x.code}`, images: pick(sibImgs[i] ?? []) })),
      { key: "desc", label: "รูปคำอธิบาย", label_en: "Description photos", images: pick(desc) },
      ...web.flatMap((shop) => shop.folders.map((f) => ({
        key: `web:${shop.shop_id}:${f.key}`, label: `เว็บ ${shop.shop_name} · ${f.label}`, label_en: `Web ${shop.shop_name} · ${f.label}`,
        images: f.images.map((im) => ({ key: keyFromImageUrl(im.url) ?? "", title: im.title })).filter((im) => im.key),
      }))),
    ];
    return NextResponse.json({
      data: { sku: { id: s.id, code: s.code, parent_id: parentId, parent_code: parentRow }, groups: mergeImageGroups(groups) },
      error: null,
    });
  } catch {
    return NextResponse.json({ data: null, error: "โหลดรูปไม่สำเร็จ" }, { status: 500 });
  }
}
