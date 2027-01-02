/**
 * AI ที่ทำพื้นใสไม่ได้ มักวาดลายตารางหมากรุกปลอมมาแทน → ลบลายนั้นให้ใสจริง (แก้ rgba ตรง ๆ) · คืน true = เจอและลบแล้ว
 *   นับว่าเป็นลายปลอมเมื่อขอบรูปมีสีเทา/ขาว 2 ระดับสลับกันเป็นช่องเท่า ๆ กัน · ลบเฉพาะส่วนที่ต่อถึงขอบรูป + ช่องในตัวหนังสือที่เห็นครบ 2 สี
 */
export function dropChecker(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): boolean {
  if (w < 40 || h < 40) return false;
  const at = (i: number) => { const p = i * 4, r = rgba[p], g = rgba[p + 1], b = rgba[p + 2]; return rgba[p + 3] < 250 || Math.max(r, g, b) - Math.min(r, g, b) > 14 ? -1 : (r + g + b) / 3; };
  const line = (n: number, idx: (k: number) => number) => Array.from({ length: n }, (_, k) => at(idx(k)));
  const edges = [line(w, (x) => w + x), line(w, (x) => (h - 2) * w + x), line(h, (y) => y * w + 1), line(h, (y) => y * w + w - 2)];
  const all = edges.flat(), gray = all.filter((v) => v >= 0).sort((a, b) => a - b);
  if (gray.length < all.length * 0.85) return false;
  const lo = gray[Math.floor(gray.length * 0.12)], hi = gray[Math.floor(gray.length * 0.88)], gap = hi - lo;
  if (gap < 8 || gap > 110) return false;
  const tol = Math.max(4, Math.min(14, gap * 0.35)), near = (v: number, c: number) => v >= 0 && Math.abs(v - c) <= tol;
  const share = (c: number) => gray.filter((v) => near(v, c)).length / all.length;
  if (share(lo) < 0.25 || share(hi) < 0.25 || share(lo) + share(hi) < 0.75) return false;
  // ช่องต้องสลับกันและกว้างใกล้เคียงกัน อย่างน้อย 2 ด้าน (กันลายริ้ว/พื้นหลังสีเทาทั่วไป)
  const regular = edges.filter((e) => {
    const runs: number[] = []; let last = -1, len = 0;
    for (const v of e) { const k = near(v, lo) ? 0 : near(v, hi) ? 1 : last; if (k === last) len++; else { if (last >= 0) runs.push(len); last = k; len = 1; } }
    const mid = runs.slice(1);
    if (mid.length < 6) return false;
    const m = [...mid].sort((a, b) => a - b)[Math.floor(mid.length / 2)];
    return m >= 3 && mid.filter((r) => Math.abs(r - m) <= Math.max(2, m * 0.35)).length >= mid.length * 0.7;
  });
  if (!edges.slice(0, 2).some((e) => regular.includes(e)) || !edges.slice(2).some((e) => regular.includes(e))) return false;

  const N = w * h, seen = new Uint8Array(N), stack = new Int32Array(N), kill = new Uint8Array(N);
  const isBg = (i: number) => { const v = at(i); return v >= lo - tol && v <= hi + tol; };
  const flood = (start: number) => {
    let top = 0, n = 0, a = 0, b = 0, rim = false; const from = stack; from[top++] = start; seen[start] = 1; const got: number[] = [];
    while (top) {
      const i = from[--top], x = i % w, y = (i / w) | 0, v = at(i); got.push(i); n++;
      if (near(v, lo)) a++; else if (near(v, hi)) b++;
      if (!x || !y || x === w - 1 || y === h - 1) rim = true;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !seen[j] && isBg(j)) { seen[j] = 1; from[top++] = j; }
    }
    if (rim || (n >= 40 && a > n * 0.2 && b > n * 0.2)) for (const i of got) kill[i] = 1;
  };
  for (let i = 0; i < N; i++) if (!seen[i] && isBg(i)) flood(i);
  // กินขอบเบลอ 1 พิกเซล ไม่ให้เหลือเส้นเทารอบชิ้น
  for (let i = 0; i < N; i++) {
    const x = i % w;
    if (kill[i] || (x && kill[i - 1]) || (x < w - 1 && kill[i + 1]) || (i >= w && kill[i - w]) || (i < N - w && kill[i + w])) rgba[i * 4 + 3] = 0;
  }
  return true;
}
