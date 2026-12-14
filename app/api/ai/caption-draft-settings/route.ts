/**
 * /api/ai/caption-draft-settings — ตั้งค่า "ให้ AI ร่าง" + แคปชั่นดี ⭐ (เจ้าของสั่ง 2026-12-14)
 *
 * PUT { scope: "brand", brand_id, settings }        → จำต่อแบรนด์ (ui_config caption_draft_settings · brand_id ว่าง = ค่ากลาง)
 * PUT { scope: "post", content_id, settings|null }  → ปรับเฉพาะโพสต์นี้ (ui_config caption_draft_post:<id>) · null = กลับไปใช้ของแบรนด์
 * GET ?brand_id=                                    → { best: BestCaption[] }
 * POST { op: "star", content_id, platform, text }   → กดดาว "แคปชั่นดี" (เก็บ 30 อันล่าสุดต่อแบรนด์)
 * POST { op: "unstar", content_id, platform }       → เอาดาวออก
 *
 * สิทธิ์: ตั้งค่า = ai.caption · ดาว = tasks.edit · อ่าน = tasks.view · ทุกการแก้ลง audit (changes: auditDiff) · ย้อนได้ = ส่งค่าเดิมกลับมา PUT
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { BEST_CAPTIONS_KEY, BEST_PER_BRAND, draftPostKey, normalizeDraftSettings, type BestCaption } from "@/lib/caption-draft";
import { loadBest, loadContents, loadDraftSettings, readConfig, saveBrandSettings, writeConfig } from "@/lib/caption-draft-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function actor(request: NextRequest) {
  const { data: u } = await supabaseFromRequest(request).auth.getUser();
  return { id: u?.user?.id ?? null, name: u?.user?.email ?? null };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "tasks.view"))) return NextResponse.json({ error: "ไม่มีสิทธิ์" }, { status: 401 });
  const brandId = (new URL(request.url).searchParams.get("brand_id") ?? "").trim();
  return NextResponse.json({ data: { best: UUID_RE.test(brandId) ? await loadBest(supabaseAdmin(), brandId) : [] }, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "ai.caption"))) return NextResponse.json({ error: "ไม่มีสิทธิ์ตั้งค่า AI แคปชั่น" }, { status: 401 });
  let body: { scope?: string; brand_id?: string | null; content_id?: string; settings?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin(); const who = await actor(request);
  if (body.scope === "post") {
    const id = String(body.content_id ?? "");
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "ต้องระบุ content_id" }, { status: 400 });
    const prev = await readConfig(admin, draftPostKey(id));
    if (body.settings == null) {
      const { error } = await admin.from("ui_config").delete().eq("key", draftPostKey(id));
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    } else {
      const err = await writeConfig(admin, draftPostKey(id), normalizeDraftSettings(body.settings));
      if (err) return NextResponse.json({ error: err }, { status: 500 });
    }
    await writeAudit(admin, { action: "caption_draft_settings.post", entityType: "creative_content", entityId: id, actorId: who.id, actorName: who.name,
      metadata: { cleared: body.settings == null, changes: auditDiff({ settings: prev ? JSON.stringify(prev) : null }, { settings: body.settings == null ? null : JSON.stringify(normalizeDraftSettings(body.settings)) }) } }).catch(() => false);
    return NextResponse.json({ data: { ok: true }, error: null });
  }
  const brandId = body.brand_id && UUID_RE.test(body.brand_id) ? body.brand_id : null;
  const next = normalizeDraftSettings(body.settings);
  const { before, error } = await saveBrandSettings(admin, brandId, next);
  if (error) return NextResponse.json({ error }, { status: 500 });
  await writeAudit(admin, { action: "caption_draft_settings.brand", entityType: "brand", entityId: brandId, actorId: who.id, actorName: who.name,
    metadata: { changes: auditDiff({ settings: before ? JSON.stringify(before) : null }, { settings: JSON.stringify(next) }) } }).catch(() => false);
  return NextResponse.json({ data: { ok: true, before }, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "tasks.edit"))) return NextResponse.json({ error: "ไม่มีสิทธิ์แก้คอนเทนต์" }, { status: 401 });
  let body: { op?: string; content_id?: string; platform?: string; text?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const id = String(body.content_id ?? ""); const platform = String(body.platform ?? "").trim();
  if (!UUID_RE.test(id) || !/^[a-z0-9_]{2,30}$/.test(platform)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const admin = supabaseAdmin(); const who = await actor(request);
  const [c] = await loadContents(admin, [id]);
  if (!c?.brand_id) return NextResponse.json({ error: "โพสต์นี้ยังไม่ได้เลือกแบรนด์" }, { status: 400 });
  const all = ((await readConfig(admin, BEST_CAPTIONS_KEY)) ?? {}) as Record<string, BestCaption[]>;
  const list = (Array.isArray(all[c.brand_id]) ? all[c.brand_id] : []).filter((b) => !(b.content_id === id && b.platform === platform));
  if (body.op === "star") {
    const text = String(body.text ?? "").trim().slice(0, 3000);
    if (text.length < 10) return NextResponse.json({ error: "แคปชั่นสั้นเกินไป" }, { status: 400 });
    list.unshift({ content_id: id, platform, text, at: new Date().toISOString(), by: who.name });
  }
  const err = await writeConfig(admin, BEST_CAPTIONS_KEY, { ...all, [c.brand_id]: list.slice(0, BEST_PER_BRAND) });
  if (err) return NextResponse.json({ error: err }, { status: 500 });
  await writeAudit(admin, { action: body.op === "star" ? "caption_best.star" : "caption_best.unstar", entityType: "creative_content", entityId: id, actorId: who.id, actorName: who.name, metadata: { platform } }).catch(() => false);
  return NextResponse.json({ data: { best: list.slice(0, BEST_PER_BRAND) }, error: null });
}
