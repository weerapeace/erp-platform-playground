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
import type { CommandHistory } from "@/lib/vector-editor/command-history";
import { inv, isIdent, matScale, matToString } from "@/lib/vector-editor/geometry";
import type { SceneNode, VectorScene } from "@/lib/vector-editor/scene";
import { attach, detach, insertTarget, newVid } from "@/lib/vector-editor/scene-edit";
import { apiFetch } from "@/lib/api";
import { pickLibraryFont, textOutlineD, type FkFont, type LibFont, type OutlineLine } from "@/lib/vector-editor/text-outline";
import { drawLeaves, readLook, replaceColor as replaceColorIn, restoreStyle, setStyleProps, strokeUnits, type Look } from "@/lib/vector-editor/scene-style";

type Toast = { info: (m: string) => void; error: (m: string) => void };
type Args = { scene: VectorScene | null; history: CommandHistory; refresh: () => void; selection: string[]; setSelection: (v: string[]) => void; isolate: string | null; toast: Toast };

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


// ── แปลงข้อความเป็นเส้น: โหลดไฟล์ฟอนต์ (คลังบริษัท → ไม่มีลอง Google ที่ระบบรองรับ) + จำไว้ ──
const fontCache = new Map<string, Promise<FkFont>>();
async function loadFont(url: string): Promise<FkFont> {
  let p = fontCache.get(url);
  if (!p) {
    p = (async () => {
      const res = await apiFetch(url);
      if (!res.ok) throw new Error("โหลดไฟล์ฟอนต์ไม่สำเร็จ");
      const m = await import("fontkit");
      const f = ((m as unknown as { default?: unknown }).default ?? m) as { create(b: Uint8Array): FkFont };
      const font = f.create(new Uint8Array(await res.arrayBuffer()));
      if (!font || typeof font.layout !== "function") throw new Error("ไฟล์ฟอนต์นี้เป็นชุดหลายตัว (.ttc) — แยกเป็นไฟล์เดียวก่อน");
      return font;
    })();
    p.catch(() => fontCache.delete(url));
    fontCache.set(url, p);
  }
  return p;
}
export type OutlineResult = { done: number; failed: { name: string; why: string }[] };

