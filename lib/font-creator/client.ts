"use client";
/**
 * สร้างฟอนต์เอง — ตัวช่วยฝั่งหน้าเว็บ: เรียก API · อ่านรูปเป็นพิกเซล · แปลงเส้น · ส่งออกไฟล์ฟอนต์
 *   งานหนัก (ตัดรูป/แปลงเส้น/สร้างฟอนต์) ทำในเบราว์เซอร์ทั้งหมด — ไม่มีเซิร์ฟเวอร์แปลงไฟล์
 * ใช้ที่: app/design/vector/font-creator/*
 */
import { apiFetch } from "@/lib/api";
import { uploadFontToLibrary } from "@/lib/font-library-client";
import type { BrandFont } from "@/lib/creative-studio-type";
import { traceImage, type RawImage } from "@/lib/vector-editor/trace";
import { cutWhole } from "@/lib/font-creator/slice";
import { autoPlace, readPath, type Placed } from "@/lib/font-creator/place";
import { buildTtf, fontFileName, type FontGlyphInput } from "@/lib/font-creator/ttf";
import { weightName } from "@/lib/font-creator/glyphs";
import type { FontGlyph, FontProject, GlyphWrite } from "@/lib/font-creator/types";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || j.error) throw Object.assign(new Error(j.error || `HTTP ${res.status}`), { promptMode: !!j.prompt_mode });
  return j.data as T;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const listFontProjects = (trash = false) => call<FontProject[]>(`/api/font-creator${trash ? "?trash=1" : ""}`);
export const createFontProject = (b: Partial<FontProject>) => call<FontProject>("/api/font-creator", json("POST", b));
export const getFontProject = (id: string) => call<{ project: FontProject; glyphs: FontGlyph[] }>(`/api/font-creator/${id}`);
export const updateFontProject = (id: string, b: Partial<FontProject>) => call<FontProject>(`/api/font-creator/${id}`, json("PATCH", b));
export const deleteFontProject = (id: string) => call<{ id: string }>(`/api/font-creator/${id}`, { method: "DELETE" });
export const restoreFontProject = (id: string) => call<{ id: string }>(`/api/font-creator/${id}`, json("POST", { action: "restore" }));
export const writeGlyphs = (id: string, glyphs: GlyphWrite[], why: string) => call<FontGlyph[]>(`/api/font-creator/${id}/glyphs`, json("PUT", { glyphs, why }));
export const undoGlyphs = (id: string, chars: string[]) => call<FontGlyph[]>(`/api/font-creator/${id}/glyphs`, json("POST", { action: "undo", chars }));
export type AiAllowance = { available: boolean; reason: string | null; used: number; limit: number | null; remaining: number | null; shared: boolean };
export const fontAiStatus = (id: string) => call<AiAllowance>(`/api/font-creator/${id}/ai`);
export const fontAiDraft = (id: string, ch: string) => call<{ ch: string; ai_options: string[] }>(`/api/font-creator/${id}/ai`, json("POST", { ch }));

/** รูป (ไฟล์/Blob/ลิงก์) → พิกเซล · ย่อด้านยาวไม่เกิน maxSide (กันเครื่องช้า) */
export async function loadRawImage(src: Blob | string, maxSide = 2400): Promise<RawImage> {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error("เปิดรูปไม่ได้ — ใช้ไฟล์ PNG / JPG / WEBP")); img.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h);
    return { data: d.data, width: w, height: h };
  } finally { if (typeof src !== "string") URL.revokeObjectURL(url); }
}

/** พิกเซล → ลิงก์รูป PNG (โชว์รูปที่ตัดแล้ว) */
export function rawToDataUrl(img: RawImage): string {
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext("2d")!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return cv.toDataURL("image/png");
}

