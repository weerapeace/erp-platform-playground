"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- three.js โหลดจาก public/vendor ไม่มีไฟล์ชนิดข้อมูล (ดู lib/three-loader) */
/**
 * ภาพ 3D ของหน้านำเข้าโมเดล: เย็บติดแล้ว ↔ คลี่เป็นแบบตัด (แถบเลื่อน) · จุดสีเดียวกัน = ขอบที่เย็บติดกัน · แตะชิ้น/แตะวางอะไหล่
 *   ทำเองเพราะ Pattern3D รับทรงจากแม่แบบ/กระดานวาด และ ModelViewer ดูได้อย่างเดียว (แตะชิ้นไม่ได้ คลี่ไม่ได้)
 *   วาดใหม่เฉพาะตอนมีอะไรเปลี่ยน · three.js โหลดตอนเปิดครั้งแรก (lib/three-loader)
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { loadThree } from "@/lib/three-loader";
import type { ModelPart, ModelSeam, SewStep } from "@/lib/model-sewing";

export const PIECE_COLORS = ["#c08457", "#7c9a6d", "#6d8fb3", "#b36d8f", "#a3925a", "#6fa8a0", "#8d7bb8", "#b87b6a", "#7f8c99", "#a8896f"];
const SEAM_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#9333ea", "#0891b2", "#be185d", "#4d7c0f", "#c2410c", "#4338ca"];
/** หมุดอะไหล่: เกาะที่จุด v ของชิ้น part (ขยับตามตอนคลี่) */
export type StagePin = { id: string; part: number; v: number; color: string };
export type StageStep = { done: number[]; now: number[] };
export type ModelStageHandle = { shots: (steps: SewStep[], first: number[], w: number, h: number) => string[] };

type Props = {
  parts: ModelPart[]; seams: ModelSeam[]; colorOf: Record<string, string>; hidden: Record<string, boolean>;
  fold: number; selected: string[]; pins: StagePin[]; step: StageStep | null; showSeams: boolean;
  onPick: (hit: { part: number; v: number } | null) => void; className?: string;
};
type Stage = { draw: () => void; sync: (p: Props) => void; shots: ModelStageHandle["shots"]; dispose: () => void };

/** วางชิ้นแบนเป็นแถว ๆ (กลางภาพ = 0,0 · y ขึ้น) */
function flatLayout(parts: ModelPart[]): { at: [number, number][]; w: number; h: number } {
  const size = parts.map((p) => { let w = 0, h = 0; const f = p.surf.flat; for (let i = 0; i < f.length; i += 2) { w = Math.max(w, f[i]); h = Math.max(h, f[i + 1]); } return [w, h]; });
  const gap = 2, row = Math.max(...size.map((s) => s[0]), Math.sqrt(size.reduce((a, [w, h]) => a + (w + gap) * (h + gap), 0)) * 1.35);
  const at: [number, number][] = parts.map(() => [0, 0]), order = parts.map((_, i) => i).sort((a, b) => size[b][1] - size[a][1]);
  let x = 0, y = 0, rh = 0, W = 0;
  for (const i of order) { const [w, h] = size[i]; if (x > 0 && x + w > row) { x = 0; y += rh + gap; rh = 0; } at[i] = [x, y]; x += w + gap; W = Math.max(W, x - gap); rh = Math.max(rh, h); }
  const H = y + rh; return { at: at.map(([a, b]) => [a - W / 2, H / 2 - b]), w: W, h: H };
}

