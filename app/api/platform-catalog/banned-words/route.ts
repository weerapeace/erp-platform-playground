/**
 * 🚫 คลังคำต้องห้าม — /api/platform-catalog/banned-words (เช็กข้ามร้าน › คำต้องห้าม · เจ้าของเลือก 2026-12-01)
 *
 *  GET  (products.platforms.view) → { words: ทุกคำรวมถังขยะ, starter: ชุดคำเริ่มต้น (ข้อ 9), can_edit }
 *  POST { action, ... }
 *    add     { word, kind, platforms, suggestion, note }   (products.platforms.edit) คำซ้ำ (ไม่สนตัวพิมพ์) = ไม่รับ
 *    update  { id, word?, kind?, platforms?, suggestion?, note?, is_active? }
 *    delete  { id }  → ลบแบบเก็บไว้ก่อน (deleted_at) · restore { id } → กู้คืน
 *    scan    { pairs: [{ parent_sku_id, platform_code }] } (products.platforms.view) → { hits: { "<parent>|<code>": WordHit[] } }
 *            ตรวจชื่อ (ชื่อแพลตฟอร์ม/ชื่อสินค้า) + รายละเอียดของระบบ ก่อนลงสินค้า (ตัวช่วยลงสินค้า)
 *  ทุกการแก้ลง audit (changes: auditDiff) · คำกลาง lib/banned-words · อ่าน lib/banned-words-server
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { STARTER_WORDS, findBannedWords, type WordHit } from "@/lib/banned-words";
import { loadAllBannedWords, loadBannedWords } from "@/lib/banned-words-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store" };
const PLATFORMS = ["shopee", "lazada", "tiktok", "line_shopping", "website"];
const err = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  try {
    const words = await loadAllBannedWords(supabaseAdmin());
    return NextResponse.json({ words, starter: STARTER_WORDS, can_edit: await apiCan(request, "products.platforms.edit"), error: null }, { headers: NO_STORE });
  } catch { return err(500, "โหลดคลังคำไม่สำเร็จ"); }
}

type Body = { action?: string; id?: string; word?: string; kind?: string; platforms?: unknown; suggestion?: string | null; note?: string | null; is_active?: boolean; pairs?: unknown };

function cleanFields(b: Body): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (typeof b.word === "string") out.word = b.word.trim().replace(/\s+/g, " ").slice(0, 80);
  if (b.kind === "ban" || b.kind === "avoid") out.kind = b.kind;
  if (Array.isArray(b.platforms)) out.platforms = [...new Set(b.platforms.map(String).filter((p) => PLATFORMS.includes(p)))];
  if ("suggestion" in b) out.suggestion = typeof b.suggestion === "string" && b.suggestion.trim() ? b.suggestion.trim().slice(0, 80) : null;
  if ("note" in b) out.note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null;
  if (typeof b.is_active === "boolean") out.is_active = b.is_active;
  return out;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: Body;
  try { body = await request.json(); } catch { return err(400, "ข้อมูลไม่ถูกต้อง"); }
  const action = String(body.action ?? "");
  const denied = await guardApi(request, action === "scan" ? "products.platforms.view" : "products.platforms.edit"); if (denied) return denied;
  const admin = supabaseAdmin();

  if (action === "scan") {
    const pairs = (Array.isArray(body.pairs) ? body.pairs : []).slice(0, 2000)
      .map((p) => p as { parent_sku_id?: unknown; platform_code?: unknown })
      .filter((p) => typeof p.parent_sku_id === "string" && typeof p.platform_code === "string") as { parent_sku_id: string; platform_code: string }[];
    const words = await loadBannedWords(admin);
    const hits: Record<string, WordHit[]> = {};
    if (!words.length || !pairs.length) return NextResponse.json({ hits, words: words.length, error: null }, { headers: NO_STORE });
    const ids = [...new Set(pairs.map((p) => p.parent_sku_id))];
    const parents = new Map<string, { name_platform: string | null; name_th: string | null; platform_description: string | null; description: string | null }>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await admin.from("parent_skus_v2").select("id, name_platform, name_th, platform_description, description").in("id", ids.slice(i, i + 200));
      for (const r of (data ?? []) as { id: string; name_platform: string | null; name_th: string | null; platform_description: string | null; description: string | null }[]) parents.set(r.id, r);
    }
    for (const p of pairs) {
      const r = parents.get(p.parent_sku_id);
      if (!r) continue;
      const h = [
        ...findBannedWords(r.name_platform || r.name_th, words, p.platform_code, "ชื่อ"),
        ...findBannedWords(r.platform_description || r.description, words, p.platform_code, "รายละเอียด"),
      ];
      if (h.length) hits[`${p.parent_sku_id}|${p.platform_code}`] = h;
    }
    return NextResponse.json({ hits, words: words.length, error: null }, { headers: NO_STORE });
  }

  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const uid = user?.id ?? null;
  const audit = (act: string, id: string | null, before: Record<string, unknown> | null, after: Record<string, unknown>) =>
    writeAudit(admin, { action: act, entityType: "platform_banned_words", entityId: id, actorId: uid, actorName: user?.email ?? null, metadata: { word: after.word ?? before?.word ?? null, changes: auditDiff(before, after) } });
  const now = new Date().toISOString();

  if (action === "add") {
    const f = cleanFields(body);
    if (!f.word) return err(400, "ใส่คำก่อน");
    const row = { kind: "ban", platforms: [], ...f, created_by: uid, updated_by: uid };
    const { data, error } = await admin.from("platform_banned_words").insert(row).select("id").single();
    if (error) return err(error.code === "23505" ? 400 : 500, error.code === "23505" ? `มีคำ "${f.word}" อยู่แล้ว` : "เพิ่มคำไม่สำเร็จ");
    await audit("create", (data as { id: string }).id, null, f);
    return NextResponse.json({ ok: true, id: (data as { id: string }).id, error: null }, { headers: NO_STORE });
  }

  const id = String(body.id ?? "");
  if (!id) return err(400, "ไม่ระบุคำ");
  const { data: cur } = await admin.from("platform_banned_words").select("word, kind, platforms, suggestion, note, is_active, deleted_at").eq("id", id).maybeSingle();
  if (!cur) return err(404, "ไม่พบคำนี้");
  const before = cur as Record<string, unknown>;

  if (action === "update") {
    const f = cleanFields(body);
    if ("word" in f && !f.word) return err(400, "คำว่างไม่ได้");
    const { error } = await admin.from("platform_banned_words").update({ ...f, updated_by: uid, updated_at: now }).eq("id", id);
    if (error) return err(error.code === "23505" ? 400 : 500, error.code === "23505" ? "มีคำนี้อยู่แล้ว" : "บันทึกไม่สำเร็จ");
    await audit("update", id, before, f);
    return NextResponse.json({ ok: true, before, error: null }, { headers: NO_STORE });
  }
  if (action === "delete" || action === "restore") {
    const deleted_at = action === "delete" ? now : null;
    const { error } = await admin.from("platform_banned_words").update({ deleted_at, updated_by: uid, updated_at: now }).eq("id", id);
    if (error) return err(error.code === "23505" ? 400 : 500, error.code === "23505" ? "มีคำนี้ในคลังอยู่แล้ว — กู้คืนไม่ได้" : "บันทึกไม่สำเร็จ");
    await audit(action === "delete" ? "delete" : "restore", id, { deleted_at: before.deleted_at, word: before.word }, { deleted_at, word: before.word });
    return NextResponse.json({ ok: true, error: null }, { headers: NO_STORE });
  }
  return err(400, "ไม่รู้จักคำสั่งนี้");
}
