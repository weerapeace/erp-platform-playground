/**
 * ⏰ โพสต์ที่จองเวลาไว้แล้วของวัน (นับทุกแบรนด์) — ใช้เลือก "เวลาว่างถัดไป" (lib/content-post-slot)
 *
 * GET /api/creative-content/day-slots?day=YYYY-MM-DD&exclude=<content id>&kind=post|story
 *  → { data: { day, kind, taken: SlotTaken[] } }   สิทธิ์ tasks.view
 *  kind=post  = โพสต์ฟีด (ไม่นับ Story) · kind=story = โพสต์ Story + ชิป Story ในโพสต์ปกติ (story_settings.at)
 *  scheduled_at เก็บเวลาไทยตามนาฬิกา → ช่วงวัน = "day T00:00" ถึง "วันถัดไป T00:00"
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { takenFromRows, type SlotKind, type SlotRow } from "@/lib/content-post-slot";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const nextDay = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10); };
const COLS = "id, content_no, title, scheduled_at, status, platform_formats, story_settings, brand:brands!brand_id(name)";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const day = (sp.get("day") ?? "").trim();
  if (!DAY.test(day)) return NextResponse.json({ data: null, error: "วันที่ไม่ถูกต้อง" }, { status: 400 });
  const kind: SlotKind = sp.get("kind") === "story" ? "story" : "post";
  const exclude = (sp.get("exclude") ?? "").trim() || null;
  const admin = supabaseAdmin();
  const base = () => admin.from("erp_creative_content").select(COLS).eq("is_active", true).eq("is_template", false).neq("status", "cancelled").or(NOT_PROPOSAL_OR).limit(300);
  const [byPost, byStory] = await Promise.all([
    base().gte("scheduled_at", `${day}T00:00:00`).lt("scheduled_at", `${nextDay(day)}T00:00:00`),
    kind === "story" ? base().like("story_settings->>at", `${day}%`) : Promise.resolve({ data: [], error: null }),
  ]);
  const err = byPost.error || byStory.error;
  if (err) return NextResponse.json({ data: null, error: "โหลดโพสต์ของวันนี้ไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const seen = new Set<string>();
  const rows: SlotRow[] = [...(byPost.data ?? []), ...(byStory.data ?? [])].filter((r) => { const id = (r as { id: string }).id; if (seen.has(id)) return false; seen.add(id); return true; })
    .map((r) => { const x = r as Record<string, unknown>; const b = (Array.isArray(x.brand) ? x.brand[0] : x.brand) as { name?: string } | null; return { ...(x as unknown as SlotRow), brand_label: b?.name ?? null }; });
  return NextResponse.json({ data: { day, kind, taken: takenFromRows(rows, day, kind, exclude) }, error: null });
}
