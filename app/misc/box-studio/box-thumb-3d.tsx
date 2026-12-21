"use client";
/**
 * 📦 Box Studio — ภาพย่อ 3D บนการ์ด (หน้ารายการงาน + คลังแบบ · เจ้าของขอ 2026-12-21)
 *   ใช้ตัววาด 3D ตัวเดียว (WebGL ซ่อน 1 ตัวทั้งหน้า) วาดกล่องที่พับเสร็จทีละใบตามคิว → เก็บเป็นรูป (cache ตามขนาด/แบบ)
 *   การ์ดแสดงรูปนั้น — ไม่เปิด 3D หลายสิบตัวพร้อมกัน (เบราว์เซอร์จำกัด ~16 ตัว + หน้าหนัก)
 *   รูปแผง/ตำแหน่งพับมาจากสูตรกลาง lib/box-studio (kitScene · bodyMatrices · placeMatrices) ตัวเดียวกับทดลองพับ 3D
 *   ปีกทุกชนิดใช้สีกระดาษ (ในตัวแก้ปีกกาวเป็นสีเขียวไว้บอกตำแหน่ง · บนการ์ดดูเหมือนฝาสีเขียว)
 *   ระหว่างรอ/เปิด WebGL ไม่ได้ = แสดงภาพ 2D เดิม (fallback) · ไม่วาดลายบนกล่อง (รายการต้องเบา)
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadThree, type Three } from "@/lib/three-loader";
import {
  bMatrices, bodyMatrices, foldAngles, generateParts, isKit, kitScene, placeMatrices,
  type BoxDoc, type Part, type PartCode, type Pt,
} from "@/lib/box-studio";
import { lookCanvas, materialLook } from "@/lib/box-texture";

/** ชิ้นที่ใช้ลายผิววัสดุ (ชิ้นเสริม A/B/C · ปีกกาว · แผ่นใส คงสีเดิมไว้แยกให้เห็น) */
export const TEXTURED = new Set(["body", "lid", "drawer", "rail", "divider"]);
export const TEX_MM = 60;
export const COLORS: Record<string, number> = { body: 0xd9b98a, flap: 0x7cc36a, rail: 0xb8935e, divider: 0xf1e3c8, A: 0x93c5fd, B: 0xc4b5fd, C: 0xa5b4fc, sel: 0x6366f1, lid: 0xc9a46e, drawer: 0xe6c99a, film: 0xbae6fd };

/** รูปแผง 2D → geometry หนา t (แผ่นราบอยู่ระนาบ XZ · ความหนา +Y) — ใช้ร่วมกับ fold-3d */
export function slabGeometry(T: Three, pts: Pt[], t: number, ox = 0, oy = 0, holes: Pt[][] = []) {
  const shape = new T.Shape();
  pts.forEach(([x, y], i) => (i ? shape.lineTo(x - ox, y - oy) : shape.moveTo(x - ox, y - oy)));
  shape.closePath();
  for (const h of holes) {
    const path = new T.Path();
    h.forEach(([x, y], i) => (i ? path.lineTo(x - ox, y - oy) : path.moveTo(x - ox, y - oy)));
    path.closePath();
    shape.holes.push(path);
  }
  const geo = new T.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  geo.applyMatrix4(new T.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1));   // (sx,sy,sz) → (sx,sz,sy)
  return geo;
}

const W = 640, H = 400;
type Shot = { T: Three; renderer: Three; scene: Three; camera: Three };
let shotP: Promise<Shot | null> | null = null;
const cache = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

function getShot(): Promise<Shot | null> {
  if (!shotP) shotP = loadThree().then((T) => {
    try {
      const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
      renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.setClearColor(0x000000, 0);
      const scene = new T.Scene();
      scene.add(new T.HemisphereLight(0xffffff, 0x9a8f80, 0.85));
      scene.add(new T.AmbientLight(0xffffff, 0.3));   // การ์ดเล็ก ให้สว่างกว่าในตัวแก้นิดหนึ่ง
      const sun = new T.DirectionalLight(0xffffff, 0.55); sun.position.set(300, 600, 400); scene.add(sun);
      return { T, renderer, scene, camera: new T.PerspectiveCamera(30, W / H, 1, 50000) };
    } catch { return null; }
  }).catch(() => null);
  return shotP;
}

