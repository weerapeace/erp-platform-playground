/**
 * อัลบั้ม Contents — ตัวเรียก API (เบา · ไม่ลากตัวอัปไฟล์มาด้วย) + ค่าตั้งต้นป๊อปสร้างโพสต์จากอัลบั้ม
 * ใช้ได้ทุกหน้า (เช่นปฏิทินคอนเทนต์) · ตัวอัปไฟล์อยู่ ./data (export ทุกอย่างจากไฟล์นี้ต่อด้วย)
 */
import { apiFetch } from "@/lib/api";
import type { AlbumCaptionDrafts } from "@/lib/content-album-captions";
import type { AlbumPreset, CaptionRule, CaptionRules } from "@/lib/caption-platform-rules";
import { tr } from "@/lib/lang";
import type { ContentAlbum, AlbumFile, AlbumRef } from "@/lib/content-albums-server";
import { cleanRefUrl, refProvider } from "@/lib/content-album-refs";
import type { LibraryRef } from "@/lib/content-ref-library";
import type { ContentCreatePreset } from "@/app/tasks/content/content-create-modal";

export type { ContentAlbum, AlbumFile, AlbumRef, LibraryRef };
export type AlbumDetail = ContentAlbum & { files: AlbumFile[]; refs: AlbumRef[] };
export type AlbumDriveInfo = { ok: true; label: string; folder_url: string | null; pending: boolean } | { ok: false; reason: string };

export async function json<T>(res: Response): Promise<T> {
  const j = await res.json().catch(() => null);
  if (!j) throw new Error(tr(`เซิร์ฟเวอร์ตอบไม่ถูกต้อง (รหัส ${res.status})`, `Bad server response (${res.status})`));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j as T;
}
export const send = (url: string, method: string, body?: unknown) =>
  apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

export async function listContentAlbums(opts: { trash?: boolean } = {}): Promise<ContentAlbum[]> {
  return (await json<{ data: ContentAlbum[] }>(await apiFetch(`/api/content-albums${opts.trash ? "?trash=1" : ""}`))).data ?? [];
}
export async function getContentAlbum(id: string, lite = false): Promise<AlbumDetail> {
  return (await json<{ data: AlbumDetail }>(await apiFetch(`/api/content-albums/${id}${lite ? "?lite=1" : ""}`))).data;
}
export type AlbumFields = Partial<{
  name: string; description: string | null; brand_id: string | null; assignee_ids: string[]; due_date: string | null;
  planned_platforms: string[]; caption_draft: string | null; caption_drafts: AlbumCaptionDrafts; picked_asset_ids: string[]; file_order: string[]; parent_sku_codes: string[];
  cover_asset_id: string | null; closed: boolean; restore: boolean;
  phase: "wish" | "album"; content_types: string[];
}>;
export async function createContentAlbum(fields: AlbumFields & { name: string }): Promise<ContentAlbum> {
  return (await json<{ data: ContentAlbum }>(await send("/api/content-albums", "POST", fields))).data;
}
export async function updateContentAlbum(id: string, fields: AlbumFields): Promise<ContentAlbum> {
  return (await json<{ data: ContentAlbum }>(await send(`/api/content-albums/${id}`, "PATCH", fields))).data;
}
export async function trashContentAlbum(id: string): Promise<void> {
  await json(await send(`/api/content-albums/${id}`, "DELETE"));
}
export async function getAlbumDriveInfo(id: string): Promise<AlbumDriveInfo> {
  return (await json<{ data: AlbumDriveInfo }>(await apiFetch(`/api/content-albums/${id}/drive`))).data;
}
export async function removeAlbumFile(id: string, assetId: string, trashDrive: boolean): Promise<{ drive_trashed: boolean }> {
  return (await json<{ data: { drive_trashed: boolean } }>(await send(`/api/content-albums/${id}/files?asset_id=${assetId}${trashDrive ? "&drive=1" : ""}`, "DELETE"))).data;
}

/** ย้อนกลับการเอาไฟล์ออก — ใส่ไฟล์กลับเข้าอัลบั้ม (กู้จากถังขยะคลังถ้าถูกพาไป) */
export async function restoreAlbumFile(id: string, assetId: string): Promise<void> {
  await json(await send(`/api/content-albums/${id}/files`, "POST", { asset_id: assetId, restore: true }));
}

