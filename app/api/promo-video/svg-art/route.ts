/**
 * POST /api/promo-video/svg-art — "Claude วาด" ในแท็บสร้างของสตูดิโอวิดีโอโปรโมท (เจ้าของเลือก 2026-12-16)
 *   { request, kind, n?, quality: "best"|"cheap", brand_id?, colors?, animated?, edit?: { svg, instruction } }
 *   → { data: { variants: [{ name, svg, loop }] } }  — ภาพเส้น (SVG) ที่ล้างโค้ดแล้ว · หน้าจอแปลงเป็น PNG แล้วค่อยเก็บเข้าคลัง
 * ไม่บันทึกอะไร (ผลเป็นร่าง ผู้ใช้เลือกเอง) · สิทธิ์ tasks.edit + ai.caption (เหมือน AI ตัวอื่นในสตูดิโอ)
 * ด่านเงิน aiChat("ai.promo_svg_art" | "ai.promo_svg_art_cheap") — รุ่นตั้งต้น Claude Opus / Haiku (ผู้ดูแลเปลี่ยนได้ที่ศูนย์ AI) · ข้อมูลแบรนด์จากการ์ดแบรนด์ (brandProfileBlock)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { aiChat, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { isUuid } from "@/lib/promo-video/server";
import { SVG_ART_MAX_N, SVG_ART_SYSTEM, cleanSvgArtReply, isSvgArtKind, sanitizeSvg, svgArtKey, svgArtModel, svgArtUserText, type SvgArtQuality } from "@/lib/promo-video/svg-art";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  if (!(await apiCan(request, "ai.caption"))) return bad("คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ขอสิทธิ์จากผู้ดูแลระบบ", 401);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }

  const quality: SvgArtQuality = b.quality === "cheap" ? "cheap" : "best";
  const kind = isSvgArtKind(b.kind) ? b.kind : "sticker";
  const req = str(b.request, 400);
  const e = (b.edit && typeof b.edit === "object" ? b.edit : null) as Record<string, unknown> | null;
  const edit = e ? { svg: sanitizeSvg(e.svg) ?? "", instruction: str(e.instruction, 300) } : null;
  if (edit && (!edit.svg || !edit.instruction)) return bad("พิมพ์ว่าอยากแก้อะไรก่อน เช่น \"เปลี่ยนเป็นสีเขียว\"");
  if (!edit && !req) return bad("พิมพ์ว่าอยากได้อะไรก่อน เช่น \"ป้ายลด 50% ธีมคริสต์มาส\"");
  const n = Math.max(1, Math.min(SVG_ART_MAX_N, Math.round(Number(b.n)) || (edit ? 2 : 4)));
  const brandId = isUuid(b.brand_id) ? b.brand_id : null;
  const brandProfile = brandId ? await brandProfileBlock(supabaseAdmin(), brandId).catch(() => "") : "";
  const colors = Array.isArray(b.colors) ? b.colors : [];

  try {
    const out = await aiChat(svgArtKey(quality), SVG_ART_SYSTEM,
      [{ type: "text", text: svgArtUserText({ request: req, kind, n, colors, brandProfile, brandName: str(b.brand_name, 80) || null, edit, animated: b.animated === true }) }],
      Math.min(30_000, 2500 + n * 3500), svgArtModel(quality), { request });
    const variants = cleanSvgArtReply(out, n);
    if (!variants.length) return bad("AI วาดออกมาใช้ไม่ได้ — ลองกดอีกครั้ง หรือเขียนคำขอให้ง่ายขึ้น", 502);
    return NextResponse.json({ data: { variants, quality }, error: null });
  } catch (err) {
    if (err instanceof ServiceOffError || err instanceof AccessDeniedError) return bad("ผู้ดูแลปิดหรือยังไม่ได้ให้สิทธิ์ Claude วาด — ใช้โหมด Gemini / ChatGPT แทนได้", 403);
    if (err instanceof BudgetExceededError) return bad(err.message, 429);
    return bad(err instanceof Error ? err.message : "Claude วาดไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
}
