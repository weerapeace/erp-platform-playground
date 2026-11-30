/**
 * ✂️ ภาพ "ชิ้นรอบกระเป๋า + ลูกศรชี้" (เจ้าของขอ 2026-11-30 · แบบในตัวอย่าง + ข้อ 1–5)
 *   รูปกระเป๋า 1 ด้านอยู่กลาง · ชิ้นที่มีหมุดในด้านนั้นวางซ้าย/ขวา (ตามตำแหน่งหมุด · เรียงบนลงล่าง ลูกศรสั้นไม่ตัดกัน)
 *   ลูกศรออกจากจุดบนชิ้น (px,py) ไปหมุดบนกระเป๋า · ชิ้นเดียวหลายจุด = หลายลูกศร + ชื่อจุด (เช่น E1 ฝา · E2 ด้านหลัง)
 *   ตัววาดตัวเดียว ใช้ทั้ง: หน้าแบบตัด (ดูสด — ชิ้นเป็นสีพื้น) และ JPEG ให้ AI (ชิ้นตัดจากผ้าจริง ผ่าน paint)
 */
import { polyBoxOf, type PieceLocal } from "@/lib/fabric-lay";
import type { Pt } from "@/lib/pattern-shape";

export const CALLOUT_FONT = `"Sarabun", "Noto Sans Thai", Tahoma, sans-serif`;
const COLORS = ["#4f46e5", "#0f766e", "#c2410c", "#be185d", "#7c3aed", "#0369a1", "#a16207", "#15803d", "#b91c1c", "#334155"];

export type CalloutPiece = {
  id: string; letters: string; title: string; local: PieceLocal;
  /** แสดงกลับด้านซ้าย-ขวา (ชิ้นคู่ที่พลิก) */ flip?: boolean;
  /** วาดเนื้อผ้าลงในชิ้น (ctx ถูก clip ตามเส้นตัดแล้ว · ox,oy = มุมซ้ายบนของกรอบชิ้น · s = px ต่อ ซม.) */
  paint?: (ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number) => void;
};
export type CalloutPin = { id: string; piece: string; x: number; y: number; px: number; py: number; label: string };

/** ชื่อจุดที่โชว์: ชิ้นมีหลายจุด = E1, E2 … ตามลำดับ · ต่อด้วยชื่อจุด */
export function pinTitles(pins: CalloutPin[], pieces: CalloutPiece[]): Map<string, string> {
  const byPiece = new Map<string, CalloutPin[]>();
  for (const p of pins) (byPiece.get(p.piece) ?? byPiece.set(p.piece, []).get(p.piece)!).push(p);
  const out = new Map<string, string>();
  for (const [pid, ps] of byPiece) {
    const pc = pieces.find((x) => x.id === pid); if (!pc) continue;
    const first = pc.letters.split(",")[0] || "?";
    ps.forEach((p, i) => out.set(p.id, `${ps.length > 1 ? `${first}${i + 1}` : pc.letters}${p.label ? ` · ${p.label}` : ""}`));
  }
  return out;
}

/**
 * วาดลงกรอบ (x,y,w,h) · คืนรายการชิ้นที่วาด (ไว้ทำคำอธิบาย)
 * opts.font = ขนาดตัวอักษรพื้นฐาน (px)
 */
