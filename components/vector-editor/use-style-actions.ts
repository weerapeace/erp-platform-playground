"use client";
/**
 * Vector Editor — คำสั่งสี/ลักษณะ/ข้อความ (เซสชัน 3b) · ทุกคำสั่งผ่าน CommandHistory → Ctrl+Z ย้อนได้
 *   setLook = พื้น/เส้น/ความหนา มม./ความโปร่ง/เส้นประ/ปลายมน ของชิ้นที่เลือก (ทุกชิ้นปลายทางในกลุ่ม)
 *   eyedrop = ดูดลักษณะจากชิ้นที่คลิก ใส่ให้ชิ้นที่เลือก · replaceColor = แทนสีทั้งไฟล์/ในชิ้นที่เลือก
 *   ข้อความ: สร้าง (คลิกด้วยเครื่องมือ T) · แก้ (ข้อความ/ฟอนต์/ขนาด มม./ระยะตัวอักษร/ระยะบรรทัด/จัดชิด/หนา/เอียง/ขีดเส้นใต้) · ค้นหา-แทนที่ทั้งไฟล์
 *   วิธีย้อนข้อความ = เก็บ attribute + ลูกของ <text> ทั้งก้อน (ไม่สลับ element → ต้นไม้/ผ้าใบยังชี้ตัวเดิม)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useCallback } from "react";
import { STROKE_ALIGNS, STROKE_ALIGN_ATTR, isClosedD, parseStrokeAlign, type StrokeAlign } from "@/lib/vector-editor/stroke-align";
import { eyedropSource } from "@/lib/vector-editor/eyedrop";
import type { CommandHistory } from "@/lib/vector-editor/command-history";
import { inv, isIdent, matScale, matToString } from "@/lib/vector-editor/geometry";
import type { SceneNode, VectorScene } from "@/lib/vector-editor/scene";
import { attach, detach, insertTarget, newVid } from "@/lib/vector-editor/scene-edit";
import { outlineSvgTexts, type FontResolver } from "@/lib/vector-editor/text-outline";
import { wrapText } from "@/lib/vector-editor/text-wrap";
import { DEFAULT_DRAW_LOOK, type DrawLook } from "@/lib/vector-editor/draw-look";
import { drawLeaves, readLook, replaceColor as replaceColorIn, restoreStyle, setStyleProps, strokeUnits, type Look } from "@/lib/vector-editor/scene-style";

type Toast = { info: (m: string) => void; error: (m: string) => void };
type Args = { scene: VectorScene | null; history: CommandHistory; refresh: () => void; selection: string[]; setSelection: (v: string[]) => void; isolate: string | null; toast: Toast;
  /** สีสำหรับชิ้นที่จะวาดต่อ — หลอดดูดสีตอนไม่ได้เลือกอะไร = ตั้งค่านี้ */
  drawLook?: DrawLook; setDrawLook?: (l: DrawLook) => void };
const TEXT_PROPS = ["font-family", "font-size", "font-weight", "font-style", "letter-spacing", "text-decoration"] as const;
const PAINT_PROPS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "fill-opacity", "stroke-opacity", "stroke-linecap", "stroke-linejoin"] as const;

export type TextSpec = {
  text: string;
  /** ชื่อตระกูลฟอนต์ที่ใส่ใน SVG (ชื่อในคลังฟอนต์บริษัท หรือ Google Fonts) */
  family: string;
  sizeMm: number;
  /** ระยะตัวอักษร (1/1000 em แบบ Illustrator) */
  tracking: number;
  /** ระยะบรรทัด % ของขนาดตัวอักษร */
  leading: number;
  anchor: "start" | "middle" | "end";
  bold: boolean; italic: boolean; underline: boolean;
  fill: string;
};
export const DEFAULT_TEXT: TextSpec = { text: "", family: "Sarabun", sizeMm: 8, tracking: 0, leading: 120, anchor: "start", bold: false, italic: false, underline: false, fill: "#1C1C1B" };

