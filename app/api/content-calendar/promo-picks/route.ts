/**
 * /api/content-calendar/promo-picks — สินค้าน่าโปรโมท (แท็บในปฏิทินคอนเทนต์) · คู่มือ docs/promo-picks.md
 * GET  (?fresh=1 = อ่านใหม่ทันที) → { data: PromoData } ยอดต่อรุ่น 1/3/6 เดือน + ของคงเหลือ + คำแนะนำ · เก็บผล 10 นาทีต่อเครื่อง (อ่านออเดอร์ 6 เดือน หนัก)
 * POST { items: [{ id, role | null }] } → เลือกวิธีโปรโมทเอง (null = กลับไปใช้ที่ระบบแนะนำ) (ย้อนกลับ = ส่งค่าเดิมมาอีกครั้ง)
 * สิทธิ์: ดู tasks.view · แก้ tasks.edit · audit content_promo_role · ไม่มีเงิน/ต้นทุน
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { loadPromoOverrides, loadPromoPicks } from "@/lib/marketing/promo-picks-server";
import { PROMO_ROLES_KEY, applyOverrides, type PromoData } from "@/lib/marketing/promo-picks";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const TTL_MS = 10 * 60_000;
type Loaded = Awaited<ReturnType<typeof loadPromoPicks>>;
let cache: { at: number; data: Promise<Loaded> } | null = null;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    if (!cache || Date.now() - cache.at > TTL_MS || request.nextUrl.searchParams.get("fresh") === "1") cache = { at: Date.now(), data: loadPromoPicks(admin) };
    const mine = cache;
    const [d, roles] = await Promise.all([mine.data.catch((e) => { if (cache === mine) cache = null; throw e; }), loadPromoOverrides(admin)]);
    const data: PromoData = { ...d, rows: d.rows.map((r) => ({ ...r, override: roles[r.id]?.role ?? null, override_by: roles[r.id]?.by ?? null })) };
    return NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[promo-picks GET]", e);
    return NextResponse.json({ data: null, error: "โหลดยอดขายไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { items?: unknown };
  const admin = supabaseAdmin();
  try {
    const actor = await requestActor(supabaseFromRequest(request));
    const before = await loadPromoOverrides(admin);
    const now = new Date().toISOString();
    const r = applyOverrides(before, body.items, actor.name, now);
    if ("error" in r) return NextResponse.json({ data: null, error: r.error }, { status: 400 });
    const { error } = await admin.from("ui_config").upsert({ key: PROMO_ROLES_KEY, value: { roles: r.next }, updated_at: now }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    const pick = (o: typeof before) => Object.fromEntries(r.ids.map((id) => [id, o[id]?.role ?? null]));
    await writeAudit(admin, {
      action: "update", entityType: "content_promo_role", entityId: r.ids.length === 1 ? r.ids[0] : null, actorId: actor.id, actorName: actor.name,
      metadata: { count: r.ids.length, changes: auditDiff(pick(before), pick(r.next)) },
    });
    return NextResponse.json({ data: { count: r.ids.length }, error: null });
  } catch (e) {
    console.error("[promo-picks POST]", e);
    return NextResponse.json({ data: null, error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
