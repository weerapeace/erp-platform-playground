/**
 * โหลดโจทย์ของแผน Mass ฝั่งเซิร์ฟเวอร์ (ค่าที่ส่งมาจากป๊อป + ข้อมูลจริงในระบบ → MassPlanBrief) — ใช้ร่วมกัน:
 *   /api/ai/mass-plan (ร่างทั้งแผน) · /api/ai/mass-ideas (หาไอเดียรายวัน)
 * ชื่อแบรนด์/สินค้า/ประเภทชิ้นงาน/คำบรรยายรูป อ่านจากฐานข้อมูลเอง ไม่เชื่อข้อความจากหน้าเว็บ · ไม่มีราคาทุน
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { isPromoRole, type PromoRole } from "@/lib/marketing/promo-picks";
import { loadPromptRows, pickJobPrompt } from "@/lib/ai-caption";
import { isUuid } from "@/lib/marketing/sku-list";
import { bangkokDateKey } from "@/lib/marketing/content-plan";
import { brandHighlights, loadBrandProfile } from "@/lib/marketing/brand-profile-server";
import { brandProfileLines } from "@/lib/marketing/brand-profile";
import { loadMassPlanContext, normSources } from "@/lib/marketing/mass-plan-context-server";
import { PIECE_TYPES_KEY, askedPieces, cleanLinks, cleanPieceFreqs, normalizePieceTypes } from "@/lib/marketing/mass-pieces";
import { activeLinks } from "@/lib/marketing/mass-links";
import { cleanFixed } from "@/lib/marketing/mass-ideas";
import { loadPhotoDescriptions } from "@/lib/marketing/photo-describe-server";
import {
  activeTrends, toMassTrend, MASS_MAX_PRODUCTS, MASS_MAX_TRENDS, type MassProduct, type TrendRowLike, daysInRange, isRealDate, normSkipDays, openDays, normFreq, specialDaysBetween,
  type MassFreq, type MassPlanBrief, type MassPlatform,
} from "@/lib/marketing/mass-plan";

const MASS_PLAN_KEY = "mass_plan";
const MAX_DAYS = 62;
const str = (v: unknown, n = 2000) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export type MassBriefLoaded = {
  brandId: string; today: string; start: string; end: string; skipDays: string[]; freq: Record<string, MassFreq>; share: boolean; links: string[][];
  pieceFreqs: Record<string, MassFreq>; products: MassProduct[]; platforms: MassPlatform[]; photoN: number; brief: MassPlanBrief;
};
/** ค่าไม่ผ่าน = { error } (ตอบ 400) */
export async function loadMassBrief(admin: ReturnType<typeof supabaseAdmin>, body: Record<string, unknown>): Promise<MassBriefLoaded | { error: string }> {
  if (!isUuid(body.brand_id)) return { error: "เลือกแบรนด์ก่อน" };
  const brandId = body.brand_id as string;
  const today = bangkokDateKey(new Date());
  const end = str(body.end, 10);
  const start = str(body.start, 10) < today ? today : str(body.start, 10);
  if (!isRealDate(start) || !isRealDate(end) || end < start) return { error: "ช่วงวันที่ไม่ถูกต้อง (หรือผ่านไปแล้วทั้งช่วง)" };
  if (daysInRange(start, end) > MAX_DAYS) return { error: `ให้ AI ร่างได้ครั้งละไม่เกิน ${MAX_DAYS} วัน` };
  const skipDays = normSkipDays(body.skip_days, start, end);
  if (skipDays.length && !openDays(start, end, new Set(skipDays)).length) return { error: "ตั้งไม่ลงครบทุกวันในช่วงแล้ว — เอาบางวันกลับมาก่อน" };
  const oldPerWeek = normFreq({ n: body.per_week, unit: "week" });
  const share = body.share !== false;
  const productIds = [...new Set((Array.isArray(body.product_ids) ? body.product_ids : []).filter(isUuid))].slice(0, MASS_MAX_PRODUCTS) as string[];
  const trendIds = Array.isArray(body.trend_ids) ? (body.trend_ids.filter(isUuid).slice(0, MASS_MAX_TRENDS) as string[]) : null;

  const sources = normSources(body.sources);
  const [{ data: brand }, { data: platRows }, { data: psetRow }, promptRows, profile, highlights, { data: trendRows }, ctxData] = await Promise.all([
    admin.from("brands").select("name").eq("id", brandId).maybeSingle(),
    admin.from("erp_platforms").select("code, name_th, sort_order").order("sort_order"),
    admin.from("ui_config").select("value").eq("key", "creative_platform_settings").maybeSingle(),
    loadPromptRows(),
    loadBrandProfile(admin, brandId),
    brandHighlights(admin, brandId),
    trendIds
      ? (trendIds.length ? admin.from("erp_creative_trends").select("id, title, summary, heat, brand_id, source_url, start_date, end_date, is_active").in("id", trendIds) : Promise.resolve({ data: [] }))
      : admin.from("erp_creative_trends").select("id, title, summary, heat, brand_id, source_url, start_date, end_date, is_active").eq("is_active", true).limit(100),
    sources.length ? loadMassPlanContext(admin, { brandId, start, end, sources }).catch(() => null) : Promise.resolve(null),
  ]);
  // รูปในแผ่นรวม: อ่านคำบรรยายที่เก็บไว้จากคลังรูปเอง (ไม่เชื่อข้อความจากเบราว์เซอร์) · AI ในระบบไม่เห็นรูป ใช้คำบรรยายแทน
  const photoKeys = (Array.isArray(body.photo_keys) ? body.photo_keys : []).map((k) => str(k, 400)).filter(Boolean).slice(0, 40);   // = PHOTO_SHEET_MAX (ไฟล์นั้นใช้ในเบราว์เซอร์เท่านั้น)
  const photoDescs = photoKeys.length ? (await loadPhotoDescriptions(admin, photoKeys)).items.map((x) => x.description) : [];
  const photoN = photoDescs.some(Boolean) ? photoKeys.length : 0;   // ยังไม่มีคำบรรยายสักรูป = ไม่ให้ AI เดาเลขรูป
  // สินค้าที่เลือก: ชื่อ/รหัส/ป้ายจาก SKU การตลาด (โหลดเองฝั่งเซิร์ฟเวอร์ ไม่เชื่อชื่อจากหน้าเว็บ)
  let products: MassProduct[] = [];
  const roles = (body.product_roles && typeof body.product_roles === "object" ? body.product_roles : {}) as Record<string, unknown>;   // วิธีโปรโมทที่ทีมเลือก
  if (productIds.length) {
    const [{ data: ov }, { data: lb }] = await Promise.all([
      admin.from("marketing_sku_overview").select("parent_sku_id, code, name_th, label_id").in("parent_sku_id", productIds),
      admin.from("marketing_sku_labels").select("id, name"),
    ]);
    const labelOf = new Map(((lb ?? []) as { id: string; name: string }[]).map((l) => [l.id, l.name]));
    const byId = new Map(((ov ?? []) as { parent_sku_id: string; code: string | null; name_th: string | null; label_id: string | null }[]).map((r) => [r.parent_sku_id, r]));
    products = productIds.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => !!r?.code)
      .map((r) => ({ id: r.parent_sku_id, code: r.code as string, name: (r.name_th ?? "").slice(0, 120), label: r.label_id ? labelOf.get(r.label_id) ?? null : null, role: isPromoRole(roles[r.parent_sku_id]) ? roles[r.parent_sku_id] as PromoRole : null }));
  }
  const pset = ((psetRow as { value?: Record<string, { use_caption?: boolean; use_hashtags?: boolean; note?: string | null }> } | null)?.value ?? {});
  const wanted = new Set((Array.isArray(body.platforms) ? body.platforms : []).map(String));
  const platforms: MassPlatform[] = ((platRows ?? []) as { code: string; name_th: string | null }[])
    .filter((p) => wanted.has(p.code))
    .map((p) => ({ code: p.code, label: p.name_th || p.code, useCaption: pset[p.code]?.use_caption !== false, useHashtags: pset[p.code]?.use_hashtags !== false, note: pset[p.code]?.note ?? null }));
  if (!platforms.length) return { error: "เลือกแพลตฟอร์มอย่างน้อย 1 อัน" };
  const rawFreq = (body.freq ?? {}) as Record<string, unknown>;
  const freq: Record<string, MassFreq> = {};
  for (const p of platforms) { const f = normFreq(rawFreq[p.code]) ?? oldPerWeek; if (f) freq[p.code] = f; }

  const jobRule = pickJobPrompt(promptRows, brandId, MASS_PLAN_KEY);
  const brief: MassPlanBrief = {
    brandName: (brand as { name?: string } | null)?.name ?? "แบรนด์", start, end, freq, share, platforms,
    pillars: (Array.isArray(body.pillars) ? body.pillars : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 20),
    campaign: str(body.campaign, 1000), specialDays: specialDaysBetween(start, end),
    skipDays, skipMode: body.skip_mode === "drop" ? "drop" : "move",
    recommendedTimes: str(body.recommended_times, 300), tone: str(body.tone, 2500),
    extra: [jobRule, str(body.extra, 1000)].filter(Boolean).join("\n"),
    brandProfile: brandProfileLines(profile, { highlights }),
    trends: trendIds
      ? ((trendRows ?? []) as TrendRowLike[]).filter((r) => r.title?.trim()).map(toMassTrend)
      : activeTrends((trendRows ?? []) as TrendRowLike[], brandId, start, end),
    products,
    dataLines: ctxData?.lines ?? [],
    fixed: [],
    photoCount: photoN, photoDescs, photoTextOnly: true,
  };
  // จำนวนต่อประเภทชิ้นงาน (ชื่อ/ขนาดอ่านจากรายการของทีมเอง ไม่เชื่อจากหน้าเว็บ)
  const pieceFreqs = cleanPieceFreqs(body.pieces);
  if (Object.keys(pieceFreqs).length) {
    const { data: pt } = await admin.from("ui_config").select("value").eq("key", PIECE_TYPES_KEY).maybeSingle();
    brief.pieces = askedPieces(normalizePieceTypes((pt as { value?: unknown } | null)?.value ?? null), pieceFreqs).filter((x) => platforms.some((p) => p.code === x.platform));
  }
  // เชื่อมข้ามช่องทาง: ให้ AI คิดทีละ "หน่วย" แล้วเซิร์ฟเวอร์กางเป็นทุกช่องทางเอง = ครบแน่นอน ไม่พึ่ง AI
  const links = activeLinks(brief.pieces ?? [], cleanLinks(body.links));
  brief.links = links;
  // โพสต์ที่ทีมเลือกไอเดียไว้แล้ว (รายละเอียดของวัน) — รับเฉพาะประเภทที่ขอในแผนนี้
  const skip = new Set(skipDays);
  brief.fixed = cleanFixed(body.fixed, start, end, (id) => !!brief.pieces?.some((x) => x.id === id)).filter((f) => !skip.has(f.date));
  return { brandId, today, start, end, skipDays, freq, share, links, pieceFreqs, products, platforms, photoN, brief };
}
