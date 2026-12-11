"use client";
/**
 * ภาพโมเดลหมุนได้ (คลังโมเดล 3D กลาง · ข้อเสนอ 2) — ลากหมุน · ลูกกลิ้ง/บีบ ซูม · หมุนเองช้า ๆ
 *   รับ object (ชิ้นที่อ่านจากไฟล์ในเครื่อง) หรือ url (ไฟล์ในคลัง) · หยุดวาดเมื่อซ่อนหน้า/เลื่อนพ้นจอ · three r128 (lib/three-loader)
 */
import { useEffect, useRef, useState } from "react";
import { loadGltfLoader, type Three } from "@/lib/three-loader";
import { useT } from "@/components/i18n";
import { applyWind, setWindClock } from "@/lib/model-wind";

export function ModelViewer({ object, url, height = 260, onLoaded, className = "", wind = false }: {
  object?: Three; url?: string | null; height?: number; className?: string;
  /** ดูตัวอย่างลมพัด (ต้นไม้/พืช) — ปิดเองบนมือถือ/โหมดลดการเคลื่อนไหว */
  wind?: boolean;
  /** โหลดเสร็จ (ส่งชิ้นที่อ่านได้ + three) — ใช้สร้างรูปตัวอย่างให้โมเดลเก่าที่ยังไม่มีรูป */
  onLoaded?: (obj: Three, T: Three) => void;
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const loadedCb = useRef(onLoaded); loadedCb.current = onLoaded;
  useEffect(() => {
    const el = host.current; if (!el || (!object && !url)) return;
    let alive = true, raf = 0, visible = true;
    let cleanup = () => {};
    setState("loading");
    void (async () => {
      try {
        const T = await loadGltfLoader();
        let obj = object;
        if (!obj && url) obj = (await new Promise<Three>((res, rej) => new T.GLTFLoader().load(url, res, undefined, rej))).scene;
        if (!alive || !obj) return;
        const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        if (T.sRGBEncoding) renderer.outputEncoding = T.sRGBEncoding;
        el.appendChild(renderer.domElement);
        renderer.domElement.style.touchAction = "none";
        const scene = new T.Scene();
        scene.add(new T.HemisphereLight(0xffffff, 0xb8b2a6, 0.95));
        const sun = new T.DirectionalLight(0xffffff, 0.85); sun.position.set(3, 5, 4); scene.add(sun);
        obj.updateMatrixWorld(true);
        const clone = obj.clone(); clone.matrixAutoUpdate = false; clone.matrix.copy(obj.matrixWorld);
        const windOn = wind && applyWind(clone);
        const spin = new T.Group(), inner = new T.Group(); inner.add(clone); spin.add(inner); scene.add(spin);
        inner.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(inner), c = new T.Vector3(); box.getCenter(c);
        inner.position.set(-c.x, -c.y, -c.z);
        const sph = new T.Sphere(); box.getBoundingSphere(sph);
        const r = Math.max(sph.radius, 1e-3);
        const cam = new T.PerspectiveCamera(32, 1, r / 100, r * 100);
        let dist = r / Math.sin((32 * Math.PI) / 360) * 1.1, yaw = 0.6, pitch = 0.35, auto = true;
        const place = () => { cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); cam.lookAt(0, 0, 0); };
        const resize = () => { const w = el.clientWidth || 300; renderer.setSize(w, height, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = `${height}px`; cam.aspect = w / height; cam.updateProjectionMatrix(); };
        resize();
        let drag: { x: number; y: number } | null = null;
        const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; auto = false; renderer.domElement.setPointerCapture(e.pointerId); };
        const move = (e: PointerEvent) => { if (!drag) return; yaw -= (e.clientX - drag.x) * 0.01; pitch = Math.max(-1.2, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.01)); drag = { x: e.clientX, y: e.clientY }; };
        const up = () => { drag = null; };
        const wheel = (e: WheelEvent) => { e.preventDefault(); dist = Math.max(r * 0.4, Math.min(r * 12, dist * (e.deltaY > 0 ? 1.1 : 0.9))); };
        const cv = renderer.domElement as HTMLCanvasElement;
        cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("wheel", wheel, { passive: false });
        const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; });
        io.observe(el);
        const ro = new ResizeObserver(resize); ro.observe(el);
        const loop = () => {
          raf = requestAnimationFrame(loop);
          if (!visible || document.hidden) return;
          if (auto) yaw += 0.004;
          if (windOn) setWindClock(performance.now() / 1000);
          place(); renderer.render(scene, cam);
        };
        loop();
        setState("ok");
        loadedCb.current?.(obj, T);
        cleanup = () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); renderer.dispose(); renderer.forceContextLoss?.(); cv.remove(); };
      } catch { if (alive) setState("error"); }
    })();
    return () => { alive = false; cleanup(); };
  }, [object, url, height, wind]);
  return (
    <div ref={host} className={`relative overflow-hidden rounded-lg bg-gradient-to-b from-slate-50 to-slate-100 ${className}`} style={{ height }}>
      {state !== "ok" && <div className="absolute inset-0 grid place-items-center text-xs text-slate-400">{state === "loading" ? t("กำลังโหลดโมเดล…", "Loading model…") : t("เปิดโมเดลไม่ได้", "Could not open the model")}</div>}
    </div>
  );
}
