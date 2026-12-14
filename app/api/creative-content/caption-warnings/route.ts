/**
 * GET /api/creative-content/caption-warnings?ids=a,b,c (ไม่เกิน 60)
 *   → { data: { [content_id]: { missingLinks, missingFacts, linkPlatforms } } }
 * ป้ายเตือนแคปชั่นของหลายโพสต์ — ปฏิทินใช้ขึ้นจุดแดง (hasCaptionIssue) · ตัดสินด้วยของกลาง captionIssues (lib/caption-draft)
 * สไตล์ต่อแพลตฟอร์ม = ตั้งค่า "ให้ AI ร่าง" ของโพสต์ → แบรนด์ → ค่าเริ่ม (Facebook = Product Link)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { captionIssues, type CaptionIssues } from "@/lib/caption-draft";
import { loadContents, loadDraftSettings, loadIssueData } from "@/lib/caption-draft-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").map((x) => x.trim()).filter((x) => UUID_RE.test(x)))].slice(0, 60);
  if (!ids.length) return NextResponse.json({ data: {}, error: null });
  const admin = supabaseAdmin();
  const contents = await loadContents(admin, ids);
  const issues = await loadIssueData(admin, contents);
  const settingsByBrand = new Map<string, Awaited<ReturnType<typeof loadDraftSettings>>["brand"]>();
  const out: Record<string, CaptionIssues> = {};
  for (const d of issues) {
    const c = contents.find((x) => x.id === d.content_id);
    const bk = c?.brand_id ?? "*";
    if (!settingsByBrand.has(bk)) settingsByBrand.set(bk, (await loadDraftSettings(admin, c?.brand_id ?? null)).brand);
    out[d.content_id] = captionIssues({ ...d, styles: settingsByBrand.get(bk)?.styles });
  }
  return NextResponse.json({ data: out, error: null });
}
