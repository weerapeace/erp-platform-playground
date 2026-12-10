/**
 * /api/color-families — ชุดสี "แม่สี → เฉดย่อย" (ของกลาง · กติกา lib/color-families)
 *   GET  → { data: ColorFamilyMap, custom: set ที่แอดมินแก้แล้ว }  (ใครล็อกอินก็อ่านได้ — สิทธิ์ products.view หรือ fabric_lay.view)
 *   PUT  { set, families | null }  → แก้ชุดเดียว · null = กลับไปค่าเริ่มต้น  (สิทธิ์ app.settings · audit color_families.update)
 * เก็บใน china_app_settings skey "color_families" (ไม่มีตารางใหม่)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { COLOR_FAMILIES_KEY, COLOR_FAMILY_SETS, cleanColorFamilies, cleanFamilyList, type ColorFamilySet } from "@/lib/color-families";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function readRaw(): Promise<{ raw: Record<string, unknown>; error: boolean }> {
  const { data, error } = await supabaseAdmin().from("china_app_settings").select("sval").eq("skey", COLOR_FAMILIES_KEY).maybeSingle();
  const v = (data as { sval?: unknown } | null)?.sval;
  return { raw: v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}, error: !!error };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "products.view")) && !(await apiCan(request, "fabric_lay.view"))) {
    return NextResponse.json({ data: null, error: "ไม่มีสิทธิ์" }, { status: 401 });
  }
  const { raw, error } = await readRaw();
  if (error) return NextResponse.json({ data: null, error: "โหลดชุดสีไม่สำเร็จ" }, { status: 500 });
  const custom = COLOR_FAMILY_SETS.filter((x) => cleanFamilyList(raw[x.key])).map((x) => x.key);
  return NextResponse.json({ data: cleanColorFamilies(raw), custom, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "app.settings"); if (denied) return denied;
  let body: { set?: unknown; families?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const set = body.set as ColorFamilySet;
  if (!COLOR_FAMILY_SETS.some((x) => x.key === set)) return NextResponse.json({ data: null, error: "ไม่พบชุดสีนี้" }, { status: 400 });
  const list = body.families === null ? null : cleanFamilyList(body.families);
  if (body.families !== null && !list) return NextResponse.json({ data: null, error: "ต้องมีแม่สีอย่างน้อย 1 ชุด และแต่ละชุดมีเฉดอย่างน้อย 1 สี" }, { status: 400 });

  const { raw, error } = await readRaw();
  if (error) return NextResponse.json({ data: null, error: "โหลดชุดสีไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const before = cleanColorFamilies(raw)[set];
  const next: Record<string, unknown> = { ...raw };
  if (list) next[set] = list; else delete next[set];
  const { error: wErr } = await supabaseAdmin().from("china_app_settings")
    .upsert({ skey: COLOR_FAMILIES_KEY, sval: next, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (wErr) return NextResponse.json({ data: null, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });

  const after = cleanColorFamilies(next)[set];
  await writeAuditFor(request, supabaseAdmin(), {
    action: "color_families.update", entityType: "color_families", entityId: null,
    metadata: { set, reset: !list, before, changes: auditDiff({ families: before }, { families: after }) },
  });
  return NextResponse.json({ data: cleanColorFamilies(next), custom: COLOR_FAMILY_SETS.filter((x) => cleanFamilyList(next[x.key])).map((x) => x.key), error: null });
}
