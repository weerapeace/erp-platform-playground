/**
 * 🎞️ คลังไอคอนขยับที่อัปโหลดเอง (ของกลาง · pure · เจ้าของเลือก 2026-12-11)
 *   ตาราง erp_anim_icons · API /api/admin/anim-icons · หน้าจัดการ = /admin/icons แท็บ "คลังไอคอนขยับ" (components/icon/anim-library)
 *   ค่าไอคอนที่ที่อื่นเก็บ = "a:u-<code>" → <Icon> กลางวาดให้ (lib/icon-registry อ่านรายการจาก IconSettings.anim ที่ /api/admin/icon-settings ส่งมา)
 *   ชนิดไฟล์:
 *     lottie (.json / .lottie แปลงเป็น .json ในเบราว์เซอร์) = ชี้แล้วขยับได้ · เปลี่ยนสีตามตัวหนังสือได้ (tint — เฉพาะเส้น/พื้นสีดำในไฟล์)
 *     svg = เก็บโค้ดที่กรองแล้วในแถว · วาดผ่าน <img> เท่านั้น (สคริปต์ในรูปที่โหลดผ่าน <img> ไม่ทำงาน) · ขยับตลอด
 *     webp / gif / apng = ไฟล์ใน R2 · เบราว์เซอร์เล่นวนเอง (หยุดตามเมาส์ไม่ได้)
 *   ลบ = ถังขยะ (deleted_at) · ที่ที่ใช้อยู่ยังวาดได้ · ตัวเลือกไอคอนไม่โชว์ตัวที่อยู่ในถังขยะ
 * เทสต์: lib/__tests__/anim-icons.test.ts
 */

export type AnimIconKind = "lottie" | "svg" | "webp" | "gif" | "apng";
export const ANIM_ICON_KINDS: AnimIconKind[] = ["lottie", "svg", "webp", "gif", "apng"];
export const isAnimIconKind = (v: unknown): v is AnimIconKind => typeof v === "string" && (ANIM_ICON_KINDS as string[]).includes(v);

/** หมวดของคลัง (key เก็บใน DB · ชื่อ 2 ภาษา) */
export const ANIM_ICON_CATEGORIES: { key: string; th: string; en: string }[] = [
  { key: "alert", th: "แจ้งเตือน / สถานะ", en: "Alerts / status" },
  { key: "action", th: "ปุ่มคำสั่ง", en: "Actions" },
  { key: "doc", th: "เอกสาร / ข้อมูล", en: "Documents / data" },
  { key: "goods", th: "สินค้า / ผลิต", en: "Goods / production" },
  { key: "ship", th: "ขนส่ง / คลัง", en: "Shipping / warehouse" },
  { key: "money", th: "เงิน / ขาย", en: "Money / sales" },
  { key: "people", th: "คน / ทีม", en: "People / team" },
  { key: "fun", th: "ตกแต่ง / ฉลอง", en: "Decor / celebrate" },
  { key: "other", th: "อื่น ๆ", en: "Other" },
];
const CAT_KEYS = new Set(ANIM_ICON_CATEGORIES.map((c) => c.key));
export const cleanAnimCategory = (v: unknown): string => (typeof v === "string" && CAT_KEYS.has(v) ? v : "other");
export const animCategoryLabel = (key: string, en: boolean): string => {
  const c = ANIM_ICON_CATEGORIES.find((x) => x.key === key) ?? ANIM_ICON_CATEGORIES[ANIM_ICON_CATEGORIES.length - 1];
  return en ? c.en : c.th;
};

/** ข้อมูลที่ตัววาดไอคอนต้องใช้ (ส่งไปทุกหน้าใน IconSettings.anim) */
export interface AnimIconRef {
  code: string;
  kind: AnimIconKind;
  /** r2 key (lottie/webp/gif/apng) */
  src: string | null;
  /** โค้ด SVG ที่กรองแล้ว (kind svg) */
  svg: string | null;
  tint: boolean;
  name: string;
  name_en: string | null;
  category: string;
  /** อยู่ในถังขยะ (ยังวาดได้ แต่ไม่โชว์ในตัวเลือก) */
  deleted: boolean;
}

export const ANIM_CODE_RE = /^[a-z0-9]{4,24}$/;
export const ANIM_FOLDER = "anim-icons";
const R2_KEY_RE = /^[\w\-./%()]{1,200}$/;

