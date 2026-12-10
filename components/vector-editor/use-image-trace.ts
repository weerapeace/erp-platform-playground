"use client";
/**
 * แผงแปลงรูปเป็นเส้นในตัวแก้ไข (แบบ Illustrator · เจ้าของเลือกแบบ A + ข้อ 1,2,3,4,5,7 · 2026-12-10)
 *   เปิด: ไม้กายสิทธิ์ตอนเลือกรูป · ดับเบิลคลิกรูป · คลิกขวารูป › แปลงเป็นเส้น · ปุ่มในแผงคุณสมบัติ
 *   ปรับค่า → แปลงใหม่เบื้องหลัง (traceInBackground = Web Worker · หน่วง 350ms · งานเก่าถูกยกเลิก) → พรีวิวทึบทับรูปจริงบนผ้าใบ
 *   พรีวิววางตรงกรอบรูปพอดี (ใช้เมทริกซ์เดียวกับที่ผ้าใบวาดรูป รวม use/svg ซ้อนจากไฟล์ PDF/AI) · "ดูต้นฉบับ" = สลับซ่อน/โชว์พรีวิว · "ใช้" = ใส่กลุ่มเส้นตรงที่เดิม + ซ่อนรูปเดิม (ไม่ลบ) = 1 ก้าว Ctrl+Z
 *   ใช้แล้วเหลือชั้นสีขาว → แจ้งผลมีปุ่ม "ลบส่วนสีขาว" (ย้อนได้) · ค่าที่ใช้ล่าสุดจำต่อคน (useUserPref)
 *   ค่าคำนวณ: lib/vector-editor/image-trace.ts · ตัวแปลง: lib/vector-editor/trace-color.ts (ตัวเดียวกับหน้าแปลงรูป)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUserPref } from "@/lib/use-user-pref";
import type { CommandHistory } from "@/lib/vector-editor/command-history";
import { matToString, mul, parseTransform, type Mat } from "@/lib/vector-editor/geometry";
import type { VectorScene } from "@/lib/vector-editor/scene";
import { detach, type Pos } from "@/lib/vector-editor/scene-edit";
import { imageFitMatrix } from "@/lib/vector-editor/canvas-tools";
import { isTraceCancelled, traceInBackground, type TraceJob } from "@/lib/vector-editor/trace-run";
import { TRACE_JOBS, type TraceResult } from "@/lib/vector-editor/trace-color";
import type { RawImage } from "@/lib/vector-editor/trace";
import { fitSide, parseTraceValues, settingsFor, traceHint, valuesForJob, whiteLayerIndexes, type TracePanelValues } from "@/lib/vector-editor/image-trace";
import { insertShapesGroup } from "./use-canvas-tools";

type Toast = {
  info: (m: string) => void; error: (m: string) => void;
  action: (m: string, label: string, onClick: () => void, o?: { ms?: number }) => void;
  undo: (m: string, onUndo: () => void) => void;
};
type Args = { scene: VectorScene | null; history: CommandHistory; refresh: () => void; setSelection: (v: string[]) => void; toast: Toast; imageUrl: (href: string) => string | undefined };
export type TraceOverlay = { color: string; d: string; fill: true; m: Mat }[];

const XLINK = "http://www.w3.org/1999/xlink";
const DEFAULT_VALUES = valuesForJob(TRACE_JOBS[0].key);

export function useImageTrace({ scene, history, refresh, setSelection, toast, imageUrl }: Args) {
  const [pref, setPref] = useUserPref<TracePanelValues>("vector_trace_panel", DEFAULT_VALUES, parseTraceValues);
  const [target, setTarget] = useState<{ vid: string; at: { x: number; y: number } | null } | null>(null);
  const [values, setValues] = useState<TracePanelValues>(DEFAULT_VALUES);
  const [src, setSrc] = useState<{ vid: string; raw: RawImage } | null>(null);
  const [result, setResult] = useState<TraceResult | null>(null);
  const [busy, setBusy] = useState<{ msg: string; pct: number } | null>(null);
  const [peek, setPeek] = useState(false);
  const job = useRef<TraceJob | null>(null);

  const imageEl = useCallback((vid: string) => {
    const n = scene?.node(vid);
    return n?.el && n.type === "image" ? n : null;
  }, [scene]);

  const stop = useCallback(() => { job.current?.cancel(); job.current = null; setBusy(null); }, []);
  const close = useCallback(() => { stop(); setTarget(null); setSrc(null); setResult(null); setPeek(false); }, [stop]);

  /** เปิดแผงสำหรับรูปนี้ (at = จุดบนจอที่กด → แผงลอยข้าง ๆ) */
  const openFor = useCallback(async (vid: string, at: { x: number; y: number } | null) => {
    const n = imageEl(vid);
    if (!n) { toast.info("เลือกรูปบนผ้าใบก่อน แล้วค่อยแปลงเป็นเส้น"); return; }
    if (n.effLocked) { toast.info("รูปนี้ถูกล็อก — ปลดล็อกในแผงโครงสร้างก่อน"); return; }
    stop(); setResult(null); setPeek(false);
    setSelection([vid]);
    setTarget({ vid, at });
    setValues(pref);
    if (src?.vid === vid) return;
    setSrc(null);
    const el = n.el!;
    const href = el.getAttribute("href") ?? el.getAttributeNS(XLINK, "href") ?? "";
    const url = href.startsWith("vector-img:") ? imageUrl(href) : href;
    if (!url) { toast.error("ยังโหลดรูปนี้ไม่ได้ — รอสักครู่แล้วลองใหม่"); setTarget(null); return; }
    setBusy({ msg: "กำลังอ่านรูป", pct: 0 });
    try {
      const img = new Image(); img.crossOrigin = "anonymous"; img.src = url;
      await img.decode();
      const { w, h } = fitSide(img.naturalWidth, img.naturalHeight);
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const ctx = cv.getContext("2d")!; ctx.drawImage(img, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h);
      setSrc({ vid, raw: { data: d.data, width: w, height: h } });
    } catch {
      setBusy(null); setTarget(null);
      toast.error("อ่านรูปนี้ไม่ได้ (รูปจากเว็บอื่นอาจถูกกันไว้) — ลองฝังรูปในไฟล์ใหม่");
    }
  }, [imageEl, imageUrl, pref, setSelection, src, stop, toast]);

  // ปรับค่า → แปลงใหม่ (หน่วงนิดหน่อย กันแปลงทุกครั้งที่ลากแถบเลื่อน)
  const settings = useMemo(() => settingsFor(values), [values]);
  useEffect(() => {
    if (!target || !src || src.vid !== target.vid) return;
    job.current?.cancel(); job.current = null;
    setBusy({ msg: "รอปรับค่า", pct: 0 });
    const t = setTimeout(() => {
      const j = traceInBackground(src.raw, settings, (msg, pct) => { if (job.current === j) setBusy({ msg, pct }); });
      job.current = j;
      j.promise.then((r) => { if (job.current === j) { job.current = null; setResult(r); setBusy(null); } })
        .catch((e) => { if (isTraceCancelled(e) || job.current !== j) return; job.current = null; setBusy(null); toast.error(`แปลงไม่สำเร็จ: ${(e as Error).message}`); });
    }, 350);
    return () => clearTimeout(t);
  }, [target, src, settings, toast]);
  useEffect(() => () => { job.current?.cancel(); }, []);

  /** พิกัดพิกเซลรูป → ผ้าใบ (เอกสาร) และ → ใน parent ของรูป
   *  ใช้กรอบ + เมทริกซ์ของรูปจากฉาก (ตัวเดียวกับที่ผ้าใบวาดรูป: ยืดเต็มกรอบ x/y/width/height) — เดิมใช้ ctm + preserveAspectRatio
   *  ทำให้พรีวิวเลื่อนไปข้าง ๆ เมื่อรูปอยู่ใน <use>/svg ซ้อน หรือสัดส่วนกรอบไม่ตรงรูป (บั๊กเจ้าของ 2026-12-10) */
  const mats = useMemo(() => {
    if (!scene || !target || !src) return null;
    const n = imageEl(target.vid);
    if (!n) return null;
    const el = n.el!;
    const { width: w, height: h } = src.raw;
    const it = n.end > n.start ? scene.items[n.start] : null;
    if (it?.kind === "image" && it.img) {
      const fit: Mat = [it.img.w / w, 0, 0, it.img.h / h, it.img.x, it.img.y];
      return { doc: mul(it.m, fit), local: mul(parseTransform(el.getAttribute("transform")), fit) };
    }
    const num = (a: string) => parseFloat(el.getAttribute(a) ?? "0") || 0;
    const fit = imageFitMatrix(num("x"), num("y"), num("width") || w, num("height") || h, w, h, el.getAttribute("preserveAspectRatio"));
    return { doc: mul(scene.ctm(el), fit), local: mul(parseTransform(el.getAttribute("transform")), fit) };
  }, [scene, target, src, imageEl]);

  /** พรีวิวบนผ้าใบ: พื้นขาวทับรูป + ชั้นสีที่แปลงได้ (ซ่อนตอนกดค้าง "ดูต้นฉบับ") */
  const overlay = useMemo((): TraceOverlay | null => {
    if (!target || !result || !mats || !src || peek) return null;
    const { width: w, height: h } = src.raw;
    return [{ color: "#ffffff", d: `M0 0H${w}V${h}H0Z`, fill: true, m: mats.doc }, ...result.layers.map((l) => ({ color: l.color, d: l.d, fill: true as const, m: mats.doc }))];
  }, [target, result, mats, src, peek]);

  const removeWhite = useCallback((vids: string[]) => {
    if (!scene || !vids.length) return;
    history.batch("ลบส่วนสีขาว", () => {
      for (const v of vids) {
        let pos: Pos | null = null;
        history.run({ label: "ลบส่วนสีขาว", do: () => { pos = detach(scene, v); refresh(); }, undo: () => { if (pos) scene.restorePosition(v, pos); refresh(); } });
      }
    });
    toast.undo(`ลบส่วนสีขาวแล้ว ${vids.length} ชั้น`, () => { history.undo(); });
  }, [scene, history, refresh, toast]);

  /** ใช้ผลนี้: ใส่กลุ่มเส้นตรงที่เดิม + ซ่อนรูปเดิม (1 ก้าว) */
  const apply = useCallback(() => {
    if (!scene || !target || !result || busy || !mats) return;
    const n = imageEl(target.vid);
    if (!n) { close(); return; }
    if (!result.layers.length) { toast.info("ไม่พบเส้นในรูป — ลองแบบงานอื่นหรือเพิ่มความละเอียด"); return; }
    const jobName = TRACE_JOBS.find((j) => j.key === values.job)?.th ?? "แปลงรูป";
    const el = n.el!, wasHidden = n.hidden;
    let made = "";
    history.batch(`แปลงรูปเป็นเส้น (${jobName})`, () => {
      made = insertShapesGroup(scene, history, refresh, `เส้นจากรูป (${jobName})`, n.parent!, el.nextElementSibling, matToString(mats.local),
        result.layers.map((l) => ({ tag: "path" as const, attrs: { d: l.d, fill: l.color, "fill-rule": "evenodd" } })));
      history.run({ label: "ซ่อนรูปเดิม", do: () => { scene.setFlag(n.vid, "hidden", true); refresh(); }, undo: () => { scene.setFlag(n.vid, "hidden", wasHidden); refresh(); } });
    });
    setPref(values);
    const kids = scene.node(made)?.children.map((c) => c.vid) ?? [];
    const whites = whiteLayerIndexes(result.layers).map((i) => kids[i]).filter(Boolean);
    close();
    if (made) setSelection([made]);
    const msg = `แปลงแล้ว ${result.stats.paths.toLocaleString()} ชิ้น ${result.layers.length} สี — รูปเดิมซ่อนไว้ในโครงสร้าง`;
    if (whites.length) toast.action(`${msg} · มีส่วนสีขาวเหลือ ${whites.length} ชั้น`, "ลบส่วนสีขาว", () => removeWhite(whites), { ms: 12000 });
    else toast.undo(msg, () => { history.undo(); });
  }, [scene, target, result, busy, mats, imageEl, values, history, refresh, setPref, close, setSelection, toast, removeWhite]);

  const pickJob = useCallback((key: string) => setValues(valuesForJob(key)), []);
  const hint = useMemo(() => traceHint(src?.raw ?? null, result, settings), [src, result, settings]);

  return {
    open: !!target, at: target?.at ?? null, values, setValues, pickJob, result, busy, hint, peek, setPeek,
    overlay, openFor, close, cancel: stop, apply, loading: !!target && !src,
  };
}
