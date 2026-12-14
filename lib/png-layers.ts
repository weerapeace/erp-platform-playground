/**
 * 🧩 อ่านรูป PNG ที่โยนเข้าตัวออกแบบการ์ด (เลเยอร์จาก AI เช่น Gemini · แผ่นรวมชิ้นตกแต่ง) — pure ไม่มี DOM
 *   • ตัดขอบใส (alphaBounds) · รูปทึบทั้งแผ่น = เดาเป็นพื้นการ์ด · พื้นขาวทึบ = ลบขาวขอบนอกก่อน (ตัวเรียกทำ)
 *   • หาชิ้นในแผ่นจาก "ช่องว่างระหว่างชิ้น" (ใช้ตัวหาชิ้นกลาง lib/vector-split detectPieceMap) · จุดจิ๋วรวมเข้าชิ้นใกล้สุด
 *   • เดาว่าควรแยกชิ้นไหม (ชิ้นเล็กกระจายหลายชิ้น = แยก · กรอบ/เค้ก/ตัวหนังสือ = ชิ้นเดียว)
 * ใช้ที่: components/card-designer/layer-drop.tsx (หน้า "ตรวจก่อนวาง") · เทสต์ lib/__tests__/png-layers.test.ts
 */
import { detectPieceMap, unionBox, type Box, type PieceMap } from "@/lib/vector-split";

export type SheetPiece = Box & {
  /** เลขกลุ่มในแผนที่ชิ้น (ตัดชิ้นอื่นที่ทับกรอบออก) · ว่าง = กรอบที่ลากเอง (เอาทุกพิกเซลในกรอบ) */
  ids: number[];
  /** ติ๊ก = วางลงการ์ด */
  on: boolean;
};

/** สัดส่วนพิกเซลที่ทึบ (alpha ≥ 250) และขอบภาพเป็นสีขาวกี่ส่วน */
export function sheetStats(rgba: ArrayLike<number>, w: number, h: number): { opaque: number; whiteEdge: number } {
  let solid = 0;
  for (let i = 3; i < w * h * 4; i += 4) if (rgba[i] >= 250) solid++;
  let edge = 0, white = 0;
  const at = (x: number, y: number) => {
    const p = (y * w + x) * 4;
    edge++;
    if (rgba[p + 3] >= 250 && rgba[p] >= 238 && rgba[p + 1] >= 238 && rgba[p + 2] >= 238) white++;
  };
  const step = Math.max(1, Math.floor(Math.max(w, h) / 400));
  for (let x = 0; x < w; x += step) { at(x, 0); at(x, h - 1); }
  for (let y = 0; y < h; y += step) { at(0, y); at(w - 1, y); }
  return { opaque: solid / Math.max(1, w * h), whiteEdge: white / Math.max(1, edge) };
}

/** รูปนี้เป็นอะไร: bg = ทึบเต็มแผ่น (ตั้งเป็นพื้นการ์ด) · white = พื้นขาวทึบ (ลบขาวขอบนอกก่อน) · layer = พื้นใสอยู่แล้ว */
export function sheetKind(s: { opaque: number; whiteEdge: number }): "bg" | "white" | "layer" {
  if (s.opaque < 0.97) return "layer";
  return s.whiteEdge >= 0.9 ? "white" : "bg";
}

/**
 * mask ("มีของ" = 1) → ชิ้น · gap = ช่องว่างกี่พิกเซลถึงนับเป็นคนละชิ้น (ค่าเริ่ม ~1.2% ของด้านยาว)
 * จุดจิ๋ว (< tiny ของพื้นที่ชิ้นใหญ่สุด) รวมเข้าชิ้นที่ใกล้สุด — ไม่ทิ้ง (ประกายเล็ก ๆ ข้างเชอร์รี่ยังอยู่)
 */
