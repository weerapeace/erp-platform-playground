/**
 * ทะเบียนฟอนต์แบรนด์ (ของกลาง ฝั่งเซิร์ฟเวอร์) — ใช้ร่วม Vector Editor ด้วย (หมวด สลัก/ปัก/พิมพ์ · ป้ายฟอนต์ไทยเก่า) — ตาราง gift_card_fonts · ไฟล์อยู่ R2 gift-card-fonts/<id>.<ext>
 *   ใช้ร่วม: การ์ดของขวัญ (/api/order-gift-cards/fonts) + Creative Studio (/api/studio/fonts)
 *   ฟอนต์ใช้ในชิ้นงานเป็น "upload:<id>" · เสิร์ฟไฟล์ที่ /api/order-gift-cards/fonts/<id>
 *   สิทธิ์การใช้ (license) + ชื่อ Photoshop (ps_name) = รอบ 5 ของ Studio — lib/creative-studio-type.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { fontNameInfo, thaiNoGpos } from "@/lib/font-tables";
import { r2PutObject } from "@/lib/r2";
import { BRAND_FONTS_TABLE, cleanFontUses, cleanPsName, isFontLicense, isFontType, type BrandFont } from "@/lib/creative-studio-type";
import { fontRowName, guessFontType, styleFromName } from "@/lib/font-family";
import { langT } from "@/lib/lang-server";

export const FONT_MAX_BYTES = 4 * 1024 * 1024;   // ทางเข้า API บน Vercel รับได้ ~4.5 MB
export const FONT_TYPES: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
const COLS = "id, name, format, size_bytes, license, license_note, ps_name, uses, thai_no_gpos, created_by_name, deleted_at, created_at, updated_at, family, weight, italic, font_type, covers_thai";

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
  family: String(r.family ?? r.name ?? ""), weight: Number(r.weight) || 400, italic: r.italic === true,
  font_type: isFontType(r.font_type) ? r.font_type : null, covers_thai: typeof r.covers_thai === "boolean" ? r.covers_thai : null,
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
/**
 * family/weight/italic/font_type = คลังฟอนต์แบบใหม่ (ไม่ส่ง = อ่านจากหัวไฟล์ฟอนต์ → เดาจากชื่อ)
 *   ส่ง family ตรงกับตระกูลที่มีอยู่ (ไม่สนตัวพิมพ์) = เพิ่มน้ำหนักเข้าตระกูลนั้น
 */
export type FontExtra = {
  license?: BrandFont["license"]; license_note?: string | null; ps_name?: string | null; uses?: unknown;
  family?: string | null; weight?: number | null; italic?: boolean | null; font_type?: unknown;
};

/**
 * ด่านสิทธิ์คลังฟอนต์กลาง: ผ่านได้ทั้งคนใช้ Creative Studio และ Vector Editor
 *   view = studio.view หรือ vector.view · edit = studio.edit หรือ vector.edit
 */
export async function guardFontAccess(request: Request, level: "view" | "edit"): Promise<NextResponse | null> {
  if (await apiCan(request, level === "view" ? "vector.view" : "vector.edit")) return null;
  return guardApi(request, level === "view" ? "studio.view" : "studio.edit");
}

