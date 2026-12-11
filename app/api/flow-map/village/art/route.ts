/**
 * 🎨 POST /api/flow-map/village/art { style, time } — AI วาดภาพพื้นหลังหมู่บ้าน 1 ภาพ (แบบ ข: ภาพวาด + ของขยับวางทับ)
 *   time=day → สร้างใหม่จาก prompt ของแบบนั้น · dusk/night → แก้จากภาพกลางวันล่าสุดของแบบนั้น (องค์ประกอบเดิม)
 *   ผลลัพธ์ → webp ~300KB (sharp) → R2 flow-map/village/<style>-<time>-<id>.webp → ต่อท้าย scene.art.items (เซฟแบบเช็กเวอร์ชัน ลองซ้ำ 3 ครั้ง)
 *   ผ่านศูนย์ AI: aiImage("ai.flow_village_art") — ปิด/งบหมด = 409 · สิทธิ์ admin.users · audit ai_generate (ค่าใช้จ่ายประมาณ)
 *   เลือกแบบที่ใช้จริง/ลบภาพ = PUT /api/flow-map/village (art.chosen / art.items)
 */
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { r2GetObject, r2PutObject } from "@/lib/r2";
import { aiImage, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { ART_STYLES, VILLAGE_TIMES, artFor, type ArtStyle, type VillageTime } from "@/lib/flow-village";
import { VILLAGE_ART_KEY, VILLAGE_ART_MODEL, VILLAGE_ART_SIZE, VILLAGE_ART_THB, villageArtPrompt, villageRelightPrompt } from "@/lib/flow-village-art";
import { loadVillage, saveVillage } from "@/lib/flow-village-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const b = (await request.json().catch(() => null)) as { style?: unknown; time?: unknown } | null;
  const style = (ART_STYLES as readonly string[]).includes(b?.style as string) ? (b?.style as ArtStyle) : null;
  const time = (VILLAGE_TIMES as readonly string[]).includes(b?.time as string) ? (b?.time as VillageTime) : null;
  if (!style || !time) return bad("ไม่รู้จักแบบหรือช่วงเวลานี้");
  const admin = supabaseAdmin();

  let prompt: string, refs: { bytes: ArrayBuffer; type: string; name: string }[] | undefined;
  if (time === "day") prompt = villageArtPrompt(style);
  else {
    const v = await loadVillage(admin).catch(() => null);
    const day = v ? artFor(v.scene, style, "day") : null;
    if (!day) return bad("ต้องมีภาพกลางวันของแบบนี้ก่อน แล้วค่อยทำแดดเย็น/กลางคืน");
    try {
      const obj = await r2GetObject(day.key);
      if (!obj) return bad("หาภาพกลางวันไม่เจอ ลองสร้างภาพกลางวันใหม่", 404);
      const webp = await new Response(obj.body).arrayBuffer();   // อ่านทั้งไฟล์ (ห้าม GET แล้วยกเลิกกลางทางบน Vercel)
      const png = await sharp(Buffer.from(webp)).png().toBuffer();
      refs = [{ bytes: png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer, type: "image/png", name: "day.png" }];
    } catch (e) {
      console.error("[village/art ref]", e);
      return bad("อ่านภาพกลางวันไม่สำเร็จ ลองใหม่อีกครั้ง", 502);
    }
    prompt = villageRelightPrompt(time);
  }

  let gen: { model: string; images: string[]; costThb: number };
  try {
    gen = await aiImage(VILLAGE_ART_KEY, prompt, { model: VILLAGE_ART_MODEL, n: 1, size: VILLAGE_ART_SIZE, quality: "medium", thbPerImage: VILLAGE_ART_THB, refs }, { request });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return bad(e.message, 409);
    console.error("[village/art ai]", e);
    return bad((e as Error).message?.startsWith("AI") ? (e as Error).message : "AI วาดภาพไม่สำเร็จ ลองใหม่อีกครั้ง", 502);
  }

  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const key = `flow-map/village/${style}-${time}-${id}.webp`;
  try {
    const webp = await sharp(Buffer.from(gen.images[0], "base64")).resize({ width: 1536, withoutEnlargement: true }).webp({ quality: 74, effort: 5 }).toBuffer();
    await r2PutObject(key, webp, "image/webp");
  } catch (e) {
    console.error("[village/art store]", e);
    return bad("เก็บภาพไม่สำเร็จ ลองใหม่อีกครั้ง", 502);
  }

  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const item = { id, style, time, key, at: new Date().toISOString() };
  let saved = false;
  for (let i = 0; i < 3 && !saved; i++) {
    const cur = await loadVillage(admin);
    const scene = { ...cur.scene, art: { ...cur.scene.art, items: [...cur.scene.art.items, item] } };
    const r = await saveVillage(admin, scene, cur.rev, user?.id ?? null);
    saved = r.ok;
  }
  if (!saved) return bad("บันทึกภาพเข้าหมู่บ้านไม่สำเร็จ (มีคนแก้พร้อมกัน) ลองใหม่อีกครั้ง", 409);
  await writeAuditFor(request, admin, {
    action: "ai_generate", entityType: "flow_village", entityId: null,
    metadata: { style, time, key, model: gen.model, est_thb: gen.costThb },
  });
  return NextResponse.json({ data: { item, url: `/api/r2-image?key=${encodeURIComponent(key)}`, cost_thb: gen.costThb }, error: null });
}
