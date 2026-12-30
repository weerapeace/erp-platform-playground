/**
 * POST /api/pattern-projects/bag-photo — AI ดูรูปกระเป๋า แล้วบอกแม่แบบที่ใกล้สุด ผิว สี ช่อง และอะไหล่ (งานแกะแบบ → สร้างจากรูปถ่าย)
 *   body { image: "data:image/jpeg;base64,…" (หน้าจอย่อมาแล้ว) } → { data: คำตอบดิบของ AI, error } · หน้าจอแปลงด้วย fromAi (lib/bag-reverse-photo)
 *   สิทธิ์: pattern_studio.edit + ai.caption · ลงทะเบียน "ai.bag_reverse" ใน lib/paid-services · รูปไม่ถูกเก็บ
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { aiChat, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { PHOTO_ASK, PHOTO_SYSTEM } from "@/lib/bag-reverse-photo";
import { PROJECT_PERM } from "@/lib/pattern-project-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PROJECT_PERM.edit); if (denied) return denied;
  if (!(await apiCan(request, "ai.caption"))) return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI ขอสิทธิ์จากผู้ดูแลระบบ" }, { status: 403 });
  let image: unknown; try { image = (await request.json()).image; } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (typeof image !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) return NextResponse.json({ error: "เลือกรูปกระเป๋าก่อน" }, { status: 400 });
  if (image.length > 2_100_000) return NextResponse.json({ error: "รูปใหญ่เกินไป ลองรูปที่เล็กลง" }, { status: 400 });
  try { return NextResponse.json({ data: await aiChat("ai.bag_reverse", PHOTO_SYSTEM, [{ type: "text", text: PHOTO_ASK }, { type: "image_url", image_url: { url: image, detail: "high" } }], 1100, "gpt-4.1-mini", { request }), error: null }); }
  catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError) return NextResponse.json({ error: e.message }, { status: 409 });
    return NextResponse.json({ error: "AI อ่านรูปไม่สำเร็จ ลองใหม่ หรือเลือกแม่แบบเอง" }, { status: 502 });
  }
}
