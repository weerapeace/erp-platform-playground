/**
 * /api/ai/price — ป้ายราคาปุ่ม AI (ของกลาง · เจ้าของสั่ง 2026-12-14)
 *   GET ?keys=ai.a,ai.b[&place=][&model=] → { data: { "<key>": AiPriceInfo } }  (เปิดอยู่ไหม · ใช้ได้อีกกี่ครั้ง · ราคา/รุ่น/ยอดเดือนนี้เฉพาะแอดมิน)
 *   GET ?last=<key>&n=1[&place=]     → { data: AiLastCost | null }          ราคาจริงของ n ครั้งล่าสุดที่คนนี้เพิ่งกด (เฉพาะแอดมิน · คนอื่นได้ null)
 * ด่าน: ต้องล็อกอิน · ราคา = สิทธิ์ admin.paid_services · key ต้องเป็นงาน GPT/Claude ในทะเบียน lib/paid-services
 * ไม่เรียก AI · ไม่บันทึกอะไร · หน้าจอใช้ผ่าน components/ai-price-tag เท่านั้น
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { paidService } from "@/lib/paid-services";
import { AI_PRICE_KIND, type AiPriceInfo } from "@/lib/ai-price";
import { aiPriceFor, lastAiCost } from "@/lib/ai-price-server";
import { AI_MODEL_CHOICES } from "@/lib/ai-caption-models";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_KEYS = 20;
const NO_STORE = { "Cache-Control": "no-store" };
const isAiKey = (k: string) => paidService(k)?.kind === AI_PRICE_KIND;
const err = (msg: string, status = 400) => NextResponse.json({ data: null, error: msg }, { status, headers: NO_STORE });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return err("กรุณาเข้าสู่ระบบ", 401);
  const sp = new URL(request.url).searchParams;
  const place = (sp.get("place") ?? "").trim().slice(0, 60) || null;
  const canSeeCost = await apiCan(request, "admin.paid_services");

  const last = (sp.get("last") ?? "").trim();
  if (last) {
    if (!isAiKey(last)) return err("ไม่รู้จักฟีเจอร์ AI นี้");
    if (!canSeeCost) return NextResponse.json({ data: null, error: null }, { headers: NO_STORE });
    const n = Math.max(1, Math.min(50, Number(sp.get("n")) || 1));
    return NextResponse.json({ data: await lastAiCost(last, user.id, n, place), error: null }, { headers: NO_STORE });
  }

  const keys = [...new Set((sp.get("keys") ?? "").split(",").map((k) => k.trim()).filter(Boolean))].slice(0, MAX_KEYS);
  if (!keys.length) return err("ต้องระบุ keys");
  const bad = keys.filter((k) => !isAiKey(k));
  if (bad.length) return err(`ไม่รู้จักฟีเจอร์ AI: ${bad.join(", ")}`);
  // model = ถามราคาของรุ่นที่ผู้ใช้กำลังเลือก (ไม่ส่ง = รุ่นที่ตั้งไว้)
  const asked = sp.get("model");
  const ctx = { request, userId: user.id, place, forceModel: AI_MODEL_CHOICES.find((m) => m.id === asked)?.id ?? null };
  const rows = await Promise.all(keys.map((k) => aiPriceFor(k, ctx, canSeeCost)));
  const data: Record<string, AiPriceInfo> = Object.fromEntries(rows.map((r) => [r.key, r]));
  return NextResponse.json({ data, error: null }, { headers: NO_STORE });
}
