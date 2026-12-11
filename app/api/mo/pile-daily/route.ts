/**
 * ยอดกองรายวัน + คนรับผิดชอบกอง (แดชบอร์ดผลิต รอบ 4)
 *   GET  → { prev: { day, counts } | null, owners }   (ลูกศรเทียบวันก่อนหน้าบนการ์ด)
 *   POST { counts } → บันทึกยอดของวันนี้ (ค่าล่าสุดของวัน) ลง ui_config key prod_home_pile_daily · เก็บย้อน 14 วัน
 *     ไม่ใช่การกระทำของผู้ใช้ (ระบบจดยอดตอนเปิดหน้า) → ไม่ลง audit · ไม่ใช้ตารางใหม่
 *   คนรับผิดชอบกองตั้งผ่าน PATCH /api/ui-config key admin_prod_pile_owners (แอดมิน · ลง audit ที่นั่น)
 * สิทธิ์: products.view · กติกา lib/prod-home-piles
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { todayBangkok } from "@/lib/date";
import {
  ALL_PILE_KEYS, PILE_DAILY_KEY, PILE_OWNERS_KEY, parsePileDaily, parsePileOwners, previousPileDay, recordPileDay, type PileCounts, type PileKey,
} from "@/lib/prod-home-piles";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function readKey(key: string): Promise<unknown> {
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", key).maybeSingle();
  return (data as { value?: unknown } | null)?.value ?? null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  try {
    const [daily, owners] = await Promise.all([readKey(PILE_DAILY_KEY), readKey(PILE_OWNERS_KEY)]);
    return NextResponse.json({ prev: previousPileDay(parsePileDaily(daily), todayBangkok()), owners: parsePileOwners(owners), error: null });
  } catch {
    return NextResponse.json({ prev: null, owners: {}, error: "โหลดยอดเมื่อวานไม่สำเร็จ" }, { status: 503 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  let body: { counts?: Record<string, unknown> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const counts: PileCounts = {};
  for (const [k, v] of Object.entries(body.counts ?? {})) {
    const n = Number(v);
    if ((ALL_PILE_KEYS as string[]).includes(k) && Number.isFinite(n) && n >= 0 && n < 1e6) counts[k as PileKey] = Math.round(n);
  }
  if (!Object.keys(counts).length) return NextResponse.json({ error: "ไม่มียอด" }, { status: 400 });
  try {
    const next = recordPileDay(parsePileDaily(await readKey(PILE_DAILY_KEY)), todayBangkok(), counts);
    const { error } = await supabaseAdmin().from("ui_config").upsert({ key: PILE_DAILY_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw error;
    return NextResponse.json({ ok: true, error: null });
  } catch {
    return NextResponse.json({ error: "บันทึกยอดไม่สำเร็จ" }, { status: 500 });
  }
}