const SVGNS = "http://www.w3.org/2000/svg";
type ElSnap = { attrs: [string, string][]; kids: Node[] };
const snap = (el: Element): ElSnap => ({ attrs: Array.from(el.attributes).map((a) => [a.name, a.value]), kids: Array.from(el.childNodes).map((n) => n.cloneNode(true)) });
function restoreSnap(el: Element, s: ElSnap) {
  for (const a of Array.from(el.attributes)) el.removeAttribute(a.name);
  for (const [k, v] of s.attrs) el.setAttribute(k, v);
  while (el.firstChild) el.removeChild(el.firstChild);
  for (const k of s.kids) el.appendChild(k.cloneNode(true));
}
const fam = (f: string) => `'${f.replace(/'/g, "")}'`;
const textOf = (el: Element) => {
  const lines = Array.from(el.children).filter((c) => (c.localName || c.nodeName).toLowerCase() === "tspan");
  return lines.length ? lines.map((l) => l.textContent ?? "").join("\n") : el.textContent ?? "";
};

/** เขียน <text> ใหม่ตามสเปก (หน่วยของ element) · x/y = จุดเริ่มบรรทัดแรก (baseline) */
function writeText(el: Element, spec: TextSpec, sizeU: number, x: number, y: number) {
  while (el.firstChild) el.removeChild(el.firstChild);
  el.setAttribute("x", String(x)); el.setAttribute("y", String(y));
  setStyleProps(el, {
    "font-family": fam(spec.family), "font-size": `${Math.round(sizeU * 1000) / 1000}px`,
    "font-weight": spec.bold ? "700" : null, "font-style": spec.italic ? "italic" : null,
    "text-decoration": spec.underline ? "underline" : null, "text-anchor": spec.anchor === "start" ? null : spec.anchor,
    "letter-spacing": spec.tracking ? `${Math.round(spec.tracking) / 1000}em` : null,
    fill: spec.fill, stroke: null,
  });
  const lines = spec.text.split("\n");
  lines.forEach((ln, i) => {
    const t = el.ownerDocument.createElementNS(SVGNS, "tspan");
    t.setAttribute("x", String(x));
    if (i) t.setAttribute("dy", String(Math.round(sizeU * (spec.leading / 100) * 1000) / 1000)); else t.setAttribute("y", String(y));
    t.textContent = ln || " ";
    el.appendChild(t);
  });
}

/** วัดความกว้างข้อความ (หน่วยของ element) — ใช้ตัดบรรทัดกล่องข้อความ */
let measureCtx: CanvasRenderingContext2D | null = null;
function measureFor(spec: TextSpec, sizeU: number): (s: string) => number {
  if (!measureCtx && typeof document !== "undefined") measureCtx = document.createElement("canvas").getContext("2d");
  const ctx = measureCtx;
  const track = (spec.tracking / 1000) * sizeU;
  if (!ctx) return (s) => s.length * sizeU * 0.55 + s.length * track;
  ctx.font = `${spec.italic ? "italic " : ""}${spec.bold ? 700 : 400} 100px ${fam(spec.family)}, sans-serif`;
  return (s) => (ctx.measureText(s).width / 100) * sizeU + s.length * track;
}
/** เขียนข้อความ · กล่องข้อความ (data-area-w) = ตัดบรรทัดตามความกว้าง + เก็บข้อความดิบไว้ใน data-raw */
function writeTextArea(el: Element, spec: TextSpec, sizeU: number, x: number, y: number, areaW: number | null) {
  if (areaW && areaW > 0) {
    writeText(el, { ...spec, text: wrapText(spec.text, areaW, measureFor(spec, sizeU)) }, sizeU, x, y);
    el.setAttribute("data-area-w", String(Math.round(areaW * 1000) / 1000));
    el.setAttribute("data-raw", spec.text);
  } else {
    writeText(el, spec, sizeU, x, y);
    el.removeAttribute("data-area-w"); el.removeAttribute("data-raw");
  }
}

