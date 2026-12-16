/* 🧽 ยางลบ AI LaMa (ของกลาง ตัวแต่งรูปกลาง · lib/lama-eraser.ts เรียกใช้)
 * ทำงานใน Web Worker → หน้าเว็บไม่ค้างระหว่าง AI คิด (~12 วิ บน CPU แกนเดียว · ~4-5 วิ ถ้าหน้า cross-origin isolated)
 * โมเดล LaMa (Apache-2.0 · 208MB) โหลดครั้งแรกแล้วจำใน Cache ของเบราว์เซอร์ · รูปไม่ถูกส่งออกไปไหน
 * LaMa บน WebGPU พัง (FFT) → ใช้ wasm (CPU) เสมอ · ตรรกะเดียวกับหน้าทดสอบ public/lab/eraser-test.html
 * ข้อความเข้า: { id, url, size, img: Float32Array[3*512*512] 0..1, mask: Float32Array[512*512] 1=ลบ }
 * ข้อความออก: { id, kind: "progress", stage: "download"|"prepare"|"run", pct? } · { id, kind: "done", out: Float32Array[3*512*512] 0..255 } · { id, kind: "error", message }
 */
/* global ort */
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
const S = 512;
let session = null, sessionUrl = null;

function loadOrt() {
  if (self.ort) return;
  importScripts(ORT + "ort.wasm.min.js");
  ort.env.wasm.wasmPaths = ORT;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;
}

async function fetchModel(url, size, onPct) {
  let cache = null;
  try { cache = await caches.open("erp-eraser-models-v1"); const hit = await cache.match(url); if (hit) { onPct(100); return new Uint8Array(await hit.arrayBuffer()); } } catch (e) { /* ไม่มี Cache API */ }
  const res = await fetch(url);
  if (!res.ok) throw new Error("download " + res.status);
  const total = +res.headers.get("content-length") || size;
  const reader = res.body.getReader();
  let buf = new Uint8Array(total), got = 0, last = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > buf.length) { const nb = new Uint8Array(Math.max(buf.length * 2, got + value.length)); nb.set(buf); buf = nb; }
    buf.set(value, got); got += value.length;
    const p = Math.round((got / total) * 100);
    if (p !== last) { last = p; onPct(Math.min(100, p)); }
  }
  const out = got === buf.length ? buf : buf.slice(0, got);
  try { if (cache) await cache.put(url, new Response(out)); } catch (e) { /* ที่เก็บเต็ม = ครั้งหน้าโหลดใหม่ */ }
  return out;
}

self.onmessage = async (ev) => {
  const { id, url, size, img, mask } = ev.data || {};
  const post = (m, tr) => self.postMessage(Object.assign({ id }, m), tr || []);
  try {
    loadOrt();
    if (!session || sessionUrl !== url) {
      const bytes = await fetchModel(url, size, (pct) => post({ kind: "progress", stage: "download", pct }));
      post({ kind: "progress", stage: "prepare" });
      session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
      sessionUrl = url;
    }
    post({ kind: "progress", stage: "run" });
    const r = await session.run({ image: new ort.Tensor("float32", img, [1, 3, S, S]), mask: new ort.Tensor("float32", mask, [1, 1, S, S]) });
    const out = Float32Array.from(r[session.outputNames[0]].data);
    post({ kind: "done", out }, [out.buffer]);
  } catch (e) {
    post({ kind: "error", message: (e && e.message ? e.message : String(e)).slice(0, 160) });
  }
};
