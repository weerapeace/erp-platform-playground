/**
 * 👜 รูปนางแบบถือกระเป๋า สร้างด้วย AI จากภาพ 3D ของป๊อปแต่งกระเป๋า (เจ้าของเลือก 2026-12-23)
 * POST multipart { scene: "studio"|"cafe"|"street", w, h, d (ซม.), images[] (ภาพ 3D 1–3 มุม) }
 *   → GPT Image ผ่านด่านกลาง aiImage("ai.bag_model_photo") → เก็บ R2 → { key, cost_thb }
 *   หน้าจอเก็บ key ใน template.lookPhotos เอง (ที่นี่ไม่แตะ template กันชนกับบันทึกอัตโนมัติ)
 * คำสั่งให้ AI แต่งที่นี่ที่เดียว (หน้าจอส่งข้อความเองไม่ได้) · ปิดบริการ/งบหมด/ไม่มีสิทธิ์ → 409
 * สิทธิ์ pattern_studio.edit · audit ai_generate (มีรหัสรูป + ค่าใช้จ่ายประมาณ)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import { aiImage, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { LOOK_PHOTO_THB, LOOK_SCENES, lookPhotoPrompt } from "@/lib/bag-look";
import { PROJECT_PERM, PROJECT_TABLE, loadProjectActor } from "@/lib/pattern-project-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, PROJECT_PERM.edit); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return bad("ไม่พบแพทเทิร์นนี้", 404);
  let form: FormData;
  try { form = await request.formData(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const scene = LOOK_SCENES.find((s) => s.key === form.get("scene"))?.key;
  if (!scene) return bad("ไม่รู้จักฉากนี้");
  const size = ["w", "h", "d"].map((k) => Number(form.get(k)));
  if (size.some((n) => !Number.isFinite(n) || n <= 0 || n > 200)) return bad("ขนาดกระเป๋าไม่ถูกต้อง");
  const files = form.getAll("images").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  if (!files.length || files.length > 3) return bad("ต้องมีภาพ 3D ของกระเป๋า 1–3 รูป");
  for (const f of files) if (!/^image\/(png|jpeg)$/.test(f.type) || f.size > 3 * 1024 * 1024) return bad("ภาพ 3D ต้องเป็น JPG / PNG ไม่เกิน 3MB");

  const admin = supabaseAdmin();
  const [{ data: cur }, actor] = await Promise.all([
    admin.from(PROJECT_TABLE).select("id, pattern_no, name").eq("id", id).eq("is_active", true).maybeSingle(),
    loadProjectActor(request, admin),
  ]);
  if (!cur) return bad("ไม่พบแพทเทิร์นนี้ (อาจถูกลบไปแล้ว)", 404);

  let gen: { model: string; images: string[]; costThb: number };
  try {
    const refs = await Promise.all(files.map(async (f, i) => ({ bytes: await f.arrayBuffer(), type: f.type, name: `bag-${i + 1}.${f.type === "image/png" ? "png" : "jpg"}` })));
    gen = await aiImage("ai.bag_model_photo", lookPhotoPrompt(scene, size[0], size[1], size[2]), { model: "gpt-image-1", n: 1, size: "1024x1536", quality: "medium", thbPerImage: LOOK_PHOTO_THB, refs }, { request });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return bad(e.message, 409);
    console.error("[pattern-projects/look-photo]", e);
    return bad((e as Error).message?.startsWith("AI") ? (e as Error).message : "AI สร้างรูปไม่สำเร็จ กรุณาลองใหม่", 502);
  }
  const key = `pattern-studio/look-photo/${id}/${crypto.randomUUID()}.png`;
  try { await r2PutObject(key, Buffer.from(gen.images[0], "base64"), "image/png"); } catch { return bad("เก็บรูปที่ได้ไม่สำเร็จ กรุณาลองใหม่", 502); }
  await writeAudit(admin, {
    action: "ai_generate", entityType: PROJECT_TABLE, entityId: id, actorId: actor.userId, actorName: actor.name,
    metadata: { pattern_no: cur.pattern_no, name: cur.name, scene, image_key: key, model: gen.model, est_thb: gen.costThb },
  });
  return NextResponse.json({ data: { key, cost_thb: gen.costThb }, error: null });
}
