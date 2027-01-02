/**
 * 🎨 Creative Studio รอบ 5 — ตัวหนังสือศิลป์ของโปรเจกต์ (เป็นรูป แก้คำไม่ได้)
 * GET   /api/studio/<id>/type          → { data: TypeItem[], usage: { used, cap }, ai: { available, reason, shapes }, template, can }  (?trash=1)
 * POST  /api/studio/<id>/type  JSON    { words, style_key, shape?, n?, colors?, mood? }  → AI สร้างรูปพื้นใส 1–4 รูป (ศูนย์ AI "ai.studio_type_art")
 * POST  /api/studio/<id>/type  multipart file + words?, style_key?, prompt?, width?, height?  → วางผลจากโหมด prompt (ฟรี · ไม่นับเพดาน)
 * รอบ 8: ?kind=element / kind:"element" = ป้าย/สติกเกอร์ (ศูนย์ AI "ai.studio_element_art" · จัตุรัสพื้นใส) · multipart source=freepik = ไฟล์จาก Freepik
 * PATCH /api/studio/<id>/type  { type_cap }  → ตั้งเพดานรูป AI ของโปรเจกต์ (หัวหน้า studio.approve)
 * prompt ที่ส่ง AI = ข้อความเดียวกับที่คัดลอกในโหมด prompt (lib/creative-studio-type.typePrompt + prompt กลางที่แอดมินแก้)
 * สิทธิ์ studio.view (ดู) · studio.edit (สร้าง/วาง) · audit ทุกการเขียน · ไม่ส่งรูปสินค้าไป AI (ส่งแค่ข้อความ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import { aiImage, BudgetExceededError, ServiceOffError, AccessDeniedError } from "@/lib/paid-services-server";
import { STUDIO_APPROVE, STUDIO_EDIT, STUDIO_MANAGE, STUDIO_TABLE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import {
  STUDIO_TYPE_KEY, STUDIO_TYPE_TABLE, TYPE_CAP_DEFAULT, TYPE_DEFAULT_MODEL, TYPE_SHAPES, cleanCap, cleanWords, runCount, typePrompt, typeShape, typeStyle,
} from "@/lib/creative-studio-type";
import { ELEMENT_THB, STUDIO_ELEMENT_KEY, cleanWhat, elementPrompt, elementStyle, isElementCategory } from "@/lib/creative-studio-elements";
import { loadTypeItems, typeAiUsed } from "@/lib/creative-studio-server";
import { loadTemplate, promptStatus } from "@/lib/ai-prompt-mode-server";

import { registerStudioStickers, type StudioSticker } from "@/lib/sticker-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const IMG_MAX = 4 * 1024 * 1024;
const IMG_TYPES: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" };

async function project(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return null;
  const { data } = await supabaseAdmin().from(STUDIO_TABLE).select("id, name, is_active, type_cap, brand_id").eq("id", id).maybeSingle();
  return data as { id: string; name: string; is_active: boolean; type_cap: number | null; brand_id: string | null } | null;
}
async function uid(request: Request): Promise<string | null> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.id ?? null; } catch { return null; }
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  const sp = new URL(request.url).searchParams;
  const trash = sp.get("trash") === "1";
  const kind = sp.get("kind") === "element" ? "element" : "type";
  const key = kind === "element" ? STUDIO_ELEMENT_KEY : STUDIO_TYPE_KEY;
  const admin = supabaseAdmin();
  try {
    const [data, used, status, tpl, edit, approve, manage] = await Promise.all([
      loadTypeItems(admin, { projectId: p.id, trash, kind }), typeAiUsed(admin, p.id), promptStatus(key, request), loadTemplate(admin, key),
      apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_APPROVE), apiCan(request, STUDIO_MANAGE),
    ]);
    return NextResponse.json({
      data, usage: { used, cap: p.type_cap ?? TYPE_CAP_DEFAULT },
      ai: { ...status, shapes: (kind === "element" ? TYPE_SHAPES.filter((s) => s.key === "square") : TYPE_SHAPES).map((s) => ({ key: s.key, th: s.th, thb: kind === "element" ? ELEMENT_THB : s.thb })) },
      template: tpl?.body ?? null, can: { edit, approve, manage }, error: null,
    });
  } catch (e) {
    console.error("[studio/type]", e);
    return bad(t("โหลดตัวหนังสือไม่สำเร็จ กรุณาลองใหม่", "Could not load the lettering. Please try again"), 500);
  }
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  if (!p.is_active) return bad(t("โปรเจกต์นี้อยู่ในถังขยะ — กู้คืนก่อน", "This project is in the trash — restore it first"), 409);
  const admin = supabaseAdmin();
  const me = await uid(request);
  const isForm = (request.headers.get("content-type") ?? "").includes("multipart/form-data");

  // ── วางผลจากโหมด prompt (รูปที่ได้จาก ChatGPT / Gemini) ──
  if (isForm) {
    let form: FormData;
    try { form = await request.formData(); } catch { return bad(t("ไฟล์ไม่ถูกต้อง", "The file is not valid")); }
    const files = form.getAll("file").filter((f): f is File => f instanceof File).slice(0, 4);
    if (!files.length) return bad(t("ยังไม่ได้เลือกรูป", "No image selected yet"));
    const kind = form.get("kind") === "element" ? "element" : "type";
    const source = form.get("source") === "freepik" ? "freepik" : "manual";
    const words = kind === "element" ? cleanWhat(form.get("words")) : cleanWords(form.get("words"));
    const styleKey = (kind === "element" ? elementStyle(String(form.get("style_key") ?? "")) : typeStyle(String(form.get("style_key") ?? "")))?.key ?? null;
    const prompt = String(form.get("prompt") ?? "").slice(0, 8000) || null;
    const category = kind === "element" && isElementCategory(form.get("category")) ? String(form.get("category")) : null;
    const rows: Record<string, unknown>[] = [];
    const stickers: StudioSticker[] = [];
    for (const f of files) {
      const ext = IMG_TYPES[f.type];
      if (!ext) return bad(t("ใช้รูป PNG / WEBP / JPG เท่านั้น", "PNG / WEBP / JPG images only"));
      if (f.size > IMG_MAX) return bad(t("รูปใหญ่เกิน 4 MB — บันทึกรูปจากแอปใหม่ หรือย่อก่อน", "The image is larger than 4 MB — save it again from the app or make it smaller"));
      const id = crypto.randomUUID();
      const key = `studio-type/${p.id}/${id}.${ext}`;
      const bytes = new Uint8Array(await f.arrayBuffer());
      try { await r2PutObject(key, bytes, f.type); } catch { return bad(t("อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not upload the image. Please try again"), 502); }
      const w = Number(form.get("width")), h = Number(form.get("height"));
      rows.push({ id, project_id: p.id, kind, words, style_key: styleKey, category, prompt, source, r2_key: key,
        width: files.length === 1 && w > 0 ? Math.round(w) : null, height: files.length === 1 && h > 0 ? Math.round(h) : null, requested_by: me });
      stickers.push({ item_id: id, r2_key: key, words: words || f.name.replace(/\.[^.]+$/, ""), category, source, content_type: f.type, width: files.length === 1 && w > 0 ? Math.round(w) : null, height: files.length === 1 && h > 0 ? Math.round(h) : null, bytes });
    }
    const { error } = await admin.from(STUDIO_TYPE_TABLE).insert(rows);
    if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
    const ids = rows.map((r) => r.id as string);
    await writeAuditFor(request, admin, { action: "create", entityType: STUDIO_TYPE_TABLE, entityId: ids[0], metadata: { project_id: p.id, kind, source, count: ids.length, ids } });
    if (kind === "element") await registerStudioStickers(admin, stickers, { brandId: p.brand_id, userId: me });   // เข้าคลังสติกเกอร์กลางเอง
    return NextResponse.json({ data: await loadTypeItems(admin, { ids }), error: null });
  }

  // ── AI สร้างรูป ──
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const kind = b.kind === "element" ? "element" : "type";
  const words = kind === "element" ? cleanWhat(b.words) : cleanWords(b.words);
  if (!words) return bad(kind === "element" ? t("บอกก่อนว่าอยากได้ป้าย/สติกเกอร์แบบไหน", "Describe the badge or sticker you want first") : t("พิมพ์คำที่จะทำก่อน", "Type the words to make first"));
  const style = kind === "element" ? elementStyle(String(b.style_key ?? "")) : typeStyle(String(b.style_key ?? ""));
  const shape = kind === "element" ? typeShape("square") : typeShape(b.shape);
  const used = await typeAiUsed(admin, p.id);
  const cap = p.type_cap ?? TYPE_CAP_DEFAULT;
  const n = runCount(used, cap, Number(b.n) || undefined);
  if (n <= 0) return bad(t(`ครบเพดานของโปรเจกต์นี้แล้ว (${cap} รูป) — ใช้โหมด prompt ได้ฟรี หรือให้หัวหน้าเพิ่มเพดาน`, `This project has reached its limit (${cap} images) — prompt mode is free, or ask a manager to raise the limit`), 409);
  const tpl = await loadTemplate(admin, kind === "element" ? STUDIO_ELEMENT_KEY : STUDIO_TYPE_KEY);
  const colors = Array.isArray(b.colors) ? b.colors.map(String) : [];
  const prompt = kind === "element"
    ? elementPrompt({ what: words, styleKey: style?.key ?? null, colors, mood: String(b.mood ?? "") }, tpl?.body)
    : typePrompt({ words, styleKey: style?.key ?? null, colors, mood: String(b.mood ?? ""), shape: shape.key }, tpl?.body);
  let gen: { model: string; images: string[]; costThb: number };
  try {
    gen = kind === "element"
      ? await aiImage("ai.studio_element_art", prompt, { model: TYPE_DEFAULT_MODEL, n, size: shape.size, quality: "medium", transparent: true, thbPerImage: ELEMENT_THB }, { request })
      : await aiImage("ai.studio_type_art", prompt, { model: TYPE_DEFAULT_MODEL, n, size: shape.size, quality: "medium", transparent: true, thbPerImage: shape.thb }, { request });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return NextResponse.json({ data: null, error: e.message, prompt_mode: true }, { status: 409 });
    console.error("[studio/type ai]", e);
    return bad((e as Error).message?.startsWith("AI") ? (e as Error).message : t("AI สร้างรูปไม่สำเร็จ กรุณาลองใหม่ หรือใช้โหมด prompt", "The AI could not create the image. Try again or use prompt mode"), 502);
  }
  const perImage = gen.images.length ? Math.round((gen.costThb / gen.images.length) * 10000) / 10000 : 0;
  const rows: Record<string, unknown>[] = [];
  const stickers: StudioSticker[] = [];
  for (const b64 of gen.images) {
    const id = crypto.randomUUID();
    const key = `studio-type/${p.id}/${id}.png`;
    const bytes = new Uint8Array(Buffer.from(b64, "base64"));
    try { await r2PutObject(key, bytes, "image/png"); } catch { continue; }
    stickers.push({ item_id: id, r2_key: key, words, category: isElementCategory(b.category) ? b.category : null, source: "ai", content_type: "image/png", width: shape.w, height: shape.h, bytes });
    rows.push({ id, project_id: p.id, kind, words, style_key: style?.key ?? null, category: kind === "element" && isElementCategory(b.category) ? b.category : null, prompt, source: "ai", r2_key: key, width: shape.w, height: shape.h, model: gen.model, cost_thb: perImage, requested_by: me });
  }
  if (!rows.length) return bad(t("เก็บรูปที่ได้ไม่สำเร็จ กรุณาลองใหม่", "Could not save the image. Please try again"), 502);
  const { error } = await admin.from(STUDIO_TYPE_TABLE).insert(rows);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const ids = rows.map((r) => r.id as string);
  await writeAuditFor(request, admin, { action: "ai_generate", entityType: STUDIO_TYPE_TABLE, entityId: ids[0], metadata: { project_id: p.id, kind, count: ids.length, ids, model: gen.model, est_thb: gen.costThb, words, style: style?.key ?? null } });
  if (kind === "element") await registerStudioStickers(admin, stickers, { brandId: p.brand_id, userId: me });   // เข้าคลังสติกเกอร์กลางเอง
  return NextResponse.json({ data: await loadTypeItems(admin, { ids }), usage: { used: used + ids.length, cap }, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_APPROVE); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const cap = cleanCap(b.type_cap);
  if (cap === null) return bad(t("เพดานต้องเป็นจำนวนเต็ม 0–500", "The limit must be a whole number from 0 to 500"));
  const admin = supabaseAdmin();
  const { error } = await admin.from(STUDIO_TABLE).update({ type_cap: cap }).eq("id", p.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  await writeAuditFor(request, admin, { action: "update", entityType: STUDIO_TABLE, entityId: p.id, metadata: { name: p.name, changes: auditDiff({ type_cap: p.type_cap }, { type_cap: cap }) } });
  return NextResponse.json({ data: { type_cap: cap }, error: null });
}
