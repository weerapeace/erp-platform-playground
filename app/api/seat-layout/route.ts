/**
 * ผังที่นั่ง (ของกลาง lib/seat-layout) — /api/seat-layout
 *   GET ?scope=production         → { data: SeatLayout }  (products.view)
 *   PUT { scope, layout }         → บันทึกทั้งผัง (สิทธิ์ตาม SEAT_SCOPES เช่น production → production.piecework) · audit setting_change
 *   เก็บใน ui_config key seat_layout:<scope> · ไม่แตะแผนกจริงของพนักงาน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { SEAT_SCOPES, cleanSeatLayout, seatKey, type SeatScope } from "@/lib/seat-layout";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const scopeOf = (v: unknown): SeatScope | null => (typeof v === "string" && v in SEAT_SCOPES ? (v as SeatScope) : null);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const scope = scopeOf(new URL(request.url).searchParams.get("scope"));
  if (!scope) return NextResponse.json({ data: null, error: "scope ไม่ถูกต้อง" }, { status: 400 });
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", seatKey(scope)).maybeSingle();
  return NextResponse.json({ data: cleanSeatLayout(data?.value), error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  let b: { scope?: unknown; layout?: unknown };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const scope = scopeOf(b.scope);
  if (!scope) return NextResponse.json({ error: "scope ไม่ถูกต้อง" }, { status: 400 });
  const denied = await guardApi(request, SEAT_SCOPES[scope]); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const layout = cleanSeatLayout(b.layout);
  const admin = supabaseAdmin();
  const key = seatKey(scope);
  const { data: before } = await admin.from("ui_config").select("value").eq("key", key).maybeSingle();
  const { error } = await admin.from("ui_config").upsert({ key, value: layout, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกผังที่นั่งไม่สำเร็จ" }, { status: 500 });
  const count = (l: ReturnType<typeof cleanSeatLayout>) => Object.values(l.rooms).reduce((a, r) => a + r.tables.length, 0);
  const old = cleanSeatLayout(before?.value);
  await writeAudit(admin, { action: "setting_change", entityType: "ui_config", entityId: key, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { key, changes: [{ field: "seat_layout", old: `${count(old)} โต๊ะ`, new: `${count(layout)} โต๊ะ` }], before: old, after: layout } });
  return NextResponse.json({ data: layout, error: null });
}