export function useStyleActions({ scene, history, refresh, selection, setSelection, isolate, toast, drawLook = DEFAULT_DRAW_LOOK, setDrawLook }: Args) {
  const editable = useCallback((vids: string[]) => (scene ? vids.filter((v) => { const n = scene.node(v); return n?.el && !n.effLocked && n !== scene.root; }) : []), [scene]);

  /** ทำกับหลาย element แล้วจดเป็น 1 ก้าว (เก็บ style เดิม/ใหม่) */
  const styleCmd = useCallback((els: Element[], apply: (el: Element) => void, label: string, mergeKey?: string) => {
    if (!scene || !els.length) return;
    const before = els.map((e) => e.getAttribute("style"));
    els.forEach(apply);
    const after = els.map((e) => e.getAttribute("style"));
    scene.clearPaintCache();
    refresh();
    history.record({
      label, mergeKey,
      do: () => { els.forEach((e, i) => restoreStyle(e, after[i])); refresh(); },
      undo: () => { els.forEach((e, i) => restoreStyle(e, before[i])); refresh(); },
    });
  }, [scene, history, refresh]);

  /** ลักษณะของชิ้นแรกที่เลือก (โชว์ในแผง) */
  const currentLook = useCallback((): Look | null => {
    if (!scene || !selection.length) return null;
    const leaf = drawLeaves(scene, selection)[0];
    return leaf ? readLook(scene, leaf) : null;
  }, [scene, selection]);

  const setLook = useCallback((p: Partial<Look>, mergeKey?: string) => {
    if (!scene) return;
    const list = editable(selection);
    if (!list.length) { if (selection.length) toast.info("ชิ้นที่เลือกถูกล็อกอยู่"); return; }
    const key = mergeKey ?? `look:${Object.keys(p).join(",")}:${list.join(",")}`;
    if (p.opacity != null) {
      // ความโปร่งของทั้งชิ้น (ไม่ใช่ทีละเส้น) แบบ Illustrator
      const els = list.map((v) => scene.node(v)!.el!);
      styleCmd(els, (el) => setStyleProps(el, { opacity: p.opacity! >= 1 ? null : String(Math.max(0, Math.round(p.opacity! * 1000) / 1000)) }), "ความโปร่ง", key);
      return;
    }
    const leaves = drawLeaves(scene, list);
    styleCmd(leaves, (el) => {
      const props: Record<string, string | null> = {};
      if (p.fill !== undefined) props.fill = p.fill ?? "none";
      if (p.stroke !== undefined) props.stroke = p.stroke ?? "none";
      if (p.strokeMm != null) props["stroke-width"] = String(Math.round(strokeUnits(scene, el, p.strokeMm) * 10000) / 10000);
      if (p.dashed != null) {
        const w = strokeUnits(scene, el, Math.max(p.strokeMm ?? readLook(scene, el).strokeMm, 0.1));
        props["stroke-dasharray"] = p.dashed ? `${Math.round(w * 4 * 1000) / 1000} ${Math.round(w * 3 * 1000) / 1000}` : null;
      }
      const op = (v: number) => (v >= 1 ? null : String(Math.max(0, Math.round(v * 1000) / 1000)));
      if (p.fillOpacity != null) props["fill-opacity"] = op(p.fillOpacity);
      if (p.strokeOpacity != null) props["stroke-opacity"] = op(p.strokeOpacity);
      if (p.round != null) { props["stroke-linecap"] = p.round ? "round" : null; props["stroke-linejoin"] = p.round ? "round" : null; }
      setStyleProps(el, props);
    }, p.fill !== undefined ? "เปลี่ยนสีพื้น" : p.stroke !== undefined ? "เปลี่ยนสีเส้น" : p.strokeMm != null ? "เปลี่ยนความหนาเส้น" : p.dashed != null ? "เส้นประ" : p.fillOpacity != null ? "ความทึบสีพื้น" : p.strokeOpacity != null ? "ความทึบสีเส้น" : "ปลายเส้น", key);
  }, [scene, selection, editable, styleCmd, toast]);

  /**
   * หลอดดูดสี (แบบ Illustrator) — คลิกชิ้นต้นแบบ (index ใน scene.items)
   *   มีชิ้นที่เลือก: ใส่ สีพื้น+สีเส้น+ความหนา+เส้นประ+ความทึบ+ปลายเส้น ให้ชิ้นที่เลือก · ข้อความ→ข้อความ = ฟอนต์/ขนาด/น้ำหนัก/ระยะตัวอักษรด้วย
   *   shift = ดูดสีเดียว (สีพื้นของต้นแบบ ถ้าไม่มีใช้สีเส้น) ใส่เป็นสีพื้น
   *   ไม่ได้เลือกอะไร: เก็บเป็นสีสำหรับชิ้นที่จะวาดต่อ (โชว์ในช่องสีของแผง)
   *   pixel = สีพิกเซลจริง (คลิกรูปถ่าย หรือ Shift) — ใช้เป็นสีพื้นอย่างเดียว (แบบ Illustrator ดูดจากรูป) · lib/vector-editor/eyedrop
   */
  const eyedrop = useCallback((itemIndex: number, opts: { shift?: boolean; pixel?: string | null } = {}) => {
    if (!scene) return;
    const it = itemIndex >= 0 ? scene.items[itemIndex] : undefined;
    const el = it ? scene.node(it.vid)?.el : undefined;
    const src = it && el ? eyedropSource(it.kind, scene.resolvedStyle(el), (id) => scene.gradientFirstStop(id)) : null;
    // รูปถ่าย / Shift: สีพิกเซล → เป็นสีพื้น (เส้นคงเดิม)
    if (opts.pixel !== undefined || src?.mode === "pixel") {
      const px = opts.pixel ?? null;
      if (!px) { toast.info("ตรงนี้ไม่มีสีให้ดูด (พื้นใส)"); return; }
      const targets = editable(selection).filter((v) => v !== it?.vid);
      if (!targets.length) {
        if (!setDrawLook) { toast.info(`สี ${px}`); return; }
        setDrawLook({ ...drawLook, fill: px });
        toast.info(`เก็บสีไว้วาดชิ้นถัดไป · พื้น ${px} · เส้น ${drawLook.stroke ?? "ไม่มี"}`);
        return;
      }
      styleCmd(drawLeaves(scene, targets), (e) => setStyleProps(e, { fill: px }), `ดูดสี ${px}`);
      return;
    }
    if (!it || !el || !src || src.mode !== "vector") return;
    const look = { ...readLook(scene, el), fill: src.fill, stroke: src.stroke };
    const st = scene.resolvedStyle(el);
    const list = editable(selection).filter((v) => v !== it.vid);
    const one = look.fill ?? look.stroke ?? null;
    if (!list.length) {
      if (!setDrawLook) { toast.info(`สีพื้น ${look.fill ?? "ไม่มี"} · สีเส้น ${look.stroke ?? "ไม่มี"}`); return; }
      const next: DrawLook = opts.shift ? { ...drawLook, fill: one } : { fill: look.fill, stroke: look.stroke, strokeMm: look.stroke ? look.strokeMm : drawLook.strokeMm };
      setDrawLook(next);
      toast.info(`เก็บสีไว้วาดชิ้นถัดไป · พื้น ${next.fill ?? "ไม่มี"} · เส้น ${next.stroke ?? "ไม่มี"}`);
      return;
    }
    const leaves = drawLeaves(scene, list);
    if (opts.shift) {
      if (!one) { toast.info("ชิ้นนี้ไม่มีสีให้ดูด"); return; }
      styleCmd(leaves, (e) => setStyleProps(e, { fill: one }), `ดูดสี ${one}`);
      return;
    }
    // หาข้อความต้นแบบ (ถ้าคลิกที่ข้อความ)
    let srcText: Element | null = null;
    for (let n = scene.node(it.vid); n; n = n.parent) if (n.type === "text") { srcText = n.el ?? null; break; }
    const srcTextSt = srcText ? scene.resolvedStyle(srcText) : null;
    const targetTexts = srcTextSt ? list.map((v) => scene.node(v)).filter((n) => n?.type === "text" && n.el).map((n) => n!.el!) : [];
    styleCmd([...new Set([...leaves, ...targetTexts])], (e) => {
      const props: Record<string, string | null> = {};
      for (const k of PAINT_PROPS) props[k] = st[k] && st[k] !== "" ? st[k] : null;
      props.fill = st.fill || "none";
      props.stroke = st.stroke || "none";
      if (look.stroke) props["stroke-width"] = String(Math.round(strokeUnits(scene, e, look.strokeMm) * 10000) / 10000);
      if (look.dashed && st["stroke-dasharray"]) {
        const k = strokeUnits(scene, e, 1) / Math.max(strokeUnits(scene, el, 1), 1e-9);
        props["stroke-dasharray"] = st["stroke-dasharray"].split(/[s,]+/).map((x) => String(Math.round(parseFloat(x) * k * 1000) / 1000)).join(" ");
      }
      if (srcTextSt && targetTexts.includes(e)) for (const k of TEXT_PROPS) props[k] = srcTextSt[k] || null;
      setStyleProps(e, props);
    }, srcTextSt && targetTexts.length ? "ดูดลักษณะข้อความ" : "ดูดสีใส่ชิ้นที่เลือก");
  }, [scene, selection, editable, styleCmd, toast, drawLook, setDrawLook]);

  /** แทนสี (ทั้งไฟล์ หรือเฉพาะในชิ้นที่เลือก) */
  const replaceColor = useCallback((from: string, to: string | null, onlySelection = false, mergeKey?: string) => {
    if (!scene) return 0;
    const undo = replaceColorIn(scene, from, to, onlySelection ? editable(selection) : undefined);
    if (!undo.length) return 0;
    const after = undo.map(([el]) => el.getAttribute("style"));
    scene.clearPaintCache();
    refresh();
    history.record({
      label: `แทนสี ${from} → ${to ?? "ไม่มี"}`, mergeKey: mergeKey ?? `replace:${from}`,
      do: () => { undo.forEach(([el], i) => restoreStyle(el, after[i])); refresh(); },
      undo: () => { undo.forEach(([el, prev]) => restoreStyle(el, prev)); refresh(); },
    });
    return undo.length;
  }, [scene, selection, editable, history, refresh]);

  // ── ข้อความ ──
  /** สเปกของข้อความที่เลือก (ไว้เปิดหน้าต่างแก้) */
  const readText = useCallback((vid: string): TextSpec | null => {
    if (!scene) return null;
    const n = scene.node(vid);
    if (!n?.el || n.type !== "text") return null;
    const st = scene.resolvedStyle(n.el);
    const size = parseFloat(st["font-size"] ?? "16");
    const firstSpan = n.el.querySelector("tspan");
    const sizeMm = size * scene.mmPerUnit * matScale(scene.ctm(n.el));
    const dy = parseFloat(n.el.querySelectorAll("tspan")[1]?.getAttribute("dy") ?? "");
    const ls = st["letter-spacing"] ?? "";
    return {
      text: n.el.getAttribute("data-raw") ?? textOf(n.el),
      family: (st["font-family"] ?? "Sarabun").split(",")[0].replace(/['"]/g, "").trim(),
      sizeMm: Math.round(sizeMm * 100) / 100,
      tracking: ls.endsWith("em") ? Math.round(parseFloat(ls) * 1000) : 0,
      leading: Number.isFinite(dy) && size ? Math.round((dy / size) * 100) : 120,
      anchor: (st["text-anchor"] === "middle" || st["text-anchor"] === "end" ? st["text-anchor"] : "start") as TextSpec["anchor"],
      bold: /^(bold|[6-9]00)$/.test(st["font-weight"] ?? ""), italic: st["font-style"] === "italic", underline: (st["text-decoration"] ?? "").includes("underline"),
      fill: readLook(scene, firstSpan ?? n.el).fill ?? "#1C1C1B",
    };
  }, [scene]);

  /** สร้างข้อความใหม่ที่จุด (พิกัดเอกสาร) */
  /** areaWDoc = ความกว้างกล่องข้อความ (พิกัดเอกสาร) → ตัดบรรทัดอัตโนมัติ */
  const createText = useCallback((at: { x: number; y: number }, spec: TextSpec, areaWDoc?: number) => {
    if (!scene || !spec.text.trim()) return;
    const parent = insertTarget(scene, selection, isolate);
    if (parent.effLocked || parent.effHidden) { toast.info(`"${parent.name}" ${parent.effLocked ? "ล็อก" : "ซ่อน"}อยู่`); return; }
    const el = scene.doc.createElementNS(SVGNS, "text");
    const P = scene.ctm(parent.el === scene.svg ? null : parent.el);
    const local = inv(P);
    if (!isIdent(local)) el.setAttribute("transform", matToString(local));
    const sizeU = spec.sizeMm / scene.mmPerUnit / Math.max(matScale(local), 1e-9);
    writeTextArea(el, spec, sizeU, Math.round(at.x * 1000) / 1000, Math.round(at.y * 1000) / 1000, areaWDoc ? areaWDoc * matScale(local) : null);
    const vid = newVid();
    const name = scene.uniqueName(spec.text.split("\n")[0].slice(0, 24) || "ข้อความ");
    el.setAttribute("data-vid", vid); el.setAttribute("data-name", name);
    const node: SceneNode = { vid, type: "text", name, named: true, text: spec.text, font: spec.family, parent: null, children: [], depth: parent.depth + 1, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false };
    const doIns = () => { attach(scene, node, parent, null); refresh(); };
    doIns();
    history.record({ label: `พิมพ์ข้อความ "${name}"`, do: doIns, undo: () => { detach(scene, vid); refresh(); } });
    setSelection([vid]);
    return vid;
  }, [scene, selection, isolate, history, refresh, setSelection, toast]);

  /** แก้ข้อความ/ฟอนต์/ขนาด ของ <text> ที่มีอยู่ */
  const updateText = useCallback((vid: string, spec: TextSpec, mergeKey?: string) => {
    if (!scene) return;
    const n = scene.node(vid);
    if (!n?.el || n.type !== "text") return;
    if (n.effLocked) { toast.info("ข้อความนี้ล็อกอยู่"); return; }
    const el = n.el;
    const before = snap(el), prevText = n.text, prevFont = n.font;
    const span = el.querySelector("tspan");
    const x = parseFloat(span?.getAttribute("x") ?? el.getAttribute("x") ?? "0") || 0;
    const y = parseFloat(span?.getAttribute("y") ?? el.getAttribute("y") ?? "0") || 0;
    const sizeU = spec.sizeMm / scene.mmPerUnit / Math.max(matScale(scene.ctm(el)), 1e-9);
    const aw = parseFloat(el.getAttribute("data-area-w") ?? "");
    writeTextArea(el, spec, sizeU, x, y, Number.isFinite(aw) ? aw : null);
    n.text = spec.text; n.font = spec.family;
    const after = snap(el);
    refresh();
    history.record({
      label: `แก้ข้อความ "${n.name}"`, mergeKey,
      do: () => { restoreSnap(el, after); n.text = spec.text; n.font = spec.family; refresh(); },
      undo: () => { restoreSnap(el, before); n.text = prevText; n.font = prevFont; refresh(); },
    });
  }, [scene, history, refresh, toast]);

  /** ค้นหา-แทนที่ข้อความทั้งไฟล์ · คืนจำนวนที่แทน */
  const findReplace = useCallback((find: string, repl: string, matchCase = false): number => {
    if (!scene || !find) return 0;
    const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "g" : "gi");
    const changed: { el: Element; before: ElSnap; after: ElSnap; n: SceneNode | null; prev?: string }[] = [];
    let count = 0;
    for (const el of Array.from(scene.svg.querySelectorAll("text"))) {
      const vid = el.getAttribute("data-vid"), n = scene.node(vid);
      if (n?.effLocked) continue;
      const before = snap(el);
      let hit = 0;
      const walk = (node: Node) => { for (const c of Array.from(node.childNodes)) { if (c.nodeType === 3) { const t = c.textContent ?? ""; const m = t.match(re); if (m) { hit += m.length; c.textContent = t.replace(re, repl); } } else walk(c); } };
      walk(el);
      if (!hit) continue;
      count += hit;
      const prev = n?.text;
      if (n) n.text = textOf(el);
      changed.push({ el, before, after: snap(el), n, prev });
    }
    if (!changed.length) return 0;
    refresh();
    history.record({
      label: `แทนที่ "${find}" → "${repl}" (${count} จุด)`,
      do: () => { changed.forEach((c) => { restoreSnap(c.el, c.after); if (c.n) c.n.text = textOf(c.el); }); refresh(); },
      undo: () => { changed.forEach((c) => { restoreSnap(c.el, c.before); if (c.n) c.n.text = c.prev; }); refresh(); },
    });
    return count;
  }, [scene, history, refresh]);

  /** แปลงข้อความเป็นเส้น (Ctrl+Shift+O) · จัดเรียงไทยด้วย harfbuzz · ฟอนต์ต้องอยู่ในคลังฟอนต์บริษัท */
  const outlineTexts = useCallback(async (fontFor: FontResolver) => {
    if (!scene) return;
    const vids = editable(selection).filter((v) => scene.node(v)?.type === "text");
    if (!vids.length) { toast.info("เลือกข้อความก่อน แล้วกดแปลงเป็นเส้น"); return; }
    const ser = new XMLSerializer();
    const jobs: { vid: string; el: Element }[] = [];
    const missing = new Set<string>();
    for (const vid of vids) {
      const n = scene.node(vid)!, st = scene.resolvedStyle(n.el!);
      const inh = ["font-family", "font-size", "font-weight", "font-style", "text-anchor", "letter-spacing", "fill"].map((k) => (st[k] ? `${k}:${st[k]}` : "")).filter(Boolean).join(";");
      const src = `<svg xmlns="${SVGNS}"><g style="${inh.replace(/"/g, "'")}">${ser.serializeToString(n.el!)}</g></svg>`;
      let r: Awaited<ReturnType<typeof outlineSvgTexts>>;
      try { r = await outlineSvgTexts(src, fontFor); } catch { toast.error("โหลดตัวจัดเรียงตัวอักษรไม่สำเร็จ — ลองใหม่"); return; }
      r.missing.forEach((m) => missing.add(m));
      if (!r.converted) continue;
      const doc = new DOMParser().parseFromString(r.svg, "image/svg+xml");
      const p = doc.querySelector("path");
      if (!p) continue;
      const el = scene.doc.importNode(p, true) as Element;
      if (!el.getAttribute("fill") && !/fills*:/.test(el.getAttribute("style") ?? "") && st.fill) el.setAttribute("fill", st.fill);
      jobs.push({ vid, el });
    }
    if (!jobs.length) { toast.info(missing.size ? `ยังไม่มีไฟล์ฟอนต์ ${[...missing].join(", ")} ในคลังฟอนต์บริษัท — อัปฟอนต์ก่อนแล้วลองใหม่` : "ไม่มีข้อความให้แปลง"); return; }
    const made: string[] = [];
    history.batch(`แปลงข้อความเป็นเส้น ${jobs.length} ชิ้น`, () => {
      for (const { vid, el } of jobs) {
        const t = scene.node(vid)!, parent = t.parent!, ref = t.el!.nextElementSibling;
        const nv = newVid(), name = scene.uniqueName(`${t.name} (เส้น)`);
        el.setAttribute("data-vid", nv); el.setAttribute("data-name", name);
        const node: SceneNode = { vid: nv, type: "path", name, named: true, parent: null, children: [], depth: t.depth, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false };
        let pos: ReturnType<typeof detach> = null;
        const ins = () => { attach(scene, node, parent, ref); pos = detach(scene, vid); refresh(); };
        ins();
        history.record({ label: "แปลงข้อความเป็นเส้น", do: ins, undo: () => { detach(scene, nv); if (pos) scene.restorePosition(vid, pos); refresh(); } });
        made.push(nv);
      }
    });
    setSelection(made);
    toast.info(`แปลงเป็นเส้นแล้ว ${made.length} ชิ้น${missing.size ? ` · ข้าม (ไม่มีไฟล์ฟอนต์): ${[...missing].join(", ")}` : ""} — Ctrl+Z ย้อนได้`);
  }, [scene, selection, editable, history, refresh, setSelection, toast]);

  /** เปลี่ยนฟอนต์/ขนาด/ระยะ ฯลฯ ของข้อความหลายชิ้นพร้อมกัน (แผงตัวอักษร) = 1 ก้าวย้อน */
  const setTextProps = useCallback((vids: string[], patch: Partial<TextSpec>, mergeKey?: string) => {
    if (!scene) return;
    const list = vids.filter((v) => scene.node(v)?.type === "text" && !scene.node(v)?.effLocked);
    if (!list.length) return;
    const mk = mergeKey ? `${mergeKey}:${list.join(",")}` : undefined;
    history.batch(list.length > 1 ? `แก้ตัวอักษร ${list.length} ข้อความ` : "แก้ตัวอักษร", () => {
      for (const v of list) { const cur = readText(v); if (cur) updateText(v, { ...cur, ...patch }); }
    }, mk);
  }, [scene, history, readText, updateText]);

  /** ปลายเส้น / มุมเส้น (แผงลักษณะ · แบบ Illustrator Stroke panel) */
  /** ปลาย/มุม/ตำแหน่งเส้นของที่เลือก · align "mixed" = หลายชิ้นตั้งไม่เหมือนกัน · open = มีเส้นปลายเปิด */
  const strokeShape = useCallback((): { cap: string; join: string; align: StrokeAlign | "mixed"; open: boolean; closedCount: number } | null => {
    if (!scene) return null;
    const leaves = drawLeaves(scene, editable(selection));
    const el = leaves[0];
    if (!el) return null;
    const st = scene.resolvedStyle(el);
    const aligns = new Set(leaves.map((e) => parseStrokeAlign(e.getAttribute(STROKE_ALIGN_ATTR))));
    const nClosed = leaves.filter((e) => elClosed(e)).length;
    return { cap: st["stroke-linecap"] || "butt", join: st["stroke-linejoin"] || "miter", align: aligns.size === 1 ? [...aligns][0] : "mixed", open: nClosed < leaves.length, closedCount: nClosed };
  }, [scene, selection, editable]);
  /** ตั้งตำแหน่งเส้น (ด้านนอก/กึ่งกลาง/ด้านใน) · เส้นปลายเปิดข้าม + บอก (แบบ Illustrator) · Ctrl+Z ได้ */
  const setStrokeAlign = useCallback((a: StrokeAlign) => {
    if (!scene) return;
    const leaves = drawLeaves(scene, editable(selection));
    if (!leaves.length) return;
    const els = a === "center" ? leaves : leaves.filter((e) => elClosed(e));
    const skipped = leaves.length - els.length;
    if (!els.length) { toast.info("เส้นปลายเปิดใช้ได้แค่ตำแหน่งกึ่งกลาง — ปิดเส้นก่อน (คลิกขวา › ปิดเส้น) ถึงจะตั้งด้านใน/นอกได้"); return; }
    const before = els.map((e) => e.getAttribute(STROKE_ALIGN_ATTR));
    const put = (e: Element, v: string | null) => { if (v == null || v === "center") e.removeAttribute(STROKE_ALIGN_ATTR); else e.setAttribute(STROKE_ALIGN_ATTR, v); };
    els.forEach((e) => put(e, a));
    refresh();
    const label = `ตำแหน่งเส้น: ${STROKE_ALIGNS.find((x) => x.key === a)?.label ?? a}`;
    history.record({
      label,
      do: () => { els.forEach((e) => put(e, a)); refresh(); },
      undo: () => { els.forEach((e, i) => put(e, before[i])); refresh(); },
    });
    if (skipped) toast.info(`ตั้งให้ ${els.length.toLocaleString()} ชิ้น · ข้ามเส้นปลายเปิด ${skipped.toLocaleString()} ชิ้น (ใช้ได้แค่กึ่งกลาง)`);
  }, [scene, selection, editable, refresh, history, toast]);
  const setStrokeShape = useCallback((p: { cap?: "butt" | "round" | "square"; join?: "miter" | "round" | "bevel" }) => {
    if (!scene) return;
    const list = editable(selection);
    if (!list.length) return;
    styleCmd(drawLeaves(scene, list), (el) => setStyleProps(el, {
      ...(p.cap ? { "stroke-linecap": p.cap === "butt" ? null : p.cap } : {}),
      ...(p.join ? { "stroke-linejoin": p.join === "miter" ? null : p.join } : {}),
    }), p.cap ? "ปลายเส้น" : "มุมเส้น");
  }, [scene, selection, editable, styleCmd]);

  return { strokeShape, setStrokeShape, setStrokeAlign, currentLook, setLook, eyedrop, replaceColor, readText, createText, updateText, setTextProps, findReplace, outlineTexts };
}

/** ชิ้นนี้เป็นรูปทรงปิดไหม (สี่เหลี่ยม/วงกลม/หลายเหลี่ยม = ปิด · path = ทุกท่อนจบด้วย Z · เส้นตรง/polyline = เปิด) */
function elClosed(e: Element): boolean {
  const t = e.localName;
  if (t === "rect" || t === "circle" || t === "ellipse" || t === "polygon") return true;
  return t === "path" && isClosedD(e.getAttribute("d"));
}
