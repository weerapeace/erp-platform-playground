/**
 * 🔤 ชุดตัวอักษรจากรูป (Creative Studio รอบ 20 · เจ้าของเลือกแบบ A พิมพ์คำ + ข้อเสนอ 1–5 · 2026-12-27) — กติกาบริสุทธิ์ ไม่แตะ DOM
 *   แผ่น A–Z a–z 0–9 + กล่อง/เส้น → LetterSet (รูปแผ่นเดียว + กรอบของแต่ละตัว) → พิมพ์คำ → 1 คำ = 1 ชิ้นรูปในแบบร่าง
 *   ชิ้นคำจำชุดตัวอักษรของตัวเอง (CardEl.word) → แก้คำทีหลังได้ แม้ลบชุดออกจากคลังแล้ว
 *   วาดจริงในเบราว์เซอร์ = app/tasks/studio/word-render.ts · อ่านแผ่น = letter-sheet.ts
 */
import type { Box } from "@/lib/vector-split";

export const LETTER_SETS_TABLE = "studio_letter_sets";
export const LETTER_ORDER = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const ROWS = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "abcdefghijklm", "nopqrstuvwxyz", "0123456789"];
export const WORD_MAX = 40;
export const WORD_LINES = 3;
export const GAP_MIN = -0.2, GAP_MAX = 0.8, GAP_DEFAULT = 0.08;
export const WORD_FONT = "Kanit";

/** [ตัวอักษร ("" = ยังไม่รู้ว่าเป็นตัวอะไร), x, y, กว้าง, สูง, เส้นฐานของแถว] หน่วยพิกเซลในแผ่น */
export type Glyph = [string, number, number, number, number, number];
/** กล่องใต้คำ หรือ เส้นใต้คำ */
export type LetterPart = { k: "box" | "line"; b: [number, number, number, number] };
export type LetterSet = {
  /** data:image/… (ยังไม่อัป) หรือ r2:<key> */ src: string;
  w: number; h: number;
  /** ความสูงตัวพิมพ์ใหญ่ (พิกเซล) */ cap: number;
  /** สีหลักของตัวอักษร — ใช้กับตัวที่ต้องใช้ฟอนต์แทน */ ink: string;
  g: Glyph[]; parts: LetterPart[];
};
/** คำ 1 คำ · gap = ระยะห่าง (เทียบความสูงตัวใหญ่) · part = กล่อง/เส้นตัวที่เท่าไร (-1 = ไม่ใส่) */
export type WordSpec = LetterSet & { text: string; gap: number; part: number };
export type LetterSetRow = { id: string; brand_id: string | null; name: string; data: LetterSet; created_by_name: string | null; created_at: string; updated_at: string; deleted_at: string | null };

const mid = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : 0);
const overlapX = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
const union = (a: Box, b: Box): Box => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

/** ผ่าก้อนที่สองตัวแตะกัน ตรงคอลัมน์ที่หมึกบางสุดช่วงกลาง · mask = หมึก 1/0 */
export function splitTouching(mask: Uint8Array, sheetW: number, b: Box): Box[] {
  const X = Math.floor(b.x), Y = Math.floor(b.y), W = Math.floor(b.w), H = Math.floor(b.h), col = (x: number) => { let n = 0; for (let y = Y; y < Y + H; y++) n += mask[y * sheetW + x]; return n; };
  let cut = -1, best = Infinity;
  for (let x = X + Math.floor(W * 0.25); x <= X + Math.floor(W * 0.75); x++) { const v = col(x) + (Math.abs(x - X - W / 2) / W) * 2; if (v < best) { best = v; cut = x; } }
  const tight = (x0: number, x1: number): Box | null => {
    let l = Infinity, r = -1, t = Infinity, d = -1;
    for (let y = Y; y < Y + H; y++) for (let x = x0; x < x1; x++) if (mask[y * sheetW + x]) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = Math.max(d, y); }
    return r < 0 ? null : { x: l, y: t, w: r - l + 1, h: d - t + 1 };
  };
  const out = [tight(X, cut), tight(cut, X + W)].filter((x): x is Box => !!x);
  return out.length === 2 && cut >= 0 ? out : [b];
}