function makeStage(T: any, el: HTMLElement, parts: ModelPart[], seams: ModelSeam[], pick: (h: { part: number; v: number } | null) => void): Stage {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  if (T.sRGBEncoding) renderer.outputEncoding = T.sRGBEncoding;
  const cv = renderer.domElement as HTMLCanvasElement; cv.style.cssText = "display:block;width:100%;height:100%;touch-action:none"; el.appendChild(cv);
  const scene = new T.Scene(); scene.add(new T.HemisphereLight(0xffffff, 0xb8b2a6, 1));
  const sun = new T.DirectionalLight(0xffffff, 0.7); const cam = new T.PerspectiveCamera(32, 1, 0.5, 5000); cam.add(sun); sun.position.set(0.4, 0.8, 1); scene.add(cam);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) p.surf.pos.forEach((v, i) => { const k = i % 3; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
  const c = lo.map((v, k) => (v + hi[k]) / 2), rad = Math.max(1, Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2), L = flatLayout(parts);
  const meshes = parts.map((p, i) => {
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(p.surf.pos.length), 3)); g.setIndex(new T.BufferAttribute(p.surf.idx, 1));
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ side: T.DoubleSide })); m.userData.i = i; scene.add(m);
    const o = [0, 0, 0], P = p.surf.pos, n = P.length / 3; for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) o[k] += P[v * 3 + k] / n;
    const d = o.map((v, k) => v - c[k]), l = Math.hypot(...d) || 1; m.userData.out = d.map((v) => v / l); return m;
  });
  const dots = seams.slice(0, 60).map((s, i) => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array((s.av.length + s.bv.length) * 3), 3)); const m = new T.Points(g, new T.PointsMaterial({ color: SEAM_COLORS[i % SEAM_COLORS.length], size: Math.max(0.35, rad / 45) })); scene.add(m); return m; });
  let pins: any[] = [], P: Props | null = null, foldAt = -1, yaw = 0.6, pitch = 0.3, zoom = 1, panX = 0, panY = 0, raf = 0, dead = false;
  const setFold = (f: number) => {
    if (f === foldAt) return; foldAt = f;
    meshes.forEach((m, i) => { const s = parts[i].surf, a = m.geometry.attributes.position.array as Float32Array, [ox, oy] = L.at[i];
      for (let v = 0; v < s.flat.length / 2; v++) { a[v * 3] = (s.pos[v * 3] - c[0]) * (1 - f) + (ox + s.flat[v * 2]) * f; a[v * 3 + 1] = (s.pos[v * 3 + 1] - c[1]) * (1 - f) + (oy - s.flat[v * 2 + 1]) * f; a[v * 3 + 2] = (s.pos[v * 3 + 2] - c[2]) * (1 - f); }
      m.geometry.attributes.position.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox(); });
    dots.forEach((d, i) => { const s = seams[i], a = d.geometry.attributes.position.array as Float32Array; let q = 0; for (const [pi, vs] of [[s.a, s.av], [s.b, s.bv]] as [number, number[]][]) { const b = meshes[pi].geometry.attributes.position.array as Float32Array; for (const v of vs) { a[q++] = b[v * 3]; a[q++] = b[v * 3 + 1]; a[q++] = b[v * 3 + 2]; } } d.geometry.attributes.position.needsUpdate = true; d.geometry.computeBoundingSphere(); });
  };
  const place = (aspect: number) => {
    const f = Math.max(0, foldAt), tan = Math.tan((16 * Math.PI) / 180), d3 = (rad * 1.08) / Math.sin((16 * Math.PI) / 180) / Math.min(1, aspect), d2 = Math.max(L.h / 2 / tan, L.w / 2 / tan / aspect) * 1.08;
    const d = (d3 * (1 - f) + d2 * f) * zoom, y = yaw * (1 - f), p = pitch * (1 - f);
    cam.aspect = aspect; cam.near = Math.max(0.1, d / 100); cam.far = d * 6; cam.updateProjectionMatrix();
    cam.position.set(Math.sin(y) * Math.cos(p) * d + panX * Math.cos(y), Math.sin(p) * d + panY, Math.cos(y) * Math.cos(p) * d - panX * Math.sin(y)); cam.lookAt(panX * Math.cos(y), panY, -panX * Math.sin(y));
  };
  const look = (st: StageStep | null) => { if (!P) return; meshes.forEach((m, i) => {
    const part = parts[i], sel = P!.selected.includes(part.piece), now = !!st?.now.includes(i), seen = !st || now || st.done.includes(i), off = P!.hidden[part.piece];
    m.visible = seen; m.material.color.set(now ? "#f59e0b" : P!.colorOf[part.piece] ?? "#999"); if (T.sRGBEncoding) m.material.color.convertSRGBToLinear(); m.material.emissive.set(sel && !st ? "#4338ca" : "#000000"); m.material.emissiveIntensity = 0.45;
    m.material.transparent = !!off; m.material.opacity = off ? 0.15 : 1; m.material.depthWrite = !off;
    const u = now ? rad * 0.22 : 0; m.position.set(...(m.userData.out as number[]).map((v) => v * u)); }); dots.forEach((d) => { d.visible = P!.showSeams && !st; }); pins.forEach((q) => { q.visible = !st; }); };
  const render = () => { raf = 0; if (dead) return; const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; const z = renderer.getSize(new T.Vector2()); if (z.x !== w || z.y !== h) renderer.setSize(w, h, false); place(w / h); renderer.render(scene, cam); };
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };
  const sync = (p: Props) => {
    P = p; setFold(p.step ? 0 : p.fold);
    pins.forEach((q) => { scene.remove(q); q.geometry.dispose(); q.material.dispose(); });
    pins = p.pins.flatMap((n) => { const m = meshes[n.part]; if (!m) return []; const a = m.geometry.attributes.position.array as Float32Array, q = new T.Mesh(new T.SphereGeometry(rad / 28, 14, 10), new T.MeshLambertMaterial({ color: n.color, emissive: n.color, emissiveIntensity: 0.35 })); if (T.sRGBEncoding) { q.material.color.convertSRGBToLinear(); q.material.emissive.convertSRGBToLinear(); } q.position.set(a[n.v * 3], a[n.v * 3 + 1], a[n.v * 3 + 2]); scene.add(q); return [q]; });
    look(p.step); draw();
  };
  const pts = new Map<number, { x: number; y: number }>(); let moved = 0, pinch = 0;
  const down = (e: PointerEvent) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId); if (pts.size === 1) moved = 0; pinch = 0; };
  const move = (e: PointerEvent) => {
    const o = pts.get(e.pointerId); if (!o) return; const dx = e.clientX - o.x, dy = e.clientY - o.y; moved += Math.abs(dx) + Math.abs(dy); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoom = Math.max(0.15, Math.min(4, (zoom * pinch) / d)); pinch = d; moved = 99; }
    else if (foldAt > 0.5 || e.buttons === 4 || e.shiftKey) { const k = (2 * cam.position.length() * Math.tan((16 * Math.PI) / 180)) / Math.max(1, el.clientHeight); panX -= dx * k; panY += dy * k; }
    else { yaw -= dx * 0.01; pitch = Math.max(-1.45, Math.min(1.45, pitch + dy * 0.01)); }
    draw();
  };
  const up = (e: PointerEvent) => {
    const had = pts.delete(e.pointerId); pinch = 0; if (!had || moved > 6 || pts.size) return;
    const r = cv.getBoundingClientRect(), ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), cam);
    const h = ray.intersectObjects(meshes.filter((m) => m.visible), false)[0]; if (!h) { pick(null); return; }
    const a = h.object.geometry.attributes.position.array as Float32Array, q = h.object.worldToLocal(h.point.clone()); let v = h.face.a, bd = Infinity;
    for (const k of [h.face.a, h.face.b, h.face.c]) { const d = (a[k * 3] - q.x) ** 2 + (a[k * 3 + 1] - q.y) ** 2 + (a[k * 3 + 2] - q.z) ** 2; if (d < bd) { bd = d; v = k; } }
    pick({ part: h.object.userData.i, v });
  };
  const gone = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom = Math.max(0.15, Math.min(4, zoom * (e.deltaY > 0 ? 1.1 : 0.9))); draw(); };
  const home = () => { yaw = 0.6; pitch = 0.3; zoom = 1; panX = panY = 0; draw(); };
  cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", gone); cv.addEventListener("wheel", wheel, { passive: false }); cv.addEventListener("dblclick", home);
  const ro = new ResizeObserver(draw); ro.observe(el);
  return {
    draw, sync,
    shots: (steps, first, w, h) => {
      const keep = { zoom, panX, panY, yaw, pitch, fold: foldAt, pr: renderer.getPixelRatio() }; zoom = 1; panX = panY = 0; yaw = 0.6; pitch = 0.3; setFold(0); renderer.setPixelRatio(1); renderer.setSize(w, h, false);
      const done = new Set(first), out = steps.map((s) => { s.to.forEach((i) => done.add(i)); look({ done: [...done], now: s.parts }); place(w / h); renderer.render(scene, cam); s.parts.forEach((i) => done.add(i)); return cv.toDataURL("image/png"); });
      ({ zoom, panX, panY, yaw, pitch } = keep); renderer.setPixelRatio(keep.pr); setFold(keep.fold); if (P) look(P.step); render(); return out;
    },
    dispose: () => { dead = true; if (raf) cancelAnimationFrame(raf); ro.disconnect(); [...meshes, ...dots, ...pins].forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); renderer.dispose(); renderer.forceContextLoss?.(); cv.remove(); },
  };
}

