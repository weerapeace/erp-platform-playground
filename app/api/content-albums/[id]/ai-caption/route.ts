/**
 * POST /api/content-albums/[id]/ai-caption  body = { extra?, platform? } → { caption, hashtags[], images_used }
 *   platform = เขียนให้แพลตฟอร์มนั้น (prompt ของแพลตฟอร์ม + ลิมิตตัวอักษร) · ไม่ส่ง = แคปชั่นกลางใช้ได้ทุกแพลตฟอร์ม
 *
 * ให้ AI ร่าง "แคปชั่นร่าง" ของอัลบั้ม Contents จากรูปที่เลือกใช้ (ไม่เลือก = รูปแรก ๆ ของอัลบั้ม) + การ์ดรู้จักแบรนด์ + สินค้าที่แท็ก
 * ไม่บันทึกเอง — หน้าจอเอาไปใส่ช่องแคปชั่นร่างให้ตรวจแล้วกดบันทึก
 * ของกลาง: lib/ai-caption (prompt 4 ระดับ · อ่านรูป R2) + ด่านกลาง aiChat (lib/paid-services-server) + brandProfileBlock (ปุ่ม AI ใหม่ต้องใส่การ์ดแบรนด์)
 * สิทธิ์ ai.caption (มีค่าใช้จ่าย) · audit ai_caption (นับเข้าการ์ดค่าใช้จ่าย AI เดิม)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { CAPTION_MODEL, imageParts, imagesToDataUrls, loadPromptRows, normalizeHashtags, openAiKey, pickPrompt } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { loadContentAlbums, loadAlbumFiles } from "@/lib/content-albums-server";
import { isUuid } from "../../shared";
import { PLATFORM_LIMITS } from "@/lib/caption-template";
import { buttonPrompt } from "@/lib/ai-prompt-mode-server";
import { captionContextLines, loadCaptionContext } from "@/lib/caption-context-server";
import { codeList } from "../../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const ALBUM_AI_IMAGES = 4;   // รูปคือส่วนที่กิน token มากสุด — อัลบั้มส่ง 4 รูปพอเห็นภาพรวม

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!(await apiCan(request, "ai.caption")))
    return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI เขียนแคปชั่น (ai.caption) — ขอสิทธิ์จากผู้ดูแลระบบ" }, { status: 401 });
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
  let body: { extra?: string; platform?: string; prompt_only?: boolean; platforms?: string[] };
  try { body = await request.json(); } catch { body = {}; }
  // prompt_only = โหมด prompt (ฟรี · ไม่เรียก AI · ใช้ได้แม้ยังไม่ตั้งรหัส AI) → คืน prompt + รูปให้คัดลอกไปวาง ChatGPT / Gemini เอง
  const promptOnly = body.prompt_only === true;
  if (!promptOnly && !openAiKey())
    return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ค่า OPENAI_API_KEY ใน Vercel แล้ว redeploy" }, { status: 400 });

  const admin = supabaseAdmin();
  const [album] = await loadContentAlbums(admin, { ids: [id] });
  if (!album) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
  const files = await loadAlbumFiles(admin, id, album.picked_asset_ids, album.file_order);
  // อ่านได้เฉพาะรูปย่อ/ภาพปกใน R2 (ไฟล์ที่ไม่มีรูปย่อ = drive:<id> ข้าม)
  const pool = (album.picked_asset_ids.length ? files.filter((f) => f.picked) : files).filter((f) => !f.r2_key.startsWith("drive:"));
  const imageKeys = pool.slice(0, ALBUM_AI_IMAGES).map((f) => f.r2_key);
  const images = promptOnly ? [] : await imagesToDataUrls(imageKeys);

  const asked = typeof body.platform === "string" && /^[a-z0-9_-]{1,40}$/i.test(body.platform) ? body.platform : "";
  const platform = asked || (album.planned_platforms.length === 1 ? album.planned_platforms[0] : "");
  // all = โหมดคัดลอกส่ง ChatGPT ทีเดียวทุกช่อง (prompt_only เท่านั้น) — ตอบกลับเป็นหัวข้อแพลตฟอร์ม แล้วหน้าจอแยกลงช่องเอง
  const all = promptOnly && !asked ? codeList(body.platforms).slice(0, 10) : [];
  const [ctx, labelOf] = await Promise.all([loadCaptionContext(admin, album.brand_id, asked ? [asked] : all, id), platformLabels(admin)]);
  const limit = asked ? (ctx.rules[asked] ? ctx.rules[asked].chars : PLATFORM_LIMITS[asked]?.chars) ?? undefined : undefined;
  const [prompt, brandCard] = await Promise.all([loadPromptRows().then((rows) => pickPrompt(rows, album.brand_id, platform)), brandProfileBlock(admin, album.brand_id)]);
  const facts = [
    `ชื่ออัลบั้ม (ชุดถ่าย): ${album.name}`,
    album.brand_name ? `แบรนด์: ${album.brand_name}` : "",
    brandCard,
    album.products.length ? `สินค้าในรูป: ${album.products.map((p) => `${p.code} ${p.name}`.trim()).join(", ")}` : "",
    asked ? `เขียนสำหรับลงที่: ${asked} (ให้เหมาะกับแพลตฟอร์มนี้${limit ? ` · รวมแฮชแท็กไม่เกิน ${limit.toLocaleString("en-US")} ตัวอักษร` : ""})`
      : album.planned_platforms.length ? `จะลงที่: ${album.planned_platforms.join(", ")} (เขียนแคปชั่นกลางที่ใช้ได้ทุกแพลตฟอร์ม)` : "",
    files.some((f) => f.asset_type === "video") ? "อัลบั้มนี้มีวิดีโอด้วย" : "",
    (album.description ?? "").trim() ? `โน้ตของทีม: ${album.description}` : "",
    asked ? captionContextLines(ctx, asked, labelOf(asked)) : "",
    (body.extra ?? "").trim() ? `คำสั่งเพิ่มจากผู้ใช้: ${body.extra}` : "",
  ].filter(Boolean).join("\n");
  if (all.length) {
    const blocks = all.map((p) => `### ${labelOf(p)}\n${captionContextLines(ctx, p, labelOf(p)) || "(ไม่มีกฎเพิ่ม)"}`).join("\n\n");
    const format = all.map((p) => `## ${labelOf(p)}\n<แคปชั่น>\n#แฮชแท็ก #แฮชแท็ก`).join("\n\n");
    const details = `${facts}\n\nรูปที่แนบมา = รูปรวมของอัลบั้ม (มีเลขกำกับทุกรูป)\nเขียนแคปชั่นภาษาไทยแยกแต่ละแพลตฟอร์ม ตามกฎด้านล่าง:\n\n${blocks}\n\nตอบในรูปแบบนี้เท่านั้น (หัวข้อละแพลตฟอร์ม · บรรทัดสุดท้ายของแต่ละหัวข้อ = แฮชแท็กล้วน):\n${format}`;
    return NextResponse.json({ data: { prompt: await buttonPrompt(admin, "ai.caption", { role: prompt, details }), image_keys: imageKeys }, error: null });
  }
  const ask = `${facts}\n\nตอบเป็น JSON: {"caption": "...", "hashtags": ["#...", "#..."]}\n- caption = แคปชั่นภาษาไทย (ไม่ต้องมีแฮชแท็ก)\n- hashtags = แฮชแท็กที่แนะนำ 5-10 อัน${(promptOnly ? imageKeys.length : images.length) === 0 ? "\n(หมายเหตุ: ไม่มีรูปที่อ่านได้ — เขียนจากข้อมูลข้อความเท่านั้น)" : ""}`;
  if (promptOnly) return NextResponse.json({ data: { prompt: await buttonPrompt(admin, "ai.caption", { role: prompt, details: ask }), image_keys: imageKeys }, error: null });
  try {
    const parsed = await aiChat("ai.caption", prompt, [{ type: "text", text: ask }, ...imageParts(images)], 700, undefined, { request, place: "album" });
    const caption = String(parsed.caption ?? "").trim();
    if (!caption) return NextResponse.json({ error: "AI ไม่ได้ส่งแคปชั่นกลับมา — ลองกดอีกครั้ง" }, { status: 502 });
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    await writeAudit(admin, { action: "ai_caption", entityType: "content_album", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { album: album.name, images: images.length, model: CAPTION_MODEL, platform: asked || null } });
    return NextResponse.json({ caption, hashtags: normalizeHashtags(parsed.hashtags), images_used: images.length, error: null });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

/** ชื่อแพลตฟอร์มจากหน้าแพลตฟอร์มกลาง (erp_platforms) — ไม่มี = ใช้รหัส */
async function platformLabels(admin: ReturnType<typeof supabaseAdmin>): Promise<(code: string) => string> {
  const { data } = await admin.from("erp_platforms").select("code, name_th");
  const m = new Map(((data ?? []) as { code: string; name_th: string | null }[]).map((r) => [r.code, r.name_th || r.code]));
  return (code: string) => m.get(code) ?? code;
}
