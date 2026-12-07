/// <reference lib="webworker" />
/**
 * Web Worker: เปิด/แปลงไฟล์ Vector โดยไม่ทำให้หน้าเว็บค้าง (สเปกข้อ 1 + 13)
 *   รับ { id, bytes, kind, opts } → ส่ง { id, progress: { step, pct } } ระหว่างทาง → { id, doc } หรือ { id, error, retryMain? }
 *   retryMain = โหลดตัวแปลงใน Worker ไม่ได้ (เบราว์เซอร์เก่า) → หน้าเว็บลองแปลงเองแทน
 * เรียกผ่าน lib/vector-editor/open.ts (openVectorBytes) — ห้ามสร้าง Worker ตรงจากหน้า
 */
import { importVectorBytes, type ImportOptions } from "./import";
import type { VectorKind } from "./shared";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (e: MessageEvent<{ id: number; bytes: Uint8Array; kind: VectorKind; opts: Omit<ImportOptions, "onProgress"> }>) => {
  const { id, bytes, kind, opts } = e.data;
  try {
    const doc = await importVectorBytes(bytes, kind, { ...opts, onProgress: (step, pct) => ctx.postMessage({ id, progress: { step, pct } }) });
    ctx.postMessage({ id, doc }, doc.images.map((im) => im.bytes.buffer as ArrayBuffer).filter((b, i, A) => A.indexOf(b) === i && b !== bytes.buffer));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    ctx.postMessage({ id, error: msg, retryMain: /^โหลดตัวแปลง/.test(msg) });
  }
};