export const ModelStage = forwardRef<ModelStageHandle, Props>(function ModelStage(p, ref) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), props = useRef(p); props.current = p;
  const [state, setState] = useState<"loading" | "ok" | "error">("loading"), [again, setAgain] = useState(0);
  useImperativeHandle(ref, () => ({ shots: (...a) => stage.current?.shots(...a) ?? [] }), []);
  useEffect(() => {
    let off = false; setState("loading");
    loadThree().then((T) => { if (off || !host.current) return; stage.current = makeStage(T, host.current, p.parts, p.seams, (h) => props.current.onPick(h)); stage.current.sync(props.current); setState("ok"); }).catch(() => { if (!off) setState("error"); });
    return () => { off = true; stage.current?.dispose(); stage.current = null; };
  }, [p.parts, p.seams, again]);
  useEffect(() => { stage.current?.sync(props.current); }, [p.fold, p.selected, p.pins, p.step, p.showSeams, p.colorOf, p.hidden]);
  return (
    <div className={`relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-b from-slate-50 to-slate-200 ${p.className ?? ""}`}>
      <div ref={host} className="absolute inset-0" />
      {state === "loading" && <div className="absolute inset-0 grid place-items-center text-sm text-slate-500">{t("กำลังโหลดภาพ 3D…", "Loading 3D…")}</div>}
      {state === "error" && <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-600"><div>{t("เครื่องนี้เปิดภาพ 3D ไม่ได้ — ยังใช้รายการชิ้นด้านข้างได้", "3D can't open here — the piece list still works")}<br /><button type="button" className="mt-1 text-indigo-600 underline" onClick={() => setAgain((n) => n + 1)}>{t("ลองใหม่", "Try again")}</button></div></div>}
    </div>
  );
});
