/**
 * 🧵 ลายเนื้อผ้า (ชุด A รอบ 2 · R1 · 2026-12-04) — วาดทับพื้นสีผ้าให้เห็นเนื้อผ้าตามชนิด (ทอ · ยืด · โปโล · ขนหนู · หมวก · ยีนส์ · บาง)
 *   วาดเป็นแผ่นลายเล็ก (สีขาว/ดำโปร่ง) แล้วปูซ้ำด้วย createPattern → ใช้ได้ทุกสีผ้า · k = px ต่อ มม. (ลายตามขนาดจริง)
 *   ซูมไกลจนลายเล็กกว่า ~2px ไม่วาด (เห็นเป็นจุดรก ๆ)
 */
import type { FabricKind } from "@/lib/embroidery";

/** ขนาดลาย 1 ช่วง (มม.) ของแต่ละชนิด */
const PERIOD: Record<FabricKind, number> = { woven: 0.9, thin: 0.5, knit: 1.0, polo: 1.4, towel: 3, cap: 0.9, denim: 1.0 };
const TILE = 48;
const tiles = new Map<FabricKind, HTMLCanvasElement>();

function rand(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function makeTile(kind: FabricKind): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = TILE; cv.height = TILE;
  const g = cv.getContext("2d")!;
  const T = TILE, h = T / 2;
  const dark = (a: number) => `rgba(0,0,0,${a})`, light = (a: number) => `rgba(255,255,255,${a})`;
  if (kind === "woven" || kind === "thin") {
    // ผ้าทอ: ด้ายยืน/ด้ายพุ่งสลับขึ้นลง (ตารางหมากรุก 2×2 ไล่แสงคนละทิศ)
    const a = kind === "thin" ? 0.5 : 1;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const x = i * h, y = j * h, horiz = (i + j) % 2 === 0;
      const gr = horiz ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + h, 0);
      gr.addColorStop(0, dark(0.16 * a)); gr.addColorStop(0.45, light(0.12 * a)); gr.addColorStop(1, dark(0.2 * a));
      g.fillStyle = gr; g.fillRect(x, y, h, h);
    }
  } else if (kind === "knit") {
    // ผ้ายืด (jersey): แถวห่วงรูปตัว V
    g.lineWidth = T * 0.16; g.lineCap = "round";
    for (const [x0, x1] of [[0.08, 0.46], [0.92, 0.54]]) {
      g.strokeStyle = dark(0.18); g.beginPath(); g.moveTo(x0 * T, 0.05 * T); g.quadraticCurveTo(((x0 + x1) / 2) * T, 0.6 * T, x1 * T, 0.95 * T); g.stroke();
      g.strokeStyle = light(0.14); g.lineWidth = T * 0.06; g.beginPath(); g.moveTo(x0 * T, 0.12 * T); g.quadraticCurveTo(((x0 + x1) / 2) * T, 0.6 * T, x1 * T, 0.88 * T); g.stroke(); g.lineWidth = T * 0.16;
    }
  } else if (kind === "polo") {
    // โปโล (ปิเก้): รูรังผึ้งเล็ก ๆ
    for (const [cx, cy] of [[0.25, 0.25], [0.75, 0.75]]) {
      const r = T * 0.17;
      const gr = g.createRadialGradient(cx * T, cy * T, r * 0.2, cx * T, cy * T, r * 1.3);
      gr.addColorStop(0, dark(0.28)); gr.addColorStop(0.7, dark(0.08)); gr.addColorStop(1, light(0.1));
      g.fillStyle = gr; g.beginPath(); g.arc(cx * T, cy * T, r * 1.3, 0, Math.PI * 2); g.fill();
    }
  } else if (kind === "towel") {
    // ผ้าขนหนู: ห่วงด้ายฟู ๆ วางสุ่ม
    const r = rand(7);
    for (let i = 0; i < 70; i++) {
      const x = r() * T, y = r() * T, rad = T * (0.04 + r() * 0.05);
      g.strokeStyle = r() > 0.5 ? dark(0.16) : light(0.16); g.lineWidth = T * 0.025;
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.stroke();
    }
  } else {
    // หมวก/ยีนส์: ลายทแยง (twill)
    const a = kind === "denim" ? 1.4 : 1;
    for (let k = -2; k <= 2; k++) {
      const off = k * h;
      g.strokeStyle = dark(0.16 * a); g.lineWidth = T * 0.22;
      g.beginPath(); g.moveTo(off, T); g.lineTo(off + T, 0); g.stroke();
      g.strokeStyle = light(0.12 * a); g.lineWidth = T * 0.07;
      g.beginPath(); g.moveTo(off + T * 0.12, T); g.lineTo(off + T * 1.12, 0); g.stroke();
    }
  }
  return cv;
}

/** ปูลายเนื้อผ้าบนพื้นที่ (x, y, w, h) px · k = px ต่อ มม. · ox/oy = จุดอ้างอิง (ลายเลื่อนตามภาพ) */
export function drawFabricTexture(g: CanvasRenderingContext2D, kind: FabricKind, x: number, y: number, w: number, h: number, k: number, ox = 0, oy = 0) {
  const periodPx = PERIOD[kind] * k;
  if (periodPx < 2.5) return;
  let tile = tiles.get(kind);
  if (!tile) { tile = makeTile(kind); tiles.set(kind, tile); }
  const pat = g.createPattern(tile, "repeat"); if (!pat) return;
  const s = periodPx / TILE;
  pat.setTransform(new DOMMatrix([s, 0, 0, s, ox, oy]));
  g.save(); g.fillStyle = pat; g.fillRect(x, y, w, h); g.restore();
}