/** ดึงไฟล์ที่ใส่เองในโฟลเดอร์ Drive ของอัลบั้ม + ตรวจไฟล์ที่หายจาก Drive (เรียกซ้ำจน remaining = 0) */
export async function syncAlbumDrive(id: string): Promise<{ added: number; remaining: number; missing: number; restored: number; skipped: number }> {
  return (await json<{ data: { added: number; remaining: number; missing: number; restored: number; skipped: number } }>(await send(`/api/content-albums/${id}/drive-sync`, "POST"))).data;
}

/** ให้ AI ร่างแคปชั่นของอัลบั้ม (ไม่บันทึกเอง · สิทธิ์ ai.caption · มีค่าใช้จ่าย) */
/** AI ร่างแคปชั่นจากรูปในอัลบั้ม · platform = เขียนให้แพลตฟอร์มนั้น (prompt + ลิมิตของแพลตฟอร์ม) */
export async function aiAlbumCaption(id: string, extra?: string, platform?: string): Promise<{ caption: string; hashtags: string[]; images_used: number }> {
  return await json<{ caption: string; hashtags: string[]; images_used: number }>(await send(`/api/content-albums/${id}/ai-caption`, "POST", { extra: extra ?? "", ...(platform ? { platform } : {}) }));
}

/** ค่าตั้งต้นป๊อปสร้างโพสต์จากอัลบั้ม (ใช้ร่วม: ปุ่มในอัลบั้ม + ลากอัลบั้มลงวันในปฏิทิน) — ไฟล์ที่เลือกไว้ก่อน ไม่เลือก = ทั้งอัลบั้ม (≤50) · สินค้าแรกที่แท็ก = สินค้าหลักของโพสต์ */
export const ALBUM_POST_MAX_FILES = 50;
export function albumPostPreset(album: AlbumDetail): ContentCreatePreset {
  const pool = album.picked_asset_ids.length ? album.files.filter((f) => album.picked_asset_ids.includes(f.id)) : album.files;
  const ids = pool.slice(0, ALBUM_POST_MAX_FILES).map((f) => f.id);
  const hasVideo = pool.some((f) => f.asset_type === "video");
  const hasImage = pool.some((f) => f.asset_type !== "video");
  const p = album.products[0];
  return {
    title: album.name, platforms: album.planned_platforms,
    post_types: hasVideo && hasImage ? ["image", "video"] : hasVideo ? ["video"] : ids.length > 1 ? ["album"] : ["image"],
    ...(p ? { parent: { id: p.id, code: p.code, name: p.name, image_key: p.image_key } } : {}),
    album: { id: album.id, name: album.name, asset_ids: ids, caption: album.caption_draft, captions: album.caption_drafts },
  };
}

// ── Reference (รายการที่อยากได้ / อัลบั้ม) ──
export async function listAlbumRefs(id: string): Promise<AlbumRef[]> {
  return (await json<{ data: AlbumRef[] }>(await apiFetch(`/api/content-albums/${id}/refs`))).data ?? [];
}
/** Reference ใหม่ 1 ชิ้น (ใช้ร่วม: รายการ + คลังกลาง) */
export type NewRef = { kind: "image"; r2_key: string } | { kind: "link"; url: string; title?: string | null; thumb_url?: string | null } | { kind: "text"; body: string };
export async function addAlbumRef(id: string, ref: NewRef): Promise<void> {
  await json(await send(`/api/content-albums/${id}/refs`, "POST", ref));
}
export async function setAlbumRefNote(id: string, refId: string, note: string): Promise<void> {
  await json(await send(`/api/content-albums/${id}/refs`, "PATCH", { ref_id: refId, note }));
}
export async function removeAlbumRef(id: string, refId: string): Promise<void> {
  await json(await send(`/api/content-albums/${id}/refs?ref_id=${refId}`, "DELETE"));
}
/**
 * ลิงก์ → ข้อมูลพรีวิว (ชื่อ/รูป) ก่อนบันทึก — TikTok/Pinterest ใช้ตัวฝังกลาง (ลิงก์สั้นเปิดเป็นลิงก์เต็มให้) · อื่น ๆ ใช้พรีวิวลิงก์กลาง
 * อ่านไม่ได้ = บันทึกลิงก์เปล่า (ไม่ขวาง)
 */