/** บันทึกไฟล์ฟอนต์ (bytes) → R2 + แถวทะเบียน — ตัวกลางของการอัปโหลดและการเพิ่มจาก Google Fonts (ผู้เรียกเขียน audit เอง) */
export async function saveBrandFontBytes(admin: SupabaseClient, buf: Uint8Array, name: string, byName: string | null, extra: FontExtra = {}, t = langT("th")): Promise<UploadFontResult> {
  if (buf.byteLength > FONT_MAX_BYTES) return { ok: false, error: t("ไฟล์ฟอนต์ใหญ่เกิน 4 MB — ลองใช้ไฟล์ .woff2 (เล็กกว่า)", "The font file is larger than 4 MB — try a .woff2 file (smaller)"), status: 400 };
  const fmt = sniffFont(buf);
  if (!fmt) return { ok: false, error: t("ไฟล์นี้ไม่ใช่ฟอนต์ — ใช้ไฟล์ .ttf / .otf / .woff / .woff2", "This is not a font file — use .ttf / .otf / .woff / .woff2"), status: 400 };
  const id = crypto.randomUUID();
  const key = `gift-card-fonts/${id}.${fmt}`;
  try { await r2PutObject(key, buf, FONT_TYPES[fmt]); } catch { return { ok: false, error: t("อัปโหลดไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not upload the file. Please try again"), status: 502 }; }
  // ตระกูล/น้ำหนัก: ค่าที่ส่งมา > หัวไฟล์ฟอนต์ > เดาจากชื่อ
  const info = fontNameInfo(buf);
  const guess = styleFromName(name);
  const family = (String(extra.family ?? "").trim() || info.family || guess.family || name).slice(0, 60);
  const wIn = Number(extra.weight);
  const weight = wIn >= 100 && wIn <= 1000 ? Math.round(wIn) : (info.weight ?? guess.weight);
  const italic = typeof extra.italic === "boolean" ? extra.italic : (info.italic ?? guess.italic);
  const rowName = (extra.family ? fontRowName(family, weight, italic) : name).slice(0, 60) || "ฟอนต์แบรนด์";
  const row: Record<string, unknown> = { id, name: rowName, r2_key: key, format: fmt, size_bytes: buf.byteLength, created_by_name: byName,
    thai_no_gpos: thaiNoGpos(buf, name), uses: cleanFontUses(extra.uses),
    family, weight, italic, covers_thai: info.coversThai, font_type: isFontType(extra.font_type) ? extra.font_type : guessFontType(`${family} ${name}`) };
  if (extra.license && isFontLicense(extra.license)) row.license = extra.license;
  if (extra.license_note) row.license_note = extra.license_note.slice(0, 200);
  if (extra.ps_name) row.ps_name = extra.ps_name.slice(0, 120);
  else if (info.psName) row.ps_name = cleanPsName(info.psName);
  const { error } = await admin.from(BRAND_FONTS_TABLE).insert(row);
  if (error) return { ok: false, error: t("บันทึกฟอนต์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not save the font. Please try again"), status: 500 };
  const [font] = await loadBrandFonts(admin, { ids: [id] });
  return { ok: true, font };
}

/** อัปโหลดฟอนต์ 1 ไฟล์ → R2 + แถวทะเบียน (ผู้เรียกเขียน audit เอง) */
export async function uploadBrandFont(admin: SupabaseClient, file: File, nameIn: string, byName: string | null, extra: FontExtra = {}, t = langT("th")): Promise<UploadFontResult> {
  if (file.size > FONT_MAX_BYTES) return { ok: false, error: t("ไฟล์ฟอนต์ใหญ่เกิน 4 MB — ลองใช้ไฟล์ .woff2 (เล็กกว่า)", "The font file is larger than 4 MB — try a .woff2 file (smaller)"), status: 400 };
  const name = (nameIn.trim() || file.name.replace(/\.[^.]+$/, "")).slice(0, 60) || "ฟอนต์แบรนด์";
  return saveBrandFontBytes(admin, new Uint8Array(await file.arrayBuffer()), name, byName, extra, t);
}

// ─── คลังฟอนต์แบบใหม่ (Vector R-D): ตระกูล · ฟอนต์โปรด · ใช้ในกี่ไฟล์ ───
export const FONT_FAVORITES_TABLE = "erp_font_favorites";

/** แถวทั้งหมดของตระกูล (ไม่สนตัวพิมพ์) · trash=true = เฉพาะในถังขยะ */
export async function loadFamilyRows(admin: SupabaseClient, family: string, opts: { trash?: boolean } = {}): Promise<BrandFont[]> {
  const k = family.trim().toLowerCase();
  if (!k) return [];
  const all = await loadBrandFonts(admin, { trash: opts.trash });
  return all.filter((f) => (f.family || f.name).trim().toLowerCase() === k);
}

/** ฟอนต์แต่ละแถวถูกใช้ในไฟล์ Vector กี่ไฟล์ (อ่านจาก font_map "upload:<id>") — คืน { fontId: จำนวนไฟล์ } */
export async function fontUsageCounts(admin: SupabaseClient): Promise<Record<string, number>> {
  const { data, error } = await admin.from("erp_vector_files").select("font_map").is("deleted_at", null).limit(5000);
  if (error) return {};
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { font_map: unknown }[]) {
    const ids = new Set((JSON.stringify(r.font_map ?? {}).match(/upload:[0-9a-f-]{36}/gi) ?? []).map((s) => s.slice(7).toLowerCase()));
    for (const id of ids) out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}

export async function loadFontFavorites(admin: SupabaseClient, userId: string): Promise<string[]> {
  const { data } = await admin.from(FONT_FAVORITES_TABLE).select("family_key").eq("user_id", userId).limit(500);
  return ((data ?? []) as { family_key: string }[]).map((r) => r.family_key);
}
