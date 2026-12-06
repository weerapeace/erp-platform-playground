/**
 * ค่าตั้งของอัลบั้ม Contents (ไม่มีตารางใหม่ · เก็บใน ui_config)
 * GET  /api/content-albums/settings[?parent=MGN406]
 *      → { data: { rules (กฎที่ใช้จริง), overrides (ที่แก้เอง), presets (ชุดช่องทาง), next_name? }, can_manage }
 *      parent = รหัส Parent SKU → next_name = "<parent>-N" (นับทุกอัลบั้มชื่อขึ้นต้นนี้ รวมที่ปิด/ลบแล้ว — เลขไม่ซ้ำ)
 * PUT  { rules?: overrides, presets?: AlbumPreset[] } → แทนที่ชุดนั้นทั้งก้อน · audit setting_change (changes ก่อน/หลัง)
 * สิทธิ์: อ่าน = assets.view · แก้ = assets.manage หรือ tasks.approve
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { ALBUM_PRESETS_KEY, CAPTION_RULES_KEY, nextAlbumName, normalizeCaptionRules, normalizePresets, resolveCaptionRules } from "@/lib/caption-platform-rules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function readKey(key: string): Promise<unknown> {
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", key).maybeSingle();
  return (data as { value?: unknown } | null)?.value ?? null;
}
const canManage = async (request: NextRequest) => (await apiCan(request, "assets.manage")) || (await apiCan(request, "tasks.approve"));

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.view"); if (denied) return denied;
  const [rawRules, rawPresets] = await Promise.all([readKey(CAPTION_RULES_KEY), readKey(ALBUM_PRESETS_KEY)]);
  const overrides = normalizeCaptionRules(rawRules);
  const data: Record<string, unknown> = { rules: resolveCaptionRules(overrides), overrides, presets: normalizePresets(rawPresets) };
  const parent = (new URL(request.url).searchParams.get("parent") ?? "").trim();
  if (/^[a-z0-9][a-z0-9_.-]{0,39}$/i.test(parent)) {
    // ชื่ออัลบั้มอยู่ที่ asset_collections — นับทุกอัลบั้ม (Contents + SAMPLE · รวมที่ปิด/ลบแล้ว) ชื่อจึงไม่ชนกันข้ามสองเมนู (สเปก §11 ข้อ 5)
    const admin = supabaseAdmin();
    const { data: cols } = await admin.from("asset_collections").select("name, display_name").or(`name.ilike.${parent.replace(/[%_,()]/g, "")}-*,display_name.ilike.${parent.replace(/[%_,()]/g, "")}-*`).limit(1000);
    const names = ((cols ?? []) as { name: string; display_name: string | null }[]).flatMap((r) => [r.name, r.display_name ?? ""]);
    data.next_name = nextAlbumName(parent, names);
  }
  return NextResponse.json({ data, can_manage: await canManage(request), error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  if (!(await canManage(request))) return NextResponse.json({ error: "แก้ค่าตั้งนี้ได้เฉพาะหัวหน้า/ผู้ดูแล (assets.manage)" }, { status: 403 });
  let body: { rules?: unknown; presets?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const now = new Date().toISOString();
  const jobs: [string, unknown][] = [];
  if (body.rules !== undefined) jobs.push([CAPTION_RULES_KEY, normalizeCaptionRules(body.rules)]);
  if (body.presets !== undefined) jobs.push([ALBUM_PRESETS_KEY, normalizePresets(body.presets)]);
  if (!jobs.length) return NextResponse.json({ error: "ไม่มีอะไรให้บันทึก" }, { status: 400 });
  for (const [key, value] of jobs) {
    const before = await readKey(key);
    if (JSON.stringify(before) === JSON.stringify(value)) continue;
    const { error } = await admin.from("ui_config").upsert({ key, value, updated_at: now }, { onConflict: "key" });
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
    await writeAudit(admin, { action: "setting_change", entityType: "ui_config", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { key, changes: auditDiff({ value: before }, { value }) } });
  }
  const [rawRules, rawPresets] = await Promise.all([readKey(CAPTION_RULES_KEY), readKey(ALBUM_PRESETS_KEY)]);
  const overrides = normalizeCaptionRules(rawRules);
  return NextResponse.json({ data: { rules: resolveCaptionRules(overrides), overrides, presets: normalizePresets(rawPresets) }, can_manage: true, error: null });
}
