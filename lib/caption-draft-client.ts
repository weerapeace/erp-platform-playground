/**
 * ✨ "ให้ AI ร่าง" แคปชั่น — ตัวเรียกฝั่งหน้าจอ (ของกลาง · ใช้ได้ทั้งลิ้นชักโพสต์และปฏิทิน)
 *
 *   draftOne(contentId, opts)          → ผลร่าง (ไม่บันทึก — ลิ้นชักใส่ช่องให้ ผู้ใช้กดบันทึกเอง)
 *   bulkDraftCaptions(ids, opts)       → สั่งหลายโพสต์ (บันทึกลงให้เลย · ทีละโพสต์ · รายงานสำเร็จ/ไม่สำเร็จ · คืนข้อมูลย้อนกลับ)
 *   undoBulkDraft(undo)                → ย้อนกลับทั้งชุดที่ bulkDraftCaptions เขียนไป
 *   fetchCaptionWarnings(ids)          → ป้ายเตือนของหลายโพสต์ (ปฏิทิน: hasCaptionIssue(w[id]) = ขึ้นจุดแดง)
 *   generateHashtagsFor / shortenFor   → ปุ่มบนการ์ด
 *
 * ตัวอย่างในปฏิทิน:
 *   const w = await fetchCaptionWarnings(items.map((x) => x.id));
 *   {hasCaptionIssue(w[item.id]) && <span className="h-2 w-2 rounded-full bg-rose-500" title={captionIssueText(w[item.id])} />}
 *   const r = await bulkDraftCaptions(selectedIds, { onProgress: (done, total) => … });
 *   toast(`ร่างแล้ว ${r.ok.length} · ไม่สำเร็จ ${r.failed.length}`, { action: { label: "ย้อนกลับ", onClick: () => undoBulkDraft(r.undo) } });
 */
import { apiFetch } from "@/lib/api";
import type { CaptionIssues, DraftResult, DraftSettings } from "@/lib/caption-draft";
export { hasCaptionIssue, captionIssueText, captionIssues } from "@/lib/caption-draft";
export type { CaptionIssues } from "@/lib/caption-draft";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await apiFetch(url, init);
  const j = await r.json().catch(() => ({ error: "ระบบตอบกลับไม่ถูกต้อง" }));
  if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
  return j.data as T;
}
const post = <T,>(url: string, body: unknown) => call<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export type DraftResponse = { results: DraftResult[]; template: string | null; images: number; before?: { platform: string; caption: string; hashtags: string }[]; est_thb?: number; quota?: { remaining: number | null; limit: number | null } };

export function draftOne(contentId: string, opts: { platforms?: string[]; settings?: DraftSettings; extra?: string; apply?: boolean } = {}): Promise<DraftResponse> {
  return post<DraftResponse>("/api/ai/caption-draft", { op: "draft", content_id: contentId, ...opts });
}
export function generateHashtagsFor(contentId: string, platform: string, caption: string, settings?: DraftSettings): Promise<{ hashtags: string[] }> {
  return post("/api/ai/caption-draft", { op: "hashtags", content_id: contentId, platform, caption, settings });
}
export function shortenFor(contentId: string, platform: string, text: string, max: number): Promise<{ caption: string }> {
  return post("/api/ai/caption-draft", { op: "shorten", content_id: contentId, platform, text, max });
}

export type BulkUndo = { content_id: string; before: { platform: string; caption: string; hashtags: string }[] }[];
export type BulkResult = { ok: { content_id: string; written: number; skipped: number }[]; failed: { content_id: string; error: string }[]; undo: BulkUndo };

/** สั่ง AI ร่างหลายโพสต์ — บันทึกลงให้เลย (ไม่มีฟอร์มให้กด) · ทีละโพสต์ (กันโควตา/งบพุ่ง) · ใช้ตั้งค่าของโพสต์ → แบรนด์ */
export async function bulkDraftCaptions(contentIds: string[], opts: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {}): Promise<BulkResult> {
  const ids = [...new Set(contentIds)];
  const out: BulkResult = { ok: [], failed: [], undo: [] };
  for (let i = 0; i < ids.length; i++) {
    if (opts.signal?.aborted) break;
    try {
      const r = await draftOne(ids[i], { apply: true });
      out.ok.push({ content_id: ids[i], written: r.before?.length ?? 0, skipped: r.results.filter((x) => x.skipped).length });
      if (r.before?.length) out.undo.push({ content_id: ids[i], before: r.before });
    } catch (e) {
      out.failed.push({ content_id: ids[i], error: (e as Error).message });
    }
    opts.onProgress?.(i + 1, ids.length);
  }
  return out;
}
export async function undoBulkDraft(undo: BulkUndo): Promise<number> {
  let n = 0;
  for (const u of undo) { try { const r = await post<{ restored: number }>("/api/ai/caption-draft", { op: "restore", content_id: u.content_id, before: u.before }); n += r.restored; } catch { /* ข้ามใบที่ย้อนไม่ได้ */ } }
  return n;
}

export function fetchCaptionWarnings(contentIds: string[]): Promise<Record<string, CaptionIssues>> {
  const ids = [...new Set(contentIds)].slice(0, 60);
  if (!ids.length) return Promise.resolve({});
  return call<Record<string, CaptionIssues>>(`/api/creative-content/caption-warnings?ids=${ids.join(",")}`);
}
