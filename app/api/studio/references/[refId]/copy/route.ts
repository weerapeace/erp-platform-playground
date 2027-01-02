/**
 * 🎨 Creative Studio รอบ 8 — ✨ AI คิดข้อความในกล่อง (หัวข้อหลัก/รอง/ปุ่ม/ข้อความ/ราคา) จากรูปตัวอย่าง
 * GET  /api/studio/references/<refId>/copy?t=<ชนิดกล่อง>&current=<ข้อความเดิม>
 *      → { data: { prompt, available, reason, image } }  (ยังไม่เรียก AI · prompt = ข้อความเดียวกับที่คัดลอกในโหมด prompt)
 * POST /api/studio/references/<refId>/copy  { t, current? }  → { data: { options: string[] } } (3 แบบให้เลือก · ไม่บันทึกเอง)
 * ศูนย์ AI "ai.studio_copy" (เปิด-ปิด · รุ่นตามรุ่นหลัก · งบ · โควตา) ผ่าน aiChat · ปิด/งบหมด = 409 + prompt_mode
 * รูปที่ส่ง = รูปตัวอย่าง (งานอ้างอิงจากภายนอก ไม่ใช่รูปสินค้าที่ยังไม่เปิดตัว) · สิทธิ์ studio.edit · audit ai_copy
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { imageParts, imagesToDataUrls } from "@/lib/ai-caption";
import { aiChat, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { STUDIO_EDIT, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { STUDIO_REFS_TABLE, ZONE_TYPES, type ZoneType } from "@/lib/creative-studio-refs";
import { STUDIO_COPY_KEY, copyPrompt, parseCopyOptions } from "@/lib/creative-studio-elements";
import { loadTemplate, promptStatus } from "@/lib/ai-prompt-mode-server";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Ctx = { params: Promise<{ refId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const zoneOf = (v: unknown): ZoneType | null => (ZONE_TYPES.some((z) => z.key === v) ? (v as ZoneType) : null);

async function context(ctx: Ctx, t: ZoneType, current: string) {
  const { refId } = await ctx.params;
  if (!isUuid(refId)) return null;
  const admin = supabaseAdmin();
  const { data } = await admin.from(STUDIO_REFS_TABLE).select("id, project_id, asset_id, is_active, ai_result").eq("id", refId).maybeSingle();
  if (!data) return null;
  const r = data as { id: string; project_id: string; asset_id: string; is_active: boolean; ai_result: { mood?: string } | null };
  const [{ data: proj }, { data: asset }, tpl] = await Promise.all([
    admin.from(STUDIO_TABLE).select("name, brand_id").eq("id", r.project_id).maybeSingle(),
    admin.from("assets").select("r2_key").eq("id", r.asset_id).maybeSingle(),
    loadTemplate(admin, STUDIO_COPY_KEY),
  ]);
  const p = proj as { name: string; brand_id: string | null } | null;
  const brand = await brandProfileBlock(admin, p?.brand_id ?? null).catch(() => "");
  const prompt = copyPrompt({ zone: t, current, project: p?.name, mood: r.ai_result?.mood ?? "", brand }, tpl?.body);
  return { admin, ref: r, prompt, imageKey: (asset as { r2_key: string } | null)?.r2_key ?? null };
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const lt = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const t = zoneOf(sp.get("t")) ?? "headline";
  const c = await context(ctx, t, (sp.get("current") ?? "").slice(0, 200));
  if (!c) return bad(lt("ไม่พบรูปตัวอย่างนี้", "Reference image not found"), 404);
  const st = await promptStatus(STUDIO_COPY_KEY, request);
  return NextResponse.json({ data: { prompt: c.prompt, ...st, image: c.imageKey }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const lt = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(lt("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const t = zoneOf(b.t);
  if (!t) return bad(lt("ชนิดกล่องไม่ถูกต้อง", "The box type is not valid"));
  const c = await context(ctx, t, String(b.current ?? "").slice(0, 200));
  if (!c) return bad(lt("ไม่พบรูปตัวอย่างนี้", "Reference image not found"), 404);
  if (!c.ref.is_active) return bad(lt("รูปนี้อยู่ในถังขยะ — กู้คืนก่อน", "This image is in the trash — restore it first"), 409);
  const urls = c.imageKey ? await imagesToDataUrls([c.imageKey]) : [];
  try {
    const raw = await aiChat("ai.studio_copy", `${c.prompt}\nReturn JSON only: {"options":["...","...","..."]}`,
      [{ type: "text", text: "Write the 3 options now." }, ...imageParts(urls, "low")], 500, undefined, { request });
    const options = parseCopyOptions(raw);
    if (!options.length) return bad(lt("AI ไม่ได้ส่งข้อความกลับ ลองใหม่อีกครั้ง", "The AI sent no text back. Please try again"), 502);
    await writeAuditFor(request, c.admin, { action: "ai_copy", entityType: STUDIO_REFS_TABLE, entityId: c.ref.id, metadata: { project_id: c.ref.project_id, zone: t, options } });
    return NextResponse.json({ data: { options }, error: null });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return NextResponse.json({ data: null, error: e.message, prompt_mode: true }, { status: 409 });
    console.error("[studio/copy]", e);
    return bad(lt("AI คิดข้อความไม่สำเร็จ ลองใหม่ หรือใช้โหมด prompt", "The AI could not think of text. Try again or use prompt mode"), 502);
  }
}
