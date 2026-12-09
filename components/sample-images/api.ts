// ตัวเรียก API ของหน้า SAMPLE Images (ไม่ query ฐานข้อมูลตรงจากหน้า) — ใช้ API กลางเดิมทุกตัวที่มีอยู่แล้ว
//   รายการ/อัลบั้มของวัน = /api/sample-images · ลงรูป = /api/assets · ย้ายเข้าใบงาน = /api/attachments/from-library
//   ลบ (ถังขยะ) / เอากลับ = /api/assets/[id]
import { apiFetch } from "@/lib/api";
import { prepareResizedImage } from "@/components/image-attach";
import { SAMPLE_MAX_PX, SAMPLE_SOURCE, type SampleAlbum, type SampleBrand, type SamplePhoto } from "@/lib/sample-images";

const JSON_HDR = { "Content-Type": "application/json" };

async function json<T>(res: Response, fallback: string): Promise<T> {
  const j = await res.json().catch(() => null);
  if (!res.ok || !j || j.error) throw new Error((j && j.error) || fallback);
  return j as T;
}

/** linked_images = รูปที่มีอยู่แล้วของ Parent/SKU ที่อัลบั้ม (ที่เปิด) เชื่อมไว้ — ไว้เทียบ */
export type SampleData = { brands: SampleBrand[]; albums: SampleAlbum[]; photos: SamplePhoto[] | null; linked_images?: { key: string; label: string }[] };

// ── เชื่อมสินค้า (2026-11-17) ──
export type ChildSku = { id: string; code: string; name: string; image_key: string | null };
export type ProductSampleAlbum = { id: string; name: string; parent_name: string | null; sku_codes: string[]; photos: { id: string; key: string }[]; total: number };
export type ProductSamples = { parent_code: string | null; sku_code: string | null; albums: ProductSampleAlbum[] };

/** SKU ลูกของรุ่น (ป๊อปเชื่อมสินค้า) */
export async function loadChildSkus(parentId: string): Promise<ChildSku[]> {
  return (await json<{ data: ChildSku[] }>(await apiFetch(`/api/sample-images?children_of=${encodeURIComponent(parentId)}`), "โหลด SKU ลูกไม่สำเร็จ")).data ?? [];
}
/** อัลบั้ม SAMPLE ที่เชื่อมกับสินค้านี้ + รูป (ส่วน "รูป SAMPLE" หน้า Parent / SKU) */
export async function loadProductSamples(kind: "parent" | "sku", id: string): Promise<ProductSamples> {
  return (await json<{ data: ProductSamples }>(await apiFetch(`/api/sample-images?product=${kind}:${encodeURIComponent(id)}`), "โหลดรูป SAMPLE ไม่สำเร็จ")).data;
}
/** เชื่อม/เลิกเชื่อมอัลบั้มกับสินค้า (ว่างทั้งคู่ = เลิกเชื่อม) */
export async function linkAlbumProduct(albumId: string, parentCodes: string[], skuCodes: string[]): Promise<{ parent_sku_codes: string[]; sku_codes: string[] }> {
  return (await json<{ data: { parent_sku_codes: string[]; sku_codes: string[] } }>(await apiFetch("/api/sample-images", { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "link", album_id: albumId, parent_codes: parentCodes, sku_codes: skuCodes }) }), "บันทึกการเชื่อมสินค้าไม่สำเร็จ")).data;
}

export async function loadSamples(albumId: string | null): Promise<SampleData> {
  const q = albumId ? `?album=${encodeURIComponent(albumId)}` : "";
  const j = await json<{ data: SampleData }>(await apiFetch(`/api/sample-images${q}`), "โหลดรูปตัวอย่างไม่สำเร็จ");
  return j.data;
}

/** หา/สร้างอัลบั้มของแบรนด์ + วันนี้ (ชื่อ "SAMPLE <แบรนด์> <วันที่>") · brandId null = ไม่ระบุแบรนด์ */
export async function ensureTodayAlbum(brandId: string | null): Promise<{ id: string; name: string }> {
  const j = await json<{ data: { id: string; name: string } }>(await apiFetch("/api/sample-images", { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "album", brand_id: brandId }) }), "สร้างอัลบั้มของวันนี้ไม่สำเร็จ");
  return j.data;
}

/** ย้ายอัลบั้มที่ยังไม่ระบุแบรนด์เข้าแบรนด์ (มีอัลบั้มแบรนด์+วันเดียวกันแล้ว = รวม) → id อัลบั้มที่รูปอยู่ตอนนี้ */
export async function setAlbumBrand(albumId: string, brandId: string): Promise<{ id: string; name: string; merged: boolean }> {
  const j = await json<{ data: { id: string; name: string; merged: boolean } }>(await apiFetch("/api/sample-images", { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "set_brand", album_id: albumId, brand_id: brandId }) }), "ย้ายอัลบั้มเข้าแบรนด์ไม่สำเร็จ");
  return j.data;
}

