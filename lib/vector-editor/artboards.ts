/**
 * หลายอาร์ตบอร์ดบนผ้าใบเดียว (แบบ Illustrator) · 2026-12-10
 *
 * แนวคิด: ไฟล์หลายหน้า (.ai หลายอาร์ตบอร์ด / PDF หลายหน้า) → รวมเป็นเอกสารเดียว เรียงหน้าเป็นแถว (เว้นช่อง)
 *   อาร์ตบอร์ด = แค่กรอบสี่เหลี่ยม (ชิ้นงานไม่ได้ "เป็นของ" อาร์ตบอร์ด) — ย้าย/คัดลอกชิ้นข้ามอาร์ตบอร์ดได้เลย
 *   บันทึก = แยกกลับเป็นหน้า: ชิ้นที่จุดกลางอยู่ในอาร์ตบอร์ดไหน = ไปหน้านั้น (ไม่อยู่ในอันไหน = อันที่ใกล้สุด)
 *     กลุ่มที่คร่อมหลายอาร์ตบอร์ด (ไม่ใช่กลุ่มตัดขอบ) = แตกเข้าไปจัดทีละชิ้นข้างใน → เปิดไฟล์ใหม่ไม่มีชิ้นซ้ำ
 *   ส่งออก/พิมพ์หน้าเดียว = เอกสารเดิมแต่ครอปที่กรอบอาร์ตบอร์ด (เหมือน Illustrator)
 * รายการอาร์ตบอร์ดเก็บในแอตทริบิวต์ data-ve-artboards ของ <svg> (ย้อนกลับ/ทำซ้ำได้ด้วยประวัติ)
 * ใช้ที่: lib/vector-editor/scene (artboards/active) · app/design/vector/[id]/editor-view (รวม/แยก/บันทึก) · vector-canvas (วาดกรอบ+ป้าย)
 */
import type { Box } from "./geometry";
import type { VTreeNode } from "./import-svg";

export type Artboard = {
  name: string;
  /** กรอบในพิกัดเอกสารรวม */
  box: Box;
  /** หน้าในไฟล์ต้นฉบับ (0-based) · null = อาร์ตบอร์ดที่เพิ่มใหม่ */
  src: number | null;
};

/** ช่องห่างระหว่างอาร์ตบอร์ดตอนเรียงเป็นแถว (มม.) */
export const ARTBOARD_GAP_MM = 20;
export const ARTBOARDS_ATTR = "data-ve-artboards";

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** ชื่อแบบ Illustrator "01 - Artboard 1" (มีชื่อเดิมใช้ชื่อเดิม) */
export function artboardLabel(i: number, name?: string | null): string {
  const n = (name ?? "").trim();
  return n || `${String(i + 1).padStart(2, "0")} - Artboard ${i + 1}`;
}

/** เรียงเป็นแถวซ้าย→ขวา ชิดบน เว้นช่อง gap (หน่วยเอกสาร) */
export function layoutRow(sizes: { w: number; h: number }[], gap: number): Box[] {
  let x = 0;
  return sizes.map((s) => { const b: Box = [r3(x), 0, r3(x + s.w), r3(s.h)]; x += s.w + gap; return b; });
}

/** วางอาร์ตบอร์ดใหม่ต่อท้ายแถว (ขวาสุด) ขนาด w×h */
export function nextArtboardBox(boards: Box[], w: number, h: number, gap: number): Box {
  if (!boards.length) return [0, 0, w, h];
  const right = Math.max(...boards.map((b) => b[2])), top = Math.min(...boards.map((b) => b[1]));
  return [r3(right + gap), r3(top), r3(right + gap + w), r3(top + h)];
}