export function findPieces(mask: Uint8Array, w: number, h: number, opts: { gap?: number; tiny?: number } = {}): { pieces: SheetPiece[]; map: PieceMap } {
  const { pieces, map } = detectPieceMap(mask, w, h, { gap: opts.gap, minFrac: 0 });
  if (pieces.length <= 1) return { pieces: pieces.map((p) => ({ ...p, on: true })), map };
  const area = (b: Box) => b.w * b.h;
  const biggest = Math.max(...pieces.map(area));
  const tinyA = biggest * (opts.tiny ?? 0.01);
  const big: SheetPiece[] = pieces.filter((p) => area(p) >= tinyA).map((p) => ({ ...p, ids: [...p.ids], on: true }));
  const small = pieces.filter((p) => area(p) < tinyA);
  const cx = (b: Box) => b.x + b.w / 2, cy = (b: Box) => b.y + b.h / 2;
  // ระยะจากจุดกลางจุดจิ๋ว ถึงขอบกรอบชิ้นใหญ่ (อยู่ในกรอบ = 0)
  const dist = (s: Box, b: Box) => Math.hypot(Math.max(b.x - cx(s), 0, cx(s) - (b.x + b.w)), Math.max(b.y - cy(s), 0, cy(s) - (b.y + b.h)));
  for (const s of small) {
    let best = big[0], bd = Infinity;
    for (const b of big) { const d = dist(s, b); if (d < bd) { bd = d; best = b; } }
    const u = unionBox([best, s]);
    best.x = u.x; best.y = u.y; best.w = u.w; best.h = u.h; best.ids.push(...s.ids);
  }
  return { pieces: big, map };
}

/** เดาว่าควรแยกชิ้นไหม — ชิ้นตั้งแต่ 3 ชิ้น และชิ้นใหญ่สุดกินไม่ถึง 35% ของกรอบรวม (= ของกระจายเป็นชิ้นเล็ก ๆ) */
export function guessSplit(pieces: readonly Box[]): boolean {
  if (pieces.length < 3) return false;
  const all = unionBox(pieces);
  const biggest = Math.max(...pieces.map((p) => p.w * p.h));
  return biggest / Math.max(1, all.w * all.h) < 0.35;
}

/** รวมชิ้นที่เลือก (index) เป็นชิ้นเดียว — คืนรายการใหม่ ชิ้นรวมอยู่ตำแหน่งชิ้นแรกที่เลือก */
export function mergePieces(pieces: readonly SheetPiece[], pick: readonly number[]): SheetPiece[] {
  const set = new Set(pick.filter((i) => i >= 0 && i < pieces.length));
  if (set.size < 2) return pieces.slice();
  const chosen = pieces.filter((_, i) => set.has(i));
  const u = unionBox(chosen);
  const merged: SheetPiece = { ...u, ids: chosen.some((c) => !c.ids.length) ? [] : chosen.flatMap((c) => c.ids), on: true };
  const first = Math.min(...set);
  const out: SheetPiece[] = [];
  pieces.forEach((p, i) => { if (i === first) out.push(merged); else if (!set.has(i)) out.push(p); });
  return out;
}

/** กรอบที่ลากเอง → ชิ้นใหม่ (เอาทุกพิกเซลในกรอบ) · ชิ้นเดิมที่จุดกลางอยู่ในกรอบถูกกลืนเข้าไป */
export function addBoxPiece(pieces: readonly SheetPiece[], box: Box): SheetPiece[] {
  if (box.w < 3 || box.h < 3) return pieces.slice();
  const inBox = (p: Box) => { const x = p.x + p.w / 2, y = p.y + p.h / 2; return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h; };
  return [...pieces.filter((p) => !inBox(p)), { ...box, ids: [], on: true }];
}

/** ทั้งแผ่นเป็นชิ้นเดียว (กรอบตัดขอบใส) */
export function wholePiece(trim: Box): SheetPiece[] {
  return [{ ...trim, ids: [], on: true }];
}

/** ชื่อไฟล์ฐานจากชื่อรูป (ตัดนามสกุล · อักขระที่ใช้ในชื่อไฟล์ไม่ได้) */
export function baseName(name: string): string {
  return (name.replace(/\.[a-z0-9]+$/i, "").replace(/[\\/:*?"<>|]+/g, "_").trim() || "layer").slice(0, 60);
}
