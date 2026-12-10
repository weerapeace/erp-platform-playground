"use client";
/**
 * Vector Editor — เครื่องมือโรงงานบนผ้าใบ (P1) + แปลงรูปที่เลือกเป็นเส้นตรงที่เดิม (T2) · 2026-12-10
 *   โรงงาน: เลือกเส้นขอบ → เลือกเครื่องมือ (เส้นเย็บ/เผื่อขอบ/บาก/เจาะ) → เห็นพรีวิวจางบนผ้าใบทันที → กด "ใช้" = ใส่เป็นกลุ่มใหม่เหนือชิ้นเดิม (1 ก้าว Ctrl+Z)
 *   แปลงรูปเป็นเส้น: ย้ายไปแผงลอย use-image-trace.ts / image-trace-panel.tsx แล้ว (ใช้ insertShapesGroup ตัวเดียวกัน)
 *   pure: lib/vector-editor/canvas-tools.ts · เครื่องมือโรงงาน: lib/vector-editor/leather.ts
 */
import { useCallback, useMemo, useState } from "react";
import type { CommandHistory } from "@/lib/vector-editor/command-history";
import { inv, matToString, isIdent } from "@/lib/vector-editor/geometry";
import type { SceneNode, VectorScene } from "@/lib/vector-editor/scene";
import { attach, detach, makeGroup, newVid, type Pos } from "@/lib/vector-editor/scene-edit";
import { parsePath } from "@/lib/vector-editor/path-model";
import { FACTORY_TOOL_ACTIONS, factoryDefaults, type FactoryToolAction } from "@/lib/vector-editor/leather";
import { cutItemsToShapes, outlinesMm, previewOf, type CanvasShape } from "@/lib/vector-editor/canvas-tools";
import { shapeToD } from "./use-path-actions";

const SVGNS = "http://www.w3.org/2000/svg";
type Toast = { info: (m: string) => void; error: (m: string) => void };
type Args = { scene: VectorScene | null; history: CommandHistory; refresh: () => void; selection: string[]; setSelection: (v: string[]) => void; toast: Toast; rev: number };
type Kid = CanvasShape | { tag: "path"; attrs: Record<string, string> };

/** ใส่รูปทรงหลายชิ้นเป็นกลุ่มเดียว เหนือ ref ใน parent (1 ก้าว Ctrl+Z) → vid ของกลุ่ม · ใช้ทั้งเครื่องมือโรงงานและแผงแปลงรูป */
export function insertShapesGroup(scene: VectorScene, history: CommandHistory, refresh: () => void, name: string, parent: SceneNode, ref: Element | null, transform: string | null, kids: Kid[]): string {
  const g = makeGroup(scene, scene.uniqueName(name));
  if (transform) g.el!.setAttribute("transform", transform);
  kids.forEach((k, i) => {
    const el = scene.doc.createElementNS(SVGNS, k.tag);
    for (const [a, v] of Object.entries(k.attrs)) el.setAttribute(a, v);
    if ("text" in k && k.text) el.textContent = k.text;
    const vid = newVid(), nm = `${name} ${i + 1}`;
    el.setAttribute("data-vid", vid); el.setAttribute("data-name", nm);
    g.el!.appendChild(el);
    g.children.push({ vid, type: k.tag === "text" ? "text" : k.tag === "path" ? "path" : "shape", name: nm, named: true, parent: g, children: [], depth: 0, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false });
  });
  let pos: Pos | null = null;
  history.run({ label: `ใส่ ${name}`, do: () => { if (pos) scene.restorePosition(g.vid, pos); else attach(scene, g, parent, ref); refresh(); }, undo: () => { pos = detach(scene, g.vid); refresh(); } });
  return g.vid;
}
export type FactoryState = { id: FactoryToolAction["id"]; values: Record<string, number | string | boolean> } | null;

