"use client";
/**
 * Vector Editor — คำสั่งแก้ชิ้นงานทั้งชุด (เซสชัน 3a) · ทุกคำสั่งผ่าน CommandHistory → Ctrl+Z ย้อนได้ทุกขั้น
 *   ย้าย/ย่อขยาย/หมุน/พลิก (ตัวเลข มม. · องศา) · จัดชิด/กระจาย · จัดกลุ่ม/แยกกลุ่ม · จัดลำดับหน้า-หลัง
 *   คัดลอก/ตัด/วาง/ทำสำเนา/ทำซ้ำเป็นแถว (Array) · ลบ (เก็บ element ไว้ย้อนได้) · วาดรูปทรง · เลือกชิ้นที่สี/เส้น/ขนาดเหมือนกัน
 *   วิธีย้อน: เก็บค่า transform ก่อน/หลัง (ไม่ใช่คำนวณย้อน) → รวมก้าวติดกัน (mergeKey) ได้ถูกต้อง
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useCallback, useRef } from "react";
import type { CommandHistory } from "@/lib/vector-editor/command-history";
import { boxEmpty, inv, isIdent, matScale, matToString, mul, parseTransform, type Box, type Mat } from "@/lib/vector-editor/geometry";
import type { SceneNode, VectorScene } from "@/lib/vector-editor/scene";
import type { DrawLook } from "@/lib/vector-editor/draw-look";
import { bakeTransform, hasScale, restoreSnap, snapTree, type AttrSnap } from "@/lib/vector-editor/bake";
import {
  alignOffsets, applyDocMatrix, attach, cloneNode, detach, distributeOffsets, insertTarget, makeGroup, makeShape, newVid, paintOrder,
  rotateAt, scaleAt, setTransformAttr, translateM, type AlignMode, type Pos,
} from "@/lib/vector-editor/scene-edit";

type Toast = { info: (m: string) => void; error: (m: string) => void };
type Args = {
  scene: VectorScene | null;
  history: CommandHistory;
  refresh: () => void;
  selection: string[];
  setSelection: (v: string[]) => void;
  isolate: string | null;
  toast: Toast;
  /** สีสำหรับชิ้นที่จะวาดต่อ (หลอดดูดสีตอนไม่เลือกอะไร) */
  drawLook?: DrawLook;
};

const SHAPE_TH = { rect: "สี่เหลี่ยม", ellipse: "วงรี", line: "เส้นตรง", polygon: "รูปหลายเหลี่ยม" } as const;

/** ก๊อปชิ้นที่อาจถูกตัดออกจากฉากไปแล้ว (cloneNode ต้องหาเจอใน scene.nodes — ชิ้นที่ตัดยังอยู่ใน map) */
function cloneOrphan(scene: VectorScene, src: SceneNode): SceneNode | null {
  if (!scene.nodes.has(src.vid)) scene.nodes.set(src.vid, src);
  return cloneNode(scene, src.vid);
}