/** อาร์ตบอร์ดเจ้าของจุดนี้: อยู่ในกรอบไหน (ตัวแรก) · ไม่อยู่ในอันไหน = กรอบที่ใกล้สุด */
export function ownerOf(pt: [number, number], boards: Box[]): number {
  if (!boards.length) return -1;
  const [x, y] = pt;
  const inside = boards.findIndex((b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
  if (inside >= 0) return inside;
  let best = 0, bd = Infinity;
  boards.forEach((b, i) => {
    const dx = Math.max(b[0] - x, 0, x - b[2]), dy = Math.max(b[1] - y, 0, y - b[3]);
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** กรอบนี้แตะอาร์ตบอร์ดกี่อัน (ใช้ตัดสินว่าต้องแตกกลุ่มไหม) */
export function boardsTouched(b: Box, boards: Box[]): number[] {
  const out: number[] = [];
  boards.forEach((a, i) => { if (b[0] < a[2] && b[2] > a[0] && b[1] < a[3] && b[3] > a[1]) out.push(i); });
  return out;
}

/** กรอบรวมของทุกอาร์ตบอร์ด */
export function unionBoards(boards: Box[]): Box {
  if (!boards.length) return [0, 0, 1, 1];
  return [Math.min(...boards.map((b) => b[0])), Math.min(...boards.map((b) => b[1])), Math.max(...boards.map((b) => b[2])), Math.max(...boards.map((b) => b[3]))];
}

/**
 * เติมคำนำหน้าให้ id ทั้งไฟล์ (กัน id ชนกันตอนรวมหลายหน้า — ตัวแปลง PDF ตั้ง clip_1 / image_1 ซ้ำทุกหน้า)
 * แก้ทั้ง id="…" · url(#…) · href="#…" / xlink:href="#…"
 */
export function prefixSvgIds(svg: string, prefix: string): string {
  if (!prefix) return svg;
  return svg
    .replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_m, a: string, q: string, id: string) => `${a}${q}${prefix}${id}${q}`)
    .replace(/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g, (_m, q: string, id: string) => `url(${q}#${prefix}${id}${q})`)
    .replace(/(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/g, (_m, a: string, q: string, id: string) => `${a}${q}#${prefix}${id}${q}`);
}

export function parseArtboards(attr: string | null | undefined): Artboard[] | null {
  if (!attr) return null;
  try {
    const raw = JSON.parse(attr) as { n?: string; b?: number[]; s?: number | null }[];
    if (!Array.isArray(raw) || !raw.length) return null;
    const out: Artboard[] = [];
    for (const a of raw) {
      const b = a.b;
      if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) continue;
      out.push({ name: String(a.n ?? ""), box: [b[0], b[1], b[2], b[3]], src: typeof a.s === "number" ? a.s : null });
    }
    return out.length ? out : null;
  } catch { return null; }
}
export function serializeArtboards(list: Artboard[]): string {
  return JSON.stringify(list.map((a) => ({ n: a.name, b: a.box.map(r3), s: a.src })));
}

// ───────── รวม / แยก (ใช้ DOM ของเบราว์เซอร์) ─────────
const NON_DRAW_TOP = new Set(["defs", "style", "title", "desc", "metadata", "sodipodi:namedview"]);
const lname = (el: Element) => (el.localName || el.nodeName).toLowerCase();
const XLINK = "http://www.w3.org/1999/xlink";

export type CombinePage = { svg: string; tree: VTreeNode; width: number; height: number; mmPerUnit: number; name: string };
export type Combined = { svg: string; tree: VTreeNode; width: number; height: number; mmPerUnit: number; artboards: Artboard[] };

function viewBoxOf(svg: Element, w: number, h: number): Box {
  const vb = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  return vb.length === 4 && vb.every(Number.isFinite) ? [vb[0], vb[1], vb[0] + vb[2], vb[1] + vb[3]] : [0, 0, w, h];
}

/** หลายหน้า → เอกสารเดียว (หน่วยตามหน้าแรก · หน้าอื่นที่หน่วยต่างย่อ/ขยายให้ขนาดจริงเท่าเดิม) */
export function combinePages(pages: CombinePage[]): Combined {
  const mm0 = pages[0].mmPerUnit || 1;
  const P = new DOMParser();
  const parsed = pages.map((p, i) => {
    const d = P.parseFromString(i ? prefixSvgIds(p.svg, `ab${i}-`) : p.svg, "image/svg+xml");
    const root = d.documentElement;
    return { root, vb: viewBoxOf(root, p.width, p.height), k: (p.mmPerUnit || mm0) / mm0 };
  });
  const boards = layoutRow(parsed.map((q) => ({ w: (q.vb[2] - q.vb[0]) * q.k, h: (q.vb[3] - q.vb[1]) * q.k })), ARTBOARD_GAP_MM / mm0);
  const out = P.parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="${XLINK}"></svg>`, "image/svg+xml");
  const root = out.documentElement;
  for (const a of Array.from(parsed[0].root.attributes)) if (!["viewBox", "width", "height"].includes(a.name)) { try { root.setAttribute(a.name, a.value); } catch { /* ข้าม */ } }
  const defs = out.createElementNS("http://www.w3.org/2000/svg", "defs");
  root.appendChild(defs);
  parsed.forEach((q, i) => {
    const b = boards[i];
    const tf = `translate(${r3(b[0] - q.vb[0] * q.k)} ${r3(b[1] - q.vb[1] * q.k)})${q.k !== 1 ? ` scale(${r3(q.k)})` : ""}`;
    for (const ch of Array.from(q.root.children)) {
      const node = out.importNode(ch, true) as Element;
      const t = lname(ch);
      if (t === "defs") { for (const c of Array.from(node.childNodes)) defs.appendChild(c); continue; }
      if (NON_DRAW_TOP.has(t)) { root.insertBefore(node, defs.nextSibling); continue; }
      const own = node.getAttribute("transform");
      node.setAttribute("transform", own ? `${tf} ${own}` : tf);
      root.appendChild(node);
    }
  });
  const artboards: Artboard[] = pages.map((p, i) => ({ name: artboardLabel(i, p.name && !/^หน้า \d+$/.test(p.name) ? p.name : null), box: boards[i], src: i }));
  const u = unionBoards(boards);
  root.setAttribute("viewBox", `${r3(u[0])} ${r3(u[1])} ${r3(u[2] - u[0])} ${r3(u[3] - u[1])}`);
  root.setAttribute("width", `${r3((u[2] - u[0]) * mm0)}mm`);
  root.setAttribute("height", `${r3((u[3] - u[1]) * mm0)}mm`);
  root.setAttribute(ARTBOARDS_ATTR, serializeArtboards(artboards));
  const multi = pages.length > 1;
  const tree: VTreeNode = {
    ...pages[0].tree,
    name: "ทุกอาร์ตบอร์ด",
    children: pages.flatMap((p, i) => (p.tree.children ?? []).map((c) => (multi ? { ...c, name: `${String(i + 1).padStart(2, "0")} · ${c.name}` } : c))),
  };
  return { svg: new XMLSerializer().serializeToString(out), tree, width: u[2] - u[0], height: u[3] - u[1], mmPerUnit: mm0, artboards };
}

/** ครอปเอกสารรวมให้เห็นแค่อาร์ตบอร์ดเดียว (ส่งออก/พิมพ์/รูปตัวอย่างหน้าเดียว) */
export function cropToArtboard(svgText: string, box: Box, mmPerUnit: number): string {
  const d = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = d.documentElement;
  root.removeAttribute(ARTBOARDS_ATTR);
  const w = box[2] - box[0], h = box[3] - box[1];
  root.setAttribute("viewBox", `${r3(box[0])} ${r3(box[1])} ${r3(w)} ${r3(h)}`);
  root.setAttribute("width", `${r3(w * mmPerUnit)}mm`);
  root.setAttribute("height", `${r3(h * mmPerUnit)}mm`);
  return new XMLSerializer().serializeToString(d);
}

/**
 * แยกเอกสารรวมกลับเป็นหน้า (ตอนบันทึก) — ชิ้นไปหน้าที่จุดกลางอยู่ · กลุ่มคร่อมหลายหน้าแตกเข้าไปจัดข้างใน
 * @param boxOf กรอบของ element ในพิกัดเอกสาร (จาก scene) · null = ไม่รู้ → หน้าแรก
 */
export function splitArtboards(svgText: string, boards: Artboard[], mmPerUnit: number, boxOf: (el: Element) => Box | null): string[] {
  const src = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const sroot = src.documentElement;
  const B = boards.map((a) => a.box);
  const owner = (el: Element, fb = 0) => { const b = boxOf(el); return b ? ownerOf([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], B) : fb; };
  return boards.map((ab, i) => {
    const d = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="${XLINK}"></svg>`, "image/svg+xml");
    const root = d.documentElement;
    for (const a of Array.from(sroot.attributes)) if (!["viewBox", "width", "height", ARTBOARDS_ATTR].includes(a.name)) { try { root.setAttribute(a.name, a.value); } catch { /* ข้าม */ } }
    const w = ab.box[2] - ab.box[0], h = ab.box[3] - ab.box[1];
    root.setAttribute("viewBox", `0 0 ${r3(w)} ${r3(h)}`);
    root.setAttribute("width", `${r3(w * mmPerUnit)}mm`);
    root.setAttribute("height", `${r3(h * mmPerUnit)}mm`);
    const shift = `translate(${r3(-ab.box[0])} ${r3(-ab.box[1])})`;
    /** ใส่ลูกของ el ที่เป็นของหน้านี้ลง target · คืนจำนวนที่ใส่ · fb = เจ้าของสำรอง (ชิ้นที่หากรอบไม่ได้) */
    const fill = (el: Element, target: Element, fb: number): number => {
      let n = 0;
      for (const ch of Array.from(el.children)) {
        const t = lname(ch);
        if (t === "defs" || NON_DRAW_TOP.has(t)) continue;
        const b = boxOf(ch);
        // กลุ่มที่คร่อมหลายหน้า หรือหากรอบไม่ได้ (กลุ่มที่ไม่อยู่ในทะเบียนชิ้น) = แตกเข้าไปจัดลูกทีละชิ้น
        const splittable = t === "g" && !ch.getAttribute("clip-path") && !ch.getAttribute("mask") && (!b || boardsTouched(b, B).length > 1);
        if (splittable) {
          const shell = d.importNode(ch, false) as Element;
          if (fill(ch, shell, owner(ch, fb))) { target.appendChild(shell); n++; }
        } else if ((b ? owner(ch) : fb) === i) { target.appendChild(d.importNode(ch, true)); n++; }
      }
      return n;
    };
    for (const ch of Array.from(sroot.children)) {
      const t = lname(ch);
      if (t === "defs" || NON_DRAW_TOP.has(t)) { root.appendChild(d.importNode(ch, true)); continue; }
      const own = ch.getAttribute("transform");
      if (t === "g") {
        const shell = d.importNode(ch, false) as Element;
        shell.setAttribute("transform", own ? `${shift} ${own}` : shift);
        // เลเยอร์ที่ไม่มีชิ้นของหน้านี้ = ไม่ใส่ (กันเลเยอร์ว่างงอกทุกครั้งที่บันทึก) · ชิ้นหากรอบไม่ได้ = ตามเลเยอร์
        if (fill(ch, shell, owner(ch))) root.appendChild(shell);
      } else if (owner(ch) === i) {
        const node = d.importNode(ch, true) as Element;
        node.setAttribute("transform", own ? `${shift} ${own}` : shift);
        root.appendChild(node);
      }
    }
    return new XMLSerializer().serializeToString(d);
  });
}
