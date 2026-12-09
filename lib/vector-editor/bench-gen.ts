/**
 * Vector Editor — ไฟล์ทดสอบความลื่น (เซสชัน 2 · สเปก 22.6) — ยกมาจากโปรเจกต์ทดลอง vector-spike/gen-svg.mjs
 *   สร้าง SVG หลายหมื่นจุด: 4 เลเยอร์ › กลุ่ม › กลุ่มย่อย + clip-path + สีพื้น/เส้น/ความโปร่ง กระจายเต็มหน้า 4000×3000
 *   ใส่ data-vid + ต้นไม้ (VTreeNode) ให้เลย → เปิดในผ้าใบตัวจริงได้ทันที ไม่ต้องผ่านตัวนำเข้า
 *   BENCH_FILES = ชุดมาตรฐาน 20k / 50k / 100k / 100k ชิ้นเล็กเยอะ (ชุดเดียวกับ spike — เทียบตัวเลขข้ามเซสชันได้)
 *   ไฟล์ pure (ไม่พึ่ง DOM) · ค่าสุ่มคงที่ (seed) → ได้ไฟล์เดิมทุกครั้ง
 * ใช้ที่: หน้า /design/vector/bench · เทสต์ lib/__tests__/vector-editor-core.test.ts
 */
import type { VTreeNode } from "./import-svg";

export const BENCH_FILES = [
  { key: "20k", label: "2 หมื่นจุด", nodes: 20000, many: false },
  { key: "50k", label: "5 หมื่นจุด", nodes: 50000, many: false },
  { key: "100k", label: "1 แสนจุด", nodes: 100000, many: false },
  { key: "100k-many", label: "1 แสนจุด ชิ้นเล็กเยอะ (แบบไฟล์ trace/ลายปัก)", nodes: 100000, many: true },
] as const;
export type BenchFileKey = (typeof BENCH_FILES)[number]["key"];

const COLORS = ["#8b5a2b", "#c0392b", "#2c3e50", "#16a085", "#d35400", "#7f8c8d", "#f1c40f", "#34495e"];

