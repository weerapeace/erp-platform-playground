"use client";

/** 🎀 ทำไฟล์: ภาพเคลื่อนไหวพื้นใส (WebP วนได้ ไม่กระตุก) · วิดีโอ MP4 (ต้องมีสีพื้น) */
import { tr } from "@/lib/lang";
import { recordCanvas } from "@/lib/promo-video/media";
import { Mascot, type MascotPose } from "@/lib/mascot/engine";
import type { MascotDoc } from "@/lib/mascot/rig";
import { animatedWebp } from "@/lib/mascot/webp";
import { buildLook, mk, toBlob } from "./pictures";

const LEN: Record<MascotPose, number> = { wave: 2.6, wink: 0.9, shake: 1.7, jump: 1.6 };
export const clipSeconds = (poses: MascotPose[], speed: number) => (poses.reduce((a, p) => a + LEN[p], 0.8) || 0.8) / speed;
type Opts = { poses: MascotPose[]; height: number; bg: string; signal: AbortSignal; onProgress: (p: number) => void };

async function prepare(doc: MascotDoc, o: Opts) {
  const b = await buildLook(doc), cv = mk(1, 1), m = new Mascot(cv, b.data, b.rig, doc.play, b.pad);
  try { await m.ready; } catch { throw new Error(tr("เครื่องนี้ทำไฟล์ไม่ได้ ลองเปิดด้วย Chrome", "This device can't make the file. Try Chrome")); }
  // ขนาดคู่ (ตัวเข้ารหัสวิดีโอต้องการ)
  const h = Math.round(o.height / 2) * 2, w = Math.round((h * m.w) / m.h / 2) * 2, speed = doc.play.speed, D = clipSeconds(o.poses, speed) * speed;
  let at = 0.4; const plan = o.poses.map((p) => { const x = { p, at, done: false }; at += LEN[p]; return x; });
  m.nextBlink = Infinity;
  const draw = (sec: number) => {
    const t = Math.min(D, sec * speed); m.t = t;
    for (const x of plan) if (!x.done && t >= x.at) { x.done = true; m.go(x.p); }
    m.idle = Math.max(0, Math.min(1, t / 0.6, (D - t) / 0.6)); // เริ่ม-จบท่าเดียวกัน = วนแล้วไม่สะดุด
    m.render(t, [w, h]);
  };
  return { m, cv, w, h, sec: D / speed, draw };
}
export async function makeWebp(doc: MascotDoc, o: Opts): Promise<Blob> {
  const { m, cv, w, h, sec, draw } = await prepare(doc, o), fps = 20, n = Math.round(sec * fps), frames: Uint8Array[] = [];
  try {
    for (let i = 0; i < n; i++) {
      if (o.signal.aborted) throw new DOMException("abort", "AbortError");
      draw(i / fps);
      const b = await toBlob(cv, "image/webp", 0.82);
      if (b.type !== "image/webp") throw new Error(tr("เบราว์เซอร์นี้ทำไฟล์พื้นใสไม่ได้ ลองเปิดด้วย Chrome", "This browser can't make transparent files. Try Chrome"));
      frames.push(new Uint8Array(await b.arrayBuffer())); o.onProgress((i + 1) / n);
    }
  } finally { m.destroy(); }
  return new Blob([animatedWebp(frames, w, h, 1000 / fps) as BlobPart], { type: "image/webp" });
}
export async function makeVideo(doc: MascotDoc, o: Opts) {
  const { m, cv, w, h, sec, draw } = await prepare(doc, o), out = mk(w, h), g = out.getContext("2d")!;
  // อัดตามเวลาจริง: หน้าถูกซ่อน = ภาพไม่เดิน ได้วิดีโอขาด → หยุดแล้วบอก ไม่ส่งไฟล์เสีย
  const stop = new AbortController(), end = () => stop.abort(), hide = () => { if (document.hidden) end(); };
  o.signal.addEventListener("abort", end); document.addEventListener("visibilitychange", hide); hide();
  try {
    return await recordCanvas(out, sec, (t) => { draw(t); g.fillStyle = o.bg; g.fillRect(0, 0, w, h); g.drawImage(cv, 0, 0); }, { fps: 30, bitrate: 8_000_000, onProgress: o.onProgress, signal: stop.signal });
  } catch (e) {
    if (stop.signal.aborted && !o.signal.aborted) throw new Error(tr("อัดไม่ครบเพราะสลับไปหน้าอื่น เปิดหน้านี้ค้างไว้แล้วกดทำใหม่", "Recording was cut short because you left the page. Keep it in view and try again"));
    throw e;
  } finally { o.signal.removeEventListener("abort", end); document.removeEventListener("visibilitychange", hide); m.destroy(); }
}
