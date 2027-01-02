/**
 * 🎨 Creative Studio รอบ 10 — AI เขียนข้อความทั้งแบนเนอร์ทีละหลายชุด
 * POST /api/studio/drafts/<id>/copy-sets
 *   { boxes: CopyBox[], sizes, lang, tone, count, extra?, mode: "prompt" | "ai" }
 *   mode "prompt" → { data: { prompt, available, reason } }  (ฟรี · ยังไม่เรียก AI · ใช้ในโหมด prompt)
 *   mode "ai"     → { data: { sets: Record<key,text>[], prompt } }  (ไม่บันทึกลงแบบร่างเอง — หน้าเว็บให้เลือกแล้วใส่ ย้อนได้)
 *   กล่องส่งมาจากหน้าเว็บ (รวมที่แก้แล้วแต่ยังไม่บันทึก) · ข้อมูลสินค้า/แบรนด์/ชุดที่กดดาว ดึงฝั่งเซิร์ฟเวอร์
 * ศูนย์ AI "ai.studio_copy_sets" (ปิดไว้ก่อน) · ปิด/งบหมด = 409 + prompt_mode · ไม่ส่งรูป · สิทธิ์ studio.edit · audit ai_copy_sets
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { aiChat, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { STUDIO_EDIT, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { STUDIO_DRAFTS_TABLE } from "@/lib/creative-studio-drafts";
import {
  COPY_SETS_TABLE, STUDIO_COPY_SETS_KEY, cleanLang, cleanTone, copySetsPrompt, isCopySlot, parseCopySets,
  type CopyBox, type CopyLibValues, type CopyProduct,
} from "@/lib/creative-studio-copy";
import { loadTemplate, promptStatus } from "@/lib/ai-prompt-mode-server";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const str = (v: unknown, n: number) => String(v ?? "").slice(0, n);

function cleanBoxes(raw: unknown): CopyBox[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    if (!isCopySlot(o.slot)) return [];
    return [{
      key: `k${i + 1}`, sizeKey: str(o.sizeKey, 40), elId: str(o.elId, 40), slot: o.slot, text: str(o.text, 300),
      max: Math.max(1, Math.min(400, Math.round(Number(o.max) || 20))), locked: o.locked === true,
    }];
  });
}
function cleanSizes(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).map((x) => { const o = (x ?? {}) as Record<string, unknown>; return { key: str(o.key, 40), label: str(o.label, 60), w: Number(o.w) || 0, h: Number(o.h) || 0 }; });
}
const priceText = (sale: unknown, fake: unknown) => {
  const s = Number(sale), f = Number(fake);
  if (!(s > 0)) return "";
  return f > s ? `฿${s.toLocaleString("en-US")} (from ฿${f.toLocaleString("en-US")})` : `฿${s.toLocaleString("en-US")}`;
};
const flat = (v: unknown): string => (Array.isArray(v) ? v.map(flat).filter(Boolean).join(" · ") : v && typeof v === "object" ? Object.values(v).map(flat).filter(Boolean).join(" · ") : String(v ?? "").trim());

export async function POST(request: NextRequest, ctx: { params: Promise<{ draftId: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const { draftId } = await ctx.params;
  if (!isUuid(draftId)) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const boxes = cleanBoxes(b.boxes);
  if (!boxes.length) return bad(t("แบบร่างนี้ยังไม่มีกล่องข้อความ — เพิ่มข้อความก่อน", "This draft has no text boxes yet — add text first"));
  if (boxes.every((x) => x.locked)) return bad(t("ทุกกล่องถูกล็อกอยู่ — ปลดล็อกอย่างน้อย 1 กล่อง", "All boxes are locked — unlock at least 1 box"));
  const lang = cleanLang(b.lang), tone = cleanTone(b.tone);
  const count = Math.max(1, Math.min(10, Math.round(Number(b.count) || 5)));
  const extra = str(b.extra, 300);

  const admin = supabaseAdmin();
  const { data: d } = await admin.from(STUDIO_DRAFTS_TABLE).select("id, project_id, brand_id, name, deleted_at").eq("id", draftId).maybeSingle();
  const draft = d as { id: string; project_id: string | null; brand_id: string | null; name: string; deleted_at: string | null } | null;
  if (!draft || draft.deleted_at) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  const { data: p } = draft.project_id
    ? await admin.from(STUDIO_TABLE).select("name, brand_id, parent_sku_ids").eq("id", draft.project_id).maybeSingle()
    : { data: null };
  const proj = p as { name: string; brand_id: string | null; parent_sku_ids: string[] | null } | null;
  const brandId = proj?.brand_id ?? draft.brand_id ?? null;
  const skuIds = (proj?.parent_sku_ids ?? []).slice(0, 3);

  const [{ data: skus }, brand, tpl, { data: liked }] = await Promise.all([
    skuIds.length ? admin.from("parent_skus_v2").select("code, name_th, highlights, description, materials, sale_price, fake_price").in("id", skuIds) : Promise.resolve({ data: [] }),
    brandProfileBlock(admin, brandId, { highlights: true, forProduct: true }).catch(() => ""),
    loadTemplate(admin, STUDIO_COPY_SETS_KEY),
    brandId ? admin.from(COPY_SETS_TABLE).select("values").eq("brand_id", brandId).eq("starred", true).is("deleted_at", null).order("updated_at", { ascending: false }).limit(5) : Promise.resolve({ data: [] }),
  ]);
  const products: CopyProduct[] = ((skus ?? []) as Record<string, unknown>[]).map((s) => ({
    code: String(s.code ?? ""), name: String(s.name_th ?? ""), highlights: flat(s.highlights), description: String(s.description ?? ""),
    materials: String(s.materials ?? ""), price: priceText(s.sale_price, s.fake_price),
  }));
  const prompt = copySetsPrompt({
    boxes, sizes: cleanSizes(b.sizes), lang, tone, count, project: proj?.name ?? draft.name, products, brand,
    liked: ((liked ?? []) as { values: CopyLibValues }[]).map((r) => r.values as Record<string, string>), extra,
  }, tpl?.body);

  if (b.mode !== "ai") {
    const st = await promptStatus(STUDIO_COPY_SETS_KEY, request);
    return NextResponse.json({ data: { prompt, ...st }, error: null });
  }
  try {
    const raw = await aiChat(STUDIO_COPY_SETS_KEY, prompt, [{ type: "text", text: `Write the ${count} sets now.` }], 2200, undefined, { request });
    const sets = parseCopySets(raw, boxes.filter((x) => !x.locked).map((x) => x.key));
    if (!sets.length) return bad(t("AI ไม่ได้ส่งข้อความกลับ ลองใหม่อีกครั้ง", "The AI sent no text back. Please try again"), 502);
    await writeAuditFor(request, admin, { action: "ai_copy_sets", entityType: STUDIO_DRAFTS_TABLE, entityId: draftId, metadata: { project_id: draft.project_id, lang, tone, count, boxes: boxes.length, sets: sets.length } });
    return NextResponse.json({ data: { sets, prompt }, error: null });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return NextResponse.json({ data: null, error: e.message, prompt_mode: true }, { status: 409 });
    console.error("[studio/copy-sets]", e);
    return bad(t("AI เขียนข้อความไม่สำเร็จ ลองใหม่ หรือใช้โหมด prompt", "The AI could not write the text. Try again or use prompt mode"), 502);
  }
}
