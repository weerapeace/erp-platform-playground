/**
 * 📦 ของของฉัน — ปุ่ม "AI ดูรูป" บอกว่าของในรูปคืออะไร
 * POST /api/stuff/identify { image_keys: string[] (รูปที่อัปแล้ว ≤ 3) } → { name, name_en, guess, error }
 *   ไม่บันทึกอะไร — หน้าเว็บเติมชื่อให้ (ป้าย "AI เดา · ตรวจก่อน") แล้วคนกดบันทึกเอง
 * สิทธิ์ stuff.use · บริการเสียเงิน "ai.stuff_identify" (lib/paid-services) ผ่านด่านกลาง aiChat · ปุ่มมีป้ายราคา AiPriceTag
 */
import { NextRequest, NextResponse } from "next/server";
import { aiChat, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { imageParts, imagesToDataUrls, openAiKey } from "@/lib/ai-caption";
import { me } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const ROLE = [
  "You identify personal belongings (gadgets, cables, chargers, adapters, tools, small electronics) from photos.",
  "Answer JSON only: {\"name\": \"<short Thai name a Thai person would use, include key spec if visible e.g. สายไฟ PC (IEC C13) 1.8 ม.>\", \"name_en\": \"<short English name>\", \"guess\": \"<one Thai sentence: what it is used for and how sure you are>\"}.",
  "If you cannot tell, name = \"ไม่แน่ใจ\" and explain in guess what else to photograph (label, connector, back side).",
].join(" ");

const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const u = await me(request); if (u instanceof NextResponse) return u;
  if (!openAiKey()) return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า AI — พิมพ์ชื่อเองไปก่อน" }, { status: 400 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }
  const keys = Array.isArray(body.image_keys) ? (body.image_keys as unknown[]).map((k) => String(k ?? "").trim()).filter(Boolean).slice(0, 3) : [];
  if (!keys.length) return NextResponse.json({ error: "แนบรูปของก่อน แล้วค่อยกดให้ AI ดู" }, { status: 400 });
  try {
    const images = imageParts(await imagesToDataUrls(keys), "high");
    if (!images.length) return NextResponse.json({ error: "เปิดรูปไม่ได้ ลองแนบใหม่" }, { status: 400 });
    const out = await aiChat("ai.stuff_identify", ROLE, [{ type: "text", text: "What is this item?" }, ...images], 300, "gpt-4.1-mini", { request });
    return NextResponse.json({ name: clip(out.name, 120), name_en: clip(out.name_en, 120), guess: clip(out.guess, 300), error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError) return NextResponse.json({ error: e.message }, { status: 409 });
    return NextResponse.json({ error: "AI ดูรูปไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
