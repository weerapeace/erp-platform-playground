/**
 * /api/font-creator/<id>/glyphs — เขียนตัวอักษร (ทีละตัว หรือทั้งแผ่น) — vector.edit
 *   PUT  { glyphs: [{ ch, status, path, advance, source? }], why }  → บันทึก (ค่าเดิมเก็บใน history ไว้ย้อนกลับ ≤ 20 ครั้ง/ตัว)
 *        why: sheet | upload | ai | adjust | approve | unapprove | clear
 *   POST { action: "undo", chars: ["ก", …] }  → ย้อนแต่ละตัวกลับค่าก่อนหน้า (ใช้กับปุ่ม "ย้อนกลับ" หลังล้าง/อนุมัติ/ลงแผ่น)
 * audit: 1 แถวต่อครั้ง (ตัวที่เปลี่ยน + สถานะเดิม→ใหม่) · ไม่จด path เต็ม (ยาว) — ดูย้อนได้จาก history
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAuditFor } from "@/lib/audit";
import { STATUS_LABEL, isKnownChar, type GlyphStatus } from "@/lib/font-creator/glyphs";
import { GLYPHS, HISTORY_MAX, PATH_MAX, PROJECTS, historyEntry, loadGlyphRows, loadProject, toGlyph } from "@/lib/font-creator/server";
import { WHY_LABEL, type GlyphHistory } from "@/lib/font-creator/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const SOURCES = new Set(["sheet", "upload", "ai", "editor"]);

async function open(request: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const admin = supabaseAdmin();
  const p = await loadProject(admin, id);
  return { admin, p };
}

export async function PUT(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { admin, p } = await open(request, ctx);
  if (!p) return bad("ไม่พบฟอนต์นี้", 404);
  if (p.deleted_at) return bad("ฟอนต์นี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const why = typeof b.why === "string" && WHY_LABEL[b.why] ? b.why : "adjust";
  const list = Array.isArray(b.glyphs) ? (b.glyphs as Record<string, unknown>[]).slice(0, 200) : [];
  const items: { ch: string; status: GlyphStatus; path: string | null; advance: number | null; source: string | null }[] = [];
  for (const g of list) {
    if (!isKnownChar(g.ch)) return bad(`ไม่รู้จักตัวอักษร "${String(g.ch).slice(0, 4)}"`);
    const status = Math.max(0, Math.min(3, Math.round(Number(g.status)))) as GlyphStatus;
    const path = typeof g.path === "string" && g.path.trim() ? g.path.slice(0, PATH_MAX) : null;
    if (status > 0 && !path) return bad(`ตัว "${g.ch}" ยังไม่มีเส้น`);
    if (typeof g.path === "string" && g.path.length > PATH_MAX) return bad(`เส้นของตัว "${g.ch}" ละเอียดเกินไป ลองลดความละเอียดก่อนแปลง`);
    items.push({ ch: g.ch, status: path ? status : 0, path, advance: g.advance == null || !path ? null : Math.max(0, Math.min(5000, Math.round(Number(g.advance)) || 0)), source: typeof g.source === "string" && SOURCES.has(g.source) ? g.source : null });
  }
  if (!items.length) return bad("ไม่มีตัวอักษรให้บันทึก");
  const actor = await requestActor(supabaseFromRequest(request));
  try {
    const old = new Map((await loadGlyphRows(admin, p.id, items.map((i) => i.ch))).map((r) => [String(r.ch), r]));
    const histOf = (ch: string) => (Array.isArray(old.get(ch)?.history) ? (old.get(ch)!.history as GlyphHistory[]) : []);
    const now = new Date().toISOString();
    const rows = items.map((i) => ({
      project_id: p.id, ch: i.ch, status: i.status, path: i.path, advance: i.advance,
      source: i.path ? (i.source ?? (old.get(i.ch)?.source as string | null) ?? null) : null,
      history: [historyEntry(old.get(i.ch), actor.name, why), ...histOf(i.ch)].slice(0, HISTORY_MAX),
      updated_at: now, updated_by: actor.id, updated_by_name: actor.name,
    }));
    const { error } = await admin.from(GLYPHS).upsert(rows, { onConflict: "project_id,ch" });
    if (error) throw error;
    await admin.from(PROJECTS).update({ updated_at: now, updated_by: actor.id, updated_by_name: actor.name }).eq("id", p.id);
    const changes = items.map((i) => ({ ch: i.ch, from: STATUS_LABEL[Number(old.get(i.ch)?.status ?? 0)], to: STATUS_LABEL[i.status] }));
    await writeAuditFor(request, admin, {
      action: why === "approve" ? "approve" : why === "clear" ? "clear" : "update", entityType: GLYPHS, entityId: p.id,
      metadata: { name: p.name, why: WHY_LABEL[why], count: items.length, glyphs: changes.slice(0, 60) },
    });
    const fresh = (await loadGlyphRows(admin, p.id, items.map((i) => i.ch))).map(toGlyph);
    return NextResponse.json({ data: fresh, error: null });
  } catch (e) {
    console.error("[font-creator/glyphs]", e);
    return bad("บันทึกตัวอักษรไม่สำเร็จ กรุณาลองใหม่", 500);
  }
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { admin, p } = await open(request, ctx);
  if (!p) return bad("ไม่พบฟอนต์นี้", 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  if (b.action !== "undo") return bad("ไม่รู้จักคำสั่งนี้");
  const chars = (Array.isArray(b.chars) ? b.chars : []).filter(isKnownChar).slice(0, 200) as string[];
  if (!chars.length) return bad("ไม่มีตัวอักษรให้ย้อน");
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from(GLYPHS).select("ch, status, history").eq("project_id", p.id).in("ch", chars);
  if (error) return bad("ย้อนกลับไม่สำเร็จ กรุณาลองใหม่", 500);
  const now = new Date().toISOString();
  const done: string[] = [];
  for (const r of data ?? []) {
    const hist = (r.history ?? []) as GlyphHistory[];
    const prev = hist[0];
    if (!prev) continue;
    const { error: e } = await admin.from(GLYPHS).update({
      status: prev.status, path: prev.path, advance: prev.advance, source: prev.source, history: hist.slice(1),
      updated_at: now, updated_by: actor.id, updated_by_name: actor.name,
    }).eq("project_id", p.id).eq("ch", r.ch);
    if (!e) done.push(String(r.ch));
  }
  if (done.length) await writeAuditFor(request, admin, { action: "undo", entityType: GLYPHS, entityId: p.id, metadata: { name: p.name, why: WHY_LABEL.undo, chars: done } });
  const fresh = (await loadGlyphRows(admin, p.id, chars)).map(toGlyph);
  return NextResponse.json({ data: fresh, error: null });
}
