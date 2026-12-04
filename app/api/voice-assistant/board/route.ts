/**
 * /api/voice-assistant/board — สั่งกระดานแผนผังด้วยเสียง (เจ้าของเลือกแบบ B + ข้อ 1-5 · 2026-12-04)
 *
 * POST { text, board: BoardSummary, entity? } → { say, ops: BoardVoiceOp[] }
 *   board = สรุปกระดานจากหน้าจอ (ชื่อเล่น b1 / b1.2 · ไม่มี id จริง ไม่มีรูป) · entity = "ชนิด/รหัสกระดาน" ไว้ลงประวัติ
 *
 * - ด่านใครใช้ได้ = ผู้ช่วยเสียงตัวเดิม (voiceAllowed) · AI ผ่านด่านกลาง ai.voice_assistant (งบ/โควตาเดียวกับปุ่มไมค์)
 * - เซิร์ฟเวอร์แค่ "เข้าใจคำสั่ง" — ไม่แก้กระดานเอง: หน้าจอโชว์เส้นประให้คนกด "ใส่ลงกระดาน" แล้วบันทึกผ่าน /api/canvas-sketch ตามปกติ (สิทธิ์แก้ตามกระดาน)
 * - ทุกคำสั่งลง audit action voice_command (action: board_edit)
 *
 * POST { mode: "md", text, entity? } → { markdown }  (ปุ่ม "จัดด้วย AI" ในหน้าต่างนำเข้า md · ข้อเสนอ 4)
 *   ข้อความเละ (แชต/โน้ต) → Markdown รูปแบบกระดาน · หน้าจอแปลงต่อในเครื่อง (lib/flowchart-markdown) · audit action: board_md_tidy
 * กติกา: lib/flowchart-voice · doc: docs/flowchart-board.md
 */
import { NextRequest, NextResponse } from "next/server";
import { openAiKey } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { voiceAllowed } from "@/lib/voice-assistant-server";
import { isVoiceGateError, VOICE_DEFAULT_MODEL, VOICE_FALLBACK_MODEL } from "@/lib/voice-assistant-brain-server";
import { BOARD_VOICE_LIMITS, buildBoardVoicePrompt, cleanBoardSummary, normalizeBoardOps } from "@/lib/flowchart-voice";
import { buildMdTidyPrompt } from "@/lib/flowchart-markdown";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const sb = supabaseFromRequest(request);
  const { data } = await sb.auth.getUser().catch(() => ({ data: { user: null } }));
  const user = data.user;
  if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  if (!openAiKey()) return NextResponse.json({ error: "ระบบยังไม่ได้ตั้งรหัส AI (OPENAI_API_KEY)" }, { status: 503 });
  if (!(await voiceAllowed(request, user.id))) return NextResponse.json({ error: "ผู้ดูแลยังไม่ได้เปิดผู้ช่วยเสียงให้บัญชีนี้" }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.mode === "md") return tidyMarkdown(request, user, body);
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, BOARD_VOICE_LIMITS.text) : "";
  if (!text) return NextResponse.json({ error: "ยังไม่มีคำสั่ง ลองพูดหรือพิมพ์ใหม่" }, { status: 400 });
  const board = cleanBoardSummary(body.board);
  const entity = typeof body.entity === "string" ? body.entity.slice(0, 120) : "";

  const system = buildBoardVoicePrompt();
  const content = [{ type: "text", text: JSON.stringify({ said: text, board }) }];
  const ctx = { request, userId: user.id, effort: "low" as const };
  try {
    let raw: Record<string, unknown>;
    try {
      raw = await aiChat("ai.voice_assistant", system, content, 1200, VOICE_DEFAULT_MODEL, ctx);
    } catch (e) {
      if (isVoiceGateError(e)) throw e;
      console.error("[voice-board] รุ่นหลักตอบไม่ได้ ลองรุ่นสำรอง:", e instanceof Error ? e.message : e);
      raw = await aiChat("ai.voice_assistant", system, content, 1200, VOICE_FALLBACK_MODEL, ctx);
    }
    const reply = normalizeBoardOps(raw, board);
    await writeAudit(supabaseAdmin(), {
      action: "voice_command", entityType: "voice_assistant", actorId: user.id, actorName: user.email ?? null,
      metadata: { said: text, action: "board_edit", board: entity || null, boxes: board.nodes.length, ops: reply.ops.map((o) => o.op), dropped: reply.dropped, reply: reply.say },
    });
    return NextResponse.json({ say: reply.say, ops: reply.ops }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (isVoiceGateError(e)) return NextResponse.json({ error: (e as Error).message }, { status: 409 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "ผู้ช่วยตอบไม่ได้ตอนนี้ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}

const MD_TIDY_MAX = 8000;
/** ข้อเสนอ 4: AI จัดข้อความเละให้เป็น Markdown รูปแบบกระดาน (ไม่แก้กระดาน · คืนข้อความให้คนแก้ต่อก่อนใส่) */
async function tidyMarkdown(request: NextRequest, user: { id: string; email?: string | null }, body: Record<string, unknown>) {
  const text = typeof body.text === "string" ? body.text.replace(/\r\n?/g, "\n").trim().slice(0, MD_TIDY_MAX) : "";
  if (!text) return NextResponse.json({ error: "ยังไม่มีข้อความให้จัด" }, { status: 400 });
  const entity = typeof body.entity === "string" ? body.entity.slice(0, 120) : "";
  const system = buildMdTidyPrompt();
  const content = [{ type: "text", text }];
  const ctx = { request, userId: user.id, effort: "low" as const };
  try {
    let raw: Record<string, unknown>;
    try {
      raw = await aiChat("ai.voice_assistant", system, content, 2500, VOICE_DEFAULT_MODEL, ctx);
    } catch (e) {
      if (isVoiceGateError(e)) throw e;
      console.error("[voice-board md] รุ่นหลักตอบไม่ได้ ลองรุ่นสำรอง:", e instanceof Error ? e.message : e);
      raw = await aiChat("ai.voice_assistant", system, content, 2500, VOICE_FALLBACK_MODEL, ctx);
    }
    const markdown = typeof raw.markdown === "string" ? raw.markdown.replace(/^\s*```(?:markdown|md)?\s*\n|\n```\s*$/g, "").trim().slice(0, 30000) : "";
    if (!markdown) return NextResponse.json({ error: "AI จัดข้อความไม่ได้ ลองตัดให้สั้นลงแล้วลองใหม่" }, { status: 502 });
    await writeAudit(supabaseAdmin(), {
      action: "voice_command", entityType: "voice_assistant", actorId: user.id, actorName: user.email ?? null,
      metadata: { action: "board_md_tidy", board: entity || null, chars: text.length, out_chars: markdown.length },
    });
    return NextResponse.json({ markdown }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (isVoiceGateError(e)) return NextResponse.json({ error: (e as Error).message }, { status: 409 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "AI ตอบไม่ได้ตอนนี้ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
