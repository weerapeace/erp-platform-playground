/**
 * 📚 Design Library — AI สร้างรูปกระเป๋าแต่ละด้าน (หมวด D รอบ 2 · เจ้าของเลือก 2026-12-09)
 * POST { recipe_id, side: "front"|"back"|"side", ref_key, colorway_id?, size?: {w,h,d}, handles? }
 *   → ส่งรูปต้นแบบ (ref_key ใน R2) + prompt (sidePrompt · prompt กลางจากศูนย์ AI) ให้ GPT Image ผ่าน aiImage("ai.design_library_side")
 *   → เก็บรูปใน R2 + แถวรูป GPT ของสูตร (design_library_renders · ชุดมุม "other" · หมายเหตุ "AI · ด้าน…") → หน้าจอใส่เป็นรูปของด้านนั้น
 * POST { ..., prompt_only: true } → คืน { prompt } ไม่เรียก AI (โหมด prompt ฟรี)
 * ปิดบริการ/งบหมด/ไม่มีสิทธิ์ → 409 + prompt_mode: true (หน้าจอสลับเป็นโหมด prompt)
 * สิทธิ์ design_library.edit · audit ai_generate (ค่าใช้จ่ายประมาณ) · ลบรูปได้ที่แท็บรูป GPT ตามเดิม
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { r2GetObject, r2PutObject, isSafeR2Key } from "@/lib/r2";
import { aiImage, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { loadTemplate } from "@/lib/ai-prompt-mode-server";
import { bagTypeOf, cleanSpec, type Choice } from "@/lib/design-library";
import { DL_SIDE_KEY, DL_SIDE_MODEL, DL_SIDE_SIZE, DL_SIDE_THB, isAiSide, sidePrompt } from "@/lib/design-library-ai";
import { EDIT_PERM } from "../_resources";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const UUID = /^[0-9a-f-]{36}$/i;
const SIDE_TH = { front: "ด้านหน้า", back: "ด้านหลัง", side: "ด้านข้าง" } as const;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1000 ? n : 0; };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const recipeId = String(b.recipe_id ?? "");
  const side = b.side;
  const refKey = String(b.ref_key ?? "").trim();
  const colorwayId = b.colorway_id == null || b.colorway_id === "" ? null : String(b.colorway_id);
  if (!UUID.test(recipeId)) return bad("ไม่พบสูตร");
  if (!isAiSide(side)) return bad("ไม่รู้จักด้านนี้");
  if (!refKey || !isSafeR2Key(refKey)) return bad("ยังไม่มีรูปต้นแบบ — ใส่รูปด้านหน้าก่อน");
  if (colorwayId && !/^[A-Za-z0-9_-]{1,40}$/.test(colorwayId)) return bad("ไม่รู้จักชุดสีนี้");

  const admin = supabaseAdmin();
  const { data: rc } = await admin.from("design_library_recipes").select("id, seq, spec, template_id").eq("id", recipeId).maybeSingle();
  if (!rc) return bad("ไม่พบสูตร", 404);
  const { data: tpl } = await admin.from("design_library_templates").select("code, name, category").eq("id", rc.template_id).maybeSingle();
  const { data: choices } = await admin.from("design_library_choices").select("*").eq("list_key", "bag_type").eq("is_active", true);
  const spec = cleanSpec(rc.spec);
  const typeName = bagTypeOf((choices ?? []) as Choice[], tpl?.category)?.name ?? "";
  const sz = (b.size && typeof b.size === "object" ? b.size : {}) as Record<string, unknown>;
  const handles = Number.isInteger(Number(b.handles)) ? Number(b.handles) : spec.handle.count;
  const template = await loadTemplate(admin, DL_SIDE_KEY);
  const prompt = sidePrompt({
    side, bag: [typeName, tpl?.name].filter(Boolean).join(" · "),
    w: num(sz.w) || spec.size.w, h: num(sz.h) || spec.size.h, d: num(sz.d) || spec.size.d, handles,
  }, template?.body);
  if (b.prompt_only === true) return NextResponse.json({ data: { prompt }, error: null });

  // รูปต้นแบบ — อ่านทั้งไฟล์ (ห้าม GET แล้วยกเลิกกลางทางบน Vercel)
  let ref: { bytes: ArrayBuffer; type: string };
  try {
    const obj = await r2GetObject(refKey);
    if (!obj) return bad("หารูปต้นแบบไม่เจอ — ลองเลือกรูปด้านหน้าใหม่", 404);
    const bytes = await new Response(obj.body).arrayBuffer();
    const type = obj.httpMetadata?.contentType || (refKey.toLowerCase().endsWith(".png") ? "image/png" : refKey.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg");
    if (!/^image\/(png|jpe?g|webp)$/.test(type)) return bad("รูปต้นแบบต้องเป็น JPG / PNG / WEBP");
    if (bytes.byteLength > 20 * 1024 * 1024) return bad("รูปต้นแบบใหญ่เกิน 20MB — ใช้รูปที่เล็กลง");
    ref = { bytes, type };
  } catch (e) {
    console.error("[design-library/ai-side ref]", e);
    return bad("อ่านรูปต้นแบบไม่สำเร็จ กรุณาลองใหม่", 502);
  }

  let gen: { model: string; images: string[]; costThb: number };
  try {
    gen = await aiImage(DL_SIDE_KEY, prompt, { model: DL_SIDE_MODEL, n: 1, size: DL_SIDE_SIZE, quality: "medium", thbPerImage: DL_SIDE_THB, refs: [{ bytes: ref.bytes, type: ref.type, name: `front.${ref.type.split("/")[1] ?? "jpg"}` }] }, { request });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return NextResponse.json({ data: null, error: e.message, prompt_mode: true }, { status: 409 });
    console.error("[design-library/ai-side ai]", e);
    return bad((e as Error).message?.startsWith("AI") ? (e as Error).message : "AI สร้างรูปไม่สำเร็จ กรุณาลองใหม่ หรือใช้โหมด prompt", 502);
  }

  const id = crypto.randomUUID();
  const key = `design-library/ai-side/${recipeId}/${id}.png`;
  try { await r2PutObject(key, Buffer.from(gen.images[0], "base64"), "image/png"); }
  catch { return bad("เก็บรูปที่ได้ไม่สำเร็จ กรุณาลองใหม่", 502); }

  const actor = await requestActor(supabaseFromRequest(request));
  let lastQ = admin.from("design_library_renders").select("version").eq("recipe_id", recipeId).eq("view_key", "other");
  lastQ = colorwayId ? lastQ.eq("colorway_id", colorwayId) : lastQ.is("colorway_id", null);
  const { data: last } = await lastQ.order("version", { ascending: false }).limit(1).maybeSingle();
  const version = (Number(last?.version) || 0) + 1;
  const { data: render, error } = await admin.from("design_library_renders").insert({
    recipe_id: recipeId, view_key: "other", version, image_key: key, colorway_id: colorwayId, note: `AI · ${SIDE_TH[side]}`,
    created_by: actor.id, created_by_name: actor.name,
  }).select("*").single();
  if (error) return bad("บันทึกรูปไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, {
    action: "ai_generate", entityType: "design_library_renders", entityId: render.id, actorId: actor.id, actorName: actor.name,
    metadata: { recipe_id: recipeId, template_code: tpl?.code ?? null, seq: rc.seq, side, ref_key: refKey, model: gen.model, est_thb: gen.costThb, colorway_id: colorwayId },
  });
  return NextResponse.json({ data: { render, image_key: key, w: 1024, h: 1024, cost_thb: gen.costThb }, error: null });
}