export async function resolveRefLink(raw: string): Promise<{ url: string; title: string | null; thumb_url: string | null } | null> {
  const url = cleanRefUrl(raw);
  if (!url) return null;
  const p = refProvider(url);
  try {
    if (p === "tiktok" || p === "pinterest") {
      const j = await apiFetch(`/api/social-embed?url=${encodeURIComponent(url)}`).then((r) => r.json()).catch(() => null);
      const d = j?.data as { url?: string; image?: string | null } | null;
      if (d?.url) return { url: d.url, title: null, thumb_url: d.image ?? null };
    }
    const j = await apiFetch(`/api/link-preview?url=${encodeURIComponent(url)}`).then((r) => r.json()).catch(() => null);
    const d = j?.data as { title?: string | null; image?: string | null } | null;
    return { url, title: d?.title ?? null, thumb_url: d?.image ?? null };
  } catch { return { url, title: null, thumb_url: null }; }
}

// ── คลัง Reference กลาง (lib/content-ref-library · /api/content-refs) ──
export async function listRefLibrary(): Promise<LibraryRef[]> {
  return (await json<{ data: LibraryRef[] }>(await apiFetch("/api/content-refs"))).data ?? [];
}
/** ดาว: เก็บ Reference ของรายการเข้าคลัง · existed = มีในคลังแล้ว (ผูกกับชิ้นเดิม ไม่สร้างซ้ำ) */
export async function saveRefToLibrary(albumId: string, refId: string): Promise<{ id: string; existed: boolean }> {
  return (await json<{ data: { id: string; existed: boolean } }>(await send("/api/content-refs", "POST", { from_ref_id: refId, album_id: albumId }))).data;
}
export async function addLibraryRef(ref: NewRef & { tags?: string[]; brand_id?: string | null; note?: string | null }): Promise<{ id: string; existed: boolean }> {
  return (await json<{ data: { id: string; existed: boolean } }>(await send("/api/content-refs", "POST", ref))).data;
}
export async function updateLibraryRef(id: string, patch: Partial<{ note: string | null; tags: string[]; brand_id: string | null; title: string | null }>): Promise<void> {
  await json(await send("/api/content-refs", "PATCH", { id, ...patch }));
}
export async function removeLibraryRef(id: string): Promise<void> {
  await json(await send(`/api/content-refs?id=${id}`, "DELETE"));
}
/** หยิบจากคลังใส่รายการ (ชิ้นที่มีในรายการแล้วข้าม) */
export async function addRefsFromLibrary(albumId: string, libraryIds: string[]): Promise<{ added: number; skipped: number }> {
  return (await json<{ data: { added: number; skipped: number } }>(await send(`/api/content-albums/${albumId}/refs`, "POST", { library_ids: libraryIds }))).data;
}

/** โหมด prompt (ฟรี · ไม่เรียก AI): prompt + รูปของแคปชั่นอัลบั้ม ไว้คัดลอกไปวาง ChatGPT / Gemini เอง */
export async function albumCaptionPrompt(id: string, platform?: string): Promise<{ prompt: string; image_keys: string[] }> {
  return (await json<{ data: { prompt: string; image_keys: string[] } }>(await send(`/api/content-albums/${id}/ai-caption`, "POST", { prompt_only: true, extra: "", ...(platform ? { platform } : {}) }))).data;
}

/** คัดลอกส่ง ChatGPT ทีเดียวทุกช่อง: prompt รวมทุกแพลตฟอร์ม (กฎ + ความชอบ + แคปชั่นเก่า) ตอบกลับเป็นหัวข้อแพลตฟอร์ม */
export async function albumCaptionPromptAll(id: string, platforms: string[]): Promise<{ prompt: string; image_keys: string[] }> {
  return (await json<{ data: { prompt: string; image_keys: string[] } }>(await send(`/api/content-albums/${id}/ai-caption`, "POST", { prompt_only: true, extra: "", platforms }))).data;
}

// ── ค่าตั้งอัลบั้ม: กฎแคปชั่นต่อแพลตฟอร์ม + ชุดช่องทาง + ชื่ออัลบั้มถัดไป (lib/caption-platform-rules) ──
export type AlbumSettings = { rules: CaptionRules; overrides: Record<string, Partial<CaptionRule>>; presets: AlbumPreset[]; next_name?: string };
export async function getAlbumSettings(parent?: string): Promise<{ data: AlbumSettings; can_manage: boolean }> {
  return await json<{ data: AlbumSettings; can_manage: boolean }>(await apiFetch(`/api/content-albums/settings${parent ? `?parent=${encodeURIComponent(parent)}` : ""}`));
}
export async function saveAlbumSettings(patch: { rules?: Record<string, Partial<CaptionRule>>; presets?: AlbumPreset[] }): Promise<AlbumSettings> {
  return (await json<{ data: AlbumSettings }>(await send("/api/content-albums/settings", "PUT", patch))).data;
}
