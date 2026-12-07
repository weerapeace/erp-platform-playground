/**
 * ทะเบียนฟอนต์แบรนด์ (ของกลาง ฝั่งเซิร์ฟเวอร์) — ใช้ร่วม Vector Editor ด้วย (หมวด สลัก/ปัก/พิมพ์ · ป้ายฟอนต์ไทยเก่า) — ตาราง gift_card_fonts · ไฟล์อยู่ R2 gift-card-fonts/<id>.<ext>
 *   ใช้ร่วม: การ์ดของขวัญ (/api/order-gift-cards/fonts) + Creative Studio (/api/studio/fonts)
 *   ฟอนต์ใช้ในชิ้นงานเป็น "upload:<id>" · เสิร์ฟไฟล์ที่ /api/order-gift-cards/fonts/<id>
 *   สิทธิ์การใช้ (license) + ชื่อ Photoshop (ps_name) = รอบ 5 ของ Studio — lib/creative-studio-type.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { thaiNoGpos } from "@/lib/font-tables";
import { r2PutObject } from "@/lib/r2";
import { BRAND_FONTS_TABLE, cleanFontUses, isFontLicense, type BrandFont } from "@/lib/creative-studio-type";

export const FONT_MAX_BYTES = 4 * 1024 * 1024;   // ทางเข้า API บน Vercel รับได้ ~4.5 MB
export const FONT_TYPES: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
const COLS = "id, name, format, size_bytes, license, license_note, ps_name, uses, thai_no_gpos, created_by_name, deleted_at, created_at, updated_at";

/** ตรวจหัวไฟล์ว่าเป็นฟอนต์จริง (ไม่เชื่อนามสกุลอย่างเดียว) */
export function sniffFont(b: Uint8Array): string | null {
  const tag = String.fromCharCode(b[0], b[1], b[2], b[3]);
  if (tag === "wOF2") return "woff2";
  if (tag === "wOFF") return "woff";
  if (tag === "OTTO") return "otf";
  if ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || tag === "true") return "ttf";
  return null;
}

const toFont = (r: Record<string, unknown>): BrandFont => ({
  id: String(r.id), name: String(r.name ?? ""), format: String(r.format ?? ""), size_bytes: r.size_bytes == null ? null : Number(r.size_bytes),
  license: isFontLicense(r.license) ? r.license : "unknown", license_note: (r.license_note as string) ?? null, ps_name: (r.ps_name as string) ?? null,
  uses: cleanFontUses(r.uses), thai_no_gpos: typeof r.thai_no_gpos === "boolean" ? r.thai_no_gpos : null,
  created_by_name: (r.created_by_name as string) ?? null, deleted_at: (r.deleted_at as string) ?? null,
  created_at: String(r.created_at ?? ""), updated_at: String(r.updated_at ?? r.created_at ?? ""),
});

export async function loadBrandFonts(admin: SupabaseClient, opts: { trash?: boolean; ids?: string[] } = {}): Promise<BrandFont[]> {
  let q = admin.from(BRAND_FONTS_TABLE).select(COLS);
  if (opts.ids) q = q.in("id", opts.ids);
  else q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q.order("created_at", { ascending: true }).limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map(toFont);
}

export type UploadFontResult = { ok: true; font: BrandFont } | { ok: false; error: string; status: number };
export type FontExtra = { license?: BrandFont["license"]; license_note?: string | null; ps_name?: string | null; uses?: unknown };

/**
 * ด่านสิทธิ์คลังฟอนต์กลาง: ผ่านได้ทั้งคนใช้ Creative Studio และ Vector Editor
 *   view = studio.view หรือ vector.view · edit = studio.edit หรือ vector.edit
 */
export async function guardFontAccess(request: Request, level: "view" | "edit"): Promise<NextResponse | null> {
  if (await apiCan(request, level === "view" ? "vector.view" : "vector.edit")) return null;
  return guardApi(request, level === "view" ? "studio.view" : "studio.edit");
}

/** บันทึกไฟล์ฟอนต์ (bytes) → R2 + แถวทะเบียน — ตัวกลางของการอัปโหลดและการเพิ่มจาก Google Fonts (ผู้เรียกเขียน audit เอง) */
export async function saveBrandFontBytes(admin: SupabaseClient, buf: Uint8Array, name: string, byName: string | null, extra: FontExtra = {}): Promise<UploadFontResult> {
  if (buf.byteLength > FONT_MAX_BYTES) return { ok: false, error: "ไฟล์ฟอนต์ใหญ่เกิน 4 MB — ลองใช้ไฟล์ .woff2 (เล็กกว่า)", status: 400 };
  const fmt = sniffFont(buf);
  if (!fmt) return { ok: false, error: "ไฟล์นี้ไม่ใช่ฟอนต์ — ใช้ไฟล์ .ttf / .otf / .woff / .woff2", status: 400 };
  const id = crypto.randomUUID();
  const key = `gift-card-fonts/${id}.${fmt}`;
  try { await r2PutObject(key, buf, FONT_TYPES[fmt]); } catch { return { ok: false, error: "อัปโหลดไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", status: 502 }; }
  const row: Record<string, unknown> = { id, name: name.slice(0, 60) || "ฟอนต์แบรนด์", r2_key: key, format: fmt, size_bytes: buf.byteLength, created_by_name: byName,
    thai_no_gpos: thaiNoGpos(buf, name), uses: cleanFontUses(extra.uses) };
  if (extra.license && isFontLicense(extra.license)) row.license = extra.license;
  if (extra.license_note) row.license_note = extra.license_note.slice(0, 200);
  if (extra.ps_name) row.ps_name = extra.ps_name.slice(0, 120);
  const { error } = await admin.from(BRAND_FONTS_TABLE).insert(row);
  if (error) return { ok: false, error: "บันทึกฟอนต์ไม่สำเร็จ ลองใหม่อีกครั้ง", status: 500 };
  const [font] = await loadBrandFonts(admin, { ids: [id] });
  return { ok: true, font };
}

/** อัปโหลดฟอนต์ 1 ไฟล์ → R2 + แถวทะเบียน (ผู้เรียกเขียน audit เอง) */
export async function uploadBrandFont(admin: SupabaseClient, file: File, nameIn: string, byName: string | null, extra: FontExtra = {}): Promise<UploadFontResult> {
  if (file.size > FONT_MAX_BYTES) return { ok: false, error: "ไฟล์ฟอนต์ใหญ่เกิน 4 MB — ลองใช้ไฟล์ .woff2 (เล็กกว่า)", status: 400 };
  const name = (nameIn.trim() || file.name.replace(/\.[^.]+$/, "")).slice(0, 60) || "ฟอนต์แบรนด์";
  return saveBrandFontBytes(admin, new Uint8Array(await file.arrayBuffer()), name, byName, extra);
}
