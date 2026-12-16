/* 🧠 ตัวรันโมเดล AI ภาพในเบราว์เซอร์ (ของกลาง · lib/onnx-run.ts เรียกใช้)
 * ทำงานใน Web Worker → หน้าเว็บไม่ค้างระหว่าง AI คิด · รูปไม่ถูกส่งออกไปไหน · ฟรี
 * ใช้กับ: ลบพื้นหลัง BiRefNet (lib/remove-bg) · ขยายรูป AI (ตัวแต่งรูปกลาง)
 * โมเดลโหลดจาก R2 ของเรา ครั้งแรกแล้วจำใน Cache ของเบราว์เซอร์ (ชื่อ cache เดียวกับยางลบ LaMa)
 * ลองการ์ดจอ (WebGPU) ก่อน · ไม่มี/พัง = CPU (wasm) อัตโนมัติ · ผู้เรียกบังคับ wasm ได้ (eps)
 * ข้อความเข้า: { id, url, size, eps: ["webgpu","wasm"], inputs: [{ data: Float32Array, dims: number[] }] } (เรียงตามช่องรับของโมเดล)
 * ข้อความออก: { id, kind: "progress", stage: "download"|"prepare"|"run", pct? } · { id, kind: "done", ep, outputs: [{ data, dims }] } · { id, kind: "error", message }
 */
/* global ort */
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const sessions = new Map();   // url|ep → session
const bytesOf = new Map();    // url → Uint8Array (สร้าง session ใหม่ตอนสลับ ep ไม่ต้องโหลดซ้ำ)

function loadOrt() {
  if (self.ort) return;
  importScripts(ORT + "ort.webgpu.min.js");   // ชุดนี้มีทั้ง WebGPU และ wasm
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

async function sessionFor(url, size, ep, post) {
  const k = url + "|" + ep;
  if (sessions.has(k)) return sessions.get(k);
  let bytes = bytesOf.get(url);
  if (!bytes) { bytes = await fetchModel(url, size, (pct) => post({ kind: "progress", stage: "download", pct })); bytesOf.set(url, bytes); }
  post({ kind: "progress", stage: "prepare" });
  // CPU: ไม่จองหน่วยความจำล่วงหน้า (โมเดลใหญ่ที่ 1024px เกินหน่วยความจำ wasm ได้)
  const s = await ort.InferenceSession.create(bytes, ep === "wasm" ? { executionProviders: [ep], enableCpuMemArena: false, enableMemPattern: false } : { executionProviders: [ep] });
  sessions.set(k, s);
  return s;
}

self.onmessage = async (ev) => {
  const { id, url, size, eps, inputs } = ev.data || {};
  const post = (m, tr) => self.postMessage(Object.assign({ id }, m), tr || []);
  try {
    loadOrt();
    const list = (eps && eps.length ? eps : ["webgpu", "wasm"]).filter((e) => e !== "webgpu" || !!(self.navigator && navigator.gpu));
    const errs = [];
    for (const ep of list) {
      try {
        const s = await sessionFor(url, size, ep, post);
        post({ kind: "progress", stage: "run" });
        const feeds = {};
        s.inputNames.forEach((n, i) => { feeds[n] = new ort.Tensor("float32", inputs[i].data, inputs[i].dims); });
        const r = await s.run(feeds);
        const outputs = s.outputNames.map((n) => ({ data: Float32Array.from(r[n].data), dims: Array.from(r[n].dims) }));
        post({ kind: "done", ep, outputs }, outputs.map((o) => o.data.buffer));
        return;
      } catch (e) { errs.push(ep + ": " + (e && e.message ? e.message : String(e)).replace(/^.*ERROR_MESSAGE: /, "").slice(-300)); sessions.delete(url + "|" + ep); }
    }
    throw new Error(errs.join(" · ") || "no backend");
  } catch (e) {
    post({ kind: "error", message: (e && e.message ? e.message : String(e)).slice(0, 900) });
  }
};
