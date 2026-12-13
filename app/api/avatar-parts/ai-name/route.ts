/**
 * /api/avatar-parts/ai-name — ให้ AI ตั้งชื่อชิ้นส่วนตัวละคร (ไทย + อังกฤษ) จากรูปชิ้นที่ตัดแล้ว
 *   POST { category, image: data:image/png;base64,… (รูปเล็ก ≤ 600KB) } → { data: { th, en }, error }
 *   ไม่บันทึกอะไร — หน้าเว็บเอาไปใส่ช่องชื่อ (แก้ต่อได้) · ใช้ที่ /profile/avatar-parts (คิวหลายรูป)
 * ด่าน: ต้องล็อกอิน · บริการเสียเงิน "ai.avatar_part_name" (lib/paid-services · ตามโมเดลหลัก) → ด่านกลาง aiChat (เปิด/ปิด · ใครใช้ได้ · งบ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { aiChat, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { imageParts, openAiKey } from "@/lib/ai-caption";
import type { AvatarCategory } from "@/lib/avatar-parts";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const CAT_EN: Record<AvatarCategory, string> = {
  hair: "hairstyle", outfit: "outfit", eyes: "eyes", brows: "eyebrows", mouth: "mouth", hat: "headwear / hair accessory", facc: "face accessory", held: "held item (weapon / tool / prop)",
};
const MAX_IMAGE = 600 * 1024;
const err = (msg: string, status = 400) => NextResponse.json({ data: null, error: msg }, { status });
const clip = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 40) : "");

export async function POST(request: NextRequest): Promise<NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return err("กรุณาเข้าสู่ระบบ", 401);
  if (!openAiKey()) return err("ยังไม่ได้ตั้งค่า AI (OPENAI_API_KEY)");
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("invalid JSON"); }
  const cat = String(body.category ?? "") as AvatarCategory;
  if (!CAT_EN[cat]) return err("หมวดไม่ถูกต้อง");
  const image = typeof body.image === "string" ? body.image : "";
  if (!image.startsWith("data:image/") || image.length > MAX_IMAGE) return err("ต้องมีรูปชิ้นส่วน (เล็กกว่า 600KB)");

  const system = "You name parts for a cute chibi avatar maker used by Thai office staff. Look at the image and reply ONLY with JSON {\"th\": \"…\", \"en\": \"…\"}: a short, friendly, specific name for the item (1-4 words each). th = natural Thai (e.g. ผมหางม้า, หมวกเชฟ), en = English (e.g. Ponytail, Chef hat). Describe the style/shape, not colors (parts are recolored later). Never mention 'chibi' or the character.";
  try {
    const raw = await aiChat("ai.avatar_part_name", system, [{ type: "text", text: `Category: ${CAT_EN[cat]}. Name this ${CAT_EN[cat]}.` }, ...imageParts([image], "low")], 200, undefined, { request });
    const th = clip(raw.th), en = clip(raw.en);
    if (!th && !en) return err("AI ไม่ได้ตั้งชื่อมา ลองอีกครั้ง", 502);
    return NextResponse.json({ data: { th, en }, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError) return err(e.message, 409);
    return err(`AI ตอบไม่ได้: ${(e as Error).message}`, 502);
  }
}
