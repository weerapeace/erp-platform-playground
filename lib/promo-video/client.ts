"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — เรียก API จากหน้าเว็บ
 */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { PromoMotion, PromoProject, PromoTemplate, PromoTexts, PromoSceneFx } from "./types";
import type { SkuPickerValue } from "@/components/pickers";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j.data as T;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const listPromoProjects = (trash = false) => call<PromoProject[]>(`/api/promo-video${trash ? "?trash=1" : ""}`);
/** งานภาพขยับของ Creative Studio (/tasks/studio/ps-templates แท็บภาพขยับ) */
export const listRevealProjects = (trash = false) => call<PromoProject[]>(`/api/promo-video?kind=reveal${trash ? "&trash=1" : ""}`);
export const createPromoProject = (b: Partial<PromoProject>) => call<PromoProject>("/api/promo-video", json("POST", b));
export const getPromoProject = (id: string) => call<PromoProject>(`/api/promo-video/${id}`);
export const updatePromoProject = (id: string, b: Partial<PromoProject>) => call<PromoProject>(`/api/promo-video/${id}`, json("PATCH", b));
export const deletePromoProject = (id: string) => call<{ id: string }>(`/api/promo-video/${id}`, { method: "DELETE" });
export const restorePromoProject = (id: string) => call<{ id: string }>(`/api/promo-video/${id}`, json("POST", { action: "restore" }));
export const duplicatePromoProject = (id: string) => call<PromoProject>(`/api/promo-video/${id}`, json("POST", { action: "duplicate" }));
export const listPromoTemplates = () => call<PromoTemplate[]>("/api/promo-video/templates");