export function drawCallout(ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, bagImg: HTMLImageElement | null,
  pieces: CalloutPiece[], pins: CalloutPin[], opts: { font?: number; colorOf?: (pieceId: string) => string } = {}) {
  const F = opts.font ?? 26;
  const used = pieces.filter((p) => pins.some((q) => q.piece === p.id));
  const colorOf = opts.colorOf ?? ((id: string) => COLORS[Math.max(0, pieces.findIndex((p) => p.id === id)) % COLORS.length]);
  // รูปกระเป๋า (จัตุรัส กลางกรอบ — หมุด x,y คิดในกรอบจัตุรัสแบบเดียวกับหน้าแบบตัด)
  const bag = Math.min(box.h, box.w * 0.42);
  const bx = box.x + (box.w - bag) / 2, by = box.y + (box.h - bag) / 2;
  ctx.fillStyle = "#f1f5f9"; ctx.fillRect(bx, by, bag, bag);
  if (bagImg) { const k = Math.min(bag / bagImg.naturalWidth, bag / bagImg.naturalHeight); const w = bagImg.naturalWidth * k, h = bagImg.naturalHeight * k; ctx.drawImage(bagImg, bx + (bag - w) / 2, by + (bag - h) / 2, w, h); }
  // ชิ้นซ้าย/ขวา ตามค่าเฉลี่ยหมุด · เรียงตามความสูงหมุด
  const avg = (id: string, k: "x" | "y") => { const ps = pins.filter((q) => q.piece === id); return ps.reduce((s, q) => s + q[k], 0) / Math.max(1, ps.length); };
  const left = used.filter((p) => avg(p.id, "x") < 0.5).sort((a, b) => avg(a.id, "y") - avg(b.id, "y"));
  const right = used.filter((p) => avg(p.id, "x") >= 0.5).sort((a, b) => avg(a.id, "y") - avg(b.id, "y"));
  // ฝั่งไหนแน่นเกิน ย้ายชิ้นไปฝั่งที่ว่างกว่า (สมดุล)
  while (left.length > right.length + 1) right.unshift(left.pop()!);
  while (right.length > left.length + 1) left.push(right.shift()!);
  const gap = F * 2.2, colW = (box.w - bag) / 2 - gap * 1.4, titleH = F * 1.5;
  const sizeOf = (p: CalloutPiece) => ({ w: p.local.w, h: p.local.h });
  const fitS = (col: CalloutPiece[]) => {
    if (!col.length) return Infinity;
    const maxW = Math.max(...col.map((p) => sizeOf(p).w)), sumH = col.reduce((s, p) => s + sizeOf(p).h, 0);
    return Math.min(colW / maxW, (box.h - col.length * (titleH + F)) / sumH);
  };
  const s = Math.max(0.5, Math.min(fitS(left), fitS(right), 40));
  const place = (col: CalloutPiece[], side: "l" | "r") => {
    const total = col.reduce((t, p) => t + sizeOf(p).h * s + titleH + F, 0);
    let y = box.y + Math.max(0, (box.h - total) / 2);
    return col.map((p) => {
      const w = sizeOf(p).w * s, h = sizeOf(p).h * s;
      const x = side === "l" ? box.x + colW - w : box.x + box.w - colW;
      const r = { p, x, y: y + titleH, w, h, side };
      y += h + titleH + F;
      return r;
    });
  };
  const cells = [...place(left, "l"), ...place(right, "r")];
  const titles = pinTitles(pins, pieces);
  for (const c of cells) {
    const L = c.p.local, col = colorOf(c.p.id);
    const tf = (q: Pt): Pt => [c.x + (c.p.flip ? L.w - q[0] : q[0]) * s, c.y + q[1] * s];
    const path = (P: Pt[]) => { ctx.beginPath(); P.forEach((q, i) => { const [X, Y] = tf(q); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.closePath(); };
    ctx.save(); path(L.cut); ctx.clip();
    if (c.p.paint) c.p.paint(ctx, c.x, c.y, s); else { ctx.fillStyle = `${col}22`; ctx.fillRect(c.x, c.y, c.w, c.h); }
    ctx.restore();
    path(L.cut); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
    for (const ln of L.inner) { ctx.beginPath(); ln.forEach((q, i) => { const [X, Y] = tf(q); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.setLineDash([12, 5, 3, 5]); ctx.strokeStyle = c.p.paint ? "rgba(255,255,255,0.95)" : "#dc2626"; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
    ctx.fillStyle = col; ctx.font = `bold ${F}px ${CALLOUT_FONT}`; ctx.textBaseline = "bottom";
    ctx.textAlign = c.side === "l" ? "right" : "left";
    ctx.fillText(`${c.p.letters} · ${c.p.title}`.slice(0, 40), c.side === "l" ? c.x + c.w : c.x, c.y - 6);
    ctx.textAlign = "left"; ctx.textBaseline = "top";
  }
  // ลูกศร + หมุด
  for (const pin of pins) {
    const c = cells.find((x) => x.p.id === pin.piece); if (!c) continue;
    const L = c.p.local, sb = polyBoxOf(L.sew), col = colorOf(c.p.id);
    const sxL = sb.x + pin.px * sb.w, syL = sb.y + pin.py * sb.h;
    const sx = c.x + (c.p.flip ? L.w - sxL : sxL) * s, sy = c.y + syL * s;
    const tx = bx + pin.x * bag, ty = by + pin.y * bag;
    const dx = (tx - sx) * 0.45;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(sx + dx, sy, tx - dx, ty, tx, ty);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.stroke();
    // หัวลูกศรที่ปลาย (ทิศจากจุดควบคุมสุดท้าย)
    const ang = dx >= 0 ? 0 : Math.PI;   // จุดควบคุมสุดท้ายอยู่แนวนอนกับปลาย → หัวลูกศรชี้แนวนอน
    const ah = F * 0.7;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - ah * Math.cos(ang - 0.45), ty - ah * Math.sin(ang - 0.45)); ctx.lineTo(tx - ah * Math.cos(ang + 0.45), ty - ah * Math.sin(ang + 0.45)); ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    // จุดต้นบนชิ้น
    ctx.beginPath(); ctx.arc(sx, sy, F * 0.32, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
    // ป้ายที่หมุด
    const t = titles.get(pin.id) ?? c.p.letters;
    ctx.font = `bold ${F * 0.85}px ${CALLOUT_FONT}`;
    const tw = ctx.measureText(t).width, pad = F * 0.3, lh = F * 1.25;
    const lx = Math.min(Math.max(tx - tw / 2 - pad, bx + 2), bx + bag - tw - pad * 2 - 2), ly = Math.max(ty + F * 0.6, by + 2);
    ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.beginPath(); ctx.roundRect(lx, Math.min(ly, by + bag - lh - 2), tw + pad * 2, lh, 6); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = col; ctx.textBaseline = "middle"; ctx.fillText(t, lx + pad, Math.min(ly, by + bag - lh - 2) + lh / 2); ctx.textBaseline = "top";
  }
  return cells.map((c) => c.p);
}
