"use client";
/**
 * Vector Editor — เปิดไฟล์จากที่อื่นในระบบ (เซสชัน 1b · ทะเบียน lib/open-with · ปุ่ม components/open-with)
 *   1) เคยเปิดไฟล์นี้แล้ว → คืนงานเดิมทันที (ไม่สร้างซ้ำ)
 *   2) ไฟล์ Drive → ให้เซิร์ฟเวอร์ทำสำเนาฝั่ง Google (ไฟล์ใหญ่ก็เร็ว ไม่ผ่านเครื่อง)
 *   3) ไฟล์ที่โหลดได้ (ไฟล์แนบเอกสาร · คลังรูป) → โหลดในเบราว์เซอร์ (มี %) → ตรวจหัวไฟล์ → อัปเข้า "ต้นฉบับ" ของคลัง (ล็อก)
 *   ไฟล์ต้นทางไม่ถูกแก้ทุกกรณี · ผลลัพธ์ = id งานในคลัง → เปิด /design/vector/<id>
 */
import { apiFetch } from "@/lib/api";
import { r2ReadableUrl } from "@/lib/r2-image";
import { sourceKeyOf, type OpenWithOrigin, type OpenWithSource } from "@/lib/open-with";
import { uploadVectorBlob } from "@/lib/vector-editor/client";
import { AI_NOT_PDF_MESSAGE_SHORT, MIME_OF, sniffProblem, sniffVectorKind, vectorFileProblem, vectorKindOf } from "@/lib/vector-editor/shared";

export type OpenFromProgress = { step: string; pct: number | null };

async function call<T>(body: unknown): Promise<T> {
  const res = await apiFetch("/api/vector-files/from-source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j.data as T;
}

/** โหลดไฟล์พร้อม % (ลิงก์รูป R2 ไปตัวเสิร์ฟรูปตรงก่อน · ล้ม = ผ่านแอป) */
async function downloadWithProgress(url: string, onPct: (pct: number | null) => void, signal?: AbortSignal): Promise<Uint8Array> {
  const tryFetch = async (u: string, cross: boolean) => fetch(u, cross ? { mode: "cors", credentials: "omit", signal } : { signal });
  const direct = r2ReadableUrl(url);
  let res: Response | null = null;
  if (direct !== url) { try { res = await tryFetch(direct, true); if (!res.ok) res = null; } catch (e) { if ((e as Error).name === "AbortError") throw e; res = null; } }
  res ??= url.startsWith("/") ? await apiFetch(url, { signal }) : await tryFetch(url, false);
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "ไม่มีสิทธิ์ดูไฟล์ต้นทางนี้" : `โหลดไฟล์ต้นทางไม่ได้ (HTTP ${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  if (!res.body) { const b = new Uint8Array(await res.arrayBuffer()); onPct(100); return b; }
  const reader = res.body.getReader();
  const parts: Uint8Array[] = []; let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); loaded += value.length;
    onPct(total ? Math.min(99, Math.round((loaded / total) * 100)) : null);
  }
  const out = new Uint8Array(loaded); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  onPct(100);
  return out;
}

/**
 * เปิดไฟล์ต้นทางเข้าคลัง Vector → { id, reused, warning? }
 *   name = ชื่อไฟล์ (ใช้ตั้งชื่องาน + รู้ชนิด) · size = ขนาด (ไม่รู้ = null) · ล้ม = throw Error ภาษาคน
 */
export async function openSourceInVector(
  src: OpenWithSource, file: { name: string; size?: number | null }, origin: OpenWithOrigin,
  onProgress: (p: OpenFromProgress) => void, signal?: AbortSignal,
): Promise<{ id: string; reused: boolean; warning?: string }> {
  const key = sourceKeyOf(src);
  if (!key) throw new Error("ไฟล์นี้ไม่มีที่อยู่ที่ระบบจำได้ — เปิดใน Vector Editor ไม่ได้");
  const problem = vectorFileProblem(file.name, file.size ?? 1);
  if (problem) throw new Error(problem);
  const originBody = { origin_label: origin.label ?? null, origin_href: origin.href ?? null, so_order_id: origin.soOrderId ?? null, customer_id: origin.customerId ?? null };

  onProgress({ step: "ตรวจว่าเคยเปิดไฟล์นี้แล้วไหม", pct: null });
  const found = await call<{ id: string } | null>({ action: "lookup", source_key: key });
  if (found) return { id: found.id, reused: true };

  if (src.type === "drive") {
    onProgress({ step: "ทำสำเนาเข้าคลัง Vector (ใน Google Drive)", pct: null });
    return call<{ id: string; reused: boolean }>({ action: "copy-drive", drive_file_id: src.driveFileId, ...originBody });
  }

  onProgress({ step: "โหลดไฟล์ต้นทาง", pct: 0 });
  const bytes = await downloadWithProgress(src.url, (pct) => onProgress({ step: "โหลดไฟล์ต้นทาง", pct }), signal);
  if (!bytes.length) throw new Error("ไฟล์ต้นทางว่าง (0 ไบต์)");
  const kind = vectorKindOf(file.name)!;
  const sp = sniffProblem(file.name, sniffVectorKind(bytes.subarray(0, 1024)));
  if (sp?.level === "error") throw new Error(sp.message);
  const warning = kind === "ai" && sp ? `${sp.message} · ${AI_NOT_PDF_MESSAGE_SHORT}` : sp?.message;
  const blob = new File([bytes as Uint8Array<ArrayBuffer>], file.name, { type: MIME_OF[kind] });
  onProgress({ step: "เก็บสำเนาเข้าคลัง Vector (ต้นฉบับ · ล็อก)", pct: 0 });
  const row = await uploadVectorBlob(blob, { kind: "original", soOrderId: origin.soOrderId ?? null, customerId: origin.customerId ?? null, source: { key, label: origin.label ?? null, href: origin.href ?? null } },
    (pct) => onProgress({ step: "เก็บสำเนาเข้าคลัง Vector (ต้นฉบับ · ล็อก)", pct }));
  return { id: row.id, reused: false, warning };
}
