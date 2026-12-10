"use client";
/**
 * Vector Editor — คำสั่งแก้เส้น (เซสชัน 6a · สเปก 5 / 24.2): แก้จุดโหนด · ปากกา · กรรไกร · ต่อ/ปิดเส้น · Compound · Clipping mask · แปลงรูปทรงเป็นเส้น
 *   ทุกคำสั่งย้อนได้ (แกน Undo เดิม) · เขียนลง DOM ของ SVG แล้ว refresh() ให้ผ้าใบวาดใหม่
 *   คีย์จุดโหนด = "<ลำดับเส้นย่อย>:<ลำดับจุด>" · พิกัดที่รับ/ส่งกับผ้าใบ = พิกัดเอกสาร (แปลงเป็นพิกัดในชิ้นเอง)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx · components/vector-editor/prop-sections.tsx (หมวด "แก้เส้น")
 */
import { useCallback } from "react";
import type { CommandHistory } from "@/lib/vector-editor/command-history";
import { applyDrawLook, DEFAULT_DRAW_LOOK, type DrawLook } from "@/lib/vector-editor/draw-look";
import { apply, inv, isIdent, matScale, matToString, mul, shapeToPath, type Mat } from "@/lib/vector-editor/geometry";
import type { SceneNode, VectorScene } from "@/lib/vector-editor/scene";
import { attach, cloneNode, detach, insertTarget, makeGroup, newVid, paintOrder, topmost, type Pos } from "@/lib/vector-editor/scene-edit";
import {
  cloneSubs, insertNode, joinOpen, nearestOnPath, node as mkNode, parsePath, serializePath, splitAt, toggleSmooth, transformSubs, type PNode, type SubPath,
} from "@/lib/vector-editor/path-model";

import { BOOL_LABEL, alignedOutlineD, booleanShapes, keepShapes, knifeShape, loadPaper, type BoolOp, type KeepOp } from "@/lib/vector-editor/boolean";
import { STROKE_ALIGN_ATTR, effectiveAlign, isClosedD, parseStrokeAlign } from "@/lib/vector-editor/stroke-align";
import { readLook, setStyleProps } from "@/lib/vector-editor/scene-style";

const SVGNS = "http://www.w3.org/2000/svg";
type Toast = { info: (m: string) => void; error: (m: string) => void; success?: (m: string) => void };
type Args = { scene: VectorScene | null; history: CommandHistory; refresh: () => void; selection: string[]; setSelection: (v: string[]) => void; isolate: string | null; toast: Toast; drawLook?: DrawLook };

export type NodeKey = string;
export const nodeKey = (si: number, ni: number): NodeKey => `${si}:${ni}`;
const parseKey = (k: NodeKey) => k.split(":").map(Number) as [number, number];
const tag = (el: Element) => (el.localName || el.nodeName).toLowerCase();

/** รูปทรงพื้นฐาน → d (ใช้ตัวแปลงกลาง geometry.shapeToPath) · path = d เดิม · อื่น ๆ = null */
export function shapeToD(el: Element): string | null {
  const t = tag(el);
  return t === "path" ? el.getAttribute("d") ?? "" : shapeToPath(t, (k) => el.getAttribute(k));
}
const GEOM_ATTRS = ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points"];