export function useStyleActions({ scene, history, refresh, selection, setSelection, isolate, toast }: Args) {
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
      if (p.round != null) { props["stroke-linecap"] = p.round ? "round" : null; props["stroke-linejoin"] = p.round ? "round" : null; }
      setStyleProps(el, props);
    }, p.fill !== undefined ? "เปลี่ยนสีพื้น" : p.stroke !== undefined ? "เปลี่ยนสีเส้น" : p.strokeMm != null ? "เปลี่ยนความหนาเส้น" : p.dashed != null ? "เส้นประ" : "ปลายเส้น", key);
  }, [scene, selection, editable, styleCmd, toast]);

  /** ดูดลักษณะจากชิ้นที่คลิก (index ใน scene.items) ใส่ให้ชิ้นที่เลือก */
  const eyedrop = useCallback((itemIndex: number) => {
    if (!scene) return;
    const it = scene.items[itemIndex];
    const el = scene.node(it?.vid)?.el;
    if (!it || !el) return;
    const look = readLook(scene, el);
    const list = editable(selection).filter((v) => v !== it.vid);
    if (!list.length) { toast.info(`สีพื้น ${look.fill ?? "ไม่มี"} · สีเส้น ${look.stroke ?? "ไม่มี"} — เลือกชิ้นก่อน แล้วค่อยดูดสีใส่`); return; }
    const leaves = drawLeaves(scene, list);
    styleCmd(leaves, (e) => setStyleProps(e, {
      fill: look.fill && look.fill !== "ไล่สี" ? look.fill : look.fill ? null : "none",
      stroke: look.stroke && look.stroke !== "ไล่สี" ? look.stroke : look.stroke ? null : "none",
      "stroke-width": look.stroke ? String(Math.round(strokeUnits(scene, e, look.strokeMm) * 10000) / 10000) : null,
    }), "ดูดสีใส่ชิ้นที่เลือก");
  }, [scene, selection, editable, styleCmd, toast]);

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
      text: textOf(n.el),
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
  const createText = useCallback((at: { x: number; y: number }, spec: TextSpec) => {
    if (!scene || !spec.text.trim()) return;
    const parent = insertTarget(scene, selection, isolate);
    if (parent.effLocked || parent.effHidden) { toast.info(`"${parent.name}" ${parent.effLocked ? "ล็อก" : "ซ่อน"}อยู่`); return; }
    const el = scene.doc.createElementNS(SVGNS, "text");
    const P = scene.ctm(parent.el === scene.svg ? null : parent.el);
    const local = inv(P);
    if (!isIdent(local)) el.setAttribute("transform", matToString(local));
    const sizeU = spec.sizeMm / scene.mmPerUnit / Math.max(matScale(local), 1e-9);
    writeText(el, spec, sizeU, Math.round(at.x * 1000) / 1000, Math.round(at.y * 1000) / 1000);
    const vid = newVid();
    const name = scene.uniqueName(spec.text.split("\n")[0].slice(0, 24) || "ข้อความ");
    el.setAttribute("data-vid", vid); el.setAttribute("data-name", name);
    const node: SceneNode = { vid, type: "text", name, named: true, text: spec.text, font: spec.family, parent: null, children: [], depth: parent.depth + 1, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false };
    const doIns = () => { attach(scene, node, parent, null); refresh(); };
    doIns();
    history.record({ label: `พิมพ์ข้อความ "${name}"`, do: doIns, undo: () => { detach(scene, vid); refresh(); } });
    setSelection([vid]);
  }, [scene, selection, isolate, history, refresh, setSelection, toast]);

  /** แก้ข้อความ/ฟอนต์/ขนาด ของ <text> ที่มีอยู่ */
  const updateText = useCallback((vid: string, spec: TextSpec) => {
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
    writeText(el, spec, sizeU, x, y);
    n.text = spec.text; n.font = spec.family;
    const after = snap(el);
    refresh();
    history.record({
      label: `แก้ข้อความ "${n.name}"`,
      do: () => { restoreSnap(el, after); n.text = spec.text; n.font = spec.family; refresh(); },
      undo: () => { restoreSnap(el, before); n.text = prevText; n.font = prevFont; refresh(); },
    });
  }, [scene, history, refresh, toast]);


  /**
   * แปลงข้อความที่เลือก (ไม่ได้เลือก = ทั้งไฟล์) เป็นเส้น — ตัวอักษรกลายเป็น <path> ย้อนได้ (Ctrl+Z คืนเป็นข้อความแก้ได้)
   *   ฟอนต์ต้องอยู่ในคลังฟอนต์บริษัท · ตัวไหนทำไม่ได้ (ไม่มีฟอนต์/ฟอนต์ไม่มีตัวอักษร) ข้ามและรายงานชื่อ
   */
  const outlineText = useCallback(async (fonts: LibFont[], vids?: string[]): Promise<OutlineResult> => {
    const res: OutlineResult = { done: 0, failed: [] };
    if (!scene) return res;
    const roots = (vids ?? selection).length ? (vids ?? selection) : [scene.root.vid];
    const texts: SceneNode[] = [];
    for (const n of scene.nodes.values()) {
      if (n.type !== "text" || !n.el || n.effLocked) continue;
      if (roots.some((r) => r === n.vid || scene.isAncestor(r, n.vid))) texts.push(n);
    }
    if (!texts.length) { toast.info("ไม่มีข้อความให้แปลง"); return res; }
    const swaps: { n: SceneNode; oldEl: Element; newEl: Element }[] = [];
    for (const n of texts) {
      const el = n.el!;
      try {
        const st = scene.resolvedStyle(el);
        const family = (st["font-family"] ?? "").split(",")[0].replace(/['"]/g, "").trim();
        const weight = /^(bold|[6-9]00)$/.test(st["font-weight"] ?? "") ? 700 : 400;
        const italic = st["font-style"] === "italic";
        const pick = pickLibraryFont(fonts, family, weight, italic);
        if (!pick) throw new Error(`ฟอนต์ "${family || "ไม่ระบุ"}" ไม่อยู่ในคลังฟอนต์ — เพิ่มฟอนต์ในคลังก่อน`);
        const font = await loadFont(`/api/order-gift-cards/fonts/${pick.id}`);
        const sizeU = parseFloat(st["font-size"] ?? "16") || 16;
        const ls = st["letter-spacing"] ?? "";
        const spacingU = ls.endsWith("em") ? parseFloat(ls) * sizeU : parseFloat(ls) || 0;
        const anchor = (st["text-anchor"] === "middle" || st["text-anchor"] === "end" ? st["text-anchor"] : "start") as "start" | "middle" | "end";
        const lines: OutlineLine[] = [];
        let cx = parseFloat(el.getAttribute("x") ?? "0") || 0, cy = parseFloat(el.getAttribute("y") ?? "0") || 0;
        const spans = Array.from(el.children).filter((c) => (c.localName || c.nodeName).toLowerCase() === "tspan");
        if (spans.length) {
          for (const sp of spans) {
            const sx = sp.getAttribute("x"), sy = sp.getAttribute("y"), sdy = sp.getAttribute("dy");
            if (sx != null) cx = parseFloat(sx) || 0;
            if (sy != null) cy = parseFloat(sy) || 0;
            if (sdy != null) cy += parseFloat(sdy) || 0;
            lines.push({ text: sp.textContent ?? "", x: cx, y: cy });
          }
        } else lines.push({ text: el.textContent ?? "", x: cx, y: cy });
        const d = textOutlineD(font, lines, { sizeU, spacingU, anchor, underline: (st["text-decoration"] ?? "").includes("underline") });
        if (!d) throw new Error("ข้อความว่างเปล่า");
        const np = scene.doc.createElementNS(SVGNS, "path");
        np.setAttribute("d", d);
        for (const a of ["transform", "opacity", "clip-path", "data-vid", "data-name", "data-ve-hidden", "data-ve-locked", "id"]) { const v = el.getAttribute(a); if (v != null) np.setAttribute(a, v); }
        np.setAttribute("fill", readLook(scene, el).fill ?? "#000000");
        if (st["fill-opacity"] && st["fill-opacity"] !== "1") np.setAttribute("fill-opacity", st["fill-opacity"]);
        swaps.push({ n, oldEl: el, newEl: np });
      } catch (e) { res.failed.push({ name: n.name, why: (e as Error).message }); }
    }
    if (!swaps.length) return res;
    const apply = (toNew: boolean) => {
      for (const s of swaps) {
        const from = toNew ? s.oldEl : s.newEl, to = toNew ? s.newEl : s.oldEl;
        from.replaceWith(to);
        s.n.el = to; s.n.type = toNew ? "path" : "text";
      }
      scene.clearPaintCache(); refresh();
    };
    apply(true);
    res.done = swaps.length;
    history.record({ label: `แปลงข้อความเป็นเส้น ${swaps.length} ชิ้น`, do: () => apply(true), undo: () => apply(false) });
    return res;
  }, [scene, selection, history, refresh, toast]);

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

  return { currentLook, setLook, eyedrop, replaceColor, readText, createText, updateText, findReplace, outlineText };
}
