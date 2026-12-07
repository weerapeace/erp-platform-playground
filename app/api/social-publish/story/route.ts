/**
 * 📲 ลง Story พร้อมข้อความ + ลิงก์บนภาพ (สเปกโพสต์ทุกแพลตฟอร์ม รอบ 2) — ป๊อป "ลง Story" ในลิ้นชักคอนเทนต์
 *   GET  ?content_id=        → { settings (เติมลิงก์ตั้งต้น/รูปให้แล้ว), link_options, images, preview_urls }   สิทธิ์ tasks.view
 *   PUT  { content_id, settings }                     → บันทึกค่าตั้ง Story (ลง audit)                        สิทธิ์ tasks.edit
 *   POST { content_id, settings, platforms, run_at }  → บันทึก + ตั้งคิว (run_at ว่าง = ลงเลย)                 สิทธิ์ tasks.edit
 *   ตัวทำงาน = lib/social-publish/story-server (ตัวเดียวกับผู้ช่วย AI)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { loadStorySettings, queueStory, resolveStorySettings, saveStorySettings, storyMedia, storyPreviewUrls } from "@/lib/social-publish/story-server";
import { sanitizeStorySettings } from "@/lib/social-publish/story-overlay";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function who(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return { id: null, name: null };
  const { data } = await supabaseAdmin().from("user_profiles").select("display_name, username").eq("id", user.id).maybeSingle();
  const p = (data ?? {}) as { display_name?: string | null; username?: string | null };
  return { id: user.id, name: p.display_name || p.username || user.email || null };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const id = request.nextUrl.searchParams.get("content_id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบคอนเทนต์" }, { status: 404 });
  const admin = supabaseAdmin();
  const actor = await who(request);
  const r = await resolveStorySettings(admin, id, await loadStorySettings(admin, id), { userId: actor.id });
  return NextResponse.json({ data: { settings: r.settings, link_options: r.linkOptions, images: r.images, preview_urls: storyPreviewUrls(storyMedia(r.settings, r.images)) }, error: null });
}

async function body(request: NextRequest) {
  try { return (await request.json()) as { content_id?: string; settings?: unknown; platforms?: unknown; run_at?: string | null }; } catch { return null; }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const b = await body(request);
  if (!b || !UUID.test(b.content_id ?? "")) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const admin = supabaseAdmin(); const actor = await who(request);
  const r = await resolveStorySettings(admin, b.content_id!, sanitizeStorySettings(b.settings), { userId: actor.id });
  await saveStorySettings(admin, b.content_id!, r.settings, actor);
  return NextResponse.json({ data: { settings: r.settings, preview_urls: storyPreviewUrls(storyMedia(r.settings, r.images)) }, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const b = await body(request);
  if (!b || !UUID.test(b.content_id ?? "")) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const platforms = Array.isArray(b.platforms) ? (b.platforms as unknown[]).filter((p): p is string => typeof p === "string") : [];
  const admin = supabaseAdmin(); const actor = await who(request);
  const r = await resolveStorySettings(admin, b.content_id!, sanitizeStorySettings(b.settings), { userId: actor.id });
  await saveStorySettings(admin, b.content_id!, r.settings, actor);
  const q = await queueStory(admin, b.content_id!, { platforms, settings: r.settings, images: r.images, runAtIso: b.run_at || null, actor });
  if ("error" in q) return NextResponse.json({ error: q.error }, { status: 400 });
  const ids = q.jobs.map((j) => j.id);
  const { data: after } = await admin.from("social_publish_jobs").select("id, platform, status, result_url, last_error, run_at").in("id", ids);
  return NextResponse.json({ data: { jobs: after ?? [], now: q.now }, error: null });
}