export function usePathActions({ scene, history, refresh, selection, setSelection, isolate, toast, drawLook = DEFAULT_DRAW_LOOK }: Args) {
  const nodeOf = useCallback((vid: string | null | undefined) => {
    const n = scene?.node(vid);
    return n?.el && n.el !== scene!.svg && !n.effLocked ? n : null;
  }, [scene]);

  /** เส้นของชิ้น + เมทริกซ์ พิกัดชิ้น → เอกสาร · สี่เหลี่ยม/วงรี/เส้นตรง/polygon ก็แก้จุดได้ (แก้ครั้งแรก = แปลงเป็นเส้นให้เอง แบบ Illustrator) */
  const pathOf = useCallback((vid: string | null | undefined): { vid: string; subs: SubPath[]; m: Mat } | null => {
    const n = nodeOf(vid);
    if (!n || !scene) return null;
    const d = shapeToD(n.el!);
    if (d == null) return null;
    return { vid: n.vid, subs: parsePath(d), m: scene.ctm(n.el) };
  }, [scene, nodeOf]);

  /** เขียน d ใหม่ + จด 1 ก้าว */
  const setSubs = useCallback((vid: string, subs: SubPath[], label: string, mergeKey?: string) => {
    const n = nodeOf(vid);
    if (!n) return;
    const el = n.el!, after = serializePath(subs);
    if (tag(el) !== "path") {
      // รูปทรงพื้นฐาน → เปลี่ยนเป็น <path> พร้อมจุดที่แก้ (ย้อนกลับ = ได้รูปทรงเดิมคืน)
      if (!scene || shapeToD(el) == null) return;
      const pel = scene.doc.createElementNS(SVGNS, "path");
      for (const a of Array.from(el.attributes)) if (!GEOM_ATTRS.includes(a.name)) pel.setAttribute(a.name, a.value);
      pel.setAttribute("d", after);
      const op = swapEl(n, pel);
      history.run({ label: `${label} (แปลงเป็นเส้น)`, do: () => { op.do(); refresh(); }, undo: () => { op.undo(); refresh(); } });
      return;
    }
    const before = el.getAttribute("d");
    if (before === after) return;
    history.run({ label, mergeKey, do: () => { el.setAttribute("d", after); refresh(); }, undo: () => { if (before == null) el.removeAttribute("d"); else el.setAttribute("d", before); refresh(); } });
  }, [nodeOf, history, refresh, scene]); // eslint-disable-line react-hooks/exhaustive-deps

  /** แทนที่ element ของชิ้น (เช่น rect → path) แบบย้อนได้ */
  const swapEl = (n: SceneNode, next: Element) => {
    const prev = n.el!;
    return {
      do: () => { prev.replaceWith(next); n.el = next; },
      undo: () => { next.replaceWith(prev); n.el = prev; },
    };
  };

  /** แปลงรูปทรง (สี่เหลี่ยม/วงรี/เส้นตรง/polygon) เป็นเส้นที่แก้จุดได้ · คืนจำนวนที่แปลง */
  const convertToPath = useCallback((vids = selection, silent = false): number => {
    if (!scene) return 0;
    const ops: { do: () => void; undo: () => void }[] = [];
    for (const v of vids) {
      const n = nodeOf(v);
      if (!n || tag(n.el!) === "path") continue;
      const d = shapeToD(n.el!);
      if (d == null) continue;
      const el = scene.doc.createElementNS(SVGNS, "path");
      for (const a of Array.from(n.el!.attributes)) if (!GEOM_ATTRS.includes(a.name)) el.setAttribute(a.name, a.value);
      el.setAttribute("d", d);
      ops.push(swapEl(n, el));
    }
    if (!ops.length) { if (!silent) toast.info("ชิ้นที่เลือกเป็นเส้นอยู่แล้ว หรือแปลงไม่ได้ (ข้อความ/รูป/กลุ่ม)"); return 0; }
    history.run({ label: `แปลงเป็นเส้น ${ops.length} ชิ้น`, do: () => { ops.forEach((o) => o.do()); refresh(); }, undo: () => { [...ops].reverse().forEach((o) => o.undo()); refresh(); } });
    return ops.length;
  }, [scene, selection, nodeOf, history, refresh, toast]);

  // ── แก้จุดโหนด ──
  const docDeltaToLocal = (m: Mat, dx: number, dy: number): [number, number] => { const im = inv(m); return [im[0] * dx + im[2] * dy, im[1] * dx + im[3] * dy]; };
  /** ย้ายจุด (พร้อมมือจับ) ตามระยะในพิกัดเอกสาร */
  const moveNodes = useCallback((vid: string, keys: NodeKey[], dxDoc: number, dyDoc: number, mergeKey?: string) => {
    const p = pathOf(vid);
    if (!p || !keys.length) return;
    const [dx, dy] = docDeltaToLocal(p.m, dxDoc, dyDoc);
    const subs = cloneSubs(p.subs);
    for (const k of keys) { const [si, ni] = parseKey(k); const nd = subs[si]?.nodes[ni]; if (!nd) continue; nd.x += dx; nd.y += dy; nd.ix += dx; nd.iy += dy; nd.ox += dx; nd.oy += dy; }
    setSubs(vid, subs, keys.length > 1 ? `ย้าย ${keys.length} จุด` : "ย้ายจุด", mergeKey);
  }, [pathOf, setSubs]);

  /** ตั้งตำแหน่งจุดเป็น มม. (พิกัดเอกสาร) */
  const setNodeDoc = useCallback((vid: string, key: NodeKey, x: number, y: number) => {
    const p = pathOf(vid);
    if (!p) return;
    const [si, ni] = parseKey(key), nd = p.subs[si]?.nodes[ni];
    if (!nd) return;
    const [cx, cy] = apply(p.m, nd.x, nd.y);
    moveNodes(vid, [key], x - cx, y - cy, `nodexy:${vid}:${key}`);
  }, [pathOf, moveNodes]);

  /** ลบจุด (เหลือน้อยกว่า 2 จุด = ลบเส้นย่อยนั้น) */
  const deleteNodes = useCallback((vid: string, keys: NodeKey[]): boolean => {
    const p = pathOf(vid);
    if (!p || !keys.length) return false;
    const kill = new Set(keys);
    const subs = p.subs.map((s, si) => ({ closed: s.closed, nodes: s.nodes.filter((_, ni) => !kill.has(nodeKey(si, ni))).map((n) => ({ ...n })) }))
      .filter((s) => s.nodes.length >= 2);
    if (!subs.length) { toast.info("ลบจุดจนไม่เหลือเส้น — ถ้าจะลบทั้งชิ้นให้ใช้เครื่องมือเลือก (V) แล้วกด Delete"); return false; }
    setSubs(vid, subs, `ลบ ${keys.length} จุด`);
    return true;
  }, [pathOf, setSubs, toast]);

  /** เพิ่มจุดบนเส้นตรงตำแหน่งที่คลิก (รูปทรงไม่เปลี่ยน) · คืนคีย์จุดใหม่ */
  const addNodeAt = useCallback((vid: string, docX: number, docY: number): NodeKey | null => {
    const p = pathOf(vid);
    if (!p) return null;
    const [lx, ly] = apply(inv(p.m), docX, docY);
    const hit = nearestOnPath(p.subs, lx, ly);
    if (!hit) return null;
    const subs = cloneSubs(p.subs);
    const ni = insertNode(subs[hit.sub], hit.seg, hit.t);
    setSubs(vid, subs, "เพิ่มจุด");
    return nodeKey(hit.sub, ni);
  }, [pathOf, setSubs]);

  /** สลับจุดมุม ↔ จุดโค้ง */
  const toggleNodeSmooth = useCallback((vid: string, keys: NodeKey[]) => {
    const p = pathOf(vid);
    if (!p || !keys.length) return;
    const subs = cloneSubs(p.subs);
    for (const k of keys) { const [si, ni] = parseKey(k); if (subs[si]?.nodes[ni]) toggleSmooth(subs[si], ni); }
    setSubs(vid, subs, keys.length > 1 ? `แปลง ${keys.length} จุด (มุม/โค้ง)` : "แปลงจุด (มุม/โค้ง)");
  }, [pathOf, setSubs]);

  /** ผลการลากจุด/มือจับจากผ้าใบ (ผ้าใบคำนวณเส้นใหม่ในพิกัดชิ้นแล้ว) */
  const commitDrag = useCallback((vid: string, subs: SubPath[], what: "node" | "handle") => setSubs(vid, subs, what === "handle" ? "ปรับความโค้ง" : "ย้ายจุด"), [setSubs]);

  /** ใส่เส้นใหม่ (พิกัดเอกสาร) เข้าฉากที่เลเยอร์ปัจจุบัน · คืน vid */
  const addPath = useCallback((subsDoc: SubPath[], name: string, styleFrom?: Element | null): string | null => {
    if (!scene || !subsDoc.length) return null;
    const parent = insertTarget(scene, selection, isolate);
    const P = scene.ctm(parent.el === scene.svg ? null : parent.el), local = inv(P);
    const el = scene.doc.createElementNS(SVGNS, "path");
    el.setAttribute("d", serializePath(transformSubs(subsDoc, local)));
    if (styleFrom) { for (const a of ["fill", "stroke", "stroke-width", "style", "class"]) { const v = styleFrom.getAttribute(a); if (v != null) el.setAttribute(a, v); } }
    else {
      // ปากกา: ไม่มีสีเส้นเลย = เห็นไม่ได้ → ใช้เส้นดำ
      applyDrawLook(el, drawLook.stroke || drawLook.fill ? drawLook : { ...drawLook, stroke: "#1C1C1B" }, 1 / scene.mmPerUnit / Math.max(matScale(local), 1e-9));
    }
    const vid = newVid();
    el.setAttribute("data-vid", vid); el.setAttribute("data-name", name);
    const n: SceneNode = { vid, type: "shape", name, named: true, parent: null, children: [], depth: parent.depth + 1, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false, nodes: subsDoc.reduce((s, p) => s + p.nodes.length, 0) };
    let pos: Pos | null = null;
    history.run({
      label: `วาด${name}`,
      do: () => { if (pos) scene.restorePosition(vid, pos); else attach(scene, n, parent, null); refresh(); },
      undo: () => { pos = detach(scene, vid); refresh(); },
    });
    setSelection([vid]);
    return vid;
  }, [scene, selection, isolate, history, refresh, setSelection, drawLook]);

  /** ปากกา: วาดเสร็จ (พิกัดเอกสาร) · cont = วาดต่อจากเส้นเปิดเดิม (แทนท่อนนั้นด้วยเส้นที่ยาวขึ้น) */
  const penCommit = useCallback((nodes: PNode[], closed: boolean, cont: { vid: string; si: number } | null = null) => {
    if (nodes.length < 2) return null;
    if (cont) {
      const p = pathOf(cont.vid);
      if (p && p.subs[cont.si]) {
        const subs = cloneSubs(p.subs);
        subs[cont.si] = transformSubs([{ nodes, closed }], inv(p.m))[0];
        setSubs(cont.vid, subs, closed ? "ต่อเส้นด้วยปากกาจนปิด" : "ต่อเส้นด้วยปากกา");
        return cont.vid;
      }
    }
    return addPath([{ nodes, closed }], "เส้นปากกา");
  }, [addPath, pathOf, setSubs]);

  /** กรรไกร: ตัดเส้นที่จุดที่คลิก · เส้นเปิดแยกเป็น 2 ชิ้น · เส้นปิดเปิดออกที่จุดนั้น */
  const scissorsAt = useCallback((vid: string, docX: number, docY: number) => {
    if (!scene) return;
    const n = nodeOf(vid);
    if (!n) return;
    history.batch("ตัดเส้น (กรรไกร)", () => {
      if (tag(n.el!) !== "path" && !convertToPath([vid], true)) { toast.info("กรรไกรตัดได้เฉพาะเส้นและรูปทรง"); return; }
      const p = pathOf(vid)!;
      const [lx, ly] = apply(inv(p.m), docX, docY);
      const hit = nearestOnPath(p.subs, lx, ly);
      if (!hit) return;
      const pieces = splitAt(p.subs[hit.sub], hit.seg, hit.t);
      const others = p.subs.filter((_, i) => i !== hit.sub);
      if (pieces.length === 1) { setSubs(vid, [...others, pieces[0]], "ตัดเส้น"); return; }
      // เส้นเปิดถูกตัดเป็น 2: ชิ้นเดิมเก็บท่อนแรก · ท่อนหลังเป็นชิ้นใหม่วางทับถัดไป (สไตล์เดิม)
      setSubs(vid, [...others, pieces[0]], "ตัดเส้น");
      const c = cloneNode(scene, vid);
      if (!c?.el || !n.parent) return;
      c.el.setAttribute("d", serializePath([pieces[1]]));
      c.name = `${n.name} (ตัด)`; c.el.setAttribute("data-name", c.name);
      const parent = n.parent, ref = n.el!.nextElementSibling;
      let pos: Pos | null = null;
      history.run({ label: "ตัดเส้น", do: () => { if (pos) scene.restorePosition(c.vid, pos); else attach(scene, c, parent, ref); refresh(); }, undo: () => { pos = detach(scene, c.vid); refresh(); } });
    });
  }, [scene, nodeOf, pathOf, convertToPath, setSubs, history, refresh, toast]);

  /** ต่อเส้น: 1 ชิ้นเส้นเปิด = ปิดเส้น · 2 ชิ้นเส้นเปิด = ต่อปลายที่ใกล้กันเป็นชิ้นเดียว */
  const join = useCallback(() => {
    if (!scene) return;
    const ps = selection.map((v) => pathOf(v)).filter((p): p is NonNullable<typeof p> => !!p);
    if (ps.length === 1) {
      const p = ps[0];
      if (!p.subs.some((s) => !s.closed)) { toast.info("เส้นนี้ปิดอยู่แล้ว"); return; }
      setSubs(p.vid, p.subs.map((s) => ({ ...s, closed: true })), "ปิดเส้น");
      return;
    }
    if (ps.length !== 2) { toast.info("เลือกเส้นเปิด 1 เส้น (ปิดเส้น) หรือ 2 เส้น (ต่อกัน)"); return; }
    const [a, b] = paintOrder(scene, ps.map((p) => p.vid)).map((n) => ps.find((p) => p.vid === n.vid)!);
    const ao = a.subs.filter((s) => !s.closed), bo = b.subs.filter((s) => !s.closed);
    if (ao.length !== 1 || bo.length !== 1) { toast.info("ต่อได้เฉพาะเส้นเปิดที่มีปลาย 2 ด้าน (เส้นละ 1 ท่อน)"); return; }
    // ทำงานในพิกัดเอกสาร แล้วเขียนกลับลงชิ้นล่าง
    const joined = joinOpen(transformSubs(ao, a.m)[0], transformSubs(bo, b.m)[0]);
    const keep = [...transformSubs(a.subs.filter((s) => s.closed), a.m), ...transformSubs(b.subs.filter((s) => s.closed), b.m), joined];
    history.batch("ต่อเส้น 2 เส้น", () => {
      setSubs(a.vid, transformSubs(keep, inv(a.m)), "ต่อเส้น");
      const pos = detach(scene, b.vid);
      if (pos) history.record({ label: "ต่อเส้น", do: () => { detach(scene, b.vid); refresh(); }, undo: () => { scene.restorePosition(b.vid, pos); refresh(); } });
      refresh();
    });
    setSelection([a.vid]);
  }, [scene, selection, pathOf, setSubs, history, refresh, setSelection, toast]);

  /** Compound path: รวมหลายเส้นเป็นชิ้นเดียว (ช่องในรูปเจาะทะลุ · even-odd) */
  const makeCompound = useCallback(() => {
    if (!scene) return;
    const vids = selection.filter((v) => nodeOf(v) && shapeToD(nodeOf(v)!.el!) != null);
    if (vids.length < 2) { toast.info("เลือกเส้น/รูปทรงอย่างน้อย 2 ชิ้นเพื่อรวมเป็น Compound"); return; }
    history.batch(`รวมเป็น Compound ${vids.length} ชิ้น`, () => {
      convertToPath(vids, true);
      const order = paintOrder(scene, vids), base = order[0];
      const bm = scene.ctm(base.el);
      const all: SubPath[] = [];
      for (const n of order) { const p = pathOf(n.vid); if (p) all.push(...transformSubs(p.subs, mul(inv(bm), p.m))); }
      setSubs(base.vid, all, "รวมเป็น Compound");
      const el = base.el!, prevRule = el.getAttribute("fill-rule");
      history.run({ label: "even-odd", do: () => { el.setAttribute("fill-rule", "evenodd"); refresh(); }, undo: () => { if (prevRule == null) el.removeAttribute("fill-rule"); else el.setAttribute("fill-rule", prevRule); refresh(); } });
      const pos: [string, Pos][] = [];
      for (const n of [...order.slice(1)].reverse()) { const p = detach(scene, n.vid); if (p) pos.push([n.vid, p]); }
      history.record({ label: "รวม", do: () => { pos.forEach(([v]) => detach(scene, v)); refresh(); }, undo: () => { [...pos].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); refresh(); } });
      refresh();
      setSelection([base.vid]);
    });
  }, [scene, selection, nodeOf, pathOf, convertToPath, setSubs, history, refresh, setSelection, toast]);

  /** แยก Compound: เส้นย่อยแต่ละท่อนเป็นชิ้นของตัวเอง */
  const releaseCompound = useCallback(() => {
    if (!scene) return;
    const p = pathOf(selection[0]);
    if (selection.length !== 1 || !p || p.subs.length < 2) { toast.info("เลือกชิ้นเดียวที่มีหลายท่อน (Compound) เพื่อแยก"); return; }
    const n = nodeOf(p.vid)!, parent = n.parent!;
    const made: string[] = [p.vid];
    history.batch(`แยก Compound เป็น ${p.subs.length} ชิ้น`, () => {
      setSubs(p.vid, [p.subs[0]], "แยก Compound");
      let ref = n.el!.nextElementSibling;
      for (let i = 1; i < p.subs.length; i++) {
        const c = cloneNode(scene, p.vid);
        if (!c?.el) continue;
        c.el.setAttribute("d", serializePath([p.subs[i]]));
        c.name = `${n.name} ${i + 1}`; c.el.setAttribute("data-name", c.name);
        const r = ref;
        let pos: Pos | null = null;
        history.run({ label: "แยก", do: () => { if (pos) scene.restorePosition(c.vid, pos); else attach(scene, c, parent, r); refresh(); }, undo: () => { pos = detach(scene, c.vid); refresh(); } });
        ref = c.el.nextElementSibling;
        made.push(c.vid);
      }
    });
    setSelection(made);
  }, [scene, selection, pathOf, nodeOf, setSubs, history, refresh, setSelection, toast]);

  /** ตั้งกฎการเจาะช่อง (even-odd / nonzero) */
  const setFillRule = useCallback((rule: "evenodd" | "nonzero") => {
    const els = selection.map((v) => nodeOf(v)?.el).filter((e): e is Element => !!e);
    if (!els.length) return;
    const prev = els.map((e) => e.getAttribute("fill-rule"));
    history.run({
      label: rule === "evenodd" ? "เจาะช่องแบบสลับ (even-odd)" : "เจาะช่องแบบทิศทาง (nonzero)",
      do: () => { els.forEach((e) => e.setAttribute("fill-rule", rule)); refresh(); },
      undo: () => { els.forEach((e, i) => (prev[i] == null ? e.removeAttribute("fill-rule") : e.setAttribute("fill-rule", prev[i]!))); refresh(); },
    });
  }, [selection, nodeOf, history, refresh]);

  /** Clipping mask: ชิ้นบนสุดเป็นกรอบ · ที่เหลือรวมเป็นกลุ่มแล้วโชว์เฉพาะในกรอบ */
  const makeClip = useCallback(() => {
    if (!scene) return;
    const vids = selection.filter((v) => nodeOf(v)).filter((v) => !selection.some((o) => o !== v && scene.isAncestor(o, v)));
    if (vids.length < 2) { toast.info("เลือกอย่างน้อย 2 ชิ้น: ชิ้นบนสุด = กรอบตัด"); return; }
    const top = topmost(scene, vids)!, rest = paintOrder(scene, vids.filter((v) => v !== top.vid));
    const d = shapeToD(top.el!);
    if (d == null) { toast.info("ชิ้นบนสุดต้องเป็นเส้นหรือรูปทรง (ไม่ใช่กลุ่ม/ข้อความ/รูป)"); return; }
    const parent = top.parent!;
    const g = makeGroup(scene, "กลุ่มตัดกรอบ");
    const id = `veclip-${g.vid}`;
    const svg = scene.svg;
    let defs = Array.from(svg.children).find((c) => tag(c) === "defs") ?? null;
    const madeDefs = !defs;
    if (!defs) defs = scene.doc.createElementNS(SVGNS, "defs");
    const cp = scene.doc.createElementNS(SVGNS, "clipPath");
    cp.setAttribute("id", id);
    const shape = scene.doc.createElementNS(SVGNS, "path");
    shape.setAttribute("d", d);
    const fr = top.el!.getAttribute("fill-rule"); if (fr) shape.setAttribute("clip-rule", fr);
    cp.appendChild(shape);
    g.el!.setAttribute("clip-path", `url(#${id})`);
    const topPos = scene.positionOf(top.vid)!;
    const restPos = rest.map((n) => [n.vid, scene.positionOf(n.vid)!, scene.ctm(n.el)] as const);
    const topCtm = scene.ctm(top.el);
    const doIt = () => {
      if (madeDefs) svg.insertBefore(defs!, svg.firstChild);
      defs!.appendChild(cp);
      attach(scene, g, parent, top.el!.nextElementSibling);
      // พิกัดของกรอบ = พิกัดของกลุ่ม
      const G = scene.ctm(g.el);
      const lm = mul(inv(G), topCtm);
      if (isIdent(lm)) shape.removeAttribute("transform"); else shape.setAttribute("transform", matToString(lm));
      detach(scene, top.vid);
      for (const [v, , M] of restPos) {
        const n = scene.node(v)!;
        detach(scene, v);
        attach(scene, n, g, null);
        const own = mul(inv(G), M);
        // ตำแหน่งเดิมบนหน้า: ctm ใหม่ = G · own (own รวม transform เดิมของชิ้น)
        const P = scene.ctm(g.el);
        const loc = mul(inv(P), mul(G, own));
        if (isIdent(loc)) n.el!.removeAttribute("transform"); else n.el!.setAttribute("transform", matToString(loc));
      }
      refresh();
    };
    const undoIt = () => {
      for (const [v, pos] of [...restPos].reverse()) { detach(scene, v); scene.restorePosition(v, pos); const n = scene.node(v); if (n?.el) { if (pos.transform == null) n.el.removeAttribute("transform"); else n.el.setAttribute("transform", pos.transform); } }
      detach(scene, g.vid);
      scene.restorePosition(top.vid, topPos);
      cp.remove();
      if (madeDefs) defs!.remove();
      refresh();
    };
    history.run({ label: "ตัดกรอบ (Clipping mask)", do: doIt, undo: undoIt });
    setSelection([g.vid]);
  }, [scene, selection, nodeOf, history, refresh, setSelection, toast]);

  /** เลิกตัดกรอบ: เอา clip-path ออกจากชิ้นที่เลือก (ชิ้นข้างในโชว์ครบ) */
  const releaseClip = useCallback(() => {
    const els = selection.map((v) => nodeOf(v)?.el).filter((e): e is Element => !!e && (e.hasAttribute("clip-path") || /clip-path/.test(e.getAttribute("style") ?? "")));
    if (!els.length) { toast.info("ชิ้นที่เลือกไม่ได้ตัดกรอบไว้"); return; }
    const prev = els.map((e) => [e.getAttribute("clip-path"), e.getAttribute("style")] as const);
    history.run({
      label: "เลิกตัดกรอบ",
      do: () => { els.forEach((e) => { e.removeAttribute("clip-path"); const s = e.getAttribute("style"); if (s) e.setAttribute("style", s.replace(/clip-path\s*:[^;]*;?/g, "")); }); refresh(); },
      undo: () => { els.forEach((e, i) => { const [c, s] = prev[i]; if (c == null) e.removeAttribute("clip-path"); else e.setAttribute("clip-path", c); if (s == null) e.removeAttribute("style"); else e.setAttribute("style", s); }); refresh(); },
    });
  }, [selection, nodeOf, history, refresh, toast]);

  /** ชิ้นที่ปิดรอบ (มีพื้นที่) · คืน d ในพิกัดชิ้น */
  const closedD = (el: Element): string | null => {
    const t = tag(el);
    if (t === "line" || t === "polyline") return null;
    const d = shapeToD(el);
    if (d == null) return null;
    if (t !== "path") return d;
    const subs = parsePath(d);
    return subs.length && subs.every((x) => x.closed) ? d : null;
  };
  const evenOdd = (el: Element) => (scene?.resolvedStyle(el)["fill-rule"] ?? el.getAttribute("fill-rule")) === "evenodd";

  /** แทนชิ้น base ด้วยหลายก้อน (d พิกัดชิ้น base) · ก้อนแรกใช้ชิ้นเดิม ที่เหลือก๊อปลักษณะจากชิ้นเดิม · ต้องอยู่ใน history.batch */
  const putPieces = (baseVid: string, pieces: string[], label: string): string[] => {
    if (!scene) return [];
    convertToPath([baseVid], true);
    const n = nodeOf(baseVid)!, parent = n.parent!;
    setSubs(baseVid, parsePath(pieces[0]), label);
    const made = [baseVid];
    let ref = n.el!.nextElementSibling;
    for (let i = 1; i < pieces.length; i++) {
      const c = cloneNode(scene, baseVid);
      if (!c?.el) continue;
      c.el.setAttribute("d", pieces[i]);
      c.name = `${n.name} ${i + 1}`; c.el.setAttribute("data-name", c.name);
      const r = ref;
      let pos: Pos | null = null;
      history.run({ label, do: () => { if (pos) scene.restorePosition(c.vid, pos); else attach(scene, c, parent, r); refresh(); }, undo: () => { pos = detach(scene, c.vid); refresh(); } });
      ref = c.el.nextElementSibling;
      made.push(c.vid);
    }
    return made;
  };

  /** Pathfinder: รวม / ลบด้วยชิ้นบน / เหลือส่วนที่ทับ / ตัดส่วนที่ทับออก / แบ่งตามรอยทับ */
  const pathfinder = useCallback(async (op: BoolOp | KeepOp) => {
    if (!scene) return;
    const vids = selection.filter((v) => { const n = nodeOf(v); return !!n && closedD(n.el!) != null; });
    if (vids.length < 2) { toast.info("เลือกรูปทรงปิด (มีพื้นที่) อย่างน้อย 2 ชิ้น — เส้นเปิด/กลุ่ม/ข้อความใช้ไม่ได้"); return; }
    let sc: unknown;
    try { sc = await loadPaper(); } catch (e) { toast.error((e as Error).message); return; }
    const order = paintOrder(scene, vids), base = order[0];
    const bm = scene.ctm(base.el);
    const shapes = order.map((n) => ({ d: serializePath(transformSubs(parsePath(closedD(n.el!)!), mul(inv(bm), scene.ctm(n.el)))), evenOdd: evenOdd(n.el!) }));
    if (op === "trim" || op === "merge") {
      // แต่ละชิ้นคงสีตัวเอง: ตัดส่วนที่ถูกบังออก (merge = รวมสีพื้นเดียวกัน)
      let per: string[][];
      const keys = order.map((n) => (readLook(scene, n.el!).fill ?? "").toLowerCase());
      try { per = keepShapes(sc, shapes, op, keys); } catch { toast.error("คำนวณรูปทรงไม่สำเร็จ — ลองแยก Compound หรือลดจำนวนชิ้น"); return; }
      if (!per.some((p) => p.length)) { toast.info("ผลลัพธ์ว่างเปล่า — ไม่ได้เปลี่ยนอะไร"); return; }
      history.batch(`${BOOL_LABEL[op]} ${vids.length} ชิ้น`, () => {
        const made: string[] = [];
        const gone: [string, Pos][] = [];
        order.forEach((n, i) => {
          if (!per[i].length) return;
          const back = mul(inv(scene.ctm(n.el)), bm);
          made.push(...putPieces(n.vid, per[i].map((d) => serializePath(transformSubs(parsePath(d), back))), BOOL_LABEL[op]));
        });
        for (const [i, n] of [...order.entries()].reverse()) if (!per[i].length) { const p = detach(scene, n.vid); if (p) gone.push([n.vid, p]); }
        if (gone.length) history.record({ label: "ลบชิ้นที่ถูกบังหมด", do: () => { gone.forEach(([v]) => detach(scene, v)); refresh(); }, undo: () => { [...gone].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); refresh(); } });
        refresh();
        setSelection(made);
      });
      toast.success?.(`${BOOL_LABEL[op]}แล้ว — Ctrl+Z ย้อนได้`);
      return;
    }
    let out: string[];
    try { out = booleanShapes(sc, shapes, op); } catch { toast.error("คำนวณรูปทรงไม่สำเร็จ — ลองแยก Compound หรือลดจำนวนชิ้น"); return; }
    if (!out.length) { toast.info(op === "intersect" ? "ชิ้นที่เลือกไม่ได้ทับกัน — ไม่มีส่วนให้เหลือ" : "ผลลัพธ์ว่างเปล่า — ไม่ได้เปลี่ยนอะไร"); return; }
    // ลบด้วยชิ้นล่าง = ผลอยู่ที่ชิ้นบนสุด (สีชิ้นบน) · ที่เหลือ = ชิ้นล่างสุด
    const keep = op === "minusBack" ? order[order.length - 1] : base;
    if (keep !== base) { const back = mul(inv(scene.ctm(keep.el)), bm); out = out.map((d) => serializePath(transformSubs(parsePath(d), back))); }
    history.batch(`${BOOL_LABEL[op]} ${vids.length} ชิ้น`, () => {
      const made = putPieces(keep.vid, out, BOOL_LABEL[op]);
      const pos: [string, Pos][] = [];
      for (const n of [...order].reverse().filter((x) => x !== keep)) { const p = detach(scene, n.vid); if (p) pos.push([n.vid, p]); }
      history.record({ label: "รวม", do: () => { pos.forEach(([v]) => detach(scene, v)); refresh(); }, undo: () => { [...pos].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); refresh(); } });
      refresh();
      setSelection(made);
    });
    toast.success?.(`${BOOL_LABEL[op]}แล้ว${out.length > 1 ? ` (ได้ ${out.length} ชิ้น)` : ""} — Ctrl+Z ย้อนได้`);
  }, [scene, selection, nodeOf, convertToPath, setSubs, history, refresh, setSelection, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * แปลงเส้นขอบเป็นรูปทรง (Outline Stroke แบบ Illustrator · Object > Path > Outline Stroke)
   *   ไม่มีสีพื้น = เส้นนั้นกลายเป็นรูปทรงสีเส้นเดิม · มีสีพื้น = เก็บพื้นไว้ (เอาเส้นออก) + รูปทรงเส้นวางทับด้านบน
   */
  const outlineStroke = useCallback(async () => {
    if (!scene) return;
    const vids = selection.filter((v) => {
      const n = nodeOf(v);
      if (!n?.el || n.type === "text" || n.type === "image" || n.children.length) return false;
      const st = scene.resolvedStyle(n.el);
      return !!st.stroke && st.stroke !== "none" && parseFloat(st["stroke-width"] ?? "1") > 0;
    });
    if (!vids.length) { toast.info("เลือกรูปทรง/เส้นที่มีเส้นขอบก่อน (กลุ่ม/ข้อความ ให้แยกกลุ่มหรือแปลงเป็นเส้นก่อน)"); return; }
    let sc: unknown;
    try { sc = await loadPaper(); } catch (e) { toast.error((e as Error).message); return; }
    const jobs: { vid: string; d: string; color: string; hasFill: boolean }[] = [];
    let dashed = 0;
    for (const v of vids) {
      const n = nodeOf(v)!, el = n.el!, st = scene.resolvedStyle(el);
      const d = tag(el) === "path" ? el.getAttribute("d") : shapeToD(el);
      if (!d) continue;
      if (st["stroke-dasharray"] && st["stroke-dasharray"] !== "none") dashed++;
      const join = st["stroke-linejoin"] === "round" ? "round" : st["stroke-linejoin"] === "bevel" ? "bevel" : "miter";
      const cap = st["stroke-linecap"] === "round" ? "round" : st["stroke-linecap"] === "square" ? "square" : "butt";
      let out = "";
      const al = effectiveAlign(parseStrokeAlign(el.getAttribute(STROKE_ALIGN_ATTR)), ["rect", "circle", "ellipse", "polygon"].includes(tag(el)) || isClosedD(d));
      try { out = alignedOutlineD(sc as never, d, { width: parseFloat(st["stroke-width"] ?? "1") || 1, join, cap, miterLimit: parseFloat(st["stroke-miterlimit"] ?? "4") || 4 }, al); } catch { out = ""; }
      if (out) jobs.push({ vid: v, d: out, color: st.stroke, hasFill: !!st.fill && st.fill !== "none" });
    }
    if (!jobs.length) { toast.error("แปลงเส้นขอบไม่สำเร็จ"); return; }
    const made: string[] = [];
    history.batch(`แปลงเส้นขอบเป็นรูปทรง ${jobs.length} ชิ้น`, () => {
      for (const j of jobs) {
        const n = nodeOf(j.vid)!;
        const styleSwap = (el: Element, props: Record<string, string | null>) => {
          const before = el.getAttribute("style"), fb = el.getAttribute("fill"), sb = el.getAttribute("stroke");
          setStyleProps(el, props);
          const after = el.getAttribute("style"), fa = el.getAttribute("fill"), sa = el.getAttribute("stroke");
          const put = (st: string | null, fi: string | null, sk: string | null) => { for (const [k, v] of [["style", st], ["fill", fi], ["stroke", sk]] as const) { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); } scene.clearPaintCache(); };
          history.record({ label: "เปลี่ยนสี", do: () => { put(after, fa, sa); refresh(); }, undo: () => { put(before, fb, sb); refresh(); } });
        };
        const strokeProps = { fill: j.color, stroke: "none", "stroke-width": null, "stroke-dasharray": null, "stroke-linejoin": null, "stroke-linecap": null, "fill-opacity": scene.resolvedStyle(n.el!)["stroke-opacity"] ?? null };
        if (!j.hasFill) {
          convertToPath([j.vid], true);
          setSubs(j.vid, parsePath(j.d), "แปลงเส้นขอบเป็นรูปทรง");
          styleSwap(nodeOf(j.vid)!.el!, { ...strokeProps, "fill-rule": "nonzero" });
          made.push(j.vid);
        } else {
          const pieces = putPieces(j.vid, [shapeToD(n.el!) ?? n.el!.getAttribute("d") ?? "", j.d], "แปลงเส้นขอบเป็นรูปทรง");
          const [fillVid, lineVid] = pieces;
          if (fillVid) styleSwap(nodeOf(fillVid)!.el!, { stroke: "none", "stroke-width": null, "stroke-dasharray": null });
          if (lineVid) { styleSwap(nodeOf(lineVid)!.el!, { ...strokeProps, "fill-rule": "nonzero" }); const ln = nodeOf(lineVid)!; ln.name = `${n.name} เส้นขอบ`; ln.el!.setAttribute("data-name", ln.name); }
          made.push(...pieces);
        }
      }
      refresh();
      setSelection(made);
    });
    toast.success?.(`แปลงเส้นขอบเป็นรูปทรงแล้ว${dashed ? ` · ${dashed} ชิ้นเป็นเส้นประ (แปลงเป็นเส้นทึบ)` : ""} — Ctrl+Z ย้อนได้`);
  }, [scene, selection, nodeOf, convertToPath, setSubs, history, refresh, setSelection, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Shape Builder (แบบ Illustrator) ขั้น 1: แบ่งชิ้นที่เลือกตามรอยทับ → ส่วนย่อย (พิกัดเอกสาร) ไว้โชว์/คลิก
   *   คืน null = เลือกรูปทรงปิดไม่ถึง 2 ชิ้น
   */
  const shapePieces = useCallback(async (): Promise<{ vids: string[]; pieces: string[] } | null> => {
    if (!scene) return null;
    const vids = selection.filter((v) => { const n = nodeOf(v); return !!n && closedD(n.el!) != null; });
    if (vids.length < 2) return null;
    let sc: unknown;
    try { sc = await loadPaper(); } catch { return null; }
    const order = paintOrder(scene, vids);
    const shapes = order.map((n) => ({ d: serializePath(transformSubs(parsePath(closedD(n.el!)!), scene.ctm(n.el))), evenOdd: evenOdd(n.el!) }));
    try { return { vids: order.map((n) => n.vid), pieces: booleanShapes(sc, shapes, "divide") }; } catch { return null; }
  }, [scene, selection, nodeOf]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Shape Builder ขั้น 2: ส่วนที่ลากผ่าน (hit = index ใน pieces) → รวมเป็นก้อนเดียว · remove = ลบทิ้ง
   *   ส่วนที่ไม่ได้แตะ = คงเป็นชิ้นแยก (เหมือน Illustrator) · สี/เส้นใช้ของชิ้นล่างสุด
   */
  const shapeBuild = useCallback(async (st: { vids: string[]; pieces: string[] }, hit: number[], remove: boolean): Promise<boolean> => {
    if (!scene || !hit.length) return false;
    const order = st.vids.map((v) => nodeOf(v)).filter((n): n is SceneNode => !!n);
    if (order.length !== st.vids.length) return false;
    let sc: unknown;
    try { sc = await loadPaper(); } catch (e) { toast.error((e as Error).message); return false; }
    const others = st.pieces.filter((_, i) => !hit.includes(i));
    let merged: string[] = [];
    if (!remove) {
      const sel = hit.map((i) => ({ d: st.pieces[i] }));
      merged = sel.length === 1 ? [sel[0].d] : booleanShapes(sc, sel, "unite");
    }
    const outDoc = [...merged, ...others];
    if (!outDoc.length) { toast.info("ลบทุกส่วนไม่ได้ — กด Delete ลบชิ้นทั้งหมดแทน"); return false; }
    const base = order[0];
    const back = inv(scene.ctm(base.el));
    const out = outDoc.map((d) => serializePath(transformSubs(parsePath(d), back)));
    history.batch(remove ? `Shape Builder ลบ ${hit.length} ส่วน` : `Shape Builder รวม ${hit.length} ส่วน`, () => {
      const made = putPieces(base.vid, out, "Shape Builder");
      const pos: [string, Pos][] = [];
      for (const n of [...order.slice(1)].reverse()) { const p = detach(scene, n.vid); if (p) pos.push([n.vid, p]); }
      history.record({ label: "Shape Builder", do: () => { pos.forEach(([v]) => detach(scene, v)); refresh(); }, undo: () => { [...pos].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); refresh(); } });
      refresh();
      setSelection(made);
    });
    return true;
  }, [scene, nodeOf, history, refresh, setSelection, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  /** มีด: ลากผ่ารูปทรงปิด (เลือกไว้ = ผ่าเฉพาะที่เลือก · ไม่ได้เลือก = ทุกชิ้นที่รอยมีดผ่าน) */
  const knife = useCallback(async (pts: { x: number; y: number }[]) => {
    if (!scene || pts.length < 2) return;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const kb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const cand = selection.length ? scene.items.filter((it) => selection.some((v) => v === it.vid || scene.isAncestor(v, it.vid))) : scene.items;
    const targets = cand.filter((it) => {
      const n = nodeOf(it.vid);
      if (!n || n.effHidden || it.kind !== "path") return false;
      const b = it.bb;
      return b[0] <= kb[2] && b[2] >= kb[0] && b[1] <= kb[3] && b[3] >= kb[1] && closedD(n.el!) != null;
    });
    if (!targets.length) { toast.info("รอยมีดไม่ผ่านรูปทรงปิด — ลากให้ทะลุชิ้นตั้งแต่ขอบถึงขอบ"); return; }
    let sc: unknown;
    try { sc = await loadPaper(); } catch (e) { toast.error((e as Error).message); return; }
    const jobs: { vid: string; parts: string[] }[] = [];
    for (const it of targets) {
      const el = nodeOf(it.vid)!.el!;
      const m = scene.ctm(el), im = inv(m);
      const local = pts.map((p) => apply(im, p.x, p.y)).map(([x, y]) => ({ x, y }));
      const gap = 0.05 / scene.mmPerUnit / Math.max(matScale(m), 1e-9);
      try { const parts = knifeShape(sc, { d: closedD(el)!, evenOdd: evenOdd(el) }, local, gap); if (parts) jobs.push({ vid: it.vid, parts }); } catch { /* ชิ้นนี้ผ่าไม่ได้ ข้าม */ }
    }
    if (!jobs.length) { toast.info("รอยมีดยังไม่ผ่าชิ้นขาด — ลากให้ทะลุจากขอบหนึ่งไปอีกขอบ"); return; }
    const made: string[] = [];
    history.batch(`มีดผ่า ${jobs.length} ชิ้น`, () => { for (const j of jobs) made.push(...putPieces(j.vid, j.parts, "มีดผ่า")); refresh(); setSelection(made); });
    toast.success?.(`ผ่าแล้ว ได้ ${made.length} ชิ้น — Ctrl+Z ย้อนได้`);
  }, [scene, selection, nodeOf, convertToPath, setSubs, history, refresh, setSelection, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    pathfinder, knife, outlineStroke, shapePieces, shapeBuild,
    pathOf, convertToPath, moveNodes, setNodeDoc, deleteNodes, addNodeAt, toggleNodeSmooth, commitDrag,
    penCommit, scissorsAt, join, makeCompound, releaseCompound, setFillRule, makeClip, releaseClip,
    /** มีชิ้นที่แปลงเป็นเส้นได้ */
    canConvert: () => selection.some((v) => { const n = nodeOf(v); return !!n && tag(n.el!) !== "path" && shapeToD(n.el!) != null; }),
    mkNode,
  };
}