export function useEditActions({ scene, history, refresh, selection, setSelection, isolate, toast, drawLook }: Args) {
  /** คลิปบอร์ดในตัวแก้ไข: ชิ้นต้นทาง + เมทริกซ์ของแม่ตอนคัดลอก (ตัดแล้วแม่หายก็ยังวางตำแหน่งเดิมได้) */
  const clip = useRef<{ node: SceneNode; parentCtm: Mat }[]>([]);
  const pasteCount = useRef(0);
  /** การแปลงล่าสุด (หมุน/ย่อขยาย/พลิก/แปลงด้วยมือ) — "แปลงซ้ำ" (Transform Again) ทำกับชิ้นที่เลือกตอนนี้ */
  const lastXf = useRef<((vids: string[]) => void) | null>(null);

  /** ชิ้นที่แก้ได้ (ไม่ล็อก · ไม่ใช่ราก/อาร์ตบอร์ด) */
  const editable = useCallback((vids: string[]) => {
    if (!scene) return [] as string[];
    return vids.filter((v) => { const n = scene.node(v); return n?.el && n !== scene.root && !n.effLocked && n.type !== "artboard"; });
  }, [scene]);

  /** ใส่ transform ให้หลายชิ้น แล้วจดเป็น 1 ก้าว (เก็บค่าก่อน/หลัง) */
  const xf = useCallback((vids: string[], perVid: (vid: string) => Mat | null, label: string, mergeKey?: string) => {
    if (!scene) return;
    const list = editable(vids);
    if (!list.length) { if (vids.length) toast.info("ชิ้นที่เลือกถูกล็อกอยู่"); return; }
    const els: Element[] = [], before: (string | null)[] = [];
    // ย่อ/ขยาย/พลิก → อบลงรูปทรง (เส้นขอบหนาเท่าเดิมทุกด้านแบบ Illustrator) · ต้องจดทุก attribute ไว้ย้อน
    const baked: { b: AttrSnap; a: AttrSnap }[] = [];
    for (const v of list) {
      const m = perVid(v);
      const el = scene.node(v)!.el!;
      if (!m) continue;
      const snapB = hasScale(m) ? snapTree(el) : null;
      const prev = applyDocMatrix(scene, v, m);
      if (prev === undefined) continue;
      if (snapB && bakeTransform(el)) { baked.push({ b: snapB, a: snapTree(el) }); continue; }
      els.push(el); before.push(prev);
    }
    if (!els.length && !baked.length) return;
    const after = els.map((e) => e.getAttribute("transform"));
    refresh();
    history.record({
      label, mergeKey,
      do: () => { els.forEach((e, i) => setTransformAttr(e, after[i])); baked.forEach((x) => restoreSnap(x.a)); refresh(); },
      undo: () => { els.forEach((e, i) => setTransformAttr(e, before[i])); baked.forEach((x) => restoreSnap(x.b)); refresh(); },
    });
  }, [scene, history, refresh, editable, toast]);

  const selBox = useCallback((): Box | null => {
    if (!scene || !selection.length) return null;
    const b = scene.boxOfMany(selection);
    return boxEmpty(b) ? null : b;
  }, [scene, selection]);
  const nameOf = (vids: string[]) => (vids.length > 1 ? `${vids.length} ชิ้น` : `"${scene?.node(vids[0])?.name ?? "ชิ้น"}"`);

  // ── ตำแหน่ง/ขนาด/หมุน ด้วยตัวเลข ──
  /** ตั้ง X/Y/W/H (มม. จากมุมซ้ายบนของหน้า) · W/H ย่อขยายจากมุมซ้ายบนของกรอบ · lock = คงสัดส่วน */
  const setBoxMm = useCallback((field: "x" | "y" | "w" | "h", mmVal: number, lock = false, mergeKey?: string) => {
    const b = selBox();
    if (!scene || !b || !Number.isFinite(mmVal)) return;
    const u = mmVal / scene.mmPerUnit, [px, py] = scene.page;
    const w = b[2] - b[0], h = b[3] - b[1];
    let M: Mat;
    if (field === "x") M = translateM(px + u - b[0], 0);
    else if (field === "y") M = translateM(0, py + u - b[1]);
    else {
      if (u <= 0) return; // ระหว่างพิมพ์ (เช่น "0.") ยังไม่ย่อ
      const sx = field === "w" ? u / Math.max(w, 1e-9) : lock ? u / Math.max(h, 1e-9) : 1;
      const sy = field === "h" ? u / Math.max(h, 1e-9) : lock ? sx : 1;
      M = scaleAt(sx, field === "w" && !lock ? 1 : sy, b[0], b[1]);
    }
    xf(selection, () => M, `ตั้ง${{ x: "ตำแหน่ง X", y: "ตำแหน่ง Y", w: "ความกว้าง", h: "ความสูง" }[field]} ${nameOf(selection)}`, mergeKey);
  }, [scene, selection, selBox, xf, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  /** หมุน (องศา · บวก = ทวนเข็ม) รอบกลางกรอบที่เลือก */
  const rotate = useCallback((deg: number, mergeKey?: string) => {
    const b = selBox();
    if (!b || !deg) return;
    const M = rotateAt(deg, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
    xf(selection, () => M, `หมุน ${nameOf(selection)}`, mergeKey);
    lastXf.current = (vids) => { const bb = scene?.boxOfMany(vids); if (bb && !boxEmpty(bb)) xf(vids, () => rotateAt(deg, (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2), `หมุนซ้ำ ${nameOf(vids)}`); };
  }, [selection, selBox, xf]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ย่อขยายเป็น % รอบกลางกรอบ */
  const scalePct = useCallback((sx: number, sy = sx, mergeKey?: string) => {
    const b = selBox();
    if (!b || sx <= 0 || sy <= 0) return;
    const M = scaleAt(sx / 100, sy / 100, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
    xf(selection, () => M, `ย่อ/ขยาย ${nameOf(selection)}`, mergeKey);
    lastXf.current = (vids) => { const bb = scene?.boxOfMany(vids); if (bb && !boxEmpty(bb)) xf(vids, () => scaleAt(sx / 100, sy / 100, (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2), `ย่อ/ขยายซ้ำ ${nameOf(vids)}`); };
  }, [selection, selBox, xf]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = useCallback((axis: "h" | "v") => {
    const b = selBox();
    if (!b) return;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const M = axis === "h" ? scaleAt(-1, 1, cx, cy) : scaleAt(1, -1, cx, cy);
    xf(selection, () => M, `${axis === "h" ? "พลิกซ้ายขวา" : "พลิกบนล่าง"} ${nameOf(selection)}`);
    lastXf.current = (vids) => { const bb = scene?.boxOfMany(vids); if (!bb || boxEmpty(bb)) return; const x = (bb[0] + bb[2]) / 2, y = (bb[1] + bb[3]) / 2; xf(vids, () => (axis === "h" ? scaleAt(-1, 1, x, y) : scaleAt(1, -1, x, y)), `พลิกซ้ำ ${nameOf(vids)}`); };
  }, [selection, selBox, xf]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── จัดชิด / กระจาย ──
  /** ชิ้นเดียว = ชิดกับหน้า · หลายชิ้น = ชิดกันเอง (หรือกับหน้าถ้า toPage) */
  const align = useCallback((mode: AlignMode, toPage = false) => {
    if (!scene) return;
    const list = editable(selection);
    if (!list.length) return;
    const boxes = list.map((v) => scene.boxOf(v));
    const ref = toPage || list.length === 1 ? scene.page : scene.boxOfMany(list);
    const off = alignOffsets(boxes, mode, ref);
    const map = new Map(list.map((v, i) => [v, off[i]] as const));
    xf(list, (v) => { const o = map.get(v)!; return o[0] || o[1] ? translateM(o[0], o[1]) : null; }, `จัดชิด ${nameOf(list)}`);
  }, [scene, selection, editable, xf]); // eslint-disable-line react-hooks/exhaustive-deps

  const distribute = useCallback((axis: "h" | "v", gapMm?: number) => {
    if (!scene) return;
    const list = editable(selection);
    if (list.length < (gapMm == null ? 3 : 2)) { toast.info(gapMm == null ? "เลือกอย่างน้อย 3 ชิ้นเพื่อกระจายระยะ" : "เลือกอย่างน้อย 2 ชิ้น"); return; }
    const off = distributeOffsets(list.map((v) => scene.boxOf(v)), axis, gapMm == null ? undefined : gapMm / scene.mmPerUnit);
    const map = new Map(list.map((v, i) => [v, off[i]] as const));
    xf(list, (v) => { const o = map.get(v)!; return o[0] || o[1] ? translateM(o[0], o[1]) : null; }, `กระจายระยะ ${nameOf(list)}`);
  }, [scene, selection, editable, xf, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── เพิ่ม/ลบชิ้น (ย้อนได้) ──
  /** ใส่ชิ้นใหม่หลายชิ้น เป็น 1 ก้าว · ย้อน = เอาออก */
  const insertNodes = useCallback((items: { node: SceneNode; parent: SceneNode; ref: Element | null }[], label: string) => {
    if (!scene || !items.length) return;
    const doIns = () => { items.forEach((it) => attach(scene, it.node, it.parent, it.ref)); refresh(); };
    doIns();
    history.record({ label, do: doIns, undo: () => { [...items].reverse().forEach((it) => detach(scene, it.node.vid)); refresh(); } });
    setSelection(items.map((it) => it.node.vid));
  }, [scene, history, refresh, setSelection]);

  const remove = useCallback((vids = selection) => {
    if (!scene) return;
    // เอาเฉพาะตัวบนสุด (ลูกของชิ้นที่เลือกอยู่แล้วไม่ต้อง)
    const list = editable(vids).filter((v) => !vids.some((o) => o !== v && scene.isAncestor(o, v)));
    if (!list.length) return;
    const nodes = paintOrder(scene, list);
    const pos: [string, Pos][] = [];
    for (const n of [...nodes].reverse()) { const p = detach(scene, n.vid); if (p) pos.push([n.vid, p]); }
    refresh();
    setSelection([]);
    const label = `ลบ ${nameOf(list)}`;
    history.record({
      label,
      do: () => { pos.forEach(([v]) => detach(scene, v)); refresh(); },
      undo: () => { [...pos].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); refresh(); },
    });
    toast.info(`${label} แล้ว — กด Ctrl+Z เพื่อย้อน`);
  }, [scene, selection, editable, history, refresh, setSelection, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ทำสำเนาวางทับบนตัวเดิม เลื่อน (dx, dy) หน่วยเอกสาร · times = ทำเป็นแถว (Array) */
  const duplicate = useCallback((dxMm = 5, dyMm = 5, times = 1, vids = selection) => {
    if (!scene) return;
    const list = vids.filter((v) => { const n = scene.node(v); return n?.el && n !== scene.root && n.type !== "artboard"; })
      .filter((v) => !vids.some((o) => o !== v && scene.isAncestor(o, v)));
    if (!list.length) return;
    const dx = dxMm / scene.mmPerUnit, dy = dyMm / scene.mmPerUnit;
    const items: { node: SceneNode; parent: SceneNode; ref: Element | null }[] = [];
    for (const n of paintOrder(scene, list)) {
      let ref: Element | null = n.el!.nextElementSibling;
      for (let k = 1; k <= Math.min(times, 500); k++) {
        const c = cloneNode(scene, n.vid);
        if (!c?.el) continue;
        items.push({ node: c, parent: n.parent!, ref });
        c.name = scene.uniqueName(n.name); c.named = true; c.el.setAttribute("data-name", c.name);
        // ตำแหน่ง: ใช้ transform ในพิกัดของแม่ (คำนวณหลังใส่)
        (c as SceneNode & { _off?: [number, number] })._off = [dx * k, dy * k];
      }
    }
    if (!items.length) return;
    const doIns = () => {
      items.forEach((it) => attach(scene, it.node, it.parent, it.ref));
      refresh();
    };
    doIns();
    // เลื่อนสำเนา (ครั้งเดียว · เก็บผลไว้เป็น attribute ของ element → ทำซ้ำ/ย้อนไม่ต้องคำนวณใหม่)
    for (const it of items) { const o = (it.node as SceneNode & { _off?: [number, number] })._off; if (o && (o[0] || o[1])) applyDocMatrix(scene, it.node.vid, translateM(o[0], o[1])); }
    refresh();
    history.record({
      label: times > 1 ? `ทำซ้ำเป็นแถว ${times} ชุด` : `ทำสำเนา ${nameOf(list)}`,
      do: doIns,
      undo: () => { [...items].reverse().forEach((it) => detach(scene, it.node.vid)); refresh(); },
    });
    setSelection(items.slice(-list.length).map((it) => it.node.vid));
  }, [scene, selection, history, refresh, setSelection]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = useCallback((cut = false) => {
    if (!scene || !selection.length) return;
    const list = selection.filter((v) => !selection.some((o) => o !== v && scene.isAncestor(o, v)));
    clip.current = paintOrder(scene, list).map((n) => ({ node: n, parentCtm: scene.ctm(n.el!.parentElement) }));
    pasteCount.current = 0;
    if (cut) remove(list); else toast.info(`คัดลอก ${nameOf(list)} แล้ว — Ctrl+V เพื่อวาง`);
  }, [scene, selection, remove, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  const paste = useCallback((inPlace = false) => {
    if (!scene || !clip.current.length) { toast.info("ยังไม่ได้คัดลอกชิ้นงาน"); return; }
    const target = insertTarget(scene, selection, isolate);
    if (target.effLocked) { toast.info(`"${target.name}" ล็อกอยู่ — วางไม่ได้`); return; }
    pasteCount.current += inPlace ? 0 : 1;
    const off = (inPlace ? 0 : 5 * pasteCount.current) / scene.mmPerUnit;
    const items = clip.current.map(({ node: src, parentCtm }) => {
      const c = cloneOrphan(scene, src);
      return c && { node: c, parent: target, ref: null as Element | null, src, parentCtm };
    }).filter((x): x is NonNullable<typeof x> => !!x);
    if (!items.length) return;
    // ชดเชยตำแหน่งเดิมเมื่อแม่ใหม่มี transform ต่างจากแม่เดิม
    const doIns = () => { items.forEach((it) => attach(scene, it.node, it.parent, it.ref)); refresh(); };
    doIns();
    for (const it of items) {
      const oldP = it.parentCtm, newP = scene.ctm(target.el === scene.svg ? null : target.el);
      const el = it.node.el!;
      const own = el.getAttribute("transform");
      // วางให้อยู่ตำแหน่งเดิมบนหน้า (แม่ใหม่) แล้วเลื่อน
      const fix = mul(mul(inv(newP), oldP), parseTransform(own));
      setTransformAttr(el, isIdent(fix) ? null : matToString(fix));
      if (off) applyDocMatrix(scene, it.node.vid, translateM(off, off));
      it.node.name = scene.uniqueName(it.src.name); el.setAttribute("data-name", it.node.name);
    }
    refresh();
    const label = `วาง ${items.length > 1 ? `${items.length} ชิ้น` : `"${items[0].node.name}"`}`;
    history.record({ label, do: doIns, undo: () => { [...items].reverse().forEach((it) => detach(scene, it.node.vid)); refresh(); } });
    setSelection(items.map((it) => it.node.vid));
  }, [scene, selection, isolate, history, refresh, setSelection, toast]);

  // ── กลุ่ม ──
  const group = useCallback(() => {
    if (!scene) return;
    const list = editable(selection).filter((v) => !selection.some((o) => o !== v && scene.isAncestor(o, v)));
    if (list.length < 2) { toast.info("เลือกอย่างน้อย 2 ชิ้นเพื่อจัดกลุ่ม"); return; }
    const nodes = paintOrder(scene, list);
    const top = nodes[nodes.length - 1];
    const g = makeGroup(scene, scene.uniqueName("กลุ่ม"));
    const parent = top.parent!;
    const ref = top.el!.nextElementSibling;
    const pos = nodes.map((n) => [n.vid, scene.positionOf(n.vid)!] as const);
    const doIt = () => {
      attach(scene, g, parent, ref);
      for (const n of nodes) scene.move(n.vid, g.vid, "inside");
      refresh();
    };
    doIt();
    history.record({
      label: `จัดกลุ่ม ${nodes.length} ชิ้น`,
      do: doIt,
      undo: () => { [...pos].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); detach(scene, g.vid); refresh(); },
    });
    setSelection([g.vid]);
  }, [scene, selection, editable, history, refresh, setSelection, toast]);

  const ungroup = useCallback(() => {
    if (!scene) return;
    const groups = editable(selection).map((v) => scene.node(v)!).filter((n) => (n.type === "group" || n.type === "clip") && n.children.length);
    if (!groups.length) { toast.info("เลือกกลุ่มก่อน แล้วค่อยแยกกลุ่ม"); return; }
    const steps: { g: SceneNode; gPos: Pos; kids: [string, Pos][] }[] = [];
    const out: string[] = [];
    const doIt = () => {
      steps.length = 0;
      for (const g of groups) {
        const kids = g.children.map((c) => [c.vid, scene.positionOf(c.vid)!] as [string, Pos]);
        for (const [v] of kids) scene.move(v, g.vid, "after");
        const gPos = detach(scene, g.vid)!;
        steps.push({ g, gPos, kids });
      }
      refresh();
    };
    doIt();
    for (const s of steps) out.push(...s.kids.map(([v]) => v));
    history.record({
      label: `แยกกลุ่ม ${groups.length > 1 ? `${groups.length} กลุ่ม` : `"${groups[0].name}"`}`,
      do: doIt,
      undo: () => { for (const s of [...steps].reverse()) { scene.restorePosition(s.g.vid, s.gPos); [...s.kids].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); } refresh(); },
    });
    setSelection(out);
  }, [scene, selection, editable, history, refresh, setSelection, toast]);

  // ── จัดลำดับหน้า-หลัง (ในแม่เดียวกัน) ──
  const arrange = useCallback((kind: "front" | "forward" | "backward" | "back") => {
    if (!scene) return;
    const nodes = paintOrder(scene, editable(selection));
    if (!nodes.length) return;
    const pos = nodes.map((n) => [n.vid, scene.positionOf(n.vid)!] as const);
    const ordered = kind === "front" || kind === "forward" ? nodes : [...nodes].reverse();
    let moved = 0;
    const doIt = () => {
      moved = 0;
      for (const n of [...ordered].reverse()) {
        const sib = n.parent!.children, i = sib.indexOf(n);
        const t = kind === "front" ? sib[sib.length - 1] : kind === "forward" ? sib[i + 1] : kind === "backward" ? sib[i - 1] : sib[0];
        if (!t || t === n || selection.includes(t.vid) && (kind === "forward" || kind === "backward")) continue;
        if (scene.move(n.vid, t.vid, kind === "front" || kind === "forward" ? "before" : "after")) moved++;
      }
      refresh();
    };
    doIt();
    if (!moved) return;
    history.record({
      label: { front: "ไว้หน้าสุด", forward: "เลื่อนขึ้น 1 ชั้น", backward: "เลื่อนลง 1 ชั้น", back: "ไว้หลังสุด" }[kind] + ` ${nameOf(nodes.map((n) => n.vid))}`,
      do: doIt,
      undo: () => { [...pos].reverse().forEach(([v, p]) => scene.restorePosition(v, p)); refresh(); },
    });
  }, [scene, selection, editable, history, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── วาดรูปทรง ──
  const drawShape = useCallback((shape: "rect" | "ellipse" | "line" | "polygon", a: { x: number; y: number }, b: { x: number; y: number }, sides = 6) => {
    if (!scene) return;
    const parent = insertTarget(scene, selection, isolate);
    if (parent.effLocked || parent.effHidden) { toast.info(`"${parent.name}" ${parent.effLocked ? "ล็อก" : "ซ่อน"}อยู่ — เลือกเลเยอร์อื่นก่อนวาด`); return; }
    const node = makeShape(scene, parent, shape, a, b, scene.uniqueName(SHAPE_TH[shape]), drawLook, sides);
    insertNodes([{ node, parent, ref: null }], `วาด${SHAPE_TH[shape]}`);
  }, [scene, selection, isolate, insertNodes, toast, drawLook]);

  // ── เลือกชิ้นที่เหมือนกัน (สเปก 3) ──
  const selectSame = useCallback((kind: "fill" | "stroke" | "strokeWidth" | "size") => {
    if (!scene || selection.length !== 1) { toast.info("เลือกชิ้นตัวอย่าง 1 ชิ้นก่อน"); return; }
    const n0 = scene.node(selection[0]);
    if (!n0 || n0.end <= n0.start) return;
    const it0 = scene.items[n0.start];
    const key = (i: number) => {
      const it = scene.items[i];
      const col = (p: typeof it.fill) => (p && p.kind === "color" ? p.v.toLowerCase() : p ? "grad" : "none");
      if (kind === "fill") return col(it.fill);
      if (kind === "stroke") return col(it.stroke);
      if (kind === "strokeWidth") return it.stroke ? (Math.round(it.sw * 1000) / 1000).toString() : "none";
      return `${Math.round((it.bb[2] - it.bb[0]) * 10)}x${Math.round((it.bb[3] - it.bb[1]) * 10)}`;
    };
    const want = key(n0.start);
    if (want === "none" && kind !== "fill") { toast.info("ชิ้นนี้ไม่มีเส้น"); return; }
    const out = new Set<string>();
    for (let i = 0; i < scene.items.length; i++) {
      const it = scene.items[i];
      if (it.hidden || it.locked || key(i) !== want) continue;
      const t = scene.pickTarget(it.vid, "direct", isolate);
      if (t) out.add(t);
    }
    void it0;
    setSelection([...out]);
    toast.info(`เลือกได้ ${out.size.toLocaleString()} ชิ้น`);
  }, [scene, selection, isolate, setSelection, toast]);

  /** ลากจุดจับบนผ้าใบเสร็จ → ใส่เมทริกซ์ (พิกัดเอกสาร) ให้ทุกชิ้นที่ลาก */
  const transformBy = useCallback((vids: string[], M: Mat, kind: "scale" | "rotate") => {
    xf(vids, () => M, `${kind === "rotate" ? "หมุน" : "ย่อ/ขยาย"} ${nameOf(vids)}`);
    lastXf.current = (vs) => xf(vs, () => M, `${kind === "rotate" ? "หมุน" : "ย่อ/ขยาย"}ซ้ำ ${nameOf(vs)}`);
  }, [xf]); // eslint-disable-line react-hooks/exhaustive-deps

  /** มุมมนของสี่เหลี่ยม (มม.) — rect เท่านั้น · จำกัดไม่เกินครึ่งด้านสั้น */
  const cornerMm = useCallback((vid: string): number | null => {
    const el = scene?.node(vid)?.el;
    if (!scene || !el || (el.localName || el.nodeName).toLowerCase() !== "rect") return null;
    const rx = parseFloat(el.getAttribute("rx") ?? el.getAttribute("ry") ?? "0") || 0;
    return Math.round(rx * scene.mmPerUnit * matScale(scene.ctm(el)) * 100) / 100;
  }, [scene]);
  const setCornerMm = useCallback((vids: string[], mm: number, mergeKey?: string) => {
    if (!scene) return;
    const els = vids.map((v) => scene.node(v)).filter((n) => n?.el && !n.effLocked && (n.el.localName || n.el.nodeName).toLowerCase() === "rect").map((n) => n!.el!);
    if (!els.length) return;
    const before = els.map((e) => [e.getAttribute("rx"), e.getAttribute("ry")] as const);
    const after = els.map((e) => {
      const w = parseFloat(e.getAttribute("width") ?? "0") || 0, h = parseFloat(e.getAttribute("height") ?? "0") || 0;
      const u = Math.min(Math.max(0, mm) / scene.mmPerUnit / Math.max(matScale(scene.ctm(e)), 1e-9), Math.min(w, h) / 2);
      const v = u > 0 ? String(Math.round(u * 1000) / 1000) : null;
      return [v, v] as const;
    });
    const put = (vals: (readonly [string | null, string | null])[]) => { els.forEach((e, i) => { for (const [k, v] of [["rx", vals[i][0]], ["ry", vals[i][1]]] as const) { if (v == null) e.removeAttribute(k); else e.setAttribute(k, v); } }); refresh(); };
    history.run({ label: `มุมมน ${mm} มม.`, mergeKey, do: () => put(after), undo: () => put(before) });
  }, [scene, history, refresh]);

  /**
   * วางรูปลงงาน (File > Place แบบ Illustrator) — ฝังเป็นรูปในไฟล์ · กลางหน้า กว้างไม่เกิน 60% ของหน้า
   *   รูปใหญ่เกิน 2400 px ย่อก่อน (ไฟล์ไม่บวม) · PNG คงพื้นใส · ที่เหลือเป็น JPEG
   */
  const placeImage = useCallback(async (file: File): Promise<string | null> => {
    if (!scene) return null;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") { toast.info("วางได้เฉพาะรูป (PNG/JPG/WebP) — ไฟล์เวกเตอร์ใช้เมนูนำเข้า"); return null; }
    const parent = insertTarget(scene, selection, isolate);
    if (parent.effLocked || parent.effHidden) { toast.info(`"${parent.name}" ${parent.effLocked ? "ล็อก" : "ซ่อน"}อยู่ — เลือกเลเยอร์อื่นก่อน`); return null; }
    let bmp: ImageBitmap;
    try { bmp = await createImageBitmap(file); } catch { toast.error("เปิดรูปนี้ไม่ได้"); return null; }
    const MAX = 2400, k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    cv.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const png = file.type === "image/png" || file.type === "image/gif" || file.type === "image/webp";
    const href = cv.toDataURL(png ? "image/png" : "image/jpeg", 0.9);
    const pg = scene.page, pw = pg[2] - pg[0], ph = pg[3] - pg[1];
    const s = Math.min((pw * 0.6) / w, (ph * 0.6) / h);
    const dw = w * s, dh = h * s, x = pg[0] + (pw - dw) / 2, y = pg[1] + (ph - dh) / 2;
    const el = scene.doc.createElementNS("http://www.w3.org/2000/svg", "image");
    const P = scene.ctm(parent.el === scene.svg ? null : parent.el), local = inv(P);
    if (!isIdent(local)) el.setAttribute("transform", matToString(local));
    const r = (v: number) => String(Math.round(v * 1000) / 1000);
    el.setAttribute("x", r(x)); el.setAttribute("y", r(y)); el.setAttribute("width", r(dw)); el.setAttribute("height", r(dh));
    el.setAttribute("preserveAspectRatio", "none");
    el.setAttribute("href", href);
    const vid = newVid(), name = scene.uniqueName((file.name || "รูป").replace(/.[a-z0-9]+$/i, "").slice(0, 30) || "รูป");
    el.setAttribute("data-vid", vid); el.setAttribute("data-name", name);
    const node: SceneNode = { vid, type: "image", name, named: true, parent: null, children: [], depth: parent.depth + 1, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false };
    insertNodes([{ node, parent, ref: null }], `วางรูป "${name}"`);
    setSelection([vid]);
    toast.info("วางรูปแล้ว — ดับเบิลคลิกรูป = แปลงเป็นเส้น · Ctrl+Z ย้อนได้");
    return vid;
  }, [scene, selection, isolate, insertNodes, setSelection, toast]);

  /** ปรับขนาดอาร์ตบอร์ด (กรอบหน้า) — ย้อนกลับได้ · ชิ้นงานไม่ขยับ */
  const resizeArtboard = useCallback((b: Box, label = "ปรับขนาดอาร์ตบอร์ด") => {
    if (!scene) return;
    if (!(b[2] - b[0] > 0) || !(b[3] - b[1] > 0)) return;
    let prev: ReturnType<VectorScene["setPage"]> | null = null;
    history.run({ label, do: () => { prev = scene.setPage(b); refresh(); }, undo: () => { if (prev) scene.restorePage(prev); refresh(); } });
  }, [scene, history, refresh]);

  /** แปลงซ้ำ (Transform Again) — ทำการแปลงล่าสุดกับชิ้นที่เลือกตอนนี้ */
  const again = useCallback(() => { if (lastXf.current && selection.length) lastXf.current(selection); else toast.info("ยังไม่มีการแปลงให้ทำซ้ำ — หมุน/ย่อขยาย/พลิกก่อน"); }, [selection, toast]);
  return { again, canAgain: () => !!lastXf.current, resizeArtboard, placeImage, cornerMm, setCornerMm, transformBy, setBoxMm, rotate, scalePct, flip, align, distribute, remove, duplicate, copy, paste, group, ungroup, arrange, drawShape, selectSame, hasClip: () => clip.current.length > 0 };
}

