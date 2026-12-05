/**
 * 🧵 มุมมองนูน 3D (ชุด Q · 2026-12-05) — แสง/เงาตามความหนาด้ายจริง แบบโปรแกรมช่าง
 *   วิธี: วาดฝีเข็มทุกเส้นเป็นสีขาวจาง ๆ ซ้อนกัน (ยิ่งปักทับ/มีฝีรองพื้นมาก ยิ่งหนา = สูง) → เบลอนิดหน่อย = ผิวด้ายนูน
 *     → คิดความลาดของผิวทีละจุด แสงมาจากซ้ายบน: ด้านที่หันหาแสงสว่างขึ้น ด้านหลังมืดลง + เงาตกบนผ้าขวาล่าง
 *   วาดทับภาพด้ายจริง (drawPlan real) ที่วาดไว้แล้วในแคนวาสเดียวกัน · ดูอย่างเดียว ไม่แก้งาน
 *   ความหนาด้ายมาจากแผนฝีเข็มตัวเดียวกับไฟล์ .DST (buildPlan) — ถมถี่/มีฝีรองพื้น = นูนกว่าจริง ๆ
 */
import type { EmbPlan } from "@/lib/embroidery";

/** ภาพใหญ่เกินนี้ (พิกเซล) คิดที่ความละเอียดต่ำลงแล้วขยาย ให้ซูม/เลื่อนยังลื่น */
const MAX_PX = 1_300_000;

export function drawRelief(g: CanvasRenderingContext2D, plan: EmbPlan, k: number, ox: number, oy: number, end: number, W: number, H: number) {
  const f = Math.min(1, Math.sqrt(MAX_PX / Math.max(1, W * H)));
  const w = Math.max(1, Math.round(W * f)), h = Math.max(1, Math.round(H * f));
  const kk = k * f;
  const lw = Math.max(0.8, 0.45 * kk);
  // 1) แผนที่ความหนา
  const hc = document.createElement("canvas"); hc.width = w; hc.height = h;
  const hg = hc.getContext("2d", { willReadFrequently: true }); if (!hg) return;
  hg.globalCompositeOperation = "lighter"; hg.strokeStyle = "rgba(255,255,255,0.32)"; hg.lineWidth = lw; hg.lineCap = "round";
  hg.beginPath();
  let px = 0, py = 0, n = 0;
  for (let i = 0; i < end; i++) {
    const c = plan.cmds[i];
    const x = (ox + c.x * k) * f, y = (oy + c.y * k) * f;
    if (c.t === "stitch") { hg.moveTo(px, py); hg.lineTo(x, y); if (++n % 4000 === 0) { hg.stroke(); hg.beginPath(); } }
    px = x; py = y;
  }
  hg.stroke();
  const raw = hg.getImageData(0, 0, w, h).data;   // มีด้ายตรงนี้จริงไหม (ก่อนเบลอ) — แสงลงเฉพาะบนด้าย ไม่ล้นออกเป็นขอบขาวบนผ้า
  // 2) เบลอ = ผิวด้ายโค้งมน (เบราว์เซอร์ที่ไม่รองรับ filter ข้ามไป — ยังนูนแต่หยาบกว่า)
  const r = Math.max(1, Math.min(14, lw * 0.9));
  const bc = document.createElement("canvas"); bc.width = w; bc.height = h;
  const bg = bc.getContext("2d", { willReadFrequently: true }); if (!bg) return;
  bg.filter = `blur(${r.toFixed(1)}px)`; bg.drawImage(hc, 0, 0); bg.filter = "none";
  const src = bg.getImageData(0, 0, w, h).data;
  const H8 = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) H8[i] = src[i * 4];
  // 3) แสง + เงา
  const out = bg.createImageData(w, h), o = out.data;
  const gain = r / 255;
  const sh = Math.max(1, Math.round(lw * 0.45));   // เงาตกขวาล่าง (px)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const dx = H8[i + 1] - H8[i - 1], dy = H8[i + w] - H8[i - w];
    let s = 0, a = 0;
    if (raw[i * 4] > 0) {
      // ความลาดขึ้นไปทางขวา/ล่าง = หน้าหันไปซ้ายบน (ทางแสง) → สว่าง
      s = Math.max(-1, Math.min(1, (dx + dy) * gain * 0.9));
      a = s > 0 ? s * 0.55 : -s * 0.6;
    }
    // เงาตกบนผ้า (นอกด้าย): มีด้ายอยู่ซ้ายบนห่าง sh px กี่จุด (4 จุดรอบ ๆ = ขอบเงานุ่ม)
    if (raw[i * 4] === 0 && x > sh + 1 && y > sh + 1) {
      let c = 0; for (let t = 0; t < 4; t++) { const q = (y - sh - (t >> 1)) * w + (x - sh - (t & 1)); if (raw[q * 4] > 0) c++; }
      const ca = 0.07 * c; if (ca > a) { s = -1; a = ca; }
    }
    if (a < 0.01) continue;
    const p = i * 4, v = s > 0 ? 255 : 0;
    o[p] = v; o[p + 1] = v; o[p + 2] = v; o[p + 3] = Math.round(a * 255);
  }
  bg.putImageData(out, 0, 0);
  g.save(); g.imageSmoothingEnabled = true; g.drawImage(bc, 0, 0, W, H); g.restore();
}
