"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- three.js โหลดจาก public/vendor ไม่มีไฟล์ชนิดข้อมูล (ดู lib/three-loader) */
/**
 * 🧊 ตัวแสดงกระเป๋า 3D ของวางผ้า (รอบ 2 · 2026-12-12) — ผิวแต่ละชิ้น + รูปผ้าของชิ้น (หรือสีพื้น) · ไม่ผูกที่มาของรูปทรง
 *   ใช้ที่: model3d-editor (หน้าแบบตัด · ลายทดสอบ) · bag3d-modal (กระดานวาง พนักงาน + ลูกค้า · ผ้าจริง)
 *   ลากหมุน · ล้อเมาส์/ปุ่ม +− ซูม · ปุ่มมุม หน้า/ข้าง/หลัง · หมุนเอง · ถ่ายรูปมุมนี้ (onApi.snapshot) · AR (Android Chrome ที่รองรับ WebXR)
 *   จับแกว่ง (2026-12-23): ปุ่ม "จับแกว่ง" = ลากกระเป๋าเหวี่ยง ปล่อยแรง = โยน (สูตร lib/bag-swing · ต่อกับเวทีที่ bag-carry)
 *   หน่วย = ซม. · แกน y ขึ้น · ด้านหน้าหัน +z (แบบ glTF / CLO3D)
 *   แสง · โทนสี (2026-12-13): ปุ่ม "แสง" = ทิศไฟ (เทียบจอ) · ความแรง · แสงรอบด้าน · อุณหภูมิสี · เงาตกพื้น · พรีเซ็ต (สีจริง = ไม่มีแสงเงา) · พื้นหลัง
 *     จำในเครื่อง (fl_3d_light) · ทุกจอ 3D ในหน้าใช้ค่าเดียวกัน + รูปที่เก็บ · ชิ้นที่เลือก = กะพริบสว่างแป๊บเดียว (ไม่ย้อมสีทับผ้า)
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { loadThree, type Three } from "@/lib/three-loader";
import { creasedMesh } from "@/lib/mesh-simplify";
import { foldPos } from "@/lib/bag-close";
import { FoldBar, loadClose, type Bag3dFold } from "./bag-fold";
import { CarryBar, makeCarry, readWeight, saveWeight, type Carry } from "./bag-carry";
import { surfaceOf, surfaceScale, useSurfaceVersion } from "./surface-tex";
import { BG3D, DEFAULT_LIGHT, DEFAULT_MAT, LIGHT_PRESETS, cleanLight, kelvinRgb, turnUv, type Bg3d, type Light3d, type Mat3d } from "@/lib/fabric-lay-3d";

// ค่าแสงร่วมทุกจอ 3D ในหน้า · จำในเครื่อง
const LKEY = "fl_3d_light";
let lightNow: Light3d | null = null;
const lightSubs = new Set<(l: Light3d) => void>();
function getLight(): Light3d {
  if (!lightNow) { try { lightNow = cleanLight(JSON.parse(localStorage.getItem(LKEY) ?? "null")); } catch { lightNow = DEFAULT_LIGHT; } }
  return lightNow;
}
function setLightAll(l: Light3d) { lightNow = l; try { localStorage.setItem(LKEY, JSON.stringify(l)); } catch { /* ไม่มีที่เก็บ */ } lightSubs.forEach((f) => f(l)); }
function useLight3d(): [Light3d, (p: Partial<Light3d>) => void] {
  const [l, setL] = useState<Light3d>(DEFAULT_LIGHT);
  useEffect(() => { setL(getLight()); lightSubs.add(setL); return () => { lightSubs.delete(setL); }; }, []);
  return [l, (p) => setLightAll(cleanLight({ ...getLight(), ...p }))];
}
/** ใส่ค่าแสงลงเวที */
function applyLight(s: any, l: Light3d) {
  const [r, g, b] = kelvinRgb(l.kelvin);
  s.light = l;
  if (l.flat) {
    s.hemi.color.setRGB(1, 1, 1); s.hemi.groundColor.setRGB(1, 1, 1); s.hemi.intensity = 1;
    s.sun.intensity = 0; s.fill.intensity = 0;
  } else {
    s.hemi.color.setRGB(0.55 + 0.45 * r, 0.55 + 0.45 * g, 0.55 + 0.45 * b); s.hemi.groundColor.setHex(0x8a8a8a); s.hemi.intensity = 0.12 + 0.5 * l.amb;
    s.sun.color.setRGB(r, g, b); s.sun.intensity = 0.6 * l.power;
    s.fill.color.setRGB(r, g, b); s.fill.intensity = 0.12 * l.power;
  }
  const sh = l.shadow && !l.flat && l.power > 0;
  s.sun.castShadow = sh; s.ground.visible = sh;
  s.dirty = true;
}

export type Bag3dPart = {
  key: string; pos: Float32Array; uv: Float32Array; idx: Uint32Array;
  tex?: HTMLCanvasElement | null; color?: string | null; rot?: number; flip?: boolean;
  /** ชิ้นที่เลือกอยู่ (สว่าง) */ hot?: boolean;
  /** ชิ้นแบบตัดของผิวนี้ (piece id · ชิ้นที่เท่าไร) — กดบนโมเดลแล้วรู้ว่าชิ้นไหน */ piece?: string; copy?: number;
  /** ผิวในของชิ้น (ชั้นคู่จาก CLO) — ดันลึกนิดเดียว กันผิวซ้อนกะพริบ */ under?: boolean;
  /** โชว์เฉพาะด้านที่ผิวหัน (ผิวคู่ของ CLO: ผิวนอก/ผิวใน ตำแหน่งเดียวกัน) */ oneSide?: boolean;
  /** ด้านในของผิวนี้ = ผ้าซับ (กล่องอัตโนมัติ) · ไม่มี = เหมือนด้านนอก */ inner?: { tex?: HTMLCanvasElement | null; color?: string | null; mat?: Mat3d };
  /** วัสดุ (ผิวเงา/ด้าน · โลหะ · ความสว่าง) · ไม่มี = ผ้าทั่วไป */ mat?: Mat3d;
  /** ชิ้นอะไหล่ ("ไม่ใช่ผ้า") — กดได้ */ hw?: boolean;
  /** ชื่อที่โชว์ตอนชี้เมาส์ */ label?: string;
};
/** snapshot(กว้าง, { bg: สีพื้นหลังรูป เช่น "#ffffff" ตอนพิมพ์ }) · view = หมุนไปมุมลัด (ถ่ายต่อได้ทันที) */
export type Bag3dApi = { snapshot: (w?: number, opt?: { bg?: string }) => Promise<Blob | null>; view: (k: "front" | "side" | "back" | "iso") => void };
const VIEWS = { front: [0, 0.08], side: [Math.PI / 2, 0.08], back: [Math.PI, 0.08], iso: [-0.6, 0.3] } as const;

