"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- three.js โหลดจาก public/vendor ไม่มีไฟล์ชนิดข้อมูล (ดู lib/three-loader) */
/**
 * 🧊 ตัวแสดงกระเป๋า 3D ของวางผ้า (รอบ 2 · 2026-12-12) — ผิวแต่ละชิ้น + รูปผ้าของชิ้น (หรือสีพื้น) · ไม่ผูกที่มาของรูปทรง
 *   ใช้ที่: model3d-editor (หน้าแบบตัด · ลายทดสอบ) · bag3d-modal (กระดานวาง พนักงาน + ลูกค้า · ผ้าจริง)
 *   ลากหมุน · ล้อเมาส์/ปุ่ม +− ซูม · ปุ่มมุม หน้า/ข้าง/หลัง · หมุนเอง · ถ่ายรูปมุมนี้ (onApi.snapshot) · AR (Android Chrome ที่รองรับ WebXR)
 *   หน่วย = ซม. · แกน y ขึ้น · ด้านหน้าหัน +z (แบบ glTF / CLO3D)
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { loadThree, type Three } from "@/lib/three-loader";
import { turnUv } from "@/lib/fabric-lay-3d";

export type Bag3dPart = {
  key: string; pos: Float32Array; uv: Float32Array; idx: Uint32Array;
  tex?: HTMLCanvasElement | null; color?: string | null; rot?: number; flip?: boolean;
  /** ชิ้นที่เลือกอยู่ (สว่าง) */ hot?: boolean;
};
export type Bag3dApi = { snapshot: (w?: number) => Promise<Blob | null>; view: (k: "front" | "side" | "back" | "iso") => void };
const VIEWS = { front: [0, 0.08], side: [Math.PI / 2, 0.08], back: [Math.PI, 0.08], iso: [-0.6, 0.3] } as const;