/** ย่อ + แปลงเป็น JPEG แล้วลงคลังไฟล์กลาง (เข้าอัลบั้ม) → duplicate = รูปนี้เคยลงแล้ว ใช้แถวเดิม ไม่อัปซ้ำ */
export async function uploadSample(file: File, albumId: string, brandId: string | null, actor: string | null, onStep?: (step: "prepare" | "upload") => void): Promise<{ duplicate: boolean }> {
  onStep?.("prepare");
  const jpg = await prepareResizedImage(file, SAMPLE_MAX_PX, { jpeg: true });
  let width = 0, height = 0;
  try { const bmp = await createImageBitmap(jpg); width = bmp.width; height = bmp.height; bmp.close(); } catch { /* ไม่รู้ขนาดก็ลงได้ */ }
  onStep?.("upload");
  const fd = new FormData();
  fd.append("file", jpg);
  fd.append("title", file.name.replace(/\.[^.]+$/, ""));
  fd.append("source", SAMPLE_SOURCE);
  fd.append("collection_id", albumId);
  if (brandId) fd.append("brand_id", brandId);
  if (width && height) { fd.append("width", String(width)); fd.append("height", String(height)); }
  if (actor) fd.append("actor", actor);
  const res = await apiFetch("/api/assets", { method: "POST", body: fd });
  if (res.status === 413) throw new Error("ไฟล์ใหญ่เกินที่ส่งได้");
  const j = await json<{ duplicate?: boolean }>(res, "ลงรูปไม่สำเร็จ");
  return { duplicate: !!j.duplicate };
}

/** ย้ายเข้าใบงาน = ใบงานแนบรูปเดิมจากคลัง (ไม่ก๊อปไฟล์) · ลงประวัติที่ใบงาน (attach) */
export async function moveToSheet(sheetId: string, assetIds: string[], actor: string | null): Promise<number> {
  const j = await json<{ attached: number }>(await apiFetch("/api/attachments/from-library", {
    method: "POST", headers: JSON_HDR, body: JSON.stringify({ entity_type: "design_sheet", entity_id: sheetId, asset_ids: assetIds, actor }),
  }), "ย้ายรูปเข้าใบงานไม่สำเร็จ");
  return j.attached ?? 0;
}

/** ลบ = ย้ายเข้าถังขยะของคลัง (ไฟล์ที่ใช้อยู่ที่อื่น ระบบไม่ยอมลบ) */
export async function trashSample(id: string): Promise<void> {
  await json(await apiFetch(`/api/assets/${encodeURIComponent(id)}`, { method: "DELETE" }), "ลบไม่สำเร็จ");
}

export async function restoreSample(id: string): Promise<void> {
  await json(await apiFetch(`/api/assets/${encodeURIComponent(id)}`, { method: "PATCH", headers: JSON_HDR, body: JSON.stringify({ restore: true }) }), "เอากลับไม่สำเร็จ");
}

// ── อัลบั้มในอัลบั้ม (เจ้าของสั่ง 2026-11-14) ──
const post = async <T,>(body: Record<string, unknown>, fallback: string): Promise<T> =>
  (await json<{ data: T }>(await apiFetch("/api/sample-images", { method: "POST", headers: JSON_HDR, body: JSON.stringify(body) }), fallback)).data;

/** สร้างอัลบั้มย่อยใน parentId (+ ย้ายรูปที่เลือกจาก fromAlbumId เข้าไป) */
export const createSubAlbum = (parentId: string, name: string, assetIds: string[] = [], fromAlbumId?: string) =>
  post<{ id: string; name: string; moved: number }>({ action: "create_sub", parent_id: parentId, name, asset_ids: assetIds, from_album_id: fromAlbumId }, "สร้างอัลบั้มไม่สำเร็จ");

/** ย้ายรูปจากอัลบั้มหนึ่งไปอีกอัลบั้ม */
export const movePhotosTo = (assetIds: string[], fromAlbumId: string, toAlbumId: string) =>
  post<{ moved: number }>({ action: "move_photos", asset_ids: assetIds, from_album_id: fromAlbumId, to_album_id: toAlbumId }, "ย้ายรูปไม่สำเร็จ");

/** คัดลอกรูปไปอีกอัลบั้ม (รูปเดียวกันอยู่หลายอัลบั้ม) → id ที่เพิ่มใหม่จริง (ใช้ย้อนกลับ) */
export const copyPhotosTo = (assetIds: string[], toAlbumId: string) =>
  post<{ added: string[] }>({ action: "copy_photos", asset_ids: assetIds, to_album_id: toAlbumId }, "คัดลอกรูปไม่สำเร็จ");