/** รูปเดี่ยวทั้งรูป = ตัวเดียว → เส้นวางลงกล่อง (อัปรูปเอง / เลือกแบบ AI) */
export async function traceSingle(ch: string, img: RawImage, threshold = 140): Promise<Placed> {
  const cut = cutWhole(img, threshold);
  if (!cut) throw new Error("ไม่เจอตัวอักษรในรูป (รูปว่าง หรือเส้นจางเกินไป)");
  const { contours } = await traceImage(cut.image, { threshold: 128, filterSpeckle: Math.max(4, Math.round(cut.image.width / 60)) });
  const placed = autoPlace(ch, contours);
  if (!placed) throw new Error("แปลงเป็นเส้นไม่สำเร็จ ลองรูปที่เส้นชัดกว่านี้");
  return placed;
}

/** ส่งออก .ttf / .otf แล้วดาวน์โหลด · คืนจำนวนตัวที่ใส่ */
export async function exportFont(project: FontProject, glyphs: FontGlyph[], fmt: "ttf" | "otf", approvedOnly: boolean): Promise<{ count: number; bytes: Uint8Array; fileName: string }> {
  const r = await buildFontFile(project, glyphs, fmt, approvedOnly);
  const blob = new Blob([r.bytes as BlobPart], { type: fmt === "ttf" ? "font/ttf" : "font/otf" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = r.fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return r;
}

/** เพิ่มเข้าคลังฟอนต์กลาง ผ่านบริการของคลังฟอนต์ (R-D · ไม่เขียนตารางฟอนต์เอง) — TTF เฉพาะตัวที่อนุมัติ · ตระกูล = ชื่อฟอนต์ */
export async function addFontToLibrary(project: FontProject, glyphs: FontGlyph[]): Promise<{ count: number; font: BrandFont }> {
  const r = await buildFontFile(project, glyphs, "ttf", true);
  const font = await uploadFontToLibrary(new Blob([r.bytes as BlobPart], { type: "font/ttf" }), {
    family: project.name, weight: project.weight, italic: false, fileName: r.fileName, from: "font-creator",
  });
  return { count: r.count, font };
}

/** สร้างไฟล์ฟอนต์ในเครื่อง (ไม่ดาวน์โหลด) */
export async function buildFontFile(project: FontProject, glyphs: FontGlyph[], fmt: "ttf" | "otf", approvedOnly: boolean): Promise<{ count: number; bytes: Uint8Array; fileName: string }> {
  const list: FontGlyphInput[] = glyphs
    .filter((g) => g.path && (approvedOnly ? g.status === 3 : g.status > 0))
    .map((g) => ({ ch: g.ch, contours: readPath(g.path), advance: g.advance ?? 0 }));
  if (!list.length) throw new Error(approvedOnly ? "ยังไม่มีตัวที่อนุมัติ — อนุมัติก่อน หรือเลือก \"ทุกตัวที่มีเส้น\"" : "ยังไม่มีตัวที่แปลงเป็นเส้น");
  const meta = { family: project.name, style: weightName(project.weight), weight: project.weight, designer: project.created_by_name ?? undefined };
  const bytes = fmt === "ttf" ? buildTtf(meta, list) : await (await import("@/lib/font-creator/otf")).buildOtf(meta, list);
  return { count: list.length, bytes, fileName: fontFileName(project.name, meta.style, fmt) };
}

/** จำในเครื่อง: prompt รูปไหนที่คัดลอกล่าสุด (ไว้วางรูปบนหน้าหลักแล้วตัดตามตารางรูปนั้น) + เวลาคัดลอก/ลงกล่อง (ไว้บอกขั้นตอน) */
export type PromptMemo = { per?: number; only?: "empty" | "all"; batch?: number; copiedAt?: number; appliedAt?: number };
const memoKey = (id: string) => `font-creator:prompt:${id}`;
export function readPromptMemo(id: string): PromptMemo {
  try { return JSON.parse(localStorage.getItem(memoKey(id)) ?? "{}") as PromptMemo; } catch { return {}; }
}
export function writePromptMemo(id: string, patch: PromptMemo) {
  try { localStorage.setItem(memoKey(id), JSON.stringify({ ...readPromptMemo(id), ...patch })); } catch { /* โหมดส่วนตัว — ไม่จำก็ได้ */ }
}
export const promptPending = (m: PromptMemo) => !!m.copiedAt && (m.appliedAt ?? 0) < m.copiedAt;
