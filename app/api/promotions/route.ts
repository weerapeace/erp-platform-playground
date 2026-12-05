/**
 * ศูนย์โปรโมชันทุกร้าน — /api/promotions (หน้า /master/promotions · สิทธิ์ products.platforms.view)
 * --------------------------------------------------------------------------
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD (ค่าเริ่ม: ย้อน 14 วัน → อีก 45 วัน · เวลาไทย)
 *   → { promos (โปรทุกร้าน + สถานะ + โปรทับกัน + ต่ำกว่าทุน), covers (ชุดเปลี่ยนปกโปร), sync (ผลดึงรอบล่าสุดรายร้าน), with_cost, range }
 *   ต่ำกว่าทุน = เฉพาะคนมีสิทธิ์ products.cost.view (lib/cost-access) · คนอื่น server ไม่ถามทุนเลย (cost = null)
 * POST → ดึงโปรจากทุกร้านตอนนี้ (อ่านอย่างเดียว · ตัวเดียวกับตัวตั้งเวลา /api/cron/marketing-promos) · ล็อกกันกดซ้อน 60 วิ
 *   ?auto=1 = หน้าเปิดแล้วข้อมูลเก่ากว่า 1 ชม. (สเปก 4.5) → ดึงเบื้องหลัง · ดึงไปแล้วไม่ถึง 1 ชม. = ข้าม (skipped) กันหลายคนเปิดพร้อมกันยิงร้านซ้ำ
 * PATCH { key, alias } → ตั้ง/ลบ "ชื่อเรียกเอง" ของโปร (สเปก 4.2 ข้อ 3 · ui_config promo_center_aliases) · สิทธิ์ products.platforms.publish · ลงประวัติ (audit_logs)
 * ⚠️ ไม่สร้าง/แก้/ปิดโปรบนร้าน (รอบ 2 จะมีหน้ายืนยันทุกครั้ง)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { COST_PERM } from "@/lib/cost-access";
import { PROMO_SYNC_KEY, loadPromoCenter, setPromoAlias, syncAllPromos, type PromoSyncState } from "@/lib/promo-center-server";
import { cleanAlias } from "@/lib/promo-center";
import { auditDiff, writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const isYmd = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const bkkStart = (d: string) => new Date(Date.parse(`${d}T00:00:00+07:00`)).toISOString();
const bkkYmd = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const now = Date.now();
  let from = sp.get("from"), to = sp.get("to");
  if (!isYmd(from)) from = bkkYmd(now - 14 * 86400_000);
  if (!isYmd(to)) to = bkkYmd(now + 45 * 86400_000);
  if (from > to) [from, to] = [to, from];
  try {
    const withCost = await apiCan(request, COST_PERM);
    const data = await loadPromoCenter(supabaseAdmin(), { from: bkkStart(from), to: new Date(Date.parse(bkkStart(to)) + 86400_000).toISOString(), withCost, now });
    return NextResponse.json({ ...data, range: { from, to }, now: new Date(now).toISOString() }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/promotions]", e);
    return NextResponse.json({ error: "โหลดรายการโปรไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

let running = 0;
/** ข้อมูลเก่ากว่านี้ → หน้าเปิดแล้วดึงให้เอง (ตรงกับข้อความบนหน้า "ดึงเองเมื่อเปิดหน้า ถ้าเกิน 1 ชม.") */
const AUTO_STALE_MS = 60 * 60_000;
export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const auto = request.nextUrl.searchParams.get("auto") === "1";
  if (Date.now() - running < 60_000) return auto ? NextResponse.json({ ok: true, skipped: true }) : NextResponse.json({ error: "กำลังดึงโปรอยู่แล้ว รอสักครู่แล้วกดดูใหม่" }, { status: 409 });
  if (auto) {
    const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", PROMO_SYNC_KEY).maybeSingle();
    const at = Date.parse((data as { value?: PromoSyncState } | null)?.value?.at ?? "");
    if (Number.isFinite(at) && Date.now() - at < AUTO_STALE_MS) return NextResponse.json({ ok: true, skipped: true });
  }
  running = Date.now();
  try {
    const state = await syncAllPromos(supabaseAdmin(), { deadline: Date.now() + 45_000 });
    return NextResponse.json({ ok: true, sync: state }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/promotions POST]", e);
    return NextResponse.json({ error: "ดึงโปรจากร้านไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  } finally { running = 0; }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  const body = await request.json().catch(() => null) as { key?: unknown; alias?: unknown } | null;
  const key = String(body?.key ?? "").trim();
  if (!/^[a-z_]+|[a-z_]+|.+$/.test(key)) return NextResponse.json({ error: "ไม่รู้ว่าโปรไหน" }, { status: 400 });
  const alias = cleanAlias(body?.alias);
  try {
    const admin = supabaseAdmin();
    const r = await setPromoAlias(admin, key, alias);
    const actor = await requestActor(supabaseFromRequest(request));
    await writeAudit(admin, {
      action: "update", entityType: "promo_alias", actorId: actor.id, actorName: actor.name,
      metadata: { promo_key: key, changes: auditDiff({ alias: r.before }, { alias: r.after }) },
    });
    return NextResponse.json({ ok: true, before: r.before, alias: r.after, aliases: r.aliases }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/promotions PATCH]", e);
    return NextResponse.json({ error: "บันทึกชื่อเรียกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
