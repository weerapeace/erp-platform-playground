/// <reference lib="webworker" />
/**
 * Web Worker: แปลงรูปเป็นเส้น (traceRaster) เบื้องหลัง — หน้าจอไม่กระตุกระหว่างแปลง · ยกเลิก = หน้าเว็บปิด worker ทิ้ง
 *   รับ { id, img, s } → ส่ง { id, progress: { msg, pct } } ระหว่างทาง → { id, result } หรือ { id, error, retryMain? }
 *   retryMain = โหลดตัวแปลงใน Worker ไม่ได้ → หน้าเว็บแปลงเองแทน
 * เรียกผ่าน lib/vector-editor/trace-run.ts (traceInBackground) — ห้ามสร้าง Worker ตรงจากหน้า
 */
import { traceRaster, type TraceSettings } from "./trace-color";
import type { RawImage } from "./trace";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (e: MessageEvent<{ id: number; img: RawImage; s: TraceSettings }>) => {
  const { id, img, s } = e.data;
  try {
    const result = await traceRaster(img, s, (msg, pct) => ctx.postMessage({ id, progress: { msg, pct } }));
    ctx.postMessage({ id, result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    ctx.postMessage({ id, error: msg, retryMain: /^โหลดตัวแปลง/.test(msg) });
  }
};
