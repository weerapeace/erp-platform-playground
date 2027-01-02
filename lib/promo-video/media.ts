"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — โหลดรูปสินค้า · ตรวจว่าเป็น PNG พื้นใสจริงไหม · อัดผืนภาพเป็นไฟล์วิดีโอ
 *   รูป /api/r2-image ถูกส่งต่อไปตัวเสิร์ฟรูปคนละโดเมน → ต้องโหลดแบบ crossOrigin ไม่งั้นอัดวิดีโอ/อ่านสีไม่ได้ (docs/image-worker.md)
 */
import { tr } from "@/lib/lang";
import { r2ImageUrl } from "@/lib/r2-image";

export type LoadedImage = { img: HTMLImageElement | null; transparent: boolean | null };
const cache = new Map<string, Promise<LoadedImage>>();

/** ตรวจพื้นใส: ย่อรูปลง 64×64 แล้วนับพิกเซลที่โปร่ง (>3% = พื้นใส) · อ่านไม่ได้ = null (ไม่รู้) */
export function detectTransparency(img: HTMLImageElement): boolean | null {
  try {
    const c = document.createElement("canvas"); c.width = 64; c.height = 64;
    const x = c.getContext("2d", { willReadFrequently: true });
    if (!x) return null;
    x.drawImage(img, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data;
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 240) clear++;
    return clear / (64 * 64) > 0.03;
  } catch { return null; }
}

export function loadPromoImage(key: string | null | undefined, w = 900): Promise<LoadedImage> {
  if (!key) return Promise.resolve({ img: null, transparent: null });
  const k = `${key}|${w}`;
  const hit = cache.get(k); if (hit) return hit;
  const p = new Promise<LoadedImage>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve({ img, transparent: detectTransparency(img) });
    img.onerror = () => { cache.delete(k); resolve({ img: null, transparent: null }); };
    img.src = r2ImageUrl(key, w) ?? "";
  });
  cache.set(k, p);
  return p;
}

const MIME_CANDIDATES = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
const MIME_AUDIO = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus"];
export function pickVideoMime(withAudio = false): string {
  if (typeof MediaRecorder === "undefined") return "";
  return (withAudio ? [...MIME_AUDIO, ...MIME_CANDIDATES] : MIME_CANDIDATES).find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}
export const canRecordVideo = () => typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;

/**
 * อัดวิดีโอจากผืนภาพ: เรียก draw(t) ทุกเฟรมตามเวลาจริงจนครบ duration วินาที
 *   onProgress 0..1 · signal = ยกเลิก · คืน Blob + ชนิดไฟล์ (mp4 ถ้าเบราว์เซอร์อัดได้ ไม่งั้น webm)
 */
export async function recordCanvas(
  canvas: HTMLCanvasElement, durationSec: number, draw: (t: number) => void,
  opts: { fps?: number; bitrate?: number; onProgress?: (p: number) => void; signal?: AbortSignal; audio?: { buffer: AudioBuffer; offset: number; volume: number; /** เบาลงกี่วินาทีท้ายไฟล์ (ปกติ 0.8 · เสียงพูดใช้ 0.05) */ fade?: number } | null } = {},
): Promise<{ blob: Blob; mime: string; ext: "mp4" | "webm" }> {
  const fps = opts.fps ?? 30;
  const mime = pickVideoMime(!!opts.audio);
  const stream = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(fps);
  // เพลง: เล่นผ่าน AudioContext แล้วรวมเสียงเข้าไฟล์ (ค่อย ๆ เบาลง 0.8 วิท้าย)
  let actx: AudioContext | null = null; let src: AudioBufferSourceNode | null = null;
  if (opts.audio) {
    actx = new AudioContext();
    const dest = actx.createMediaStreamDestination();
    const gain = actx.createGain();
    src = actx.createBufferSource(); src.buffer = opts.audio.buffer;
    src.connect(gain); gain.connect(dest);
    const v = opts.audio.volume, fade = opts.audio.fade ?? 0.8, now = actx.currentTime;
    gain.gain.setValueAtTime(v, now);
    gain.gain.setValueAtTime(v, now + Math.max(0, durationSec - fade));
    gain.gain.linearRampToValueAtTime(0, now + durationSec);
    dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
  }
  let rec: MediaRecorder;
  try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: opts.bitrate ?? 6_000_000, ...(opts.audio ? { audioBitsPerSecond: 160_000 } : {}) }); }
  catch (e) { stream.getTracks().forEach((track) => track.stop()); void actx?.close(); throw e; }   // อัดไม่ได้ = ปิดเสียง/ภาพที่เปิดไว้ ไม่ค้าง
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>((res) => { rec.onstop = () => res(); });
  draw(0);
  rec.start(250);
  if (src && actx && opts.audio) src.start(0, Math.max(0, opts.audio.offset));
  const t0 = performance.now();
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (opts.signal?.aborted) { reject(new DOMException("aborted", "AbortError")); return; }
      const t = (performance.now() - t0) / 1000;
      draw(Math.min(t, durationSec));
      opts.onProgress?.(Math.min(1, t / durationSec));
      if (t >= durationSec) resolve(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }).finally(() => { if (rec.state !== "inactive") rec.stop(); stream.getTracks().forEach((tr) => tr.stop()); try { src?.stop(); } catch { /* หยุดแล้ว */ } void actx?.close(); });
  await done;
  const type = rec.mimeType || mime || "video/webm";
  return { blob: new Blob(chunks, { type }), mime: type, ext: type.includes("mp4") ? "mp4" : "webm" };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/* ───────── เพลง (ระยะ 6) ───────── */