/** ภาพขยับสด (ทิ้งตัว): tick = คิด 1 เฟรม แล้วแก้ค่าใน parts[].pos ตรง ๆ → true = ภาพเปลี่ยน · tool = เมาส์ทำอะไร */
export type Bag3dLive = {
  tick: () => boolean; tool: "view" | "pin" | "grab"; marks: () => [number, number, number][]; groundY: () => number | null;
  onPin: (p: [number, number, number]) => void; /** key = ชิ้นที่กดโดน */ onGrab: (p: [number, number, number], key: string) => boolean; onMove: (p: [number, number, number]) => void; onDrop: () => void;
  /** onMove ได้จุดบนผิวที่ชี้อยู่ (ถู) แทนจุดบนระนาบหน้ากล้อง (ลาก) */ surface?: boolean; /** ขนาดมือ (รัศมี ซม.) → โชว์วงมือบนโมเดล */ brush?: number;
};

export function Bag3DView({ fold, live, parts, height = 320, fill = false, onApi, onPick, className = "", onLight, lightOn, alt, altOn = false, onAlt }: {
  /** โมเดลตอนเปิดกระเป๋า (โหลดเมื่อกดครั้งแรก) · altOn = กำลังโชว์ตอนเปิด · onAlt ส่งมา = มีปุ่ม "เปิด/ปิดกระเป๋า" (ค่อย ๆ เปลี่ยนภาพ ~0.5 วิ) */
  alt?: Bag3dPart[] | null; altOn?: boolean; onAlt?: () => void;
  /** ท่าปิดปากกระเป๋า → แถวปุ่ม "ปิดกระเป๋า" + แถบเลื่อนใต้ภาพ (โหลดไฟล์เมื่อกดครั้งแรก) */ fold?: Bag3dFold | null;
  /** ภาพขยับสด (หน้าต่างทิ้งตัว) */ live?: Bag3dLive | null;
  /** ยืดเต็มกล่องที่ครอบ รวมปุ่ม (ปุ่มขึ้น 2 แถวเมื่อไหร่ ภาพหดให้เอง · ไม่ต้องวัดความสูง) · ใส่แล้วไม่ใช้ height */ fill?: boolean;
  parts: Bag3dPart[]; height?: number; onApi?: (a: Bag3dApi | null) => void; onPick?: (key: string) => void; className?: string;
  /** ส่งมา = ปุ่ม "แสง" เปิดแผงแสงที่อื่น (เช่น แผงขวาตอนเต็มจอ) แทนแผงใต้โมเดล */ onLight?: () => void; lightOn?: boolean;
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<any>(null);
  const [err, setErr] = useState(false);
  const [spin, setSpin] = useState(false);
  const [ar, setAr] = useState(false);
  const spinRef = useRef(false); spinRef.current = spin;
  const pickRef = useRef(onPick); pickRef.current = onPick;
  const partsRef = useRef(parts); partsRef.current = parts;
  const altRef = useRef(alt); altRef.current = alt;
  const liveRef = useRef(live); liveRef.current = live;
  // ท่าปิดปาก: e = ปิดไปเท่าไร · dir = กำลังไปทางไหน
  const [fe, setFe] = useState(0);
  const [fClosing, setFClosing] = useState(false);
  const [fLoop, setFLoop] = useState(false);
  const [fBusy, setFBusy] = useState(false);
  const [fErr, setFErr] = useState(false);
  const foldSt = useRef<{ frames: Float32Array[][] | null; ready: Promise<unknown> | null; e: number; k: number; to: number | null; loop: boolean; at: number; ui: number }>({ frames: null, ready: null, e: 0, k: 0, to: null, loop: false, at: 0, ui: 0 });
  const foldRef = useRef(fold); foldRef.current = fold;
  // จับแกว่ง + โยน
  const [carry, setCarry] = useState(false);
  const [cShow, setCShow] = useState(false);
  const [cTried, setCTried] = useState(false);   // เคยจับแล้ว = ซ่อนคำแนะนำ
  const [cWeight, setCWeight] = useState(4);
  useEffect(() => setCWeight(readWeight()), []);
  const skins = useSurfaceVersion();   // ภาพผิวจริงโหลดเสร็จ → สร้างชิ้นใหม่
  const altOnRef = useRef(altOn); altOnRef.current = altOn;
  // ข้อ 6 (2026-12-18): ชี้เมาส์บนโมเดล = โชว์ชื่อชิ้น (มือถือไม่มี)
  const [tip, setTip] = useState<{ x: number; y: number; label: string } | null>(null);
  const [light, setLight] = useLight3d();
  const [lp, setLp] = useState(false);   // แผงแสงเปิดอยู่
  const [vw, setVw] = useState<"front" | "side" | "back" | "iso" | null>(null);   // มุมที่กดล่าสุด (ไฮไลต์ปุ่ม)
  const vb = "inline-flex min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1 text-[11px] leading-none";
  useEffect(() => { if (st.current) applyLight(st.current, light); }, [light]);

  // เวที (สร้างครั้งเดียว)
  useEffect(() => {
    let dead = false, raf = 0;
    void loadThree().then((T: Three) => {
      if (dead || !host.current) return;
      const el = host.current;
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.outputEncoding = T.sRGBEncoding;
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
      el.appendChild(renderer.domElement);
      renderer.domElement.style.touchAction = "none";
      const scene = new T.Scene();
      const hemi = new T.HemisphereLight(0xffffff, 0x8a8a8a, 0.35); scene.add(hemi);
      const sun = new T.DirectionalLight(0xffffff, 0.6); sun.position.set(40, 80, 60); scene.add(sun); scene.add(sun.target);
      sun.shadow.mapSize.set(1024, 1024);
      const fill = new T.DirectionalLight(0xffffff, 0.12); fill.position.set(-60, 20, -40); scene.add(fill); scene.add(fill.target);
      const ground = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: 0.2 })); ground.receiveShadow = true; ground.visible = false; scene.add(ground);
      const vTmp = new T.Vector3();
      const camera = new T.PerspectiveCamera(32, 1, 1, 5000);
      const rig = new T.Group(); scene.add(rig);   // ทั้งใบ (จับแกว่งขยับกลุ่มนี้)
      const group = new T.Group(); rig.add(group);
      const group2 = new T.Group(); group2.visible = false; rig.add(group2);   // โมเดลตอนเปิด
      const hand = new T.Mesh(new T.SphereGeometry(1, 24, 16), new T.MeshBasicMaterial({ color: 0x4f46e5, transparent: true, opacity: 0.16, depthWrite: false })); hand.visible = false; scene.add(hand);   // วงมือ (ดัดทรง)
      /** วางวงมือที่จุด · null = ซ่อน */
      const showHand = (p: any) => { const r = liveRef.current?.brush ?? 0, on = !!p && r > 0; if (on) { hand.position.copy(p); hand.scale.setScalar(r); } if (on || hand.visible) s.dirty = true; hand.visible = on; };
      const marks = new T.Group(); scene.add(marks);   // หมุดที่ปัก (ทิ้งตัว)
      const s: any = { T, renderer, scene, camera, rig, group, group2, marks, mix: 0, mixTo: 0, hemi, sun, fill, ground, yaw: VIEWS.iso[0], pitch: VIEWS.iso[1], dist: 120, target: new T.Vector3(), dirty: true, hotMats: [], pulse: 0 };
      st.current = s;
      const carrying: Carry = makeCarry(s); s.carry = carrying; let carried = false;
      const nd = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]; };
      applyLight(s, getLight());
      const size = () => { const w = el.clientWidth || 300, h = el.clientHeight || height; renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = `${h}px`; camera.aspect = w / h; camera.updateProjectionMatrix(); s.dirty = true; };
      size();
      const ro = new ResizeObserver(size); ro.observe(el); s.ro = ro;
      // ลาก/ซูม
      let drag: { x: number; y: number; moved: boolean } | null = null;
      let held = false; const plane = new T.Plane(), hitP = new T.Vector3(), nrm = new T.Vector3();   // จับผ้าลาก: เลื่อนบนระนาบที่หันหากล้อง
      const cv = renderer.domElement as HTMLCanvasElement;
      cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); setSpin(false); setTip(null);
        if (carrying.on && carrying.grab(...nd(e))) { carried = true; setCTried(true); cv.style.cursor = "grabbing"; return; }
        if (liveRef.current?.tool === "grab") {
          const h = hitAt(e);
          if (h && liveRef.current.onGrab([h.point.x, h.point.y, h.point.z], String(h.object.userData.key ?? ""))) { held = true; plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(nrm).negate(), h.point); cv.style.cursor = "grabbing"; }
        }
      };
      const ray = new T.Raycaster(), ndc = new T.Vector2();
      const hitAt = (e: PointerEvent) => {
        const r = cv.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        return ray.intersectObjects((s.mix > 0.5 ? group2 : group).children, false)[0] ?? null;
      };
      let lastHover = 0;
      cv.onpointerleave = () => { setTip(null); if (!held) showHand(null); cv.style.cursor = ""; };
      cv.onpointermove = (e) => {
        if (carried) { carrying.move(...nd(e)); return; }
        if (carrying.on && !drag) { cv.style.cursor = e.pointerType === "mouse" && carrying.over(...nd(e)) ? "grab" : ""; return; }
        if (!drag) {
          if (e.pointerType !== "mouse" || !(pickRef.current || liveRef.current)) return;
          const now = performance.now(); if (now - lastHover < 70) return; lastHover = now;
          if (liveRef.current?.tool === "grab") { const h = hitAt(e); showHand(h?.point); cv.style.cursor = h ? "grab" : ""; return; }
          if (!pickRef.current) return;
          const key = hitAt(e)?.object?.userData?.key as string | undefined;
          const p = key ? (s.mix > 0.5 ? altRef.current ?? [] : partsRef.current).find((x) => x.key === key) : null;
          const r = cv.getBoundingClientRect();
          cv.style.cursor = p && (p.piece || p.hw) ? "pointer" : "";
          setTip(p?.label ? { x: e.clientX - r.left, y: e.clientY - r.top, label: p.label } : null);
          return;
        }
        if (held && liveRef.current?.surface) { const h = hitAt(e); if (h) { showHand(h.point); liveRef.current.onMove([h.point.x, h.point.y, h.point.z]); } drag.moved = true; return; }
        if (held) {
          const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
          if (ray.ray.intersectPlane(plane, hitP)) { showHand(hitP); liveRef.current?.onMove([hitP.x, hitP.y, hitP.z]); }
          drag.moved = true; return;
        }
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        s.yaw -= dx * 0.01; s.pitch = Math.max(carrying.on ? -0.05 : -1.2, Math.min(carrying.on ? 0.6 : 1.3, s.pitch + dy * 0.01));
        drag.x = e.clientX; drag.y = e.clientY; s.dirty = true;
      };
      const letGo = (cancel: boolean) => { if (!carried) return false; carried = false; carrying.drop(cancel); cv.style.cursor = ""; drag = null; return true; };
      cv.onpointercancel = () => { if (letGo(true)) return; showHand(null); if (held) { held = false; liveRef.current?.onDrop(); cv.style.cursor = ""; } drag = null; };
      cv.onpointerup = (e) => {
        if (letGo(false)) return;
        if (e.pointerType !== "mouse") showHand(null);
        if (held) { held = false; liveRef.current?.onDrop(); cv.style.cursor = ""; drag = null; return; }
        if (drag && !drag.moved && liveRef.current?.tool === "pin") { const h = hitAt(e); if (h) liveRef.current.onPin([h.point.x, h.point.y, h.point.z]); drag = null; return; }
        if (drag && !drag.moved && pickRef.current && !carrying.on) {
          const hit = hitAt(e);
          if (hit?.object?.userData?.key) { s.pickedAt = performance.now(); pickRef.current(hit.object.userData.key); }
        }
        drag = null;
      };
      cv.onwheel = (e) => { e.preventDefault(); s.distTo = null; s.dist = Math.max(s.minD, Math.min(s.maxD, s.dist * (e.deltaY > 0 ? 1.1 : 0.9))); s.dirty = true; };
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (renderer.xr?.isPresenting) return;
        if (spinRef.current) { s.yaw -= 0.012; s.dirty = true; }
        if (carrying.tick()) s.dirty = true;
        const lv = liveRef.current;
        if (lv && s.fitted) {
          if (lv.tick()) {
            for (const m of group.children) { const g = m.geometry; g.attributes.position.needsUpdate = true; g.boundingSphere = null; g.computeVertexNormals(); }
            const y = lv.groundY(); if (y != null) s.ground.position.y = y - s.r * 0.002;
            s.dirty = true;
          }
          const mk = lv.marks(), sig = mk.map((p) => p.map((v) => v.toFixed(1)).join()).join("|");
          if (sig !== s.markSig) {
            s.markSig = sig; disposeGroup(marks);
            for (const p of mk) { const b = new T.Mesh(new T.SphereGeometry(s.r * 0.022, 14, 10), new T.MeshBasicMaterial({ color: 0xdc2626, depthTest: false })); b.renderOrder = 9; b.position.set(p[0], p[1], p[2]); marks.add(b); }
            s.dirty = true;
          }
        }
        // ข้อ 5: เลือกชิ้นบนกระดาน → หมุนโมเดลให้หันชิ้นนั้นมาหา (ค่อย ๆ หมุน)
        if (s.yawTo != null) {
          const d = s.yawTo - s.yaw;
          if (Math.abs(d) < 0.01) { s.yaw = s.yawTo; s.yawTo = null; } else s.yaw += d * 0.15;
          s.dirty = true;
        }
        // ท่าปิดปาก: เล่นไปหาปลายทาง (นุ่มหัวท้าย) · เล่นวน = พักแล้วกลับ
        const fo = foldSt.current;
        if (fo.frames && fo.to != null && performance.now() >= fo.at) {
          const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - (fo.at || now)) / 1000)), step = dt / Math.max(0.3, foldRef.current?.secs ?? 1.6); fo.at = now;
          if (dt > 0) {
            fo.k = fo.to > fo.k ? Math.min(fo.to, fo.k + step) : Math.max(fo.to, fo.k - step);
            fo.e = ease(fo.k); const end = fo.k === fo.to;
            foldTo(group, partsRef.current, fo.frames, fo.e, end); s.dirty = true;
            if (end || now - fo.ui > 70) { fo.ui = now; setFe(fo.e); }
            if (end) { if (fo.loop) { fo.to = fo.to ? 0 : 1; fo.at = now + 500; setFClosing(fo.to === 1); } else fo.to = null; }
          }
        }
        // เปิด/ปิดกระเป๋า: ค่อย ๆ เปลี่ยนภาพ ~0.5 วิ
        if (s.mix !== s.mixTo) {
          const now = performance.now(), d = Math.min(0.25, (now - (s.mixT ?? now)) / 500); s.mixT = now;
          s.mix = s.mixTo > s.mix ? Math.min(s.mixTo, s.mix + Math.max(d, 0.001)) : Math.max(s.mixTo, s.mix - Math.max(d, 0.001));
          fadeTo(group, 1 - s.mix); fadeTo(group2, s.mix);
          s.dirty = true;
        }
        // ชิ้นที่เพิ่งเลือก: กะพริบสว่าง ~1.2 วิ แล้วกลับสีจริง
        if (s.pulse) {
          const e = (performance.now() - s.pulse) / 1000, k = e > 1.2 ? 0 : 0.35 * Math.abs(Math.sin(e * Math.PI * 2.5)) * (1 - e / 1.2);
          for (const m of s.hotMats) m.emissiveIntensity = k;
          if (e > 1.2) s.pulse = 0;
          s.dirty = true;
        }
        if (!s.dirty) return;
        s.dirty = false;
        aim();
        renderer.render(scene, camera);
      };
      /** วางกล้อง + ไฟตามมุมปัจจุบัน */
      function aim() {
        const cp = Math.cos(s.pitch);
        camera.position.set(s.target.x + Math.sin(s.yaw) * cp * s.dist, s.target.y + Math.sin(s.pitch) * s.dist, s.target.z + Math.cos(s.yaw) * cp * s.dist);
        camera.lookAt(s.target);
        // ไฟหลักตามมุมกล้อง (ทิศที่ตั้ง = เทียบจอ) · ไฟเสริมฝั่งตรงข้าม
        const l: Light3d = s.light ?? DEFAULT_LIGHT, far = (s.r ?? 60) * 4;
        vTmp.set(l.dx, -l.dy, Math.max(0.3, 1 - Math.hypot(l.dx, l.dy) * 0.7)).normalize().multiplyScalar(far).applyQuaternion(camera.quaternion);
        sun.position.copy(s.target).add(vTmp); sun.target.position.copy(s.target); sun.target.updateMatrixWorld();
        fill.position.copy(s.target).sub(vTmp).setY(s.target.y + far * 0.3); fill.target.position.copy(s.target); fill.target.updateMatrixWorld();
      }
      loop();
      s.build?.();
      const nav = navigator as any;
      void nav.xr?.isSessionSupported?.("immersive-ar").then((ok: boolean) => !dead && setAr(!!ok)).catch(() => {});
      onApi?.({
        snapshot: async (w = 1400, opt?: { bg?: string }) => {
          await foldSt.current.ready?.catch(() => {});   // ตั้งให้โชว์ตอนปิดก่อน = รอท่าปิดมาก่อนถ่าย
          aim();
          const old = renderer.getSize(new T.Vector2()), k = w / Math.max(1, old.x);
          renderer.setPixelRatio(1); renderer.setSize(w, Math.round(old.y * k), false);
          camera.aspect = w / Math.round(old.y * k); camera.updateProjectionMatrix();
          const bg = scene.background; scene.background = new T.Color(opt?.bg ?? BG3D[(s.light ?? DEFAULT_LIGHT).bg as Bg3d].color);
          renderer.render(scene, camera);
          const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.9));
          scene.background = bg; renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); size();
          return blob;
        },
        view: (k) => { s.yawTo = null; s.yaw = VIEWS[k][0]; s.pitch = VIEWS[k][1]; s.dirty = true; },
      });
    }).catch(() => !dead && setErr(true));
    return () => {
      dead = true; cancelAnimationFrame(raf); onApi?.(null);
      const s = st.current; st.current = null;
      if (s) { s.ro?.disconnect(); disposeGroup(s.group); disposeGroup(s.group2); disposeGroup(s.marks); s.carry?.dispose(); s.renderer.dispose(); s.renderer.domElement.remove(); }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ชิ้น (สร้างใหม่ทุกครั้งที่ parts เปลี่ยน)
  useEffect(() => {
    const build = () => {
      const s = st.current; if (!s) return;
      const T = s.T, g = s.group;
      disposeGroup(g);
      const hot = [...addParts(T, g, parts, !!liveRef.current), ...(s.hotAlt ?? [])];
      if (foldRef.current) { ownPos(g); const fo = foldSt.current; if (fo.frames && fo.e > 0) foldTo(g, parts, fo.frames, fo.e, true); }
      s.carry?.patch();
      s.hotMain = hot.slice(0, hot.length - (s.hotAlt?.length ?? 0));
      if (s.mix > 0) fadeTo(g, 1 - s.mix);
      const hotKey = parts.filter((p) => p.hot).map((p) => p.key).join(",");
      s.hotMats = hot;
      if (hotKey && hotKey !== s.lastHot) {
        s.pulse = performance.now();
        // หันชิ้นที่เลือกมาหากล้อง — เว้นตอนกดบนโมเดลเอง (เห็นอยู่แล้ว)
        if (s.fitted && s.center && performance.now() - (s.pickedAt ?? 0) > 1500) {
          let hx = 0, hz = 0, hn = 0;
          for (const p of parts) if (p.hot) for (let i = 0; i < p.pos.length; i += 3) { hx += p.pos[i]; hz += p.pos[i + 2]; hn++; }
          if (hn) {
            const dx = hx / hn - s.center.x, dz = hz / hn - s.center.z;
            if (Math.hypot(dx, dz) > (s.r ?? 30) * 0.05) {
              let want = Math.atan2(dx, dz);
              while (want - s.yaw > Math.PI) want -= Math.PI * 2;
              while (want - s.yaw < -Math.PI) want += Math.PI * 2;
              s.yawTo = want; setSpin(false);
            }
          }
        }
      }
      s.lastHot = hotKey;
      // จัดกล้องให้พอดีครั้งแรก
      if (!s.fitted && parts.length) {
        const box = new T.Box3().setFromObject(g), c = box.getCenter(new T.Vector3()), r = Math.max(1, box.getSize(new T.Vector3()).length() / 2);
        s.target.copy(c); s.dist = r / Math.sin((s.camera.fov * Math.PI) / 360) * 1.05; s.fit = s.dist; s.minD = s.dist * 0.3; s.maxD = s.dist * 4;
        s.camera.near = r / 50; s.camera.far = r * 50; s.camera.updateProjectionMatrix(); s.fitted = true; s.r = r; s.center = c;
        const sc = s.sun.shadow.camera; sc.left = -r * 1.6; sc.right = r * 1.6; sc.top = r * 1.6; sc.bottom = -r * 1.6; sc.near = r * 0.5; sc.far = r * 9; sc.updateProjectionMatrix();
        s.sun.shadow.bias = -0.0005; s.sun.shadow.normalBias = r * 0.004;
        s.ground.scale.set(r * 8, 1, r * 8); s.ground.position.set(c.x, box.min.y - r * 0.002, c.z);
      }
      s.dirty = true;
    };
    if (st.current) build();
    else { const tm = setInterval(() => { if (st.current) { clearInterval(tm); st.current.build = build; build(); } }, 60); return () => clearInterval(tm); }
    return undefined;
  }, [parts, skins]);

  // โมเดลตอนเปิด: ประกอบเข้ากลุ่มที่ 2 · เปลี่ยนภาพเมื่อ altOn เปลี่ยน
  useEffect(() => {
    const go = () => {
      const s = st.current; if (!s) return false;
      disposeGroup(s.group2);
      s.hotAlt = alt?.length ? addParts(s.T, s.group2, alt) : [];
      s.hotMats = [...(s.hotMain ?? []), ...s.hotAlt];
      s.carry?.patch();
      fadeTo(s.group2, s.mix);
      s.dirty = true;
      return true;
    };
    if (go()) return undefined;
    const tm = setInterval(() => { if (go()) clearInterval(tm); }, 60);
    return () => clearInterval(tm);
  }, [alt, skins]);
  useEffect(() => {
    const want = altOn && !!alt?.length ? 1 : 0;
    const go = () => {
      const s = st.current; if (!s) return false;
      if (want !== s.mixTo) { s.mixTo = want; s.mixT = performance.now(); s.dirty = true; }
      return true;
    };
    // กดเปิดก่อนเวที 3D พร้อม → รอแล้วค่อยเปิด (ไม่งั้นปุ่มเปลี่ยนแต่ภาพไม่เปิด)
    if (go()) return undefined;
    const tm = setInterval(() => { if (go()) clearInterval(tm); }, 60);
    return () => clearInterval(tm);
  }, [altOn, alt]);

  // ท่าปิดเปลี่ยน/เอาออก = เริ่มใหม่ · ตั้งให้โชว์ตอนปิดก่อน = โหลดแล้วไปท่าปิดทันที
  const foldKey = fold ? `${fold.file}|${fold.first}` : "";
  const showFold = (e: number, end: boolean) => { const s = st.current, fo = foldSt.current; if (s && fo.frames) { foldTo(s.group, partsRef.current, fo.frames, e, end); s.dirty = true; } };
  const needFold = (then: () => void) => {
    const fo = foldSt.current, f = foldRef.current; if (!f) return;
    if (fo.frames) { then(); return; }
    setFBusy(true); setFErr(false);
    const p = loadClose(f.file); fo.ready = p;
    p.then((x) => { if (foldRef.current?.file !== f.file) return; fo.frames = x; then(); }, () => { setFErr(true); setFClosing(false); setFLoop(false); fo.loop = false; }).finally(() => setFBusy(false));
  };
  useEffect(() => {
    const fo = foldSt.current; if (!foldKey && !fo.frames) return;
    showFold(0, true);
    Object.assign(fo, { frames: null, ready: null, e: 0, k: 0, to: null, loop: false }); setFe(0); setFClosing(false); setFLoop(false); setFErr(false);
    if (foldRef.current?.first) needFold(() => { fo.e = fo.k = 1; setFe(1); setFClosing(true); showFold(1, true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foldKey]);
  const foldGo = (to: 0 | 1) => { setFClosing(to === 1); setSpin(false); needFold(() => { const fo = foldSt.current; fo.at = 0; fo.to = to; }); };
  const foldToggle = () => { foldSt.current.loop = false; setFLoop(false); foldGo(fClosing ? 0 : 1); };
  const foldDrag = (e: number) => { foldSt.current.loop = false; setFLoop(false); setFe(e); setFClosing(e > 0.5); needFold(() => { const fo = foldSt.current; fo.to = null; fo.e = e; fo.k = unease(e); showFold(e, true); }); };
  const foldLoop = () => { const on = !fLoop; foldSt.current.loop = on; setFLoop(on); if (on) foldGo(foldSt.current.k > 0.5 ? 0 : 1); };

  const carryToggle = () => { const c = st.current?.carry as Carry | undefined; if (!c) return; if (carry) { c.disable(); setCarry(false); setCShow(false); return; } setSpin(false); setTip(null); c.weight = cWeight; c.enable(); if (c.on) { setCarry(true); setCTried(false); } };
  /** วางลงทันที (ก่อนเข้า AR) */
  const carryOff = () => { const c = st.current?.carry as Carry | undefined; c?.disable(); c?.reset(); setCarry(false); setCShow(false); };
  const carryShow = () => { const v = !cShow; setCShow(v); (st.current?.carry as Carry | undefined)?.show(v); };
  const carryWeight = (v: number) => { setCWeight(v); saveWeight(v); const c = st.current?.carry as Carry | undefined; if (c) c.weight = v; };

  const zoom = (k: number) => { const s = st.current; if (!s) return; s.distTo = null; s.dist = Math.max(s.minD, Math.min(s.maxD, s.dist * k)); s.dirty = true; };
  const view = (k: keyof typeof VIEWS) => { const s = st.current; if (!s) return; setSpin(false); s.yaw = VIEWS[k][0]; s.pitch = VIEWS[k][1]; s.dirty = true; };

  if (err) return <div className={`flex items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500 ${className}`} style={{ height }}>{t("เปิดภาพ 3D ไม่ได้ในเครื่องนี้", "3D can't open on this device")}</div>;
  return (
    <div className={fill ? `flex h-full flex-col ${className}` : className}>
      <div className={fill ? "relative min-h-0 flex-1" : "relative"}>
        <div ref={host} className={`${fill ? "absolute inset-0" : "relative w-full"} overflow-hidden rounded-xl`} style={{ ...(fill ? {} : { height }), background: BG3D[light.bg].css }} />
        {tip && <span className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md bg-slate-900/85 px-2 py-0.5 text-xs text-white shadow" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.label}</span>}
        {carry && !cTried && !cShow && <span className="pointer-events-none absolute inset-x-0 bottom-2 z-10 mx-auto w-fit max-w-[92%] rounded-lg bg-slate-900/80 px-3 py-1 text-center text-xs text-white">{t("ลากกระเป๋าแล้วเหวี่ยง · ปล่อยเพื่อโยน", "Drag the bag to swing it · let go to throw")}</span>}
      </div>
      {/* ปุ่มมุมมอง = ไอคอนรูปกระเป๋า + ชื่อ (เจ้าของขอ 2026-12-22 "ทำให้ดูน่าใช้ขึ้น") */}
      <div className="mt-2 flex flex-wrap items-stretch gap-1">
        <button type="button" onClick={() => setSpin((x) => !x)} aria-pressed={spin} className={`${vb} ${spin ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value="i:refresh" size={18} /><span>{spin ? t("หยุดหมุน", "Stop") : t("หมุนเอง", "Spin")}</span></button>
        <span className="mx-0.5 w-px self-stretch bg-slate-200" />
        {([["front", t("หน้า", "Front")], ["side", t("ข้าง", "Side")], ["back", t("หลัง", "Back")], ["iso", t("เฉียง", "Angle")]] as const).map(([k, lb]) => (
          <button key={k} type="button" onClick={() => { setSpin(false); setVw(k); view(k); }} aria-pressed={vw === k} className={`${vb} ${vw === k ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><ViewGlyph k={k} /><span>{lb}</span></button>
        ))}
        <span className="mx-0.5 w-px self-stretch bg-slate-200" />
        <button type="button" onClick={() => zoom(0.85)} aria-label={t("ซูมเข้า", "Zoom in")} title={t("ซูมเข้า", "Zoom in")} className="w-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"><Icon name="plus" /></button>
        <button type="button" onClick={() => zoom(1.15)} aria-label={t("ซูมออก", "Zoom out")} title={t("ซูมออก", "Zoom out")} className="w-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"><Icon name="minus" /></button>
        <button type="button" onClick={() => (onLight ? onLight() : setLp((x) => !x))} aria-expanded={onLight ? !!lightOn : lp} className={`${vb} ${(onLight ? lightOn : lp) ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value="i:sun" size={18} /><span>{t("แสง", "Light")}</span></button>
        {onAlt && <button type="button" onClick={onAlt} aria-pressed={altOn} title={altOn ? t("ปิดกระเป๋า", "Close the bag") : t("เปิดกระเป๋า (ดูด้านใน)", "Open the bag (see inside)")} className={`${vb} ${altOn ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value={altOn ? "i:lock" : "i:lock-open"} size={18} /><span>{altOn && !alt?.length ? t("กำลังเปิด…", "Opening…") : altOn ? t("ปิดกระเป๋า", "Close bag") : t("เปิดกระเป๋า", "Open bag")}</span></button>}
        {!live && <button type="button" onClick={carryToggle} aria-pressed={carry} title={t("ถือกระเป๋าแล้วแกว่งหรือโยนเล่น", "Hold the bag, swing it or throw it")} className={`${vb} ${carry ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value="i:hand-stop" size={18} /><span>{carry ? t("วางลง", "Put down") : t("จับแกว่ง", "Hold")}</span></button>}
        {ar && <button type="button" onClick={() => { if (!st.current) return; carryOff(); void startAr(st.current, t("ปิด AR", "Exit AR"), t("หันกล้องไปที่พื้นหรือโต๊ะ แล้วแตะเพื่อวางกระเป๋า", "Point at a floor or table, then tap to place the bag")); }} className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs text-emerald-700 hover:bg-emerald-100"><Icon value="i:cube" /> {t("ดู AR (ขนาดจริง)", "View in AR (real size)")}</button>}
      </div>
      {carry && !live && <CarryBar show={cShow} weight={cWeight} onShow={carryShow} onWeight={carryWeight} />}
      {fold && !live && !onAlt && <FoldBar e={fe} closing={fClosing} loop={fLoop} busy={fBusy} onToggle={foldToggle} onE={foldDrag} onLoop={foldLoop} />}
      {fErr && <p className="mt-1 text-xs text-red-600">{t("โหลดท่าปิดกระเป๋าไม่ได้ กรุณาลองใหม่", "Couldn't load the closing motion — please try again")}</p>}
      {lp && !onLight && <LightPanel light={light} onChange={setLight} />}
    </div>
  );
}

const ease = (k: number) => k * k * (3 - 2 * k);
/** กลับค่า ease (แถบเลื่อนหยุดตรงไหน เล่นต่อจากตรงนั้น) */
const unease = (e: number) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.max(0, Math.min(1, e))) / 3);
/** ให้ทุกชิ้นใช้ตำแหน่งของตัวเอง (ตัวจริงใช้ร่วมทั้งหน้า ห้ามแก้) */
function ownPos(g: any) {
  for (const m of g.children) { const a = m.geometry?.attributes.position; if (a && !m.geometry.userData.own) { a.array = Float32Array.from(a.array); m.geometry.userData.own = true; } }
}
/** จัดทุกชิ้นไปที่ท่าปิด e (0–1) · end = หยุดแล้ว → คิดผิวเงาอะไหล่ใหม่ให้คม */
function foldTo(g: any, parts: Bag3dPart[], frames: Float32Array[][], e: number, end: boolean) {
  const by = new Map(parts.map((p) => [p.key, p]));
  for (const m of g.children) {
    const p = by.get(m.userData.key), i = p && /^m\d+$/.test(p.key) ? Number(p.key.slice(1)) : -1, a = frames[0][i], b = frames[1][i], geo = m.geometry;
    if (!p || !a || !b || a.length !== p.pos.length || b.length !== p.pos.length || !geo?.userData.own) continue;
    const at = geo.attributes.position;
    if (at.array.length === p.pos.length && geo.index) { foldPos(p.pos, a, b, e, at.array); geo.computeVertexNormals(); }
    else {   // อะไหล่มุมคม: จุดแยกตามสามเหลี่ยม
      const q = new Float32Array(p.pos.length); foldPos(p.pos, a, b, e, q);
      for (let k = 0; k < p.idx.length; k++) for (let c = 0; c < 3; c++) at.array[k * 3 + c] = q[p.idx[k] * 3 + c];
      if (end) { geo.attributes.normal.array.set(creasedMesh(q, p.idx).normal); geo.attributes.normal.needsUpdate = true; }
    }
    at.needsUpdate = true; geo.boundingSphere = null; geo.boundingBox = null;
  }
}

/** ความใสของทั้งกลุ่ม (เปิด/ปิดกระเป๋า) · 0 = ซ่อน · 1 = ทึบตามเดิม */
function fadeTo(g: any, o: number) {
  g.visible = o > 0.001;
  const tr = o < 0.999;
  for (const m of g.children) {
    const mt = m.material; if (!mt) continue;
    if (mt.transparent !== tr) { mt.transparent = tr; mt.needsUpdate = true; }
    mt.opacity = o; mt.depthWrite = !tr || o > 0.5;
  }
}

let studio: any = null;
/** แสงสตูดิโอจำลองให้โลหะสะท้อน (วาดเอง 256×128 ไม่ต้องโหลดไฟล์) — ไม่มี = ทอง/เงินออกมาดำ */
function studioEnv(T: any): any {
  if (studio) return studio;
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#ffffff"); g.addColorStop(0.42, "#c9ccd1"); g.addColorStop(0.55, "#85888e"); g.addColorStop(1, "#4b4d52");
  x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  x.fillStyle = "#ffffff"; for (const px of [22, 108, 194]) x.fillRect(px, 22, 40, 34);   // ซอฟต์บ็อกซ์รอบตัว
  x.fillStyle = "#3a3c40"; for (const px of [78, 164, 248]) x.fillRect(px, 30, 6, 60);   // แถบเข้ม = ขอบโลหะดูคม
  studio = new T.CanvasTexture(c); studio.mapping = T.EquirectangularReflectionMapping; studio.encoding = T.sRGBEncoding;
  return studio;
}
let snapR: any = null;   // ตัววาดรูปเล็ก ใช้ร่วมทุกใบ (เบราว์เซอร์จำกัดจำนวนจอ 3D)
/** ถ่ายรูปเล็ก (จัตุรัส พื้นใส) ของกระเป๋าโดยไม่ต้องเปิดจอ 3D · มุมเฉียง · แสงมาตรฐาน */
/** fold.first = ถ่ายตอนปิดปาก */
export async function snapParts(parts: Bag3dPart[], px = 160, fold?: Bag3dFold | null): Promise<string | null> {
  const T = await loadThree() as Three, frames = fold?.first ? await loadClose(fold.file).catch(() => null) : null;
  if (!snapR) { snapR = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); snapR.setPixelRatio(1); snapR.setSize(px, px, false); snapR.outputEncoding = T.sRGBEncoding; }
  const scene = new T.Scene(), g = new T.Group(); scene.add(g);
  try {
    addParts(T, g, parts); if (frames) { ownPos(g); foldTo(g, parts, frames, 1, true); }
    const box = new T.Box3().setFromObject(g); if (box.isEmpty()) return null;
    const c = box.getCenter(new T.Vector3()), r = Math.max(1, box.getSize(new T.Vector3()).length() / 2);
    const cam = new T.PerspectiveCamera(32, 1, r / 50, r * 50), [yaw, pitch] = VIEWS.iso, d = (r / Math.sin((32 * Math.PI) / 360)) * 0.9;
    cam.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + Math.sin(pitch) * d, c.z + Math.cos(yaw) * Math.cos(pitch) * d); cam.lookAt(c);
    scene.add(new T.HemisphereLight(0xffffff, 0x8a8a8a, 0.55));
    const sun = new T.DirectionalLight(0xffffff, 0.6); sun.position.copy(cam.position).add(new T.Vector3(0, r * 2, 0)); sun.target.position.copy(c); scene.add(sun); scene.add(sun.target);
    snapR.render(scene, cam);
    return snapR.domElement.toDataURL("image/png");
  } finally { disposeGroup(g); }
}

const surfTex = new Map<string, { bumpMap: any; map: any }>();
/** ลายผิววัสดุของชิ้นสีพื้น → ค่าวัสดุ three (รูปใช้ร่วมทุกชิ้น · ขนาดลายจริงอยู่ที่ uv ของชิ้น) */
function surfaceProps(T: any, mt: Mat3d | undefined): Record<string, any> {
  const s = mt?.surface ? surfaceOf(mt.surface) : null; if (!s) return {};
  let x = surfTex.get(mt!.surface!);
  if (!x) {
    const mk = (c: HTMLCanvasElement) => { const q = new T.CanvasTexture(c); q.wrapS = q.wrapT = T.RepeatWrapping; q.anisotropy = 4; return q; };
    x = { bumpMap: mk(s.bump), map: mk(s.shade) }; surfTex.set(mt!.surface!, x);
  }
  return { ...x, bumpScale: s.height * (mt!.scale ?? 1) };   // ลายเล็กลง = ร่องตื้นลงตามส่วน
}
/** uv ของชิ้นที่มีลายผิว: 1 หน่วย = 1 ช่องลาย (ขนาดจริงเท่ากันทุกชิ้น) */
function surfaceUv(p: Bag3dPart, mt: Mat3d | undefined): Float32Array | null {
  const s = mt?.surface ? surfaceOf(mt.surface) : null; if (!s || p.uv.length * 3 !== p.pos.length * 2) return null;
  const [ku, kv] = surfaceScale(p.pos, p.uv, p.idx, s.cm * (mt!.scale ?? 1), s.cmH * (mt!.scale ?? 1)), out = new Float32Array(p.uv.length);
  for (let i = 0; i < out.length; i += 2) { out[i] = p.uv[i] * ku; out[i + 1] = p.uv[i + 1] * kv; }
  return out;
}

/** ใส่ชิ้นลงกลุ่ม 3D · คืนวัสดุของชิ้นที่เลือก (กะพริบ) */
/** moving = ภาพขยับสด (ทิ้งตัว): ทุกชิ้นต้องอ่านตำแหน่งจาก p.pos ตรง ๆ — อะไหล่มุมคมใช้สำเนา จะลอยค้างไม่ตามกระเป๋า */
function addParts(T: any, g: any, parts: Bag3dPart[], moving = false): any[] {
  const hot: any[] = [];
  // จุดกลางกระเป๋า — ใช้ดูว่าผิวไหนหันออกนอก (ด้านในใส่ผ้าซับ)
  let cx = 0, cy = 0, cz = 0, cn = 0;
  for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) { cx += p.pos[i]; cy += p.pos[i + 1]; cz += p.pos[i + 2]; cn++; }
  if (cn) { cx /= cn; cy /= cn; cz /= cn; }
  for (const p of parts) {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(p.pos, 3));
    geo.setAttribute("uv", new T.BufferAttribute(turnUv(p.uv, p.rot ?? 0, !!p.flip), 2));
    if (p.hw && !moving) {   // อะไหล่ = สีล้วน: มุมคม ผิวโค้งเนียน
      const c = creasedMesh(p.pos, p.idx);
      geo.deleteAttribute("uv"); geo.setAttribute("position", new T.BufferAttribute(c.pos, 3)); geo.setAttribute("normal", new T.BufferAttribute(c.normal, 3));
    } else { geo.setIndex(new T.BufferAttribute(p.idx, 1)); geo.computeVertexNormals(); }
    let map = null;
    if (p.tex) { map = new T.CanvasTexture(p.tex); map.flipY = false; map.encoding = T.sRGBEncoding; map.anisotropy = 4; }
    const mt: Mat3d = p.mat ?? DEFAULT_MAT;
    const col = map ? new T.Color(0xffffff) : new T.Color(p.color || "#d4d4d8");
    if (mt.bright !== 1) col.multiplyScalar(mt.bright);
    // ลายผิว = ชิ้นสีพื้นเท่านั้น (ชิ้นผ้าลายใช้รูปผ้าเอง)
    const suv = !p.tex && !p.hw ? surfaceUv(p, mt) : null;
    if (suv) geo.setAttribute("uv", new T.BufferAttribute(suv, 2));
    const mat = new T.MeshStandardMaterial({ map, ...(suv ? surfaceProps(T, mt) : {}), color: col, roughness: mt.rough, metalness: mt.metal, side: p.oneSide ? T.FrontSide : T.DoubleSide, emissive: new T.Color(0xffffff), emissiveIntensity: 0, ...(p.hw ? { envMap: studioEnv(T), envMapIntensity: 0.9 } : {}), ...(p.under ? { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 } : {}) });
    const m = new T.Mesh(geo, mat); m.userData.key = p.key; m.castShadow = true;
    if (p.hot) hot.push(mat);
    if (p.inner && p.idx.length >= 3) {
      // สามเหลี่ยมแรก: หันออกจากจุดกลาง = ด้านหน้า (FrontSide) คือด้านนอก
      const P = p.pos, I = p.idx, v = (k: number) => [P[I[k] * 3], P[I[k] * 3 + 1], P[I[k] * 3 + 2]];
      const a = v(0), b = v(1), c = v(2);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const out = n[0] * ((a[0] + b[0] + c[0]) / 3 - cx) + n[1] * ((a[1] + b[1] + c[1]) / 3 - cy) + n[2] * ((a[2] + b[2] + c[2]) / 3 - cz) >= 0;
      mat.side = out ? T.FrontSide : T.BackSide;
      let imap = null;
      if (p.inner.tex) { imap = new T.CanvasTexture(p.inner.tex); imap.flipY = false; imap.encoding = T.sRGBEncoding; }
      const imt = p.inner.tex ? undefined : p.inner.mat, iuv = surfaceUv(p, imt);
      const icol = imap ? new T.Color(0xffffff) : new T.Color(p.inner.color || "#efe7d6");
      if (imt && imt.bright !== 1) icol.multiplyScalar(imt.bright);
      const im = new T.MeshStandardMaterial({ map: imap, ...(iuv ? surfaceProps(T, imt) : {}), color: icol, roughness: imt?.rough ?? 0.9, metalness: 0, side: out ? T.BackSide : T.FrontSide });
      // ลายผิวด้านในใช้ uv คนละชุดกับด้านนอก
      let igeo = geo;
      if (iuv || suv) { igeo = geo.clone(); igeo.setAttribute("uv", new T.BufferAttribute(iuv ?? turnUv(p.uv, p.rot ?? 0, !!p.flip), 2)); }
      const mi = new T.Mesh(igeo, im); mi.userData.key = p.key;
      g.add(mi);
    }
    g.add(m);
  }
  return hot;
}

/** แผงแสงตัวเดียวกัน สำหรับวางที่อื่น (แผงขวาตอนเต็มจอ) · ค่าใช้ร่วมทุกจอ 3D ในหน้า */
export function Light3dPanel() {
  const [light, setLight] = useLight3d();
  return <LightPanel light={light} onChange={setLight} />;
}

/** ภาพย่อมุมมองกระเป๋า (หน้า/ข้าง/หลัง/เฉียง) */
function ViewGlyph({ k }: { k: "front" | "side" | "back" | "iso" }) {
  const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 20" width={22} height={18} aria-hidden>
      {k === "front" && <><path d="M4 8h16l-1.5 10h-13z" {...s} /><path d="M9 8V5.5a3 3 0 0 1 6 0V8" {...s} /></>}
      {k === "side" && <><path d="M9 8h6l-.8 10H9.8z" {...s} /><path d="M12 8V4.5" {...s} /></>}
      {k === "back" && <><path d="M4 8h16l-1.5 10h-13z" {...s} strokeDasharray="2 1.6" /><path d="M9 8V5.5a3 3 0 0 1 6 0V8" {...s} /></>}
      {k === "iso" && <><path d="M3 9l9-3 9 3-1.5 9H4.5z" {...s} /><path d="M12 6v12M3 9l9 3 9-3" {...s} /></>}
    </svg>
  );
}

/** แผงแสง · โทนสี (ใช้ร่วมทุกจอ 3D) */
function LightPanel({ light, onChange }: { light: Light3d; onChange: (p: Partial<Light3d>) => void }) {
  const t = useT();
  const pad = useRef<HTMLDivElement>(null);
  const setDir = (e: React.PointerEvent) => {
    const r = pad.current?.getBoundingClientRect(); if (!r) return;
    onChange({ preset: "custom", flat: false, dx: ((e.clientX - r.left) / r.width) * 2 - 1, dy: ((e.clientY - r.top) / r.height) * 2 - 1 });
  };
  const [kr, kg, kb] = kelvinRgb(light.kelvin);
  const row = "flex items-center gap-2 text-xs";
  return (
    <div className="mt-2 space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        {Object.entries(LIGHT_PRESETS).map(([k, p]) => (
          <button key={k} type="button" onClick={() => onChange({ preset: k, ...p.v })} aria-pressed={light.preset === k}
            className={`h-7 rounded-full px-3 ${light.preset === k ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{t(p.th, p.en)}</button>
        ))}
        <button type="button" onClick={() => onChange({ ...DEFAULT_LIGHT, bg: light.bg })} className="ml-auto h-7 rounded-lg px-2 text-indigo-700 hover:bg-indigo-50">{t("คืนค่าเดิม", "Reset")}</button>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-col items-center gap-1">
          <div ref={pad} role="slider" aria-label={t("ทิศไฟ", "Light direction")} aria-valuetext={`${Math.round(light.dx * 100)}, ${Math.round(light.dy * 100)}`}
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); setDir(e); }} onPointerMove={(e) => { if (e.buttons) setDir(e); }}
            className={`relative h-24 w-24 cursor-pointer touch-none rounded-full border border-slate-300 bg-slate-50 ${light.flat ? "opacity-40" : ""}`}>
            <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-400" />
            <span className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-600 shadow" style={{ left: `${50 + light.dx * 50}%`, top: `${50 + light.dy * 50}%`, background: `rgb(${Math.round(kr * 255)},${Math.round(kg * 255)},${Math.round(kb * 255)})` }} />
          </div>
          <span className="text-[11px] text-slate-500">{t("ลากจุด = ทิศไฟ", "Drag = light direction")}</span>
        </div>
        <div className="min-w-[12rem] flex-1 space-y-1.5">
          <label className={row}><span className="w-20 shrink-0 text-slate-500">{t("ความแรงไฟ", "Light")}</span><input type="range" min={0} max={200} step={5} value={Math.round(light.power * 100)} onChange={(e) => onChange({ preset: "custom", flat: false, power: Number(e.target.value) / 100 })} className="flex-1" /><span className="w-10 text-right tabular-nums">{Math.round(light.power * 100)}%</span></label>
          <label className={row}><span className="w-20 shrink-0 text-slate-500">{t("แสงรอบด้าน", "Ambient")}</span><input type="range" min={0} max={100} step={5} value={Math.round(light.amb * 100)} onChange={(e) => onChange({ preset: "custom", flat: false, amb: Number(e.target.value) / 100 })} className="flex-1" /><span className="w-10 text-right tabular-nums">{Math.round(light.amb * 100)}%</span></label>
          <label className={row}><span className="w-20 shrink-0 text-slate-500">{t("อุณหภูมิสี", "Temperature")}</span><input type="range" min={2700} max={9000} step={100} value={light.kelvin} onChange={(e) => onChange({ preset: "custom", kelvin: Number(e.target.value) })} className="flex-1" /><span className="w-10 text-right tabular-nums">{light.kelvin}K</span></label>
          <div className="flex justify-between px-[5.5rem] text-[10px] text-slate-400"><span>{t("อุ่น", "Warm")}</span><span>{t("เย็น", "Cool")}</span></div>
          <label className={row}><input type="checkbox" checked={light.shadow} disabled={light.flat} onChange={(e) => onChange({ preset: "custom", shadow: e.target.checked })} /> {t("เงาตกพื้น", "Floor shadow")}</label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
        <span className="text-slate-500">{t("พื้นหลัง", "Background")}</span>
        {(Object.keys(BG3D) as Bg3d[]).map((k) => (
          <button key={k} type="button" onClick={() => onChange({ bg: k })} aria-pressed={light.bg === k} title={t(BG3D[k].th, BG3D[k].en)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2 ${light.bg === k ? "border-indigo-500 ring-1 ring-indigo-500" : "border-slate-200 hover:bg-slate-50"}`}>
            <span className="h-4 w-4 rounded-full border border-slate-300" style={{ background: BG3D[k].css }} />{t(BG3D[k].th, BG3D[k].en)}
          </button>
        ))}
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