export function Bag3DView({ parts, height = 320, onApi, onPick, className = "" }: {
  parts: Bag3dPart[]; height?: number; onApi?: (a: Bag3dApi | null) => void; onPick?: (key: string) => void; className?: string;
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<any>(null);
  const [err, setErr] = useState(false);
  const [spin, setSpin] = useState(false);
  const [ar, setAr] = useState(false);
  const spinRef = useRef(false); spinRef.current = spin;
  const pickRef = useRef(onPick); pickRef.current = onPick;

  // เวที (สร้างครั้งเดียว)
  useEffect(() => {
    let dead = false, raf = 0;
    void loadThree().then((T: Three) => {
      if (dead || !host.current) return;
      const el = host.current;
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.outputEncoding = T.sRGBEncoding;
      el.appendChild(renderer.domElement);
      renderer.domElement.style.touchAction = "none";
      const scene = new T.Scene();
      scene.add(new T.HemisphereLight(0xffffff, 0x8a8a8a, 0.75));
      const sun = new T.DirectionalLight(0xffffff, 0.65); sun.position.set(40, 80, 60); scene.add(sun);
      const fill = new T.DirectionalLight(0xffffff, 0.25); fill.position.set(-60, 20, -40); scene.add(fill);
      const camera = new T.PerspectiveCamera(32, 1, 1, 5000);
      const group = new T.Group(); scene.add(group);
      const s: any = { T, renderer, scene, camera, group, yaw: VIEWS.iso[0], pitch: VIEWS.iso[1], dist: 120, target: new T.Vector3(), dirty: true };
      st.current = s;
      const size = () => { const w = el.clientWidth || 300, h = el.clientHeight || height; renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = `${h}px`; camera.aspect = w / h; camera.updateProjectionMatrix(); s.dirty = true; };
      size();
      const ro = new ResizeObserver(size); ro.observe(el); s.ro = ro;
      // ลาก/ซูม
      let drag: { x: number; y: number; moved: boolean } | null = null;
      const cv = renderer.domElement as HTMLCanvasElement;
      cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); setSpin(false); };
      cv.onpointermove = (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        s.yaw -= dx * 0.01; s.pitch = Math.max(-1.2, Math.min(1.3, s.pitch + dy * 0.01));
        drag.x = e.clientX; drag.y = e.clientY; s.dirty = true;
      };
      cv.onpointerup = (e) => {
        if (drag && !drag.moved && pickRef.current) {
          const r = cv.getBoundingClientRect(), ray = new T.Raycaster();
          ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
          const hit = ray.intersectObjects(group.children, false)[0];
          if (hit?.object?.userData?.key) pickRef.current(hit.object.userData.key);
        }
        drag = null;
      };
      cv.onwheel = (e) => { e.preventDefault(); s.dist = Math.max(s.minD, Math.min(s.maxD, s.dist * (e.deltaY > 0 ? 1.1 : 0.9))); s.dirty = true; };
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (renderer.xr?.isPresenting) return;
        if (spinRef.current) { s.yaw -= 0.012; s.dirty = true; }
        if (!s.dirty) return;
        s.dirty = false;
        const cp = Math.cos(s.pitch);
        camera.position.set(s.target.x + Math.sin(s.yaw) * cp * s.dist, s.target.y + Math.sin(s.pitch) * s.dist, s.target.z + Math.cos(s.yaw) * cp * s.dist);
        camera.lookAt(s.target);
        renderer.render(scene, camera);
      };
      loop();
      s.build?.();
      const nav = navigator as any;
      void nav.xr?.isSessionSupported?.("immersive-ar").then((ok: boolean) => !dead && setAr(!!ok)).catch(() => {});
      onApi?.({
        snapshot: async (w = 1400) => {
          const old = renderer.getSize(new T.Vector2()), k = w / Math.max(1, old.x);
          renderer.setPixelRatio(1); renderer.setSize(w, Math.round(old.y * k), false);
          camera.aspect = w / Math.round(old.y * k); camera.updateProjectionMatrix();
          const bg = scene.background; scene.background = new T.Color(0xf8fafc);
          renderer.render(scene, camera);
          const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.9));
          scene.background = bg; renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); size();
          return blob;
        },
        view: (k) => { s.yaw = VIEWS[k][0]; s.pitch = VIEWS[k][1]; s.dirty = true; },
      });
    }).catch(() => !dead && setErr(true));
    return () => {
      dead = true; cancelAnimationFrame(raf); onApi?.(null);
      const s = st.current; st.current = null;
      if (s) { s.ro?.disconnect(); disposeGroup(s.group); s.renderer.dispose(); s.renderer.domElement.remove(); }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ชิ้น (สร้างใหม่ทุกครั้งที่ parts เปลี่ยน)
  useEffect(() => {
    const build = () => {
      const s = st.current; if (!s) return;
      const T = s.T, g = s.group;
      disposeGroup(g);
      for (const p of parts) {
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.BufferAttribute(p.pos, 3));
        geo.setAttribute("uv", new T.BufferAttribute(turnUv(p.uv, p.rot ?? 0, !!p.flip), 2));
        geo.setIndex(new T.BufferAttribute(p.idx, 1));
        geo.computeVertexNormals();
        let map = null;
        if (p.tex) { map = new T.CanvasTexture(p.tex); map.flipY = false; map.encoding = T.sRGBEncoding; map.anisotropy = 4; }
        const mat = new T.MeshStandardMaterial({ map, color: map ? 0xffffff : new T.Color(p.color || "#d4d4d8"), roughness: 0.82, metalness: 0, side: T.DoubleSide, emissive: p.hot ? new T.Color(0x4f46e5) : new T.Color(0x000000), emissiveIntensity: p.hot ? 0.25 : 0 });
        const m = new T.Mesh(geo, mat); m.userData.key = p.key;
        g.add(m);
      }
      // จัดกล้องให้พอดีครั้งแรก
      if (!s.fitted && parts.length) {
        const box = new T.Box3().setFromObject(g), c = box.getCenter(new T.Vector3()), r = Math.max(1, box.getSize(new T.Vector3()).length() / 2);
        s.target.copy(c); s.dist = r / Math.sin((s.camera.fov * Math.PI) / 360) * 1.05; s.minD = s.dist * 0.3; s.maxD = s.dist * 4;
        s.camera.near = r / 50; s.camera.far = r * 50; s.camera.updateProjectionMatrix(); s.fitted = true; s.r = r; s.center = c;
      }
      s.dirty = true;
    };
    if (st.current) build();
    else { const tm = setInterval(() => { if (st.current) { clearInterval(tm); st.current.build = build; build(); } }, 60); return () => clearInterval(tm); }
    return undefined;
  }, [parts]);

  const zoom = (k: number) => { const s = st.current; if (!s) return; s.dist = Math.max(s.minD, Math.min(s.maxD, s.dist * k)); s.dirty = true; };
  const view = (k: keyof typeof VIEWS) => { const s = st.current; if (!s) return; setSpin(false); s.yaw = VIEWS[k][0]; s.pitch = VIEWS[k][1]; s.dirty = true; };

  if (err) return <div className={`flex items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500 ${className}`} style={{ height }}>{t("เปิดภาพ 3D ไม่ได้ในเครื่องนี้", "3D can't open on this device")}</div>;
  return (
    <div className={className}>
      <div ref={host} className="relative w-full overflow-hidden rounded-xl bg-gradient-to-b from-slate-50 to-slate-200" style={{ height }} />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setSpin((x) => !x)} className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${spin ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value="i:refresh" /> {spin ? t("หยุดหมุน", "Stop") : t("หมุนเอง", "Auto-spin")}</button>
        <button type="button" onClick={() => view("front")} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{t("หน้า", "Front")}</button>
        <button type="button" onClick={() => view("side")} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{t("ข้าง", "Side")}</button>
        <button type="button" onClick={() => view("back")} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{t("หลัง", "Back")}</button>
        <button type="button" onClick={() => view("iso")} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{t("เฉียง", "Angle")}</button>
        <button type="button" onClick={() => zoom(0.85)} aria-label={t("ซูมเข้า", "Zoom in")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"><Icon name="plus" /></button>
        <button type="button" onClick={() => zoom(1.15)} aria-label={t("ซูมออก", "Zoom out")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"><Icon name="minus" /></button>
        {ar && <button type="button" onClick={() => st.current && void startAr(st.current, t("ปิด AR", "Exit AR"), t("หันกล้องไปที่พื้นหรือโต๊ะ แล้วแตะเพื่อวางกระเป๋า", "Point at a floor or table, then tap to place the bag"))} className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs text-emerald-700 hover:bg-emerald-100"><Icon value="i:cube" /> {t("ดู AR (ขนาดจริง)", "View in AR (real size)")}</button>}
      </div>
    </div>
  );
}

function disposeGroup(g: any) {
  for (const m of [...g.children]) { g.remove(m); m.geometry?.dispose(); m.material?.map?.dispose(); m.material?.dispose(); }
}

/** AR (WebXR · Android Chrome + ARCore): ชี้พื้น → แตะ = วางกระเป๋าขนาดจริง (ซม. → ม.) · ปุ่มปิดบนจอ */
async function startAr(s: any, exitLabel: string, hint: string) {
  const T = s.T, nav = navigator as any;
  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;font:14px sans-serif";
  overlay.innerHTML = `<div style="position:absolute;left:12px;right:12px;top:16px;padding:8px 12px;border-radius:10px;background:rgba(15,23,42,.7);color:#fff;text-align:center">${hint}</div><button style="pointer-events:auto;position:absolute;left:50%;bottom:28px;transform:translateX(-50%);padding:10px 22px;border-radius:999px;border:0;background:#fff;color:#0f172a;font-weight:600">${exitLabel}</button>`;
  document.body.appendChild(overlay);
  let session: any;
  try {
    session = await nav.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay"], domOverlay: { root: overlay } });
  } catch { overlay.remove(); return; }
  const { renderer, scene, group } = s;
  const bag = group.clone(); bag.scale.setScalar(0.01); bag.visible = false;
  const box = new T.Box3().setFromObject(group); bag.position.y = 0;
  const minY = box.min.y * 0.01;
  scene.add(bag);
  const reticle = new T.Mesh(new T.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x4f46e5 }));
  reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
  group.visible = false;
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local");
  await renderer.xr.setSession(session);
  const space = await session.requestReferenceSpace("viewer");
  const src = await session.requestHitTestSource({ space });
  session.addEventListener("select", () => { if (!reticle.visible) return; bag.position.setFromMatrixPosition(reticle.matrix); bag.position.y -= minY; bag.visible = true; });
  (overlay.querySelector("button") as HTMLButtonElement).onclick = () => void session.end();
  renderer.setAnimationLoop((_: number, frame: any) => {
    if (frame) {
      const hits = frame.getHitTestResults(src), ref = renderer.xr.getReferenceSpace();
      if (hits.length) { reticle.visible = true; reticle.matrix.fromArray(hits[0].getPose(ref).transform.matrix); } else reticle.visible = false;
    }
    renderer.render(scene, s.camera);
  });
  session.addEventListener("end", () => {
    renderer.setAnimationLoop(null); renderer.xr.enabled = false;
    scene.remove(bag); scene.remove(reticle); reticle.geometry.dispose(); group.visible = true; overlay.remove(); s.dirty = true;
  });
}