export function makeBenchSvg(total: number, many = false): { svg: string; tree: VTreeNode; nodes: number; paths: number; width: number; height: number } {
  let seed = 12345 + total;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const f = (n: number) => n.toFixed(1);
  const blob = (cx: number, cy: number, r: number, nodes: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < nodes; i++) {
      const a = (i / nodes) * Math.PI * 2;
      const rr = r * (0.75 + 0.25 * Math.sin(a * 5 + rnd() * 0.5) + rnd() * 0.08);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i <= nodes; i++) {
      const p0 = pts[i - 1], p1 = pts[i % nodes], k = 0.3;
      const c1 = [p0[0] + (p1[0] - p0[0]) * k + (rnd() - 0.5) * r * 0.05, p0[1] + (p1[1] - p0[1]) * k];
      const c2 = [p1[0] - (p1[0] - p0[0]) * k, p1[1] - (p1[1] - p0[1]) * k + (rnd() - 0.5) * r * 0.05];
      d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p1[0])} ${f(p1[1])}`;
    }
    return d + "Z";
  };
  const W = 4000, H = 3000;
  let used = 0, paths = 0, clipId = 0, vid = 0;
  const id = () => `v1-${++vid}`;
  const defs: string[] = [];
  const layers: string[] = [];
  const treeLayers: VTreeNode[] = [];
  for (let L = 0; L < 4; L++) {
    const groups: string[] = [];
    const tGroups: VTreeNode[] = [];
    while (used < (total * (L + 1)) / 4) {
      const gx = rnd() * (W - 400), gy = rnd() * (H - 300);
      const subs: string[] = [];
      const tSubs: VTreeNode[] = [];
      const nSub = 2 + Math.floor(rnd() * 3);
      for (let s = 0; s < nSub && used < (total * (L + 1)) / 4; s++) {
        const items: string[] = [];
        const tItems: VTreeNode[] = [];
        const nItems = many ? 10 + Math.floor(rnd() * 20) : 3 + Math.floor(rnd() * 6);
        for (let k = 0; k < nItems && used < (total * (L + 1)) / 4; k++) {
          const big = !many && rnd() < 0.04;
          const nodes = big ? 400 + Math.floor(rnd() * 1200) : many ? 6 + Math.floor(rnd() * 14) : 12 + Math.floor(rnd() * 50);
          const r = big ? 60 + rnd() * 120 : 8 + rnd() * 40;
          const d = blob(rnd() * 380, rnd() * 280, r, nodes);
          const fill = COLORS[Math.floor(rnd() * COLORS.length)];
          const stroke = rnd() < 0.5 ? ` stroke="#222" stroke-width="${(0.5 + rnd() * 2).toFixed(1)}"` : "";
          const v = id();
          items.push(`<path data-vid="${v}" d="${d}" fill="${fill}" fill-opacity="${(0.6 + rnd() * 0.4).toFixed(2)}"${stroke}/>`);
          tItems.push({ vid: v, type: "path", name: `เส้น ${paths + 1}`, nodes });
          used += nodes; paths++;
        }
        let clip = "";
        if (rnd() < 0.15) {
          const cid = `c${clipId++}`;
          defs.push(`<clipPath id="${cid}"><rect x="${(rnd() * 80).toFixed(0)}" y="${(rnd() * 60).toFixed(0)}" width="${(200 + rnd() * 150).toFixed(0)}" height="${(150 + rnd() * 100).toFixed(0)}" rx="20"/></clipPath>`);
          clip = ` clip-path="url(#${cid})"`;
        }
        const sx = (rnd() - 0.5) * 60, sy = (rnd() - 0.5) * 60;
        const v = id();
        subs.push(`<g data-vid="${v}" transform="matrix(1 0 0 1 ${f(sx)} ${f(sy)})"${clip}>${items.join("")}</g>`);
        tSubs.push({ vid: v, type: clip ? "clip" : "group", name: clip ? "กลุ่มตัดขอบ (clip)" : "กลุ่มย่อย", children: tItems });
      }
      const v = id();
      groups.push(`<g data-vid="${v}" transform="matrix(1 0 0 1 ${f(gx)} ${f(gy)})">${subs.join("")}</g>`);
      tGroups.push({ vid: v, type: "group", name: "กลุ่ม", children: tSubs });
    }
    const v = id();
    layers.push(`<g data-vid="${v}" data-layer="Layer ${L + 1}" data-name="Layer ${L + 1}">${groups.join("")}</g>`);
    treeLayers.push({ vid: v, type: "layer", name: `Layer ${L + 1}`, named: true, children: tGroups });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.join("")}</defs>${layers.join("")}</svg>`;
  return { svg, tree: { vid: "v1-0", type: "artboard", name: "หน้า 1", children: treeLayers }, nodes: used, paths, width: W, height: H };
}

/** ค่ากลางของตัวเลขหลายรอบ (สเปก spike ข้อ 9: รัน 3 รอบเอาค่ากลาง) */
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** fps จากเวลาแต่ละเฟรม (ms) */
export function fpsOf(frameMs: number[]): number {
  const total = frameMs.reduce((a, b) => a + b, 0);
  return total > 0 ? Math.round((frameMs.length / total) * 1000) : 0;
}
/** ผ่านเกณฑ์ไหม: ซูม/เลื่อน/ลาก ≥ 55 fps (เป้า 60 เผื่อแกว่ง) · วาดเต็มตอนปล่อย ≤ 120 ms */
export function benchVerdict(r: { zoomFps: number; panFps: number; dragFps: number; settleMs: number }): { ok: boolean; notes: string[] } {
  const notes: string[] = [];
  if (r.zoomFps < 55) notes.push(`ซูม ${r.zoomFps} fps (ต่ำกว่า 60)`);
  if (r.panFps < 55) notes.push(`เลื่อน ${r.panFps} fps (ต่ำกว่า 60)`);
  if (r.dragFps < 55) notes.push(`ลาก ${r.dragFps} fps (ต่ำกว่า 60)`);
  if (r.settleMs > 120) notes.push(`วาดเต็มหลังปล่อย ${Math.round(r.settleMs)} ms (กระตุกให้เห็น)`);
  return { ok: notes.length === 0, notes };
}