/** เอารูปออกจากอัลบั้มนี้อย่างเดียว (เฉพาะรูปที่ยังอยู่อัลบั้มอื่น) → id ที่เอาออกจริง */
export const unlinkPhotos = (assetIds: string[], albumId: string) =>
  post<{ removed: string[] }>({ action: "unlink_photos", asset_ids: assetIds, album_id: albumId }, "เอารูปออกจากอัลบั้มไม่สำเร็จ");

/** ย้ายทั้งอัลบั้มเข้าไปในอีกอัลบั้ม (null = ขึ้นชั้นบนสุด) */
export const moveAlbumTo = (albumId: string, toParentId: string | null) =>
  post<{ id: string }>({ action: "move_album", album_id: albumId, to_parent_id: toParentId }, "ย้ายอัลบั้มไม่สำเร็จ");

export const renameAlbum = (albumId: string, name: string) =>
  post<{ id: string; name: string }>({ action: "rename", album_id: albumId, name }, "เปลี่ยนชื่ออัลบั้มไม่สำเร็จ");

/** ลบอัลบั้มย่อยที่ว่างแล้ว */
export const deleteEmptyAlbum = (albumId: string) =>
  post<{ id: string; parent_id: string | null }>({ action: "delete_album", album_id: albumId }, "ลบอัลบั้มไม่สำเร็จ");

// ── โน้ต + ลำดับแบบจัดเอง (เจ้าของสั่ง 2026-11-16) ──
/** โน้ตของอัลบั้ม (ว่าง = ลบโน้ต) */
export const saveAlbumNote = (albumId: string, note: string) =>
  post<{ id: string; note: string | null }>({ action: "note", album_id: albumId, note }, "บันทึกโน้ตไม่สำเร็จ");

/** ลำดับรูปในอัลบั้มแบบจัดเอง — ส่งทั้งชุดตามลำดับใหม่ (รูปแรก = ปก) */
export const reorderPhotos = (albumId: string, assetIds: string[]) =>
  post<{ ordered: number }>({ action: "reorder_photos", album_id: albumId, asset_ids: assetIds }, "บันทึกลำดับรูปไม่สำเร็จ");

/** ลำดับอัลบั้มย่อยในอัลบั้มแม่แบบจัดเอง — ส่งทั้งชุดตามลำดับใหม่ */
/** เรียงอัลบั้มข้ามแม่ (หน้าแบรนด์) — ลำดับ 1..n ตามที่ส่ง */
export const reorderAlbumsFlat = (albumIds: string[]) =>
  post<{ ordered: number }>({ action: "reorder_flat", album_ids: albumIds }, "บันทึกลำดับอัลบั้มไม่สำเร็จ");
export const reorderAlbums = (parentId: string | null, albumIds: string[]) =>
  post<{ ordered: number }>({ action: "reorder_albums", parent_id: parentId, album_ids: albumIds }, "บันทึกลำดับอัลบั้มไม่สำเร็จ");

// ── คำค้น + ดาวน์โหลด .zip (เจ้าของเลือกแบบ C + ข้อ 1-4 · 2026-11-25) ──
/** คำค้นของอัลบั้ม — ส่งทั้งชุด (ว่าง = ลบหมด) */
export const saveAlbumKeywords = (albumId: string, keywords: string[]) =>
  post<{ id: string; keywords: string[] }>({ action: "keywords", album_id: albumId, keywords }, "บันทึกคำค้นไม่สำเร็จ");

/** คำค้นของรูป: เพิ่ม/ลบทีละหลายรูป · set = ตั้งทั้งชุด (ใช้กับรูปเดียว) → คำค้นใหม่ของแต่ละรูป */
export const savePhotoKeywords = (assetIds: string[], edit: { add?: string[]; remove?: string[]; set?: string[] }) =>
  post<{ photos: { id: string; keywords: string[] }[] }>({ action: "photo_keywords", asset_ids: assetIds, add: edit.add ?? [], remove: edit.remove ?? [], ...(edit.set ? { keywords: edit.set } : {}) }, "บันทึกคำค้นของรูปไม่สำเร็จ");

/** รายการไฟล์ทั้งอัลบั้ม (รวมอัลบั้มย่อยเป็นโฟลเดอร์) สำหรับ .zip */
export async function loadAlbumZipFiles(albumId: string): Promise<{ name: string; files: { key: string; name: string }[] }> {
  return (await json<{ data: { name: string; files: { key: string; name: string }[] } }>(await apiFetch(`/api/sample-images?zip=${encodeURIComponent(albumId)}`), "โหลดรายการรูปไม่สำเร็จ")).data;
}