/** ก้อนที่หาได้จากแผ่น → ตัวอักษรเรียงตามแถว + กล่อง/เส้น · จุดบน i/j รวมกับตัวมันเอง · split = ตัวผ่าก้อนที่สองตัวติดกัน */
export function readLetters(found: readonly Box[], split?: (b: Box) => Box[]): Pick<LetterSet, "cap" | "g" | "parts"> {
  let boxes = found.filter((b) => b.w >= 3 && b.h >= 3).map(({ x, y, w, h }) => ({ x, y, w, h }));
  // ความสูงตัวอักษรทั่วไป = ค่ากลางถ่วงน้ำหนักด้วยพื้นที่ (จุดรบกวนของไฟล์ JPG เยอะแต่เล็ก ไม่ดึงค่า) · ไม่นับก้อนกว้าง (กล่อง/เส้น)
  const solid = boxes.filter((b) => b.w <= b.h * 2).sort((a, b) => a.h - b.h), half = solid.reduce((t, b) => t + b.w * b.h, 0) / 2;
  let sum = 0;
  const typical = solid.find((b) => (sum += b.w * b.h) >= half)?.h ?? 0;
  if (!typical) return { cap: 0, g: [], parts: [] };
  boxes = boxes.filter((b) => Math.max(b.w, b.h) >= typical * 0.1);
  const isWide = (b: Box) => b.w > typical * 2;
  const big = boxes.filter((b) => !isWide(b) && b.h >= typical * 0.45).sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2);
  const rows: { y0: number; y1: number; list: Box[] }[] = [];
  for (const b of big) {
    const r = rows.find((x) => Math.min(x.y1, b.y + b.h) - Math.max(x.y0, b.y) >= Math.min(b.h, x.y1 - x.y0) * 0.5);
    if (r) { r.list.push(b); r.y0 = Math.min(r.y0, b.y); r.y1 = Math.max(r.y1, b.y + b.h); } else rows.push({ y0: b.y, y1: b.y + b.h, list: [b] });
  }
  rows.sort((a, b) => a.y0 - b.y0);
  // แถวตัวอักษรจบเมื่อครบ 62 ตัว หรือเจอแถวที่ส่วนใหญ่เป็นกล่อง/เส้น (ก้อนกว้างก้อนเดียวกลางแถว = ตัวอักษรติดกัน)
  let n = 0, cut = rows.length;
  for (let i = 0; i < rows.length; i++) {
    const wide = boxes.filter((b) => isWide(b) && b.y + b.h / 2 > rows[i].y0 && b.y + b.h / 2 < rows[i].y1).length;
    if (n >= LETTER_ORDER.length || (i > 0 && wide * 2 >= rows[i].list.length)) { cut = i; break; }
    n += rows[i].list.length;
  }
  const letterRows = rows.slice(0, cut), foot = letterRows.length ? letterRows[letterRows.length - 1].y1 : 0;
  // จุด i/j และชิ้นที่ขาดออกมา: รวมกับตัวที่อยู่ตรงแนวเดียวกันในแถวนั้น
  const small = boxes.filter((b) => !isWide(b) && b.h < typical * 0.45 && b.y + b.h / 2 < foot);
  const dots: Box[] = [];
  for (const s of small) {
    let best: { r: (typeof rows)[0]; i: number; d: number } | null = null;
    for (const r of letterRows) r.list.forEach((b, i) => {
      if (overlapX(b, s) < Math.min(b.w, s.w) * 0.4) return;
      const d = Math.max(0, b.y - s.y - s.h, s.y - b.y - b.h);
      if (d < typical * 0.5 && (!best || d < best.d)) best = { r, i, d };
    });
    const hit = best as { r: (typeof rows)[0]; i: number } | null;
    if (hit && s.y + s.h <= hit.r.list[hit.i].y) dots.push(s);
    if (hit) hit.r.list[hit.i] = union(hit.r.list[hit.i], s);
  }
  const stuck = new Set<Box>();
  letterRows.forEach((r, ri) => {
    for (const b of boxes) if (isWide(b) && b.h >= typical * 0.45 && b.y + b.h / 2 > r.y0 && b.y + b.h / 2 < r.y1) { r.list.push(b); stuck.add(b); }
    // แถวได้ไม่ครบและมีก้อนกว้างผิดปกติ = สองตัวแตะกัน → ผ่า
    if (split && letterRows.length === ROWS.length) for (let guard = 0; guard < 8 && r.list.length < ROWS[ri].length; guard++) {
      const widest = r.list.reduce((m, b) => (b.w > m.w ? b : m)), cut = widest.w > typical * 1.45 ? split(widest) : [];
      if (cut.length < 2) break;
      r.list.splice(r.list.indexOf(widest), 1, ...cut);
    }
    r.list.sort((a, b) => a.x - b.x);
  });
  // จำนวนต่อแถวตรงตามที่สั่ง = ใช้ชื่อตามแถว (แถวหนึ่งขาดไม่ลามไปแถวอื่น) · ไม่ตรงแต่ครบ 62 = ไล่ต่อกัน
  const total = letterRows.reduce((t, r) => t + r.list.length, 0), byRow = letterRows.length === ROWS.length && total !== LETTER_ORDER.length;
  const g: Glyph[] = []; let at = 0;
  letterRows.forEach((r, ri) => {
    const names = byRow ? ROWS[ri] : LETTER_ORDER.slice(at, at + r.list.length); at += r.list.length;
    const chars = r.list.map((_, i) => names[i] ?? "");
    // เส้นฐาน = ก้นของตัวที่ไม่มีหาง (เลข 3 4 5 7 9 แบบโบราณห้อยใต้เส้น ไม่เอามานับ)
    const base = Math.round(mid(r.list.filter((_, i) => !"gjpqyQJ34579,".includes(chars[i] || ",")).map((b) => b.y + b.h)) || r.y1);
    r.list.forEach((b, i) => g.push([chars[i], b.x, b.y, b.w, b.h, base]));
  });
  // แผ่นไม่มีจุด แต่หัวข้ออย่าง "1.1" ต้องใช้ → ยืมจุดบนตัว i (ลายเดียวกับชุด)
  const dot = ["i", "j"].flatMap((c) => { const q = g.find((x) => x[0] === c); return q ? dots.filter((d) => d.y === q[2] && d.x >= q[1] && d.x + d.w <= q[1] + q[3]) : []; })[0];
  if (dot) g.push([".", dot.x, dot.y, dot.w, dot.h, dot.y + dot.h]);
  const caps = g.filter((x) => /[A-Z]/.test(x[0])).map((x) => x[4]), cap = Math.round(mid(caps.length ? caps : g.map((x) => x[4])));
  // กล่อง/เส้น: เส้นคู่ (สองก้อนซ้อนชิดกัน) = ชิ้นเดียว
  const rest = boxes.filter((b) => !stuck.has(b) && (isWide(b) || b.y + b.h / 2 >= foot)).filter((b) => Math.max(b.w, b.h) >= typical * 0.5).sort((a, b) => a.y - b.y), parts: Box[] = [];
  for (const b of rest) {
    const i = parts.findIndex((p) => overlapX(p, b) >= Math.min(p.w, b.w) * 0.7 && b.y - p.y - p.h < cap * 0.4 && p.h < cap * 0.5 && b.h < cap * 0.5);
    if (i >= 0) parts[i] = union(parts[i], b); else parts.push(b);
  }
  return { cap, g, parts: parts.sort((a, b) => a.x - b.x).slice(0, 12).map((b) => ({ k: b.h >= cap * 0.6 && b.w <= b.h * 5 ? "box" : "line", b: [b.x, b.y, b.w, b.h] })) };
}
/** ดูเป็นแผ่นตัวอักษรไหม: ตัวเยอะและเรียงหลายแถว (ของตกแต่งไม่เรียงแบบนี้) */
export const looksLikeLetters = (s: Pick<LetterSet, "g">): boolean => { const g = s.g.filter((x) => x[0] !== "."); return g.length >= 30 && new Set(g.map((x) => x[5])).size >= 3; };
export const missingChars = (s: Pick<LetterSet, "g">): string => { const has = new Set(s.g.map((x) => x[0])); return [...LETTER_ORDER].filter((c) => !has.has(c)).join(""); };
/** ตั้งชื่อตัวใหม่ · ตัวอื่นที่ใช้ชื่อนี้อยู่ = สลับชื่อกัน (AI เรียงสลับที่บ่อย) */
export function renameGlyph(g: readonly Glyph[], i: number, ch: string): Glyph[] {
  const c = [...ch.trim()].slice(-1)[0] ?? "", was = g[i]?.[0] ?? "", other = c ? g.findIndex((x, k) => k !== i && x[0] === c) : -1;
  return g.map((x, k) => (k === i ? [c, x[1], x[2], x[3], x[4], x[5]] : k === other ? [was, x[1], x[2], x[3], x[4], x[5]] : x));
}
export const cleanWordText = (s: string): string => s.replace(/\r/g, "").split("\n").slice(0, WORD_LINES).join("\n").slice(0, WORD_MAX);

