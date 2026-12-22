"use client";

/**
 * 🪑 Furniture Studio — ภาพ 3D (three r128 จาก public/vendor ผ่าน lib/three-loader · โหลดเฉพาะตอนเปิด)
 *   ชิ้นไม้ทุกแผ่นมาจาก generateParts (สูตรกลาง) · ดึงแยกตามทิศของแต่ละชิ้น · ขั้นประกอบ = แสดงเฉพาะชิ้นถึงขั้นนั้น (ชิ้นที่เพิ่งใส่สีฟ้า)
 *   ลาก = หมุน · ลูกกลิ้ง/ปุ่ม = ซูม · คลิกแผ่น = เลือกไปแก้ (ข้อ 4) · ลายไม้ตามผิวที่เลือก (ข้อ 5)
 *   snapRef.current(visible, highlight) = ภาพ PNG สำหรับคู่มือประกอบ/บันทึกภาพ
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { loadThree, type Three } from "@/lib/three-loader";
import { FINISHES, type FinishId, type FurnPart } from "@/lib/furniture-studio";

/** ภาพนิ่ง · opts.manual = มุมเอียงมาตรฐาน + ดึงแยกเล็กน้อย (ภาพคู่มือทุกขั้นมุมเดียวกัน) */
export type SnapFn = (visible: Set<string> | null, highlight: Set<string> | null, w?: number, h?: number, opts?: { manual?: boolean }) => string | null;
type Rig = { T: Three; renderer: Three; scene: Three; camera: Three; root: Three; th: number; ph: number; dist: number; ray: Three; target: number; span: number; zoom: number };

/** ลายไม้บน canvas (ภาพประกอบ ไม่ใช่สีจริงของวัสดุ) */
function woodCanvas(finish: FinishId): HTMLCanvasElement {
  const f = FINISHES.find((x) => x.id === finish) ?? FINISHES[0];
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const c = cv.getContext("2d")!;
  c.fillStyle = f.color; c.fillRect(0, 0, 256, 256);
  let s = 11;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  if (f.grain) {
    c.strokeStyle = f.line;
    for (let i = 0; i < 46; i++) {
      c.globalAlpha = 0.15 + rnd() * 0.35; c.lineWidth = 0.6 + rnd() * 1.8;
      const x = rnd() * 256, amp = 2 + rnd() * 6, ph = rnd() * 6;
      c.beginPath();
      for (let y = 0; y <= 256; y += 8) { const xx = x + Math.sin(y / 40 + ph) * amp; if (y) c.lineTo(xx, y); else c.moveTo(xx, y); }
      c.stroke();
    }
  } else {
    c.fillStyle = f.line; c.globalAlpha = 0.18;
    for (let i = 0; i < 700; i++) c.fillRect(rnd() * 256, rnd() * 256, 1, 1);
  }
  c.globalAlpha = 1;
  return cv;
}

