/**
 * POST /api/bom/ai-draft — ร่างสูตร (BOM) ด้วย AI · สเปก BOM §3 (พิมพ์สั่ง) + §4 (อ่านโน้ตช่างจากรูป) · เจ้าของเลือก 2026-12-07
 *   body { mode: "chat", text, lines? }   → AI เข้าใจคำสั่ง (เพิ่ม/เปลี่ยน/ลบ/เอาสูตร X เป็นฐาน)
 *   body { mode: "note", image }          → AI อ่านลายมือ (ชื่อ จำนวน หน่วย + ความมั่นใจ)
 *     lines = สูตรปัจจุบันที่เปิดอยู่ [{component_sku, component_name, qty, uom}] (ให้ AI อ้าง "ลำดับ" ตอนแก้/ลบ)
 *   → { data: { parse, candidates, base, can_cost }, error }
 *     candidates[i] = ตัวเลือกวัตถุดิบจากคลังจริงของข้อ i (คำเรียกช่างที่อนุมัติขึ้นก่อน) · ราคา/สต็อก เฉพาะคนมี products.cost.view
 *     base = สูตรฐานที่ผู้ใช้ขอ (ถ้ามี)
 *   ⚠️ ไม่เขียนฐานข้อมูลเลย — หน้าจอให้คนเลือก/ยืนยัน แล้วส่งเข้าคิว /api/bom/change-requests (รออนุมัติ)
 *   ⚠️ ไม่เดารหัส ไม่สร้างวัตถุดิบใหม่ (AI ให้แค่ชื่อ/คำค้น · ระบบค้นในคลังเอง)
 *   สิทธิ์: products.view (คนหน้างานใช้ได้ เหมือนปุ่มขอแก้สูตร) + สิทธิ์ใช้ AI (ai.caption หรือรายชื่อในศูนย์ AI)
 *   บริการเสียเงิน: "ai.bom_draft_chat" / "ai.bom_draft_note" ใน lib/paid-services (เปิด-ปิด/งบ/ใครใช้ได้ ที่ /admin/paid-services)
 *   รูปโน้ต: ส่งให้ AI อ่านแล้วทิ้งที่เซิร์ฟเวอร์ — หน้าจอเป็นคนแนบรูปเป็นหลักฐานกับคำขอเอง (ไฟล์แนบกลาง)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { COST_PERM } from "@/lib/cost-access";
import { openAiKey } from "@/lib/ai-caption";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { aiChat, featureAccess, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { BOM_CHAT_SYSTEM, BOM_NOTE_SYSTEM, currentLinesForPrompt, parseDraft } from "@/lib/bom-ai-draft";
import { candidatesForOps, loadBaseBom } from "@/lib/bom-ai-draft-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const MAX_IMAGE_CHARS = 2_100_000;   // base64 ของรูป ~1.5MB (หน้าจอย่อรูปก่อนส่ง)
const KEY_CHAT = "ai.bom_draft_chat";
const KEY_NOTE = "ai.bom_draft_note";

type LineIn = { component_sku?: string | null; component_name?: string | null; qty?: number | null; uom?: string | null };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  let body: { mode?: unknown; text?: unknown; image?: unknown; lines?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const mode = body.mode === "note" ? "note" : "chat";
  const key = mode === "note" ? KEY_NOTE : KEY_CHAT;
  if (!(await featureAccess(key, { request }, await apiCan(request, "ai.caption"))))
    return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI ร่างสูตร — ขอสิทธิ์จากผู้ดูแลระบบ (ศูนย์ AI ที่เสียเงิน)" }, { status: 403 });
  if (!openAiKey()) return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ค่า OPENAI_API_KEY ใน Vercel" }, { status: 400 });

  const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 120).map((l) => {
    const r = (l ?? {}) as LineIn;
    return { component_sku: String(r.component_sku ?? "").slice(0, 60), component_name: String(r.component_name ?? "").slice(0, 120), qty: Number(r.qty) || 0, uom: String(r.uom ?? "").slice(0, 20) };
  });

  let raw: Record<string, unknown>;
  try {
    if (mode === "chat") {
      const text = typeof body.text === "string" ? body.text.trim().slice(0, 2000) : "";
      if (!text) return NextResponse.json({ error: "พิมพ์สิ่งที่อยากให้ทำกับสูตรก่อน" }, { status: 400 });
      raw = await aiChat(KEY_CHAT, BOM_CHAT_SYSTEM, [{ type: "text", text: `${currentLinesForPrompt(lines)}\n\nคำสั่ง: ${text}` }], 2000, "gpt-4.1-mini", { request });
    } else {
      const image = typeof body.image === "string" ? body.image : "";
      if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) return NextResponse.json({ error: "เลือกรูปโน้ตก่อน (รองรับ JPG / PNG / WebP)" }, { status: 400 });
      if (image.length > MAX_IMAGE_CHARS) return NextResponse.json({ error: "รูปใหญ่เกินไป ลองรูปที่เล็กลง" }, { status: 400 });
      raw = await aiChat(KEY_NOTE, BOM_NOTE_SYSTEM, [{ type: "text", text: "อ่านรายการวัสดุในรูปนี้" }, { type: "image_url", image_url: { url: image, detail: "high" } }], 2500, "gpt-4.1", { request });
    }
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError) return NextResponse.json({ error: e.message }, { status: 409 });
    if (e instanceof AccessDeniedError) return NextResponse.json({ error: e.message }, { status: 403 });
    return NextResponse.json({ error: "AI ทำงานไม่สำเร็จ กรุณาลองใหม่ หรือแก้สูตรเองในตัวแก้" }, { status: 502 });
  }

  const parse = parseDraft(raw, lines.length, mode);
  if (!parse.ops.length && !parse.base_sku) {
    return NextResponse.json({ error: mode === "note" ? "AI หารายการวัสดุในรูปไม่เจอ — ลองถ่ายให้ชัด ตรง ๆ เห็นโน้ตเต็มแผ่น" : (parse.notes[0] || "AI ไม่เข้าใจคำสั่ง ลองพิมพ์ให้ชัดขึ้น เช่น \"เพิ่มซิป 30 ซม. 1 เส้น\"") }, { status: 422 });
  }
  const admin = supabaseAdmin();
  const canCost = await apiCan(request, COST_PERM);
  const [candidates, base] = await Promise.all([
    candidatesForOps(admin, parse.ops, { canCost }),
    parse.base_sku ? loadBaseBom(admin, parse.base_sku) : Promise.resolve(null),
  ]);
  if (parse.base_sku && !base) parse.notes.unshift(`ไม่พบสูตรของ "${parse.base_sku}" — ใช้สูตรที่เปิดอยู่แทน`);
  return NextResponse.json({ data: { parse, candidates, base, can_cost: canCost }, error: null });
}
