/**
 * แปลงรูปเป็นเส้นเบื้องหลัง (Web Worker) + ยกเลิกได้ — ใช้จากหน้าเว็บแทนการเรียก traceRaster ตรง (งานหนัก หน้าจอจะกระตุก)
 *   const job = traceInBackground(img, settings, (msg, pct) => …); job.cancel(); await job.promise
 *   ยกเลิก → promise ถูกปฏิเสธด้วย TraceCancelled (เช็กด้วย isTraceCancelled) · worker ถูกปิดทิ้ง งานหยุดทันที
 *   เบราว์เซอร์ที่ใช้ worker ไม่ได้ / โหลดตัวแปลงใน worker ไม่ได้ → แปลงในหน้าแทน (ยกเลิกได้แค่ทิ้งผล)
 * ตัวแปลงจริง = traceRaster ใน lib/vector-editor/trace-color.ts (ลายเซ็นคงที่ — ตัวแก้ไขเรียกตรงได้)
 * ใช้ที่: app/design/vector/trace
 */
import { traceRaster, type TraceResult, type TraceSettings } from "./trace-color";
import type { RawImage } from "./trace";

export class TraceCancelled extends Error { constructor() { super("ยกเลิกการแปลงแล้ว"); this.name = "TraceCancelled"; } }
export const isTraceCancelled = (e: unknown) => e instanceof TraceCancelled;

export type TraceJob = { promise: Promise<TraceResult>; cancel: () => void };

let seq = 0;
export function traceInBackground(img: RawImage, s: TraceSettings, onStep?: (msg: string, pct: number) => void): TraceJob {
  let cancelled = false;
  let w: Worker | null = null;
  let rejectFn: ((e: unknown) => void) | null = null;
  const onMain = () => traceRaster(img, s, (m, p) => { if (!cancelled) onStep?.(m, p); }).then((r) => { if (cancelled) throw new TraceCancelled(); return r; });
  const promise = new Promise<TraceResult>((resolve, reject) => {
    rejectFn = reject;
    try { w = new Worker(new URL("./trace.worker.ts", import.meta.url)); }
    catch { onMain().then(resolve, reject); return; }
    const id = ++seq;
    const fallback = () => { w?.terminate(); w = null; if (cancelled) return; onStep?.("แปลงในหน้าเว็บ (เบราว์เซอร์นี้ใช้ตัวช่วยเบื้องหลังไม่ได้)", 5); onMain().then(resolve, reject); };
    w.onmessage = (e: MessageEvent<{ id: number; progress?: { msg: string; pct: number }; result?: TraceResult; error?: string; retryMain?: boolean }>) => {
      if (e.data.id !== id || cancelled) return;
      if (e.data.progress) { onStep?.(e.data.progress.msg, e.data.progress.pct); return; }
      if (e.data.retryMain) { fallback(); return; }
      w?.terminate(); w = null;
      if (e.data.result) resolve(e.data.result); else reject(new Error(e.data.error || "แปลงไม่สำเร็จ"));
    };
    w.onerror = (ev) => { ev.preventDefault?.(); fallback(); };
    // ส่งสำเนา — รูปต้นฉบับในหน้ายังใช้ต่อ (ปรับค่าแล้วแปลงใหม่)
    w.postMessage({ id, img: { width: img.width, height: img.height, data: img.data.slice() }, s });
  });
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    w?.terminate(); w = null;
    rejectFn?.(new TraceCancelled());
  };
  return { promise, cancel };
}