/** วาดกล่องที่พับเสร็จ (100%) มุมไอโซ → PNG data URL */
function renderBox(s: Shot, doc: BoxDoc): string | null {
  const { T, renderer, scene, camera } = s;
  let g;
  try { g = generateParts(doc); } catch { return null; }
  const p = doc.parameters;
  const root = new T.Group();
  const tex = new T.CanvasTexture(lookCanvas(materialLook(doc.material, p.t), 256, TEX_MM));
  tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(1 / TEX_MM, 1 / TEX_MM);
  if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
  const tone = (key: string) => (TEXTURED.has(key) ? 0xffffff : COLORS[key] ?? 0xffffff);
  const add = (geo: Three, color: number, m: number[], opacity = 1) => {
    const mat = new T.MeshLambertMaterial({ color, map: color === 0xffffff ? tex : null, side: T.DoubleSide, transparent: opacity < 1, opacity });
    const mesh = new T.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.matrix.fromArray(m);
    mesh.add(new T.LineSegments(new T.EdgesGeometry(geo, 30), new T.LineBasicMaterial({ color: 0x6b5a45 })));
    root.add(mesh);
  };
  if (isKit(doc.templateId)) {
    for (const pc of kitScene(doc, g, 100)) {
      if (pc.opacity <= 0) continue;
      add(slabGeometry(T, pc.poly, pc.thick, 0, 0, pc.holes), pc.tone === "flap" ? tone("body") : tone(pc.tone), pc.m, pc.tone === "film" ? 0.35 : 1);
    }
  } else {
    const bm = bodyMatrices(p, foldAngles(doc.options, 100));
    for (const pn of g.body.panels) if (bm[pn.id]) add(slabGeometry(T, pn.poly, p.t, g.geo.cx, g.geo.cy), tone("body"), bm[pn.id]);
    const partBy = new Map<PartCode, Part>(g.parts.map((x) => [x.code, x]));
    for (const pl of placeMatrices(doc, g, 100)) {
      const part = partBy.get(pl.code); if (!part || pl.opacity <= 0) continue;
      add(slabGeometry(T, part.outline, p.t), tone(pl.code), pl.m);
    }
    const B = partBy.get("B");
    if (B && doc.options.reinforcements.includes("B")) {
      const bb = bMatrices(doc, 100);
      for (const pn of B.panels) add(slabGeometry(T, pn.poly, p.t), COLORS.B, pn.id === "B-out" ? bb.out : pn.id === "B-in" ? bb.inner : bb.ridge);
    }
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root);
  const c = box.getCenter(new T.Vector3());
  const r = Math.max(1, box.getBoundingSphere(new T.Sphere()).radius);
  const th = 0.75, ph = 1.0;
  const dist = (r / Math.sin((camera.fov * Math.PI) / 360)) * 1.02;
  camera.position.set(c.x + dist * Math.sin(ph) * Math.sin(th), c.y + dist * Math.cos(ph), c.z + dist * Math.sin(ph) * Math.cos(th));
  camera.near = dist / 50; camera.far = dist * 4; camera.updateProjectionMatrix();
  camera.lookAt(c);
  renderer.render(scene, camera);
  let url: string | null = null;
  try { url = renderer.domElement.toDataURL("image/png"); } catch { url = null; }
  scene.remove(root);
  root.traverse((o: Three) => { o.geometry?.dispose(); o.material?.dispose(); });
  tex.dispose();
  return url;
}

/** ขอรูป 3D ของแบบนี้ (คิวทีละใบ · เก็บไว้ตามขนาด/แบบ) */
export function boxThumb3d(doc: BoxDoc): Promise<string | null> {
  const key = JSON.stringify([doc.templateId, doc.material, doc.parameters, doc.options]);
  let p = cache.get(key);
  if (!p) {
    p = (queue = queue.then(async () => {
      const s = await getShot(); if (!s) return null;
      await new Promise((r) => setTimeout(r, 0));   // ให้หน้าขยับได้ระหว่างวาดหลายใบ
      return renderBox(s, doc);
    }).catch(() => null)) as Promise<string | null>;
    cache.set(key, p);
  }
  return p;
}

/** ภาพย่อ 3D (วาดเมื่อการ์ดเลื่อนมาใกล้จอ) · fallback = ภาพ 2D ระหว่างรอ/วาดไม่ได้ */
export function Box3DThumb({ doc, h = 96, fallback }: { doc: BoxDoc | null | undefined; h?: number; fallback: ReactNode }) {
  const [url, setUrl] = useState<string | null>(null);
  const [near, setNear] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!doc || !near) return;
    let live = true;
    void boxThumb3d(doc).then((u) => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [doc, near]);
  return (
    <div ref={ref} style={{ height: h }}>
      {url
        // eslint-disable-next-line @next/next/no-img-element
        ? <div className="flex h-full items-center justify-center rounded-lg bg-slate-50"><img src={url} alt="" className="h-full w-full object-contain" draggable={false} /></div>
        : fallback}
    </div>
  );
}
