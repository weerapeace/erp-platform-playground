/**
 * 🎨 Creative Studio รอบ 9 — สรุป "คนแก้ผล AI อ่านรูปตรงไหนบ่อยสุด" (ไว้ตัดสินว่าเปลี่ยนโมเดลหรือแก้คำสั่ง)
 * GET /api/studio/read-stats → { data: { refs, edited, summary: [{kind, refs, times}], models: [{model, reads, chosen, avg_thb?}] } }
 *   เทียบผล AI ที่ใช้อยู่ (studio_ref_reads.chosen) กับผลปัจจุบันของรูป · นับเฉพาะรูปที่ยังไม่อยู่ในถังขยะ
 * สิทธิ์ studio.view · อ่านอย่างเดียว · ราคา = เฉพาะคนดูต้นทุนศูนย์ AI ได้
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { STUDIO_VIEW } from "@/lib/creative-studio";
import { STUDIO_READS_TABLE, STUDIO_REFS_TABLE, diffRead, normalizeResult, summarizeChanges } from "@/lib/creative-studio-refs";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const admin = supabaseAdmin();
  const [{ data: reads, error }, { data: refs }, canSeeCost] = await Promise.all([
    admin.from(STUDIO_READS_TABLE).select("ref_id, model, result, cost_thb, chosen").order("created_at", { ascending: false }).limit(2000),
    admin.from(STUDIO_REFS_TABLE).select("id, ai_result").eq("is_active", true).not("ai_result", "is", null).limit(2000),
    apiCan(request, "admin.paid_services"),
  ]);
  if (error) return NextResponse.json({ data: null, error: t("โหลดสรุปไม่สำเร็จ กรุณาลองใหม่", "Could not load the summary. Please try again") }, { status: 500 });
  const rows = (reads ?? []) as { ref_id: string; model: string | null; result: unknown; cost_thb: number | null; chosen: boolean }[];
  const cur = new Map(((refs ?? []) as { id: string; ai_result: unknown }[]).map((r) => [r.id, r.ai_result]));
  const all = rows.filter((r) => r.chosen && cur.has(r.ref_id)).map((r) => diffRead(normalizeResult(r.result), normalizeResult(cur.get(r.ref_id))));
  const models = new Map<string, { reads: number; chosen: number; thb: number }>();
  for (const r of rows) {
    const k = r.model ?? "—";
    const v = models.get(k) ?? { reads: 0, chosen: 0, thb: 0 };
    v.reads++; if (r.chosen) v.chosen++; v.thb += Number(r.cost_thb ?? 0);
    models.set(k, v);
  }
  return NextResponse.json({ data: {
    refs: all.length, edited: all.filter((c) => c.length).length, summary: summarizeChanges(all),
    models: [...models.entries()].map(([model, v]) => ({ model, reads: v.reads, chosen: v.chosen, ...(canSeeCost ? { avg_thb: Math.round((v.thb / v.reads) * 100) / 100 } : {}) })),
  }, error: null });
}
