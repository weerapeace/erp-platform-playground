/**
 * 🧵 ลำดับเย็บจากโมเดล 3D — สูตรบริสุทธิ์ (เจ้าของเลือกข้อเสนอ 3 · 2026-12-26 "ภาพเย็บทีละขั้น ส่งให้ช่างดูลำดับ")
 *   1) modelSeams — ขอบชิ้นไหนแตะชิ้นไหนใน 3D = น่าจะเย็บติดกัน (ค่าประมาณจากตำแหน่ง ไม่ได้อ่านตะเข็บจากไฟล์)
 *   2) suggestSteps — ชิ้นเล็กติดบนชิ้นใหญ่ก่อน แล้วประกอบชิ้นใหญ่ทีละชิ้นตามขอบที่ติดกันยาวสุด · ผู้ใช้สลับลำดับเองได้
 * ใช้ที่: app/fabric-calc/model-import.tsx · เทสต์ lib/__tests__/model-to-pattern.test.ts
 */
import type { ModelPiece, ModelSurface } from "@/lib/model-to-pattern";

/** ชิ้นจริง 1 ชิ้น (ชิ้นแบบ ×2 = 2 ชิ้นจริง) */
export type ModelPart = { key: string; piece: string; area: number; surf: ModelSurface };
export type ModelSeam = { a: number; b: number; len: number; /** จุดบนผิวของชิ้น a / b ที่อยู่บนรอยต่อ */ av: number[]; bv: number[] };
export type SewStep = { id: string; parts: number[]; /** เย็บติดกับชิ้นเหล่านี้ */ to: number[]; len: number };

export const modelParts = (pieces: ModelPiece[]): ModelPart[] => pieces.flatMap((p) => p.surfaces.map((surf, i) => ({ key: `${p.key}#${i}`, piece: p.key, area: p.area, surf })));

function rimEdges(idx: Uint32Array): [number, number][] {
  const e = new Map<number, [number, number] | null>();
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = idx[t + k], b = idx[t + ((k + 1) % 3)], key = Math.min(a, b) * 67108864 + Math.max(a, b); e.set(key, e.has(key) ? null : [a, b]); }
  return [...e.values()].filter((x): x is [number, number] => !!x);
}

export function modelSeams(parts: ModelPart[], tol = 0.8): ModelSeam[] {
  const cell = (x: number, y: number, z: number) => `${Math.floor(x / tol)},${Math.floor(y / tol)},${Math.floor(z / tol)}`;
  const grids = parts.map((p) => { const g = new Map<string, number[]>(), P = p.surf.pos; for (let v = 0; v < P.length / 3; v++) { const k = cell(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]), l = g.get(k); if (l) l.push(v); else g.set(k, [v]); } return g; });
  const boxes = parts.map((p) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; p.surf.pos.forEach((v, i) => { const k = i % 3; b[k] = Math.min(b[k], v); b[k + 3] = Math.max(b[k + 3], v); }); return b; });
  const rims = parts.map((p) => rimEdges(p.surf.idx));
  const nearV = (j: number, P: Float32Array, v: number) => {
    const Q = parts[j].surf.pos, x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; let best = -1, bd = tol * tol;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const q of grids[j].get(cell(x + a * tol, y + b * tol, z + c * tol)) ?? []) { const d = (Q[q * 3] - x) ** 2 + (Q[q * 3 + 1] - y) ** 2 + (Q[q * 3 + 2] - z) ** 2; if (d <= bd) { bd = d; best = q; } }
    return best;
  };
  const touch = (i: number, j: number) => { const P = parts[i].surf.pos, mine = new Set<number>(), theirs = new Set<number>(), memo = new Map<number, number>(); let len = 0;
    const n = (v: number) => { let q = memo.get(v); if (q == null) memo.set(v, (q = nearV(j, P, v))); return q; };
    for (const [a, b] of rims[i]) { const x = n(a), y = n(b); if (x < 0 || y < 0) continue; len += Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); mine.add(a); mine.add(b); theirs.add(x); theirs.add(y); }
    return { len, mine: [...mine], theirs: [...theirs] }; };
  const out: ModelSeam[] = [];
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    if ([0, 1, 2].some((k) => boxes[i][k] > boxes[j][k + 3] + tol || boxes[j][k] > boxes[i][k + 3] + tol)) continue;
    const x = touch(i, j), y = touch(j, i), len = Math.max(x.len, y.len);
    if (len < 1.5) continue;
    out.push(x.len >= y.len ? { a: i, b: j, len: Math.round(len * 10) / 10, av: x.mine, bv: x.theirs } : { a: i, b: j, len: Math.round(len * 10) / 10, av: y.theirs, bv: y.mine });
  }
  return out.sort((p, q) => q.len - p.len);
}