/** ตัวนี้ในชุด · ไม่มีแต่มีอีกขนาด (a/A) = ใช้ตัวนั้น */
function glyphOf(s: LetterSet, ch: string): Glyph | null {
  const f = (c: string) => s.g.find((x) => x[0] === c);
  return f(ch) ?? (/[a-z]/i.test(ch) ? f(ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()) : undefined) ?? null;
}
/** ตัวที่ต้องใช้ฟอนต์แทน (ไทย ฿ % …) */
export const fallbackChars = (s: LetterSet, text: string): string => [...new Set([...text].filter((c) => /[^\s\p{M}]/u.test(c) && !glyphOf(s, c)))].join("");

export type WordItem =
  | { t: "glyph"; from: [number, number, number, number]; x: number; y: number; w: number; h: number }
  | { t: "font"; text: string; size: number; x: number; base: number }
  | { t: "part"; k: LetterPart["k"]; from: [number, number, number, number]; x: number; y: number; w: number; h: number };
export type Measure = (text: string, size: number) => { w: number; up: number; down: number };
/** พิมพ์คำ → ตำแหน่งของทุกตัว (หน่วยพิกเซลของแผ่น · มุมซ้ายบน = 0,0) · ว่าง = null */
export function layoutWord(s: WordSpec, measure: Measure): { w: number; h: number; items: WordItem[] } | null {
  const cap = Math.max(1, s.cap), gap = s.gap * cap, size = cap / 0.7, lines: { items: WordItem[]; w: number }[] = [];
  cleanWordText(s.text).split("\n").forEach((line, li) => {
    const base = li * cap * 1.45, items: WordItem[] = []; let x = 0, run = "";
    const flush = () => { if (!run) return; items.push({ t: "font", text: run, size, x, base }); x += measure(run, size).w + gap; run = ""; };
    for (const ch of line) {
      const hit = /\s/.test(ch) ? null : glyphOf(s, ch);
      if (/\s/.test(ch)) { flush(); x += cap * 0.35; }
      else if (hit) { flush(); items.push({ t: "glyph", from: [hit[1], hit[2], hit[3], hit[4]], x, y: base + hit[2] - hit[5], w: hit[3], h: hit[4] }); x += hit[3] + gap; }
      else run += ch;
    }
    flush();
    const right = items.reduce((m, i) => Math.max(m, i.t === "font" ? i.x + measure(i.text, size).w : i.x + (i as { w: number }).w), 0);
    lines.push({ items, w: right });
  });
  const wide = Math.max(...lines.map((l) => l.w)), all = lines.flatMap((l) => l.items.map((i) => ({ ...i, x: i.x + (wide - l.w) / 2 })));
  if (!all.length) return null;
  const box = (i: WordItem) => { if (i.t !== "font") return { x: i.x, y: i.y, w: i.w, h: i.h }; const m = measure(i.text, i.size); return { x: i.x, y: i.base - m.up, w: m.w, h: m.up + m.down }; };
  let b = all.map(box).reduce(union);
  const p = s.parts[s.part];
  if (p?.k === "box") { const pad = cap * 0.4, r = { x: b.x - pad * 1.2, y: b.y - pad, w: b.w + pad * 2.4, h: b.h + pad * 2 }; all.unshift({ t: "part", k: "box", from: p.b, ...r }); b = union(b, r); }
  else if (p) { const r = { x: b.x, y: b.y + b.h + cap * 0.15, w: b.w, h: Math.min(cap * 0.5, (p.b[3] * b.w) / Math.max(1, p.b[2])) }; all.unshift({ t: "part", k: "line", from: p.b, ...r }); b = union(b, r); }
  const items = all.map((i) => (i.t === "font" ? { ...i, x: i.x - b.x, base: i.base - b.y } : { ...i, x: i.x - b.x, y: i.y - b.y }));
  return { w: b.w, h: b.h, items };
}
/** ยืดกล่องแบบไม่ให้มุมเพี้ยน: แบ่ง 9 ช่อง → [ต้นทาง x y w h, ปลายทาง x y w h] */
export function nineSlice(from: readonly [number, number, number, number], to: Box): number[][] {
  const [x, y, w, h] = from, c = Math.min(w, h) * 0.45, k = Math.min(to.h / h, to.w / w), d = c * k;
  const sx = [x, x + c, x + w - c], sw = [c, w - c * 2, c], sy = [y, y + c, y + h - c], sh = [c, h - c * 2, c];
  const dx = [to.x, to.x + d, to.x + to.w - d], dw = [d, to.w - d * 2, d], dy = [to.y, to.y + d, to.y + to.h - d], dh = [d, to.h - d * 2, d];
  return [0, 1, 2].flatMap((r) => [0, 1, 2].map((q) => [sx[q], sy[r], sw[q], sh[r], dx[q], dy[r], dw[q], dh[r]]));
}
/** แก้คำแล้วขนาดตัวอักษรเท่าเดิม (× scale) อยู่ที่จุดกลางเดิม · ยาวเกินผืนงาน = ย่อให้พอดี */
export function resizeWord(old: Box, oldPx: number, next: { w: number; h: number }, scale: number, doc: { w: number; h: number }): Box {
  let k = (old.w / Math.max(1, oldPx)) * scale;
  k = Math.min(k, doc.w / next.w, doc.h / next.h);
  const w = next.w * k, h = next.h * k;
  return { x: old.x + old.w / 2 - w / 2, y: old.y + old.h / 2 - h / 2, w, h };
}

