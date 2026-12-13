/**
 * /api/personalize-fx-presets — ⭐ ชุดเอฟเฟกต์ของฉัน (แผงปั๊มชื่อ / ตั้งค่าสลักชื่อ)
 *   GET  → { data: ชุดที่ยังไม่ลบ } · สิทธิ์ products.view
 *   POST { action: "save", name, name_en?, style, fx }   → สร้างชุดใหม่
 *        { action: "rename", id, name, name_en? }        → แก้ชื่อ
 *        { action: "update", id, fx }                    → ทับเอฟเฟกต์ของชุดเดิม
 *        { action: "delete" | "restore", id }            → ลบแบบซ่อนไว้ / กู้คืน
 *        สิทธิ์ products.edit (คนเดียวกับที่ตั้งค่าปั๊มชื่อได้) · ลงประวัติทุกครั้ง (changes: auditDiff)
 *   เก็บก้อนเดียวที่ china_app_settings skey FX_PRESETS_KEY (lib/personalize-fx-presets) — ไม่มีตารางใหม่
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { FX_PRESETS_KEY, cleanPresetName, normalizeFxPresets, normalizePresetFx, trimFxPresets, type PersonalizeFxPreset } from "@/lib/personalize-fx-presets";
import type { PersonalizeStyle } from "@/lib/website-personalize";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const STYLES: PersonalizeStyle[] = ["emboss", "silver", "gold"];

async function readAll(admin: ReturnType<typeof supabaseAdmin>): Promise<PersonalizeFxPreset[]> {
  const { data, error } = await admin.from("china_app_settings").select("sval").eq("skey", FX_PRESETS_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  return normalizeFxPresets((data as { sval?: unknown } | null)?.sval);
}

const active = (list: PersonalizeFxPreset[]) => list.filter((p) => !p.deleted_at);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  try {
    return NextResponse.json({ data: active(await readAll(supabaseAdmin())), error: null });
  } catch {
    return NextResponse.json({ data: [], error: "โหลดชุดเอฟเฟกต์ไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = typeof body?.action === "string" ? body.action : "";
  const admin = supabaseAdmin();
  let list: PersonalizeFxPreset[];
  try { list = await readAll(admin); } catch { return NextResponse.json({ error: "อ่านชุดเอฟเฟกต์เดิมไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 }); }

  const now = new Date().toISOString();
  let before: PersonalizeFxPreset | null = null;
  let after: PersonalizeFxPreset;
  if (action === "save") {
    const style = STYLES.find((s) => s === body?.style);
    const name = cleanPresetName(body?.name);
    if (!style || !name) return NextResponse.json({ error: "ต้องมีชื่อชุดและแบบ (จม/เงิน/ทอง)" }, { status: 400 });
    if (active(list).filter((p) => p.style === style).length >= 30) return NextResponse.json({ error: "ชุดของแบบนี้ครบ 30 ชุดแล้ว — ลบชุดที่ไม่ใช้ก่อน" }, { status: 400 });
    after = { id: crypto.randomUUID(), name, name_en: cleanPresetName(body?.name_en), style, fx: normalizePresetFx(style, body?.fx), created_at: now, updated_at: now, deleted_at: null };
    list = [...list, after];
  } else {
    const id = typeof body?.id === "string" ? body.id : "";
    const cur = list.find((p) => p.id === id);
    if (!cur) return NextResponse.json({ error: "ไม่พบชุดนี้ (อาจถูกลบไปแล้ว)" }, { status: 404 });
    before = cur;
    if (action === "rename") {
      const name = cleanPresetName(body?.name);
      if (!name) return NextResponse.json({ error: "ต้องมีชื่อชุด" }, { status: 400 });
      after = { ...cur, name, name_en: cleanPresetName(body?.name_en), updated_at: now };
    } else if (action === "update") {
      after = { ...cur, fx: normalizePresetFx(cur.style, body?.fx), updated_at: now };
    } else if (action === "delete") {
      after = { ...cur, deleted_at: now, updated_at: now };
    } else if (action === "restore") {
      after = { ...cur, deleted_at: null, updated_at: now };
    } else {
      return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
    }
    list = list.map((p) => (p.id === id ? after : p));
  }

  const { error } = await admin.from("china_app_settings")
    .upsert({ skey: FX_PRESETS_KEY, sval: { presets: trimFxPresets(list) }, updated_at: now }, { onConflict: "skey" });
  if (error) return NextResponse.json({ error: "บันทึกชุดเอฟเฟกต์ไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAuditFor(request, admin, {
    action: `personalize.fx_preset.${action}`,
    entityType: "personalize_fx_preset",
    entityId: after.id,
    metadata: {
      record_label: after.name,
      style: after.style,
      soft: action === "delete" || undefined,
      changes: auditDiff(before as unknown as Record<string, unknown> | null, { name: after.name, name_en: after.name_en, fx: after.fx, deleted_at: after.deleted_at }),
    },
  });
  return NextResponse.json({ data: { preset: after, presets: active(list) }, error: null });
}