/** ชิ้นเล็ก = พื้นที่ไม่ถึง 1 ใน 5 ของชิ้นใหญ่สุด */
export function suggestSteps(parts: ModelPart[], seams: ModelSeam[]): SewStep[] {
  if (!parts.length) return [];
  const max = Math.max(...parts.map((p) => p.area)), big = parts.flatMap((p, i) => (p.area >= max * 0.2 ? [i] : [])), isBig = new Set(big);
  const link = (i: number, set: Set<number>) => seams.filter((s) => (s.a === i && set.has(s.b)) || (s.b === i && set.has(s.a)));
  const other = (s: ModelSeam, i: number) => (s.a === i ? s.b : s.a), sum = (l: ModelSeam[]) => Math.round(l.reduce((a, s) => a + s.len, 0) * 10) / 10;
  const steps: SewStep[] = [], done = new Set<number>();
  // 1) ชิ้นเล็กที่ติดบนชิ้นใหญ่ — ชิ้นแบบเดียวกันรวมเป็นขั้นเดียว
  const small = new Map<string, number[]>();
  parts.forEach((p, i) => { if (!isBig.has(i) && link(i, isBig).length) { const l = small.get(p.piece); if (l) l.push(i); else small.set(p.piece, [i]); } });
  // ติดกับชิ้นใหญ่ที่แตะยาวสุดชิ้นเดียว (สายที่พาดผ่านหลายชิ้นไม่ได้เย็บติดทุกชิ้น)
  for (const [k, l] of small) { const ls = l.map((i) => { const s = link(i, isBig)[0]; return { s, to: other(s, i) }; }); steps.push({ id: `s-${k}`, parts: l, to: [...new Set(ls.map((x) => x.to))], len: sum(ls.map((x) => x.s)) }); l.forEach((i) => done.add(i)); }
  // 2) ชิ้นใหญ่ เริ่มจากใหญ่สุด แล้วต่อชิ้นที่ขอบติดกันยาวสุด
  const placed = new Set<number>([big.reduce((a, b) => (parts[b].area > parts[a].area ? b : a), big[0])]);
  while (placed.size < big.length) {
    const c = big.filter((i) => !placed.has(i)).map((i) => ({ i, l: link(i, placed) })).sort((a, b) => sum(b.l) - sum(a.l))[0];
    steps.push({ id: `b-${parts[c.i].key}`, parts: [c.i], to: c.l.map((s) => other(s, c.i)), len: sum(c.l) }); placed.add(c.i);
  }
  // 3) ที่เหลือ (ติดเฉพาะชิ้นเล็ก หรือไม่แตะใคร)
  const rest = new Map<string, number[]>();
  parts.forEach((p, i) => { if (!isBig.has(i) && !done.has(i)) { const l = rest.get(p.piece); if (l) l.push(i); else rest.set(p.piece, [i]); } });
  const all = new Set(parts.map((_, i) => i));
  for (const [k, l] of rest) { const ls = l.flatMap((i) => link(i, all).map((s) => ({ s, to: other(s, i) }))); steps.push({ id: `r-${k}`, parts: l, to: [...new Set(ls.map((x) => x.to))].filter((x) => !l.includes(x)), len: sum(ls.map((x) => x.s)) }); }
  return steps;
}

/** ตั้งชื่อชิ้นจากตำแหน่ง/ทิศที่ชิ้นหันใน 3D (หน้า +z · บน +y) — เดาให้แก้ต่อ ไม่ใช่ข้อมูลจากไฟล์ */
export function namePieces(pieces: ModelPiece[], lang: "th" | "en" = "th"): string[] {
  const W = { front: ["ตัวหน้า", "Front"], back: ["ตัวหลัง", "Back"], both: ["ตัวหน้า/หลัง", "Front/back"], side: ["ชิ้นข้าง", "Side"], base: ["ก้น", "Base"], top: ["ชิ้นบน/ฝา", "Top / flap"], handle: ["หู/สาย", "Handle / strap"], tab: ["แถบเล็ก", "Small tab"], strip: ["แถบยาว", "Strip"] } as const;
  const info = pieces.map((p) => p.surfaces.map(({ pos, idx }) => {
    const face = [0, 0, 0], c = [0, 0, 0]; let sum = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, d] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), v = [0, 1, 2].map((k) => pos[d + k] - pos[a + k]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], ar = Math.hypot(...n) / 2; sum += ar;
      for (let k = 0; k < 3; k++) { face[k] += Math.abs(n[k]) / 2; c[k] += (ar * (pos[a + k] + pos[b + k] + pos[d + k])) / 3; }
    }
    return { face, c: c.map((v) => v / (sum || 1)), area: sum };
  }));
  const max = Math.max(0, ...pieces.map((p) => p.area)), big = pieces.map((p) => p.area >= max * 0.2), all = info.flatMap((l, i) => (big[i] ? l : []));
  const tot = (k: number) => all.reduce((s, x) => s + x.face[k], 0), F = tot(2) >= tot(0) ? 2 : 0, S = 2 - F;
  const w = all.reduce((s, x) => s + x.area, 0) || 1, mid = [0, 1, 2].map((k) => all.reduce((s, x) => s + x.c[k] * x.area, 0) / w);
  const kind = pieces.map((p, i): keyof typeof W => {
    const l = info[i], long = Math.max(p.w, p.h) / Math.max(0.1, Math.min(p.w, p.h)), y = l.reduce((s, x) => s + x.c[1], 0) / l.length;
    if (long >= 6) return y > mid[1] && Math.max(p.w, p.h) >= 15 ? "handle" : Math.max(p.w, p.h) >= 15 ? "strip" : "tab";
    if (!big[i]) return "tab";
    const one = l[0], ax = one.face.indexOf(Math.max(...one.face));
    if (ax === 1) return one.c[1] < mid[1] ? "base" : "top";
    if (ax === S) return "side";
    const ahead = l.filter((x) => x.c[F] >= mid[F]).length; return ahead && ahead < l.length ? "both" : ahead ? "front" : "back";
  });
  const total = new Map<string, number>(), seen = new Map<string, number>(); kind.forEach((k) => total.set(k, (total.get(k) ?? 0) + 1));
  return kind.map((k) => { const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return W[k][lang === "en" ? 1 : 0] + ((total.get(k) ?? 0) > 1 ? ` ${n}` : ""); });
}
