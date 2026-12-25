/** 🎀 ตัวละครขยับได้ — ของใช้ร่วมของ API /api/mascot-studio/* */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { cleanDoc, type MascotDoc } from "@/lib/mascot/rig";

export const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const COLS = "id, name, name_en, note, doc, version, created_by, updated_by, is_active, created_at, updated_at, deleted_at";
export type Ctx = { params: Promise<{ id: string }> };

export function readDoc(raw: unknown): { ok: true; doc: MascotDoc } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || JSON.stringify(raw).length > 60_000) return { ok: false, error: "ข้อมูลตัวละครไม่ถูกต้อง" };
  const doc = cleanDoc(raw);
  return doc ? { ok: true, doc } : { ok: false, error: "ยังไม่มีภาพตัวละคร" };
}
export async function loadRow(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from("mascot_characters").select(COLS).eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}
/** ชื่อ/ชื่ออังกฤษ/โน้ต/ถังขยะ — ตรวจและคืน patch (ไม่แตะ doc) */
export function cleanMeta(body: Record<string, unknown>, partial: boolean): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const patch: Record<string, unknown> = {}, opt = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  if (body.name !== undefined || !partial) {
    const n = opt(body.name, 80);
    if (!n) return { ok: false, error: "ตั้งชื่อตัวละครก่อน" };
    patch.name = n;
  }
  if (body.name_en !== undefined) patch.name_en = opt(body.name_en, 80);
  if (body.note !== undefined) patch.note = opt(body.note, 1000);
  if (body.is_active !== undefined) patch.is_active = body.is_active === true;
  return { ok: true, patch };
}