/** อ่านไฟล์เพลงในเครื่อง → ตัดเหลือ maxSec วินาที · โมโน 22 kHz · ไฟล์ WAV (เล็กพอส่งขึ้นระบบ ~2.6 MB/นาที) */
export async function prepareMusicFile(file: File, maxSec = 75): Promise<{ wav: File; buffer: AudioBuffer }> {
  const ctx = new AudioContext();
  try {
    const src = await ctx.decodeAudioData(await file.arrayBuffer());
    const rate = 22050, len = Math.min(src.duration, maxSec);
    const off = new OfflineAudioContext(1, Math.ceil(len * rate), rate);
    const n = off.createBufferSource(); n.buffer = src; n.connect(off.destination); n.start(0);
    const buffer = await off.startRendering();
    const name = file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "music";
    return { wav: new File([encodeWav(buffer)], name + ".wav", { type: "audio/wav" }), buffer };
  } finally { void ctx.close(); }
}
function encodeWav(b: AudioBuffer): ArrayBuffer {
  const d = b.getChannelData(0), n = d.length, out = new ArrayBuffer(44 + n * 2), v = new DataView(out);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return out;
}
const musicCache = new Map<string, Promise<AudioBuffer>>();
/** โหลดเพลงที่อัปไว้ (อ่านผ่านเว็บเดียวกัน · fetch ไม่ถูกส่งต่อไปตัวเสิร์ฟรูป) */
export function loadMusic(key: string): Promise<AudioBuffer> {
  const hit = musicCache.get(key); if (hit) return hit;
  const p = (async () => {
    const res = await fetch(`/api/r2-image?key=${encodeURIComponent(key)}`);
    if (!res.ok) throw new Error(tr("โหลดเพลงไม่สำเร็จ", "Couldn't load the music"));
    const ctx = new AudioContext();
    try { return await ctx.decodeAudioData(await res.arrayBuffer()); } finally { void ctx.close(); }
  })();
  p.catch(() => musicCache.delete(key));
  musicCache.set(key, p);
  return p;
}
/**
 * หาจังหวะเพลง: พลังเสียงทีละ 10 ms → จุดที่เสียงกระแทกขึ้น (onset) → เทียบตัวเองหาช่วงห่างที่ซ้ำบ่อยสุด (BPM 70-180 · ช่วงห่างแบบทศนิยม)
 * → วางตารางจังหวะ แล้ว "ดูด" แต่ละจังหวะเข้าหาเสียงกระแทกจริงที่ใกล้สุด (±50 ms) → ปรับความเร็ว/จุดเริ่มด้วยเส้นตรงที่พอดีที่สุด
 * ทดสอบ: เสียงคลิก 120 BPM → ได้ 120 · จังหวะคลาดไม่เกิน ~10 ms
 */
