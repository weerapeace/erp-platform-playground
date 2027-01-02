/**
 * ✨ AI คิดคำโปรใหม่ให้เทมเพลต Photoshop (ครั้งละ 6 ชุด · เจ้าของเลือก 2027-01-02)
 * POST { group, lang?, extra?, avoid? } → { data: WordSet[] }  ไม่บันทึกลงคลังคำเอง — หน้าเว็บให้ทีมกดเก็บชุดที่ชอบ
 * ศูนย์ AI "ai.studio_words" (ตั้งต้น Claude Haiku) · ปิด/งบหมด = 409 · สิทธิ์ studio.edit · audit ai_studio_words
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { aiChat, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { STUDIO_EDIT } from "@/lib/creative-studio";
import { WORDS_AI_KEY, cleanWordAsk, parseWordSets, wordPrompt } from "@/lib/studio-tpl-words";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const ask = cleanWordAsk(b ?? {});
  if (!ask) return bad(t("เลือกหมวดคำก่อน", "Pick a word group first"));
  try {
    const raw = await aiChat(WORDS_AI_KEY, wordPrompt(ask), [{ type: "text", text: "Write the sets now." }], 2400, "claude-haiku-5-5", { request, place: "bank" });
    const sets = parseWordSets(raw, ask, `ai${Date.now().toString(36)}`);
    if (!sets.length) return bad(t("AI ไม่ได้ส่งคำที่ใช้ได้กลับมา ลองใหม่อีกครั้ง", "The AI sent no usable words back. Please try again"), 502);
    await writeAuditFor(request, supabaseAdmin(), { action: "ai_studio_words", entityType: "ui_config", entityId: null, metadata: { group: ask.group, lang: ask.lang, extra: ask.extra, sets: sets.length } });
    return NextResponse.json({ data: sets, error: null });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return bad(e.message, 409);
    console.error("[studio/psd-words/ai]", e);
    return bad(t("AI คิดคำไม่สำเร็จ ลองใหม่อีกครั้ง", "The AI could not think of words. Please try again"), 502);
  }
}
