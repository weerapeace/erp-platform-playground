/**
 * /api/font-creator/<id>/ai — ให้ AI ร่างตัวอักษร 4 แบบในแอป (ศูนย์ AI "ai.font_glyph_draft" · GPT Image)
 *   GET  → { available, reason, used, limit, remaining } ของคนที่เปิด (พนักงานเห็นเป็น "ใช้ได้อีก N ครั้ง")
 *   POST { ch } → สร้าง 4 รูป → เก็บ R2 (font-creator/<id>/ai/…) → จดลง ai_options ของตัวนั้น → คืนลิงก์รูป
 * เพดานต่อคนต่อเดือน: ผู้ดูแลตั้งที่ศูนย์ AI (โควตาจำนวนครั้ง) · ยังไม่ตั้ง = FONT_AI_RUNS_DEFAULT ครั้ง/คน/เดือน
 * prompt = ข้อความเดียวกับปุ่ม "คัดลอก prompt ตัวนี้" (singlePrompt) · ไม่ส่งรูปอะไรไป AI
 * สิทธิ์ vector.edit · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAuditFor } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import { aiImage, aiStatus, usageAllowance, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { isKnownChar, singlePrompt, styleSentence } from "@/lib/font-creator/glyphs";
import { FONT_AI_RUNS_DEFAULT, FONT_AI_THB_PER_IMAGE, FONT_AI_N, FONT_AI_MODEL } from "@/lib/font-creator/ai";
import { GLYPHS, loadProject } from "@/lib/font-creator/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ data: null, error, ...extra }, { status });

async function allowance(request: Request) {
  const a = await usageAllowance("ai.font_glyph_draft", { request }, FONT_AI_THB_PER_IMAGE * FONT_AI_N);
  // ผู้ดูแลยังไม่ตั้งโควตา → ใช้ค่าเริ่ม (นับจากบันทึกการใช้ของศูนย์ AI เดือนนี้)
  if (a.limit === null) return { ...a, limit: FONT_AI_RUNS_DEFAULT, remaining: Math.max(0, FONT_AI_RUNS_DEFAULT - a.used), shared: false };
  return a;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const [st, a] = await Promise.all([aiStatus("ai.font_glyph_draft", { request }), allowance(request)]);
  const reason = !st.configured ? "ยังไม่ได้ตั้งค่า AI (แจ้งผู้ดูแล)" : !st.on ? "ผู้ดูแลปิดฟีเจอร์นี้ไว้" : !st.access ? "คุณยังไม่ได้รับสิทธิ์ใช้ AI ตัวนี้" : st.over ? st.over : a.remaining === 0 ? "ใช้ครบเพดานเดือนนี้แล้ว" : null;
  return NextResponse.json({ data: { available: reason === null, reason, used: a.used, limit: a.limit, remaining: a.remaining, shared: a.shared }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { id } = await ctx.params;
  const admin = supabaseAdmin();
  const p = await loadProject(admin, id);
  if (!p) return bad("ไม่พบฟอนต์นี้", 404);
  if (p.deleted_at) return bad("ฟอนต์นี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  if (!isKnownChar(b.ch)) return bad("ไม่รู้จักตัวอักษรนี้");
  const ch = b.ch;
  const a = await allowance(request);
  if ((a.remaining ?? 1) <= 0) return bad(`ใช้ AI ครบเพดานเดือนนี้แล้ว (${a.limit} ครั้ง) — คัดลอก prompt ไปใช้ใน ChatGPT ได้ฟรี`, 409, { prompt_mode: true });
  const prompt = singlePrompt(ch, styleSentence(p));
  let gen: { model: string; images: string[]; costThb: number };
  try {
    gen = await aiImage("ai.font_glyph_draft", prompt, { model: FONT_AI_MODEL, n: FONT_AI_N, size: "1024x1024", quality: "medium", thbPerImage: FONT_AI_THB_PER_IMAGE }, { request });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return bad(e.message, 409, { prompt_mode: true });
    console.error("[font-creator/ai]", e);
    return bad("AI สร้างรูปไม่สำเร็จ กรุณาลองใหม่ หรือคัดลอก prompt ไปใช้ใน ChatGPT", 502);
  }
  const keys: string[] = [];
  for (const b64 of gen.images) {
    const key = `font-creator/${p.id}/ai/${crypto.randomUUID()}.png`;
    try { await r2PutObject(key, Buffer.from(b64, "base64"), "image/png"); keys.push(key); } catch { /* ข้ามรูปที่เก็บไม่ได้ */ }
  }
  if (!keys.length) return bad("เก็บรูปที่ได้ไม่สำเร็จ กรุณาลองใหม่", 502);
  const actor = await requestActor(supabaseFromRequest(request));
  // จดรูปไว้กับตัวนั้น (ยังไม่เปลี่ยนสถานะ — รอคนเลือกแบบ)
  const { data: row } = await admin.from(GLYPHS).select("ch").eq("project_id", p.id).eq("ch", ch).maybeSingle();
  if (row) await admin.from(GLYPHS).update({ ai_options: keys, updated_by: actor.id, updated_by_name: actor.name }).eq("project_id", p.id).eq("ch", ch);
  else await admin.from(GLYPHS).insert({ project_id: p.id, ch, status: 0, ai_options: keys, updated_by: actor.id, updated_by_name: actor.name });
  await writeAuditFor(request, admin, { action: "ai_generate", entityType: GLYPHS, entityId: p.id, metadata: { name: p.name, ch, count: keys.length, model: gen.model, est_thb: gen.costThb } });
  return NextResponse.json({ data: { ch, ai_options: keys }, usage: { used: a.used + 1, limit: a.limit, remaining: Math.max(0, (a.remaining ?? 1) - 1) }, error: null });
}