export function useCanvasTools({ scene, history, refresh, selection, setSelection, toast, rev }: Args) {
  const [factory, setFactoryState] = useState<FactoryState>(null);
  const action = factory ? FACTORY_TOOL_ACTIONS.find((a) => a.id === factory.id) ?? null : null;
  const setFactory = useCallback((id: FactoryToolAction["id"] | null) => {
    setFactoryState((cur) => (!id ? null : cur?.id === id ? cur : { id, values: factoryDefaults(FACTORY_TOOL_ACTIONS.find((a) => a.id === id)!) }));
  }, []);
  const setValue = useCallback((k: string, v: number | string | boolean) => setFactoryState((cur) => (cur ? { ...cur, values: { ...cur.values, [k]: v } } : cur)), []);

  /** เส้นขอบของชิ้นที่เลือก (รูปทรง/เส้น) */
  const sources = useMemo(() => {
    if (!scene) return [] as { vid: string; el: Element }[];
    return selection.map((v) => scene.node(v)).filter((n): n is SceneNode => !!n?.el && n.el !== scene.svg && !n.effLocked && shapeToD(n.el) != null).map((n) => ({ vid: n.vid, el: n.el! }));
  }, [scene, selection, rev]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ผลของเครื่องมือโรงงาน (หน่วยเอกสาร) — ใช้ทั้งพรีวิวและตอนกดใช้ */
  const shapes = useMemo((): CanvasShape[] => {
    if (!scene || !action || !factory || !sources.length) return [];
    const out: CanvasShape[] = [];
    try {
      for (const s of sources) {
        for (const o of outlinesMm(parsePath(shapeToD(s.el)!), scene.ctm(s.el), scene.mmPerUnit)) {
          if (o.pts.length < 2) continue;
          out.push(...cutItemsToShapes(action.apply(o.pts, o.closed, factory.values), scene.mmPerUnit));
        }
      }
    } catch { return []; }
    return out;
  }, [scene, action, factory, sources]);
  const preview = useMemo(() => previewOf(shapes), [shapes]);

  const insertGroup = (name: string, parent: SceneNode, ref: Element | null, transform: string | null, kids: Kid[]): string | null =>
    scene ? insertShapesGroup(scene, history, refresh, name, parent, ref, transform, kids) : null;

  const applyFactory = useCallback(() => {
    if (!scene || !action) return;
    if (!sources.length) { toast.info("เลือกเส้นขอบชิ้นงานก่อน (รูปทรงหรือเส้น)"); return; }
    if (!shapes.length) { toast.info(action.id === "seam" ? "เผื่อขอบใช้ได้กับเส้นปิดเท่านั้น" : "ค่าที่ตั้งไม่ได้ผลลัพธ์ — ลองปรับระยะ"); return; }
    const top = scene.node(sources[sources.length - 1].vid)!, parent = top.parent!;
    const P = scene.ctm(parent.el === scene.svg ? null : parent.el);
    const local = inv(P);
    let made: string | null = null;
    history.batch(action.label, () => { made = insertGroup(action.label.replace(/\s*\(.*\)$/, ""), parent, top.el!.nextElementSibling, isIdent(local) ? null : matToString(local), shapes); });
    if (made) setSelection([made]);
    toast.info(`ใส่${action.label}แล้ว ${shapes.length} ชิ้น — สีเส้นตามงานเครื่องตัด · Ctrl+Z ย้อนได้`);
  }, [scene, action, sources, shapes, history, setSelection, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  /** รูปที่เลือกอยู่ 1 รูป (ปุ่ม "แปลงรูปนี้เป็นเส้น…" ในแผงคุณสมบัติ) */
  const selImage = useMemo(() => {
    if (!scene || selection.length !== 1) return null;
    const n = scene.node(selection[0]);
    return n?.el && n.type === "image" && !n.effLocked ? n : null;
  }, [scene, selection, rev]); // eslint-disable-line react-hooks/exhaustive-deps

  return { factory, action, setFactory, setValue, sources: sources.length, shapesCount: shapes.length, preview: factory ? preview : null, applyFactory, selImage: selImage?.vid ?? null };
}
