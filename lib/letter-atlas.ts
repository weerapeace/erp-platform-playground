/**
 * 🔤 ตัวเอน/ตัวมีหางที่กรอบซ้อนกันในแผ่น A–Z → ตัดเป็นกรอบสี่เหลี่ยมตรง ๆ จะติดเศษของตัวข้าง ๆ มาด้วย
 *   ตัวนี้หาเฉพาะตัวที่มีเศษปน แล้วบอกว่าพิกเซลไหนต้องทิ้ง + ที่ว่างใหม่ใต้แผ่นสำหรับวางตัวที่สะอาด (กติกาบริสุทธิ์ ไม่แตะ DOM)
 */
import type { Glyph } from "@/lib/letter-set";
import type { Box, DetectedPiece, PieceMap } from "@/lib/vector-split";

export type CleanCopy = { from: [number, number, number, number]; x: number; y: number; /** 1 = พิกเซลของตัวอื่น ทิ้ง */ drop: Uint8Array };
const PAD = 4, SLACK = 2;
const inside = (a: Box, b: Box) => a.x >= b.x - SLACK && a.y >= b.y - SLACK && a.x + a.w <= b.x + b.w + SLACK && a.y + a.h <= b.y + b.h + SLACK;
const boxOf = (g: Glyph): Box => ({ x: g[1], y: g[2], w: g[3], h: g[4] });

/** g = ตัวที่อ่านได้ · pieces/map = ผล detectPieceMap ของแผ่นเดียวกัน · คืนชุดใหม่ + รายการที่ต้องวาดเพิ่ม + ความสูงแผ่นใหม่ */
export function separateGlyphs(g: readonly Glyph[], pieces: readonly DetectedPiece[], map: PieceMap, w: number, h: number): { g: Glyph[]; copies: CleanCopy[]; h: number } {
  const pieceOf = new Map<number, number>(); pieces.forEach((p, i) => p.ids.forEach((id) => pieceOf.set(id, i)));
  const boxes = g.map(boxOf), homes = pieces.map((p) => boxes.flatMap((b, i) => (inside(p, b) ? [i] : [])));
  const copies: CleanCopy[] = []; let x = PAD, y = h + PAD, row = 0;
  const out = g.map((q, gi): Glyph => {
    const b = boxes[gi], drop = new Uint8Array(b.w * b.h); let any = false;
    const at = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= map.cw || cy >= map.ch ? -1 : map.label[cy * map.cw + cx]);
    /** 1 = ของตัวอื่น · 2 = ของตัวนี้ (หรือก้อนที่แตะกันหลายตัว ไม่ทิ้ง) · 0 = ว่าง */
    const kind = (id: number) => { const p = id < 0 ? undefined : pieceOf.get(id); return p === undefined ? 0 : homes[p].length && !homes[p].includes(gi) ? 1 : 2; };
    const cells = new Map<number, number>();
    const cellKind = (cx: number, cy: number) => {
      const k = cy * map.cw + cx, hit = cells.get(k); if (hit !== undefined) return hit;
      let v = kind(at(cx, cy));
      // ขอบจาง ๆ ที่ไม่นับเป็นหมึก: ติดแต่ของตัวอื่น = ทิ้งด้วย
      if (v === 0) { let mine = false, other = false; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const n = kind(at(cx + dx, cy + dy)); if (n === 2) mine = true; if (n === 1) other = true; } if (other && !mine) v = 1; }
      cells.set(k, v); return v;
    };
    for (let py = 0; py < b.h; py++) for (let px = 0; px < b.w; px++) {
      const cx = Math.floor((b.x + px) / map.cell), cy = Math.floor((b.y + py) / map.cell);
      if (cellKind(cx, cy) === 1) { drop[py * b.w + px] = 1; any = true; }
    }
    if (!any || b.w + PAD * 2 > w) return q;
    if (x + b.w + PAD > w) { x = PAD; y += row + PAD; row = 0; }
    copies.push({ from: [b.x, b.y, b.w, b.h], x, y, drop });
    const next: Glyph = [q[0], x, y, b.w, b.h, q[5] + y - b.y];
    x += b.w + PAD; row = Math.max(row, b.h);
    return next;
  });
  return { g: out, copies, h: copies.length ? y + row + PAD : h };
}
