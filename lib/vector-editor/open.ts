/**
 * Vector Editor — เปิดไฟล์จาก Drive ในเบราว์เซอร์ (ฝั่งหน้าเว็บเท่านั้น)
 *   1) โหลดไฟล์ทีละชิ้น ≤ 3.5 MB ผ่าน /api/vector-files/[id]/file?as=raw&range= (เซิร์ฟเวอร์ Vercel ตอบได้ ~4.5 MB ต่อครั้ง · ไฟล์ 200 MB ก็โหลดได้)
 *   2) แปลงใน Web Worker (import.worker.ts) พร้อมแจ้งความคืบหน้า · Worker ใช้ไม่ได้ → แปลงในหน้าแทน (ช้ากว่าแต่ยังเปิดได้)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { apiFetch } from "@/lib/api";
import { importVectorBytes, type ImportOptions, type VectorImportDoc } from "./import";
import type { VectorKind } from "./shared";

export const VECTOR_CHUNK_BYTES = 3.5 * 1024 * 1024;
export type OpenProgress = (step: string, pct: number) => void;

/** โหลดไฟล์ทั้งไฟล์ทีละชิ้น → bytes · onProgress เป็น % ของการโหลด */
export async function downloadVectorVersion(fileId: string, versionId: string, sizeHint: number | null, onProgress?: (loaded: number, total: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let total = sizeHint && sizeHint > 0 ? sizeHint : 0, loaded = 0;
  for (let guard = 0; guard < 200; guard++) {
    const end = loaded + VECTOR_CHUNK_BYTES - 1;
    const res = await apiFetch(`/api/vector-files/${fileId}/file?as=raw&v=${versionId}&range=${loaded}-${end}`, { signal });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || `โหลดไฟล์จาก Drive ไม่สำเร็จ (HTTP ${res.status})`);
    }
    const t = Number(res.headers.get("x-total-size"));
    if (t > 0) total = t;
    const buf = new Uint8Array(await res.arrayBuffer());
    parts.push(buf); loaded += buf.length;
    onProgress?.(loaded, total || loaded);
    if (!buf.length || (total && loaded >= total) || buf.length < VECTOR_CHUNK_BYTES) break;
  }
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(loaded); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

let seq = 0;
function inWorker(bytes: Uint8Array, kind: VectorKind, opts: Omit<ImportOptions, "onProgress">, onProgress?: OpenProgress): Promise<VectorImportDoc> {
  return new Promise((resolve, reject) => {
    let w: Worker;
    try { w = new Worker(new URL("./import.worker.ts", import.meta.url)); }
    catch { reject(Object.assign(new Error("worker"), { retryMain: true })); return; }
    const id = ++seq;
    w.onmessage = (e: MessageEvent<{ id: number; progress?: { step: string; pct: number }; doc?: VectorImportDoc; error?: string; retryMain?: boolean }>) => {
      if (e.data.id !== id) return;
      if (e.data.progress) { onProgress?.(e.data.progress.step, e.data.progress.pct); return; }
      w.terminate();
      if (e.data.doc) resolve(e.data.doc);
      else reject(Object.assign(new Error(e.data.error || "เปิดไฟล์ไม่สำเร็จ"), { retryMain: !!e.data.retryMain }));
    };
    w.onerror = () => { w.terminate(); reject(Object.assign(new Error("worker"), { retryMain: true })); };
    // ส่งสำเนา (ต้นฉบับยังใช้ซ้ำได้ เช่น เปลี่ยนหน่วย DXF แล้วแปลงใหม่)
    w.postMessage({ id, bytes: bytes.slice(), kind, opts });
  });
}

/** แปลง bytes → เอกสาร (Worker ก่อน ถ้าไม่ได้ทำในหน้า) */
export async function openVectorBytes(bytes: Uint8Array, kind: VectorKind, opts: Omit<ImportOptions, "onProgress"> = {}, onProgress?: OpenProgress): Promise<VectorImportDoc> {
  try { return await inWorker(bytes, kind, opts, onProgress); }
  catch (e) {
    if (!(e as { retryMain?: boolean }).retryMain) throw e;
    onProgress?.("แปลงในหน้าเว็บ (เบราว์เซอร์นี้ใช้ตัวช่วยเบื้องหลังไม่ได้)", 5);
    return importVectorBytes(bytes, kind, { ...opts, onProgress });
  }
}

/** รูปฝัง → URL ชั่วคราวสำหรับแสดง (ต้อง revoke เมื่อเลิกใช้) */
export function imageObjectUrls(doc: VectorImportDoc): Map<string, string> {
  const m = new Map<string, string>();
  for (const im of doc.images) m.set(im.id, URL.createObjectURL(new Blob([im.bytes as Uint8Array<ArrayBuffer>], { type: im.mime })));
  return m;
}