// ─── ล้างค่าที่มาจากภายนอก (บันทึกแบบร่าง / API คลัง) ───
const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null);
const four = (v: unknown[], w: number, h: number): [number, number, number, number] | null => {
  const [x, y, bw, bh] = [num(v[0], w), num(v[1], h), num(v[2], w), num(v[3], h)];
  return x === null || y === null || !bw || !bh || x + bw > w + 1 || y + bh > h + 1 ? null : [x, y, bw, bh];
};
export function cleanLetterSet(raw: unknown): LetterSet | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>, w = num(r.w, 8000), h = num(r.h, 8000), cap = num(r.cap, 8000);
  if (typeof r.src !== "string" || !/^r2:[\w./\-%:]{1,400}$/.test(r.src) || r.src.includes("..") || !w || !h || !cap || !Array.isArray(r.g)) return null;
  const g = r.g.slice(0, 120).flatMap((x): Glyph[] => {
    if (!Array.isArray(x) || typeof x[0] !== "string") return [];
    const b = four(x.slice(1, 5), w, h), base = num(x[5], h * 2);
    return b && base !== null && [...x[0]].length <= 1 ? [[x[0], ...b, base]] : [];
  });
  const parts = (Array.isArray(r.parts) ? r.parts : []).slice(0, 12).flatMap((x): LetterPart[] => {
    const p = x as { k?: unknown; b?: unknown } | null, b = Array.isArray(p?.b) ? four(p!.b as unknown[], w, h) : null;
    return b ? [{ k: p!.k === "box" ? "box" : "line", b }] : [];
  });
  return g.length ? { src: r.src, w, h, cap, ink: typeof r.ink === "string" && /^#[0-9a-f]{6}$/.test(r.ink) ? r.ink : "#1f2937", g, parts } : null;
}
export function cleanWord(raw: unknown): WordSpec | null {
  const s = cleanLetterSet(raw), r = raw as Record<string, unknown>;
  if (!s || typeof r.text !== "string" || !r.text.trim()) return null;
  const gap = typeof r.gap === "number" && Number.isFinite(r.gap) ? Math.min(GAP_MAX, Math.max(GAP_MIN, r.gap)) : GAP_DEFAULT;
  return { ...s, text: cleanWordText(r.text), gap, part: typeof r.part === "number" && s.parts[r.part] ? r.part : -1 };
}