export function Furniture3D({ parts, visible, highlight, explode, selected, onSelect, finish, height, snapRef }: {
  parts: FurnPart[];
  /** null = แสดงทุกชิ้น */
  visible: Set<string> | null;
  highlight: Set<string> | null;
  /** 0–1 */
  explode: number;
  selected: string | null;
  onSelect?: (id: string | null) => void;
  finish: FinishId;
  height: number | string;
  snapRef?: { current: SnapFn | null };
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const [err, setErr] = useState(false);
  const [ready, setReady] = useState(false);
  const texRef = useRef<{ finish: string; tex: Three } | null>(null);
  const state = useRef({ parts, visible, highlight, explode, selected, finish });
  state.current = { parts, visible, highlight, explode, selected, finish };
  const cbSel = useRef(onSelect); cbSel.current = onSelect;

  const place = () => {
    const r = rig.current; if (!r) return;
    const c = r.camera;
    // ระยะกล้องพอดีกรอบทั้งแนวตั้งและแนวนอน (กรอบแคบ = ถอยออก) × ซูมที่ผู้ใช้ปรับ
    const tan = Math.tan((c.fov * Math.PI) / 360);
    r.dist = Math.max(r.span / (2 * tan), r.span / (2 * tan * Math.max(0.3, c.aspect))) * 1.25 * r.zoom;
    c.position.set(r.dist * Math.sin(r.ph) * Math.sin(r.th), r.target + r.dist * Math.cos(r.ph), r.dist * Math.sin(r.ph) * Math.cos(r.th));
    c.lookAt(0, r.target, 0);
  };
  const render = () => { const r = rig.current; if (!r) return; place(); r.renderer.render(r.scene, r.camera); };

  /** สร้างชิ้นใหม่ทั้งหมด (ชิ้นไม่กี่สิบแผ่น สร้างใหม่เร็วพอ) */
  const build = (vis: Set<string> | null, hi: Set<string> | null) => {
    const r = rig.current; if (!r) return;
    const { T, root } = r;
    const st = state.current;
    while (root.children.length) {
      const m = root.children[0];
      root.remove(m);
      m.traverse?.((o: Three) => { o.geometry?.dispose?.(); if (o.material && o.material !== texRef.current?.tex) o.material.dispose?.(); });
    }
    if (!texRef.current || texRef.current.finish !== st.finish) {
      const tex = new T.CanvasTexture(woodCanvas(st.finish));
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      texRef.current = { finish: st.finish, tex };
    }
    const maxDim = Math.max(1, ...st.parts.map((p) => Math.max(p.pos[0] + p.size[0] / 2, p.pos[1] + p.size[1] / 2, p.pos[2] + p.size[2] / 2)));
    const k = st.explode * maxDim * 0.35;
    for (const p of st.parts) {
      if (vis && !vis.has(p.id)) continue;
      const g = new T.BoxGeometry(p.size[0], p.size[1], p.size[2]);
      const isHi = !!hi?.has(p.id);
      const isSel = st.selected === p.id;
      const mat = isHi
        ? new T.MeshLambertMaterial({ color: 0x5b9be0 })
        : p.material === "back"
          ? new T.MeshLambertMaterial({ color: 0xe6dccb })
          : new T.MeshLambertMaterial({ map: texRef.current!.tex, color: 0xffffff });
      const m = new T.Mesh(g, mat);
      m.position.set(p.pos[0] + p.dir[0] * k, p.pos[1] + p.dir[1] * k, p.pos[2] + p.dir[2] * k);
      m.userData.partId = p.id;
      const edges = new T.LineSegments(new T.EdgesGeometry(g), new T.LineBasicMaterial({ color: isSel ? 0xf97316 : 0x4b3a28, linewidth: 1 }));
      m.add(edges);
      if (isSel) { const halo = new T.Mesh(new T.BoxGeometry(p.size[0] + 6, p.size[1] + 6, p.size[2] + 6), new T.MeshBasicMaterial({ color: 0xf97316, wireframe: true })); m.add(halo); }
      root.add(m);
    }
  };

  // ฉาก (สร้างครั้งเดียว)
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void loadThree().then((T) => {
      if (disposed || !host.current) return;
      let renderer: Three;
      try { renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); } catch { setErr(true); return; }
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      const el = host.current;
      el.appendChild(renderer.domElement);
      const scene = new T.Scene();
      scene.add(new T.AmbientLight(0xffffff, 0.62));
      const sun = new T.DirectionalLight(0xffffff, 0.55); sun.position.set(1, 2, 1.6); scene.add(sun);
      const fill = new T.DirectionalLight(0xffffff, 0.25); fill.position.set(-1.5, 0.5, -1); scene.add(fill);
      const camera = new T.PerspectiveCamera(35, 1, 10, 40000);
      const root = new T.Group(); scene.add(root);
      const grid = new T.GridHelper(4000, 20, 0xd4d4d4, 0xe7e7e7); scene.add(grid);
      rig.current = { T, renderer, scene, camera, root, th: 0.65, ph: 1.15, dist: 3000, ray: new T.Raycaster(), target: 400, span: 1200, zoom: 1 };
      const resize = () => {
        const w = el.clientWidth || 300, h = el.clientHeight || 300;
        renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); render();
      };
      const ro = new ResizeObserver(resize); ro.observe(el);
      // ลากหมุน / คลิกเลือก
      let drag: { x: number; y: number; moved: boolean } | null = null;
      const cv = renderer.domElement as HTMLCanvasElement;
      cv.style.touchAction = "none";
      const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => {
        const r = rig.current; if (!drag || !r) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        r.th -= dx * 0.008; r.ph = Math.min(1.55, Math.max(0.15, r.ph - dy * 0.008));
        drag.x = e.clientX; drag.y = e.clientY; render();
      };
      const up = (e: PointerEvent) => {
        const r = rig.current;
        if (drag && !drag.moved && r && cbSel.current) {
          const rect = cv.getBoundingClientRect();
          const v = new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
          r.ray.setFromCamera(v, r.camera);
          const hit = r.ray.intersectObjects(r.root.children, false)[0];
          cbSel.current(hit ? hit.object.userData.partId ?? null : null);
        }
        drag = null;
      };
      const wheel = (e: WheelEvent) => { const r = rig.current; if (!r) return; e.preventDefault(); r.zoom = Math.min(6, Math.max(0.25, r.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); render(); };
      cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("wheel", wheel, { passive: false });
      if (snapRef) snapRef.current = (vis, hi, w = 900, h = 640, opts) => {
        const r = rig.current; if (!r) return null;
        const keep = { th: r.th, ph: r.ph, zoom: r.zoom, st: state.current };
        if (opts?.manual) { r.th = 0.65; r.ph = 1.15; r.zoom = 1.45; state.current = { ...state.current, explode: 0.12, selected: null }; }
        const oldW = el.clientWidth || 300, oldH = el.clientHeight || 300;
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
        grid.visible = false;
        build(vis, hi); render();
        let url: string | null = null;
        try { url = renderer.domElement.toDataURL("image/png"); } catch { url = null; }
        grid.visible = true;
        r.th = keep.th; r.ph = keep.ph; r.zoom = keep.zoom; state.current = keep.st;
        renderer.setSize(oldW, oldH); camera.aspect = oldW / oldH; camera.updateProjectionMatrix();
        build(state.current.visible, state.current.highlight); render();
        return url;
      };
      cleanup = () => {
        ro.disconnect();
        cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); cv.removeEventListener("wheel", wheel);
        renderer.dispose(); el.removeChild(cv);
        if (snapRef) snapRef.current = null;
        rig.current = null;
      };
      setReady(true);
    }).catch(() => setErr(true));
    return () => { disposed = true; cleanup(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ขนาดแบบเปลี่ยน → ปรับระยะกล้องให้พอดี
  const fitKey = parts.length ? Math.round(Math.max(...parts.map((p) => Math.max(Math.abs(p.pos[0]) + p.size[0] / 2, p.pos[1] + p.size[1] / 2, Math.abs(p.pos[2]) + p.size[2] / 2))) / 50) : 0;
  useEffect(() => {
    const r = rig.current; if (!r || !parts.length) return;
    const top = Math.max(...parts.map((p) => p.pos[1] + p.size[1] / 2));
    const span = Math.max(top, ...parts.map((p) => Math.abs(p.pos[0]) * 2 + p.size[0]), ...parts.map((p) => Math.abs(p.pos[2]) * 2 + p.size[2]));
    r.target = top / 2; r.span = span;
    render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey]);

  useEffect(() => { if (ready) { build(visible, highlight); render(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ready, parts, visible, highlight, explode, selected, finish]);

  const zoom = (f: number) => { const r = rig.current; if (!r) return; r.zoom = Math.min(6, Math.max(0.25, r.zoom * f)); render(); };
  const view = (th: number, ph: number) => { const r = rig.current; if (!r) return; r.th = th; r.ph = ph; render(); };

  return (
    <div className="relative w-full overflow-hidden rounded-xl bg-gradient-to-b from-slate-50 to-white" style={{ height }}>
      <div ref={host} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      {err && <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-slate-500">{t("เครื่องนี้เปิดภาพ 3D ไม่ได้ (WebGL) — รายการตัดไม้และคู่มือยังใช้ได้", "3D isn't available on this device (WebGL). The cut list and manual still work.")}</div>}
      {!ready && !err && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">{t("กำลังโหลดภาพ 3D…", "Loading 3D…")}</div>}
      <div className="absolute right-2 top-2 flex flex-col gap-1">
        <button type="button" onClick={() => zoom(0.85)} className="h-8 w-8 rounded-lg border border-slate-200 bg-white/90 text-sm shadow-sm" aria-label={t("ซูมเข้า", "Zoom in")}>＋</button>
        <button type="button" onClick={() => zoom(1.18)} className="h-8 w-8 rounded-lg border border-slate-200 bg-white/90 text-sm shadow-sm" aria-label={t("ซูมออก", "Zoom out")}>－</button>
      </div>
      <div className="absolute bottom-2 left-2 flex flex-wrap gap-1 text-xs">
        {[
          { k: "iso", th: "เอียง", en: "3/4", v: [0.65, 1.15] },
          { k: "front", th: "หน้า", en: "Front", v: [0, 1.5] },
          { k: "side", th: "ข้าง", en: "Side", v: [Math.PI / 2, 1.5] },
          { k: "top", th: "บน", en: "Top", v: [0, 0.16] },
        ].map((b) => (
          <button key={b.k} type="button" onClick={() => view(b.v[0], b.v[1])} className="rounded-md border border-slate-200 bg-white/90 px-2 py-1 shadow-sm">{t(b.th, b.en)}</button>
        ))}
        {onSelect && <span className="hidden items-center gap-1 rounded-md bg-white/80 px-2 py-1 text-slate-500 sm:inline-flex"><Icon name="tip" />{t("คลิกแผ่นไม้เพื่อแก้", "Click a panel to edit")}</span>}
      </div>
    </div>
  );
}