export function detectBeats(b: AudioBuffer): { bpm: number | null; beats: number[] } {
  const d = b.getChannelData(0), hop = Math.max(1, Math.round(b.sampleRate * 0.01)), frames = Math.floor(d.length / hop);
  if (frames < 300) return { bpm: null, beats: [] };
  const fps = b.sampleRate / hop;
  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { let e = 0; for (let i = f * hop, end = i + hop; i < end; i++) e += d[i] * d[i]; env[f] = Math.log(1e-6 + e / hop); }
  const on = new Float32Array(frames);
  for (let f = 1; f < frames; f++) on[f] = Math.max(0, env[f] - env[f - 1]);
  let mean = 0; for (let f = 0; f < frames; f++) mean += on[f]; mean /= frames;
  if (mean <= 0) return { bpm: null, beats: [] };
  const at = (x: number) => { const i = Math.floor(x), r = x - i; return i + 1 < frames ? on[i] * (1 - r) + on[i + 1] * r : 0; };
  // 1) ความเร็ว: เทียบตัวเอง (ช่วงห่างทศนิยม) · เอนเข้าหา ~120 BPM นิดหน่อย กันได้ครึ่ง/สองเท่า
  let best = 0, lag = 0;
  for (let bpm = 70; bpm <= 180; bpm += 0.25) {
    const L = (60 / bpm) * fps; let acc = 0, n = 0;
    for (let f = Math.ceil(L); f < frames; f++) { acc += on[f] * at(f - L); n++; }
    const w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 1.2, 2));
    const sc = (acc / Math.max(1, n)) * w;
    if (sc > best) { best = sc; lag = L; }
  }
  if (!lag) return { bpm: null, beats: [] };
  // 2) จุดเริ่ม: เลื่อนตารางหาแนวที่ตรงเสียงกระแทกที่สุด
  let ph0 = 0, phBest = -1;
  for (let ph = 0; ph < lag; ph += 0.5) { let acc = 0; for (let f = ph; f < frames - 1; f += lag) acc += Math.max(at(f - 1), at(f), at(f + 1)); if (acc > phBest) { phBest = acc; ph0 = ph; } }
  // 3) ดูดเข้าหาเสียงกระแทกจริง (±50 ms) แล้วหาเส้นตรงที่พอดีที่สุด (ความเร็ว + จุดเริ่ม)
  const win = Math.round(0.05 * fps), ks: number[] = [], ts: number[] = [];
  for (let k = 0, f = ph0; f < frames; k++, f = ph0 + k * lag) {
    let bi = -1, bv = mean * 2;
    for (let i = Math.max(1, Math.round(f) - win); i <= Math.min(frames - 1, Math.round(f) + win); i++) if (on[i] > bv) { bv = on[i]; bi = i; }
    if (bi >= 0) { ks.push(k); ts.push(bi); }
  }
  let a0 = ph0, per = lag;
  if (ks.length >= 4) {
    const n = ks.length, mk = ks.reduce((x, y) => x + y, 0) / n, mt = ts.reduce((x, y) => x + y, 0) / n;
    let num = 0, den = 0; for (let i = 0; i < n; i++) { num += (ks[i] - mk) * (ts[i] - mt); den += (ks[i] - mk) ** 2; }
    if (den > 0) { const p2 = num / den; if (p2 > lag * 0.9 && p2 < lag * 1.1) { per = p2; a0 = mt - p2 * mk; } }
  }
  while (a0 - per >= 0) a0 -= per;
  while (a0 < 0) a0 += per;
  const beats: number[] = [];
  for (let f = a0; f < frames && beats.length < 600; f += per) beats.push(Math.round((f / fps) * 1000) / 1000);
  return { bpm: Math.round(((60 * fps) / per) * 10) / 10, beats };
}

/** ภาพนิ่งจากคลิป (JPEG ย่อ) — ส่งให้ AI ตรวจ */
export function snapshotFrame(draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number, maxSide = 540): string {
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const ctx = c.getContext("2d"); if (!ctx) return "";
  ctx.setTransform(k, 0, 0, k, 0, 0); draw(ctx);
  return c.toDataURL("image/jpeg", 0.72);
}

/** ภาพตัวอย่างจากไฟล์ที่ผู้ใช้แนบ (คลิป = ดึง n ภาพกระจายตลอดคลิป · รูป = 1 ภาพ) → JPEG ย่อ ส่งให้ AI ดูท่า
 *  ทำในเบราว์เซอร์ทั้งหมด (ไม่อัปโหลดไฟล์คลิปขึ้นเซิร์ฟเวอร์) */
export async function framesFromFile(file: File, n = 4, maxSide = 512): Promise<string[]> {
  return (await framesWithTimes(file, n, maxSide)).frames;
}
/** เหมือน framesFromFile แต่บอกวินาทีของแต่ละภาพ + ความยาวคลิป (รูปนิ่ง = len 0) — ใช้ "ทำตามคลิปตัวอย่าง" */
export async function framesWithTimes(file: File, n = 4, maxSide = 512): Promise<{ frames: string[]; times: number[]; len: number }> {
  const url = URL.createObjectURL(file);
  const shot = (src: CanvasImageSource, w: number, h: number) => snapshotFrame((ctx) => ctx.drawImage(src, 0, 0, w, h), w, h, maxSide);
  try {
    if (file.type.startsWith("image/")) {
      const img = new Image(); img.src = url; await img.decode();
      return { frames: [shot(img, img.naturalWidth, img.naturalHeight)], times: [0], len: 0 };
    }
    if (!file.type.startsWith("video/")) return { frames: [], times: [], len: 0 };
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error(tr("เปิดคลิปไม่ได้", "Could not open the clip"))); setTimeout(() => bad(new Error(tr("เปิดคลิปไม่ทัน", "The clip took too long to open"))), 15000); });
    const d = isFinite(v.duration) && v.duration > 0 ? v.duration : 1;
    const out: string[] = []; const times: number[] = [];
    for (let i = 0; i < n; i++) {
      const at = Math.min(d - 0.05, (d * (i + 0.5)) / n);
      await new Promise<void>((ok) => { v.onseeked = () => ok(); v.currentTime = Math.max(0, at); setTimeout(ok, 4000); });
      const f = shot(v, v.videoWidth, v.videoHeight); if (f) { out.push(f); times.push(Math.round(at * 10) / 10); }
    }
    return { frames: out, times, len: d };
  } finally { URL.revokeObjectURL(url); }
}