/** ค่าไอคอนของไอคอนในคลัง */
export const animUploadValue = (code: string) => `a:u-${code}`;
/** ค่านี้ชี้ไปที่ไอคอนในคลังไหม → code · ไม่ใช่ = null */
export function animUploadCode(v: string | null | undefined): string | null {
  const m = String(v ?? "").trim().match(/^a:u-([a-z0-9]{4,24})(?:#[0-9a-f]{6})?$/i);
  return m ? m[1].toLowerCase() : null;
}
/** รหัสใหม่แบบสั้น (a-z0-9) */
export const newAnimCode = () => (Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36)).slice(0, 16);

/** ตรวจรายการจาก API/ที่จำในเครื่อง ก่อนใช้วาด — ค่าแปลก ๆ ทิ้ง */
export function cleanAnimRefs(raw: unknown): AnimIconRef[] {
  if (!Array.isArray(raw)) return [];
  const out: AnimIconRef[] = [];
  for (const r of raw.slice(0, 2000)) {
    const x = (r ?? {}) as Record<string, unknown>;
    const code = String(x.code ?? "");
    if (!ANIM_CODE_RE.test(code) || !isAnimIconKind(x.kind) || out.some((y) => y.code === code)) continue;
    const src = typeof x.src === "string" && R2_KEY_RE.test(x.src) && !x.src.includes("..") ? x.src : null;
    const svg = typeof x.svg === "string" && checkSvgMarkup(x.svg).ok ? x.svg : null;
    if (x.kind === "svg" ? !svg : !src) continue;
    out.push({
      code, kind: x.kind, src: x.kind === "svg" ? null : src, svg: x.kind === "svg" ? svg : null,
      tint: x.kind === "lottie" && x.tint === true,
      name: String(x.name ?? "").slice(0, 80), name_en: typeof x.name_en === "string" && x.name_en ? x.name_en.slice(0, 80) : null,
      category: cleanAnimCategory(x.category), deleted: x.deleted === true,
    });
  }
  return out;
}

/** แถวจากตาราง → ข้อมูลสำหรับวาด */
export function animRefFromRow(row: Record<string, unknown>): AnimIconRef | null {
  return cleanAnimRefs([{
    code: row.code, kind: row.kind, src: row.r2_key, svg: row.svg_markup, tint: row.tint,
    name: row.name, name_en: row.name_en, category: row.category, deleted: !!row.deleted_at,
  }])[0] ?? null;
}

/** โค้ด SVG → ที่อยู่รูปแบบ data: (ใช้กับ <img> เท่านั้น) */
export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

// ── ตรวจโค้ด SVG (ใช้ทั้งหน้าจอและหลังบ้าน · หลังบ้านเชื่อเฉพาะผลตรงนี้) ──
export const SVG_MAX_BYTES = 60 * 1024;
const SVG_BANNED: [RegExp, string][] = [
  [/<\s*script/i, "script"],
  [/<\s*foreignObject/i, "foreignObject"],
  [/<\s*(iframe|embed|object|audio|video|canvas|link|meta|base)\b/i, "แท็กที่ไม่อนุญาต"],
  [/\son[a-z]+\s*=/i, "on…= (คำสั่งเมื่อกด/โหลด)"],
  [/javascript\s*:/i, "javascript:"],
  [/data\s*:\s*(text|application)\//i, "data:text"],
  // อนุญาตแค่อ้างภายในไฟล์ (href="#id" · url(#id)) — ค่าอื่นทุกแบบ = ไม่รับ
  [/href\s*=\s*(?:"\s*(?!#)|'\s*(?!#)|(?!["'#]))/i, "ลิงก์ภายนอก (href)"],
  [/@import/i, "@import"],
  [/url\(\s*(?:"\s*(?!#)|'\s*(?!#)|(?!["'#\s]))/i, "url() ภายนอก"],
  [/<!ENTITY/i, "ENTITY"],
];
/** ตรวจว่าเป็น SVG ที่ปลอดภัยพอเก็บ · คืนโค้ดที่ตัดหัว XML/คอมเมนต์แล้ว */
export function checkSvgMarkup(text: string): { ok: true; svg: string } | { ok: false; error: string } {
  let s = String(text ?? "").replace(/^﻿/, "").trim();
  s = s.replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, "").trim();
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s)) return { ok: false, error: "ไฟล์นี้ไม่ใช่ SVG" };
  if (new TextEncoder().encode(s).length > SVG_MAX_BYTES) return { ok: false, error: `SVG ใหญ่เกิน ${SVG_MAX_BYTES / 1024} KB` };
  for (const [re, what] of SVG_BANNED) if (re.test(s)) return { ok: false, error: `SVG มีส่วนที่ไม่ปลอดภัย (${what}) — ระบบไม่รับ` };
  return { ok: true, svg: s };
}

// ── ตรวจไฟล์ Lottie ──
/** อ่าน JSON แล้วดูว่าเป็น Lottie จริงไหม (มี v, w, h, layers) → JSON ที่ย่อแล้ว */
export function checkLottieJson(text: string): { ok: true; json: string } | { ok: false; error: string } {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { ok: false, error: "ไฟล์ .json นี้อ่านไม่ได้" }; }
  const o = j as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.layers) || typeof o.w !== "number" || typeof o.h !== "number")
    return { ok: false, error: "ไฟล์ .json นี้ไม่ใช่ Lottie (ไม่มี layers)" };
  return { ok: true, json: JSON.stringify(o) };
}

/** ขนาดไฟล์: เกินเตือนให้คิดก่อน · เกินสุด = ไม่รับ */
export const ANIM_WARN_BYTES = 300 * 1024;
export const ANIM_MAX_BYTES = 1024 * 1024;

/** คำแนะนำไฟล์ (โชว์ข้างปุ่มอัปโหลด) */
export const animUploadHint = (en: boolean) => en
  ? "Best: Lottie .json / .lottie (from LottieFiles, Lordicon) or animated SVG · WebP/GIF/APNG 128×128 px · square, transparent background · under 300 KB · ≤ 2 seconds"
  : "แนะนำ Lottie .json / .lottie (จาก LottieFiles, Lordicon) หรือ SVG ขยับ · WebP/GIF/APNG ขนาด 128×128 px · สี่เหลี่ยมจัตุรัส พื้นใส · ไม่เกิน 300 KB · ยาวไม่เกิน 2 วินาที";