/* ── ระยะ 4: ราคา/สต๊อก/ทั้งรุ่น (ใช้ตัวค้นสินค้ากลาง /api/pickers/skus) ── */
export type SkuLive = { list_price: number | null; fake_price: number | null; is_sale: boolean | null };
/** ราคาขาย/ราคาเต็มล่าสุดจาก ERP ตามรหัสสินค้า → { [code]: ... } */
export async function getSkuPrices(codes: string[]): Promise<Record<string, SkuLive & { id: string }>> {
  if (!codes.length) return {};
  const rows = await (async () => {
    const res = await apiFetch("/api/pickers/skus", json("POST", { codes }));
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
    return (j.data ?? []) as SkuPickerValue[];
  })();
  const out: Record<string, SkuLive & { id: string }> = {};
  for (const r of rows) out[r.code] = { id: r.id, list_price: r.list_price ?? null, fake_price: r.fake_price ?? null, is_sale: r.sale_ok ?? null };
  return out;
}
/** รูปทุกแหล่งของสินค้า 1 ชิ้น (สีนี้ · รุ่น · สีอื่น · คำอธิบาย · เว็บ) — เลือกรูปที่ใช้ในวิดีโอ */
export const listItemImages = (skuId: string) => call<import("./image-sources").ItemImagesData>(`/api/promo-video/images?sku_id=${encodeURIComponent(skuId)}`);
export const getSkuStock = (skuIds: string[]) => call<Record<string, { on_hand: number; available: number }>>("/api/promo-video/stock", json("POST", { sku_ids: skuIds }));
/** SKU ลูกทั้งหมดของรุ่น (Parent) · ตัวที่ขายได้ก่อน */
export async function listSkusOfParent(parentId: string): Promise<SkuPickerValue[]> {
  const res = await apiFetch(`/api/pickers/skus?parent_sku_id=${encodeURIComponent(parentId)}&limit=60`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
  return (j.data ?? []) as SkuPickerValue[];
}
/** ค้นสินค้าด้วยคำ (ใช้กับ AI ทำคลิปจากประโยค) */
export async function searchSkus(q: string, limit = 8): Promise<SkuPickerValue[]> {
  const res = await apiFetch(`/api/pickers/skus?search=${encodeURIComponent(q)}&limit=${limit}&sales_only=true`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
  return (j.data ?? []) as SkuPickerValue[];
}

/* ── ระยะ 5: AI ── */
export type AiDraft = { name?: string; texts?: PromoTexts; scenes?: { template?: string; per_item?: boolean; motion?: string | null; fx?: PromoSceneFx; duration?: number | null }[]; motion_note?: string; search?: string; festival?: string | null; aspect?: string; note?: string };
export type AiCaption = { headlines?: string[]; caption?: string; hashtags?: string[] };
export type AiCheck = { issues?: { level?: string; text?: string; frame?: number }[]; summary?: string };
type AiItem = { code: string; name: string; price?: number | null };
/** frames = ภาพจากคลิป/รูปตัวอย่างที่อยากได้ท่าแบบนั้น (≤4 · JPEG data URL · framesFromFile) */
export const aiPromoDraft = (prompt: string, brandId: string | null, frames: string[] = [], ref?: { clip_len: number; frame_times: number[] }) =>
  call<AiDraft>("/api/promo-video/ai", json("POST", { mode: "draft", prompt, brand_id: brandId, frames, ...(ref ?? {}) }));
export const aiPromoCaption = (b: { brand_id: string | null; texts: PromoTexts; items: AiItem[]; extra?: string }) => call<AiCaption>("/api/promo-video/ai", json("POST", { mode: "caption", ...b }));
export const aiPromoCheck = (b: { brand_id: string | null; texts: PromoTexts; items: AiItem[]; frames: string[]; local: string[] }) => call<AiCheck>("/api/promo-video/ai", json("POST", { mode: "check", ...b }));

/* ── ระยะ 6: คลังท่าที่บันทึกเอง ── */
export const listPromoMotions = (trash = false) => call<PromoMotion[]>(`/api/promo-video/motions${trash ? "?trash=1" : ""}`);
export const createPromoMotion = (b: Partial<PromoMotion>) => call<PromoMotion>("/api/promo-video/motions", json("POST", b));
export const updatePromoMotion = (id: string, b: Partial<PromoMotion>) => call<PromoMotion>(`/api/promo-video/motions/${id}`, json("PATCH", b));
export const deletePromoMotion = (id: string) => call<{ id: string }>(`/api/promo-video/motions/${id}`, { method: "DELETE" });
export const restorePromoMotion = (id: string) => call<{ id: string }>(`/api/promo-video/motions/${id}`, json("POST", { action: "restore" }));

/* ── ไฟล์ของสตูดิโอ (รูปตัดพื้น · เพลง) → ตัวอัปโหลดกลาง /api/admin/upload (ไม่ลงคลังกลาง) ── */
export async function uploadPromoFile(file: File, folder: "promo-video" | "promo-video-music" | "promo-video-sprite" | "promo-ai"): Promise<string> {
  // promo-ai = ชิ้นที่ AI สร้าง/แยกชิ้น → ลงคลังไฟล์กลาง อัลบั้มอัตโนมัติ "AI สร้าง" (ใช้ซ้ำงานอื่นได้) · ที่เหลือไม่ลงคลัง
  const fd = new FormData(); fd.append("file", file); fd.append("folder", folder); if (folder !== "promo-ai") fd.append("no_library", "1");
  const res = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.r2_key) throw new Error(j.error || tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
  return j.r2_key as string;
}

/* สไตล์ท่าประจำแบรนด์ (ui_config · ข้อเสนอข้อ 7) */
export type BrandMotionStyle = { motion: string | null; fx: PromoSceneFx | null; note?: string; updated_at?: string; updated_by_name?: string | null };
export const getBrandStyle = (brandId: string) => call<BrandMotionStyle | null>(`/api/promo-video/brand-style?brand_id=${encodeURIComponent(brandId)}`);
export const saveBrandStyle = (brandId: string, style: BrandMotionStyle | null) => call<BrandMotionStyle | null>("/api/promo-video/brand-style", json("PUT", { brand_id: brandId, style }));
