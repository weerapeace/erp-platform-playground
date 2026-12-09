/**
 * คลังฟอนต์กลาง — ตัวช่วยฝั่งเบราว์เซอร์ (ของกลาง · Vector R-D)
 *   uploadFontToLibrary(file, opts)  บันทึกไฟล์ฟอนต์ 1 ไฟล์ (1 น้ำหนัก) เข้าคลัง → BrandFont
 *       ใช้ที่: หน้าคลังฟอนต์ (อัปไฟล์เดียว / ทั้งตระกูล / เพิ่มน้ำหนัก) · หน้า "สร้างฟอนต์เอง" (R-E ส่ง TTF/OTF ที่สร้างเสร็จเข้าคลัง)
 *       ส่ง family ตรงกับตระกูลที่มีอยู่ = เพิ่มน้ำหนักเข้าตระกูลนั้น · ไม่ส่ง = ระบบอ่านจากหัวไฟล์ฟอนต์
 *       ไฟล์ ≤ 4 MB (.ttf/.otf/.woff/.woff2) · สิทธิ์ studio.edit หรือ vector.edit · audit ที่ API
 *   readFontFile(file)               อ่านหัวไฟล์ในเครื่อง (ไม่อัป) → ตระกูล/น้ำหนัก/ตัวเอียง/มีไทยไหม/ฟอนต์ไทยเก่า + ประเภทที่เดา
 *   expandFontFiles(files)           แตก .zip + กรองเหลือไฟล์ฟอนต์
 */
import { apiFetch } from "@/lib/api";
import { readZip } from "@/lib/zip";
import { fontNameInfo, thaiNoGpos } from "@/lib/font-tables";
import { guessFontType, styleFromName } from "@/lib/font-family";
import type { BrandFont, FontLicense, FontType, FontUse } from "@/lib/creative-studio-type";

export const FONT_FILE_RE = /\.(ttf|otf|woff2?)$/i;
export const FONT_UPLOAD_MAX = 4 * 1024 * 1024;

export type FontUploadOpts = {
  /** ชื่อตระกูล (ตรงตระกูลเดิม = เพิ่มน้ำหนัก) */ family?: string;
  weight?: number; italic?: boolean;
  fontType?: FontType; uses?: FontUse[];
  license?: FontLicense; licenseNote?: string;
  /** ชื่อไฟล์ (ใช้เมื่อส่ง Blob ที่ไม่มีชื่อ) */ fileName?: string;
  /** มาจากหน้าไหน (ลง audit) เช่น "vector-fonts" · "font-creator" */ from?: string;
};

/** บันทึกฟอนต์ 1 ไฟล์เข้าคลังกลาง — โยน Error (ข้อความภาษาไทย) ถ้าไม่สำเร็จ */
export async function uploadFontToLibrary(file: Blob, opts: FontUploadOpts = {}): Promise<BrandFont> {
  const name = opts.fileName ?? (file instanceof File ? file.name : "font.ttf");
  const fd = new FormData();
  fd.append("file", file instanceof File ? file : new File([file], name));
  if (opts.family) { fd.append("family", opts.family); fd.append("name", opts.family); }
  if (opts.weight) fd.append("weight", String(opts.weight));
  if (opts.italic != null) fd.append("italic", opts.italic ? "1" : "0");
  if (opts.fontType) fd.append("font_type", opts.fontType);
  if (opts.uses?.length) fd.append("uses", opts.uses.join(","));
  if (opts.license) fd.append("license", opts.license);
  if (opts.licenseNote) fd.append("license_note", opts.licenseNote);
  fd.append("from", opts.from ?? "vector-fonts");
  const res = await apiFetch("/api/studio/fonts", { method: "POST", body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "อัปโหลดฟอนต์ไม่สำเร็จ กรุณาลองใหม่");
  return j.data as BrandFont;
}

export type FontFileInfo = {
  file: File; family: string; weight: number; italic: boolean;
  coversThai: boolean | null; oldThai: boolean | null; guessedType: FontType;
  /** อ่านจากหัวไฟล์ได้ (false = เดาจากชื่อไฟล์) */ fromTable: boolean;
};

export async function readFontFile(file: File): Promise<FontFileInfo> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const info = fontNameInfo(buf);
  const g = styleFromName(file.name);
  const family = info.family ?? g.family;
  return {
    file, family, weight: info.weight ?? g.weight, italic: info.italic ?? g.italic,
    coversThai: info.coversThai, oldThai: thaiNoGpos(buf, file.name), guessedType: guessFontType(`${family} ${file.name}`),
    fromTable: info.family != null,
  };
}

/** แตก .zip + กรองเหลือไฟล์ฟอนต์ */
export async function expandFontFiles(files: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const entries = await readZip(new Uint8Array(await f.arrayBuffer()), (n) => FONT_FILE_RE.test(n));
      for (const e of entries) out.push(new File([e.data as Uint8Array<ArrayBuffer>], e.name));
    } else if (FONT_FILE_RE.test(f.name)) out.push(f);
  }
  return out;
}
