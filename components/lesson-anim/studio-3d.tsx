"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- three.js โหลดจาก public/vendor ไม่มีไฟล์ชนิดข้อมูล (ดู lib/three-loader) */
/**
 * 🧊 จอกล้อง 3D ของสตูดิโอจำลอง (รอบ 2 · เจ้าของเลือกข้อ 6 · 2026-11-28)
 *   ใช้ตัวเลขเดียวกับจอ 2D (lib/studio-light → computeStudio) แต่ให้แสง/เงาเกิดจากรูปทรงจริง:
 *     - ไฟแต่ละดวง = สปอตไลต์ ณ ตำแหน่งจริง (มุมรอบ · มุมสูง · ระยะ) แสงจางตามระยะยกกำลังสอง → ฉากหลังมืดลงเองเมื่อตัวแบบห่างฉาก
 *     - ไฟนุ่ม = เงาฟุ้ง + แบ่งแสงไปจุดข้าง ๆ ตามขนาดตัวปรับแสง (แหล่งแสงใหญ่ "ห่อ" รอบตัวแบบ)
 *     - Flag = แผ่นบังจริง (กล้องมองไม่เห็น แต่บังแสงได้) · รีเฟล็ก = แสงสะท้อนจากทิศของแผ่น
 *     - แววตา / เงาสะท้อนบนกระเป๋าเงา = ภาพสะท้อนของตัวปรับแสงจริง (ทรงกลม / สี่เหลี่ยม / หน้าต่าง)
 *   วาดใหม่เฉพาะตอนค่าเปลี่ยน (ไม่วนวาดตลอด) · ไลบรารี 3D โหลดตอนเปิดครั้งแรก (lib/three-loader)
 *   เครื่องไม่รองรับ / โหลดไม่ได้ → onFail() ให้หน้าเรียกใช้สลับกลับไปจอ 2D
 * คู่มือ docs/studio-sim.md
 */
import { useEffect, useRef } from "react";
import { loadGltfLoader, loadThree, type Three } from "@/lib/three-loader";
import { tr } from "@/lib/lang";
import { signRefs } from "@/components/model-library/shared";
import { CONTROLS, SKIN, SUN_ID, backdropOf, bagHeight, fitMod, kelvinRgb, modSpec, type StudioLight, type StudioResult, type StudioSetup } from "@/lib/studio-light";

type RGB = readonly number[];
const rad = (d: number) => (d * Math.PI) / 180;
const lin = (v: number) => Math.pow(Math.max(0, v) / 255, 2.2);
/** สีของแสงหลังหักไวต์บาลานซ์กล้อง (ค่าแบบเชิงเส้น · เกิน 1 ได้) */
const lightTint = (rgb: RGB, wb: RGB): [number, number, number] => [0, 1, 2].map((j) => lin(rgb[j]) / Math.max(0.02, lin(wb[j]))) as [number, number, number];
const MAX_SHADOWS = 4;
const WOMAN_SRC = "/models/studio-woman.glb";

/** จุดเล็งไฟ + กรอบภาพตามชนิดตัวแบบ (เมตร) */
function framing(s: StudioSetup): { target: [number, number, number]; aim: [number, number, number]; frameH: number } {
  if (s.subject === "bag") {
    const h = bagHeight(s);
    return { target: [0, h / 2, 0], aim: [0, h / 2, 0], frameH: h * 2.3 };
  }
  const head: [number, number, number] = [0, 1.62, 0];
  if (s.subject === "face") return { target: head, aim: head, frameH: 0.42 };
  if (s.subject === "half") return { target: [0, 1.32, 0], aim: head, frameH: 0.95 };
  return { target: [0, 0.96, 0], aim: head, frameH: 2.05 };
}

/** ตำแหน่งจริงของไฟ/แผ่น รอบจุดเล็ง (เหมือนผังบน + มุมมองด้านข้าง) */
const posAround = (aim: number[], a: number, h: number, d: number): [number, number, number] =>
  [aim[0] + d * Math.sin(rad(a)) * Math.cos(rad(h)), aim[1] + d * Math.sin(rad(h)), aim[2] + d * Math.cos(rad(a)) * Math.cos(rad(h))];

type Stage = { update: (s: StudioSetup, r: StudioResult, blur?: number, blurSubj?: number) => void; resize: () => void; dispose: () => void; capture: () => HTMLCanvasElement };
/** เลเยอร์ของตัวแบบ — แยกวาดเพื่อทำฉากหลังเบลอ (ระยะชัดตื้น) โดยตัวแบบยังคม */
const SUBJ_L = 4;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function createStage(T: Three, canvas: HTMLCanvasElement, box: HTMLDivElement, onLost: () => void): Stage {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 1);
  // จอซ้อนสำหรับฉากหลังเบลอ: วาดฉากหลัง (เบลอ) แล้ววางตัวแบบ (คม) ทับ
  const over = document.createElement("canvas");
  over.className = "pointer-events-none absolute inset-0 h-full w-full"; over.style.display = "none";
  box.appendChild(over);
  const octx = over.getContext("2d");
  const canBlur = !!octx && "filter" in octx;
  const buf = document.createElement("canvas"); const bctx = buf.getContext("2d");
  let blurFrac = 0;
  let subjFrac = 0;   // ตัวแบบเบลอ (โฟกัสที่ฉากหลัง)
  renderer.physicallyCorrectLights = true;
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;   // PCF (ไม่ใช่ PCFSoft) เพื่อใช้ shadow.radius ทำเงาฟุ้งตามความนุ่มของไฟ
  const mobile = window.matchMedia?.("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  const onCtxLost = (e: Event) => { e.preventDefault(); onLost(); };
  canvas.addEventListener("webglcontextlost", onCtxLost);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 4 / 3, 0.05, 60);
  const PI = Math.PI;

  // ── ฉาก: พื้น + ผนังฉากหลัง · ฉากกระดาษ/ผ้า = โค้งต่อพื้นไร้รอยต่อ (cyc) · ผนังลาย (อิฐ/ไม้/ปูน) = ผนังตั้งฉาก + พื้นปูน
  const sweepMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, side: T.DoubleSide });   // สองหน้า: ด้านในของโค้งต้องรับแสง
  const wallMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  const floor = new T.Mesh(new T.PlaneGeometry(14, 14), sweepMat);
  floor.rotation.x = -PI / 2; floor.receiveShadow = true; scene.add(floor);
  const CYC_R = 0.6;
  const cove = new T.Mesh(new T.CylinderGeometry(CYC_R, CYC_R, 14, 24, 1, true, PI, PI / 2), sweepMat);   // โค้งพื้น→ผนัง
  cove.rotation.z = PI / 2; cove.receiveShadow = true; scene.add(cove);
  const wall = new T.Mesh(new T.PlaneGeometry(14, 7), wallMat);
  wall.position.y = 3.5; wall.receiveShadow = true; scene.add(wall);
  let wallCyc = false;
  const texCache = new Map<string, any>();
  /** ลายผนัง วาดด้วย canvas ครั้งเดียว (สีจริงของลาย · ใช้ซ้ำทุกครั้ง) */
  function wallTexture(kind: "grad" | "brick" | "wood" | "concrete") {
    const hit = texCache.get(kind); if (hit) return hit;
    const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d")!;
    let rnd = 7; const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
    if (kind === "brick") {
      g.fillStyle = "#d8cbbb"; g.fillRect(0, 0, 512, 256);
      const bw = 64, bh = 24;
      for (let y = 0; y < 256; y += bh) for (let x = -(y / bh % 2) * bw / 2; x < 512; x += bw) {
        const v = 0.82 + rand() * 0.3; g.fillStyle = `rgb(${Math.round(158 * v)},${Math.round(78 * v)},${Math.round(56 * v)})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      }
    } else if (kind === "wood") {
      for (let x = 0; x < 512; x += 64) { const v = 0.85 + rand() * 0.25; g.fillStyle = `rgb(${Math.round(146 * v)},${Math.round(98 * v)},${Math.round(60 * v)})`; g.fillRect(x, 0, 64, 256);
        g.strokeStyle = "rgba(60,35,18,0.35)"; for (let i = 0; i < 6; i++) { g.beginPath(); const xx = x + 6 + rand() * 52; g.moveTo(xx, 0); g.bezierCurveTo(xx + 8, 80, xx - 8, 170, xx + 4, 256); g.stroke(); }
        g.fillStyle = "rgba(40,24,12,0.6)"; g.fillRect(x, 0, 2, 256); }
    } else if (kind === "concrete") {
      g.fillStyle = "#98948e"; g.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 2600; i++) { const v = rand(); g.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.18})` : `rgba(0,0,0,${v * 0.16})`; const r0 = 2 + rand() * 9; g.fillRect(rand() * 512, rand() * 256, r0, r0); }
      g.strokeStyle = "rgba(0,0,0,0.12)"; for (const x of [170, 340]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    } else {
      const gr = g.createRadialGradient(256, 150, 20, 256, 150, 330); gr.addColorStop(0, "#b4b4b4"); gr.addColorStop(1, "#3a3a3a"); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    }
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4;
    if (kind !== "grad") { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(kind === "concrete" ? 3 : 8, kind === "concrete" ? 1.5 : 8); }   // ผนัง 14×7 ม. · อิฐก้อนละ ~22×8 ซม.
    texCache.set(kind, t); return t;
  }

  // ── ภาพสะท้อนรอบตัวแบบ (สำหรับแววตา + ผิวเงา) — กล้อง 6 ทิศมองเห็นตัวปรับแสง (เลเยอร์ 1) ที่กล้องหลักมองไม่เห็น
  const cubeRT = new T.WebGLCubeRenderTarget(mobile ? 64 : 128, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const cubeCam = new T.CubeCamera(0.05, 30, cubeRT);
  cubeCam.children.forEach((c: any) => c.layers.enable(1));
  scene.add(cubeCam);

  const ambient = new T.AmbientLight(0xffffff, 0);
  scene.add(ambient);
  // ── กลางแจ้ง: แดด = แสงขนาน (มีเงา) · ฟ้า = แสงครึ่งทรงกลม (ฟ้าด้านบน/หญ้าด้านล่าง)
  const sunDL = new T.DirectionalLight(0xffffff, 0);
  sunDL.castShadow = true; sunDL.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sunDL.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 30 });
  sunDL.shadow.bias = -0.0006; sunDL.shadow.normalBias = 0.02;
  scene.add(sunDL, sunDL.target);
  const skyHemi = new T.HemisphereLight(0xffffff, 0x4d6b2a, 0);
  scene.add(skyHemi);

  // ── ตัวแบบ (สร้างใหม่เมื่อเปลี่ยนชนิด/ทรง/วัสดุ/สี)
  let subject: any = null; let subjectKey = "";
  const disposeTree = (o: any) => o.traverse((c: any) => {
    c.geometry?.dispose?.();
    const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
    ms.forEach((m: any) => { m.bumpMap?.dispose?.(); m.map?.dispose?.(); m.dispose?.(); });
  });
  const mesh = (g: any, m: any, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };
  const srgb = (hex: string | number) => new T.Color(hex).convertSRGBToLinear();
  const rgbColor = (c: RGB) => new T.Color(c[0] / 255, c[1] / 255, c[2] / 255).convertSRGBToLinear();

  function weaveTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const x = c.getContext("2d")!;
    for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) {
      const v = ((i >> 1) + (j >> 1)) % 2 ? 150 + ((i * 7 + j * 13) % 40) : 90 + ((i * 11 + j * 3) % 30);
      x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, j, 1, 1);
    }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(10, 10); return t;
  }

  function roundedBox(w: number, h: number, d: number, r: number) {
    const sh = new T.Shape(); const x = -w / 2 + r, y = -h / 2 + r, W = w - 2 * r, H = h - 2 * r;
    sh.moveTo(x, y - r); sh.lineTo(x + W, y - r); sh.quadraticCurveTo(x + W + r, y - r, x + W + r, y);
    sh.lineTo(x + W + r, y + H); sh.quadraticCurveTo(x + W + r, y + H + r, x + W, y + H + r);
    sh.lineTo(x, y + H + r); sh.quadraticCurveTo(x - r, y + H + r, x - r, y + H); sh.lineTo(x - r, y); sh.quadraticCurveTo(x - r, y - r, x, y - r);
    const bev = Math.min(r, d * 0.3);
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(0.005, d - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelSegments: 5, curveSegments: 10 });
    g.translate(0, 0, -(d - bev * 2) / 2); g.computeVertexNormals();
    return g;
  }

  /** กล่องขอบมน + ด้านหน้า/หลังโป่งนิด ๆ (หนังกระเป๋าจริงไม่แบนเรียบ) → ผิวเงาสะท้อนตัวปรับแสงเป็นแถบไล่ระดับ */
  function softBox(w: number, h: number, d: number, r: number, bulge: number) {
    const g = new T.BoxGeometry(w, h, d, 28, 24, 8);
    const p = g.attributes.position, n = g.attributes.normal;
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const cl = (v: number, m: number) => Math.max(-m + r, Math.min(m - r, v));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const ix = cl(x, hw), iy = cl(y, hh), iz = cl(z, hd);
      let nx = x - ix, ny = y - iy, nz = z - iz; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
      const px = ix + nx * r, py = iy + ny * r;
      const ux = Math.max(0, 1 - (px / hw) ** 2), uy = Math.max(0, 1 - (py / hh) ** 2);
      const f = bulge * ux * uy;
      const pz = iz + nz * r + f * nz;
      const dfx = bulge * (-2 * px / (hw * hw)) * uy * nz, dfy = bulge * (-2 * py / (hh * hh)) * ux * nz;
      let mx = nx - dfx * Math.abs(nz), my = ny - dfy * Math.abs(nz), mz = nz; const M = Math.hypot(mx, my, mz) || 1; mx /= M; my /= M; mz /= M;
      p.setXYZ(i, px, py, pz); n.setXYZ(i, mx, my, mz);
    }
    p.needsUpdate = true; n.needsUpdate = true;
    return g;
  }

  function buildBag(s: StudioSetup) {
    const grp = new T.Group();
    const mat = s.bag.material;
    const base = { color: srgb(s.bag.color) };
    const body = mat === "gloss" ? new T.MeshPhysicalMaterial({ ...base, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMap: cubeRT.texture, envMapIntensity: 1.4 })
      : mat === "matte" ? new T.MeshStandardMaterial({ ...base, roughness: 0.62, metalness: 0, envMap: cubeRT.texture, envMapIntensity: 0.35 })
      : new T.MeshStandardMaterial({ ...base, roughness: 0.97, metalness: 0, bumpMap: weaveTexture(), bumpScale: 0.004 });
    const trim = new T.MeshStandardMaterial({ color: srgb(s.bag.color).multiplyScalar(0.55), roughness: mat === "gloss" ? 0.3 : 0.7 });
    const metal = new T.MeshStandardMaterial({ color: srgb("#d4b06a"), roughness: 0.25, metalness: 1, envMap: cubeRT.texture, envMapIntensity: 1.2 });
    if (s.bag.shape === "tote") {
      const w = 0.36, h = 0.3, d = 0.14;
      grp.add(mesh(softBox(w, h, d, 0.022, 0.03), body, 0, h / 2, 0));
      for (const sx of [-1, 1]) {
        const handle = mesh(new T.TorusGeometry(0.075, 0.009, 10, 32, PI), trim, sx * 0.0, h - 0.002, sx * 0.035);
        handle.position.x = 0; handle.position.z = sx * 0.04; grp.add(handle);
      }
    } else if (s.bag.shape === "cross") {
      const w = 0.27, h = 0.2, d = 0.08;
      grp.add(mesh(softBox(w, h, d, 0.018, 0.02), body, 0, h / 2, 0));
      const flap = mesh(roundedBox(w + 0.006, h * 0.58, 0.012, 0.02), body, 0, h * 0.7, d / 2 + 0.004); grp.add(flap);
      grp.add(mesh(new T.BoxGeometry(0.03, 0.022, 0.008), metal, 0, h * 0.44, d / 2 + 0.013));
      const strap = mesh(new T.TorusGeometry(0.3, 0.006, 8, 48, PI * 0.82), trim, 0, h, 0);
      strap.rotation.z = PI * 0.09; grp.add(strap);
    } else {
      const R = 0.13, d = 0.075;
      const cyl = new T.CylinderGeometry(R, R, d, 64, 1, false); cyl.rotateX(PI / 2);
      grp.add(mesh(cyl, body, 0, R, 0));
      const rim = mesh(new T.TorusGeometry(R, 0.006, 8, 64), trim, 0, R, d / 2); grp.add(rim);
      const rim2 = mesh(new T.TorusGeometry(R, 0.006, 8, 64), trim, 0, R, -d / 2); grp.add(rim2);
      grp.add(mesh(new T.TorusGeometry(0.07, 0.008, 10, 32, PI), trim, 0, R * 2 - 0.004, 0));
    }
    return grp;
  }

  function buildPerson(s: StudioSetup) {
    const grp = new T.Group();
    const skinRgb = SKIN[s.skin];
    const skin = new T.MeshStandardMaterial({ color: rgbColor(skinRgb), roughness: 0.52, metalness: 0, envMap: cubeRT.texture, envMapIntensity: 0.12 });
    const hairMat = new T.MeshStandardMaterial({ color: srgb("#2a1d16"), roughness: 0.45, metalness: 0 });
    const shirt = new T.MeshStandardMaterial({ color: srgb("#5b6472"), roughness: 0.85 });
    const pants = new T.MeshStandardMaterial({ color: srgb("#2d3440"), roughness: 0.9 });
    const lips = new T.MeshStandardMaterial({ color: rgbColor([skinRgb[0] * 0.86, skinRgb[1] * 0.68, skinRgb[2] * 0.68]), roughness: 0.4 });
    const sclera = new T.MeshPhysicalMaterial({ color: srgb("#cfc8bd"), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, envMap: cubeRT.texture, envMapIntensity: 0.9 });
    const iris = new T.MeshPhysicalMaterial({ color: srgb("#24170f"), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02, envMap: cubeRT.texture, envMapIntensity: 1.6 });
    const browMat = new T.MeshStandardMaterial({ color: srgb("#2a1d16"), roughness: 0.8 });
    const head = new T.Group(); head.position.set(0, 1.62, 0); grp.add(head); grp.userData.head = head;
    // กะโหลก: ทรงไข่ คางแคบ
    const skull = new T.SphereGeometry(1, 56, 40);
    const p = skull.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const jaw = y < 0 ? 1 - 0.3 * y * y : 1;
      const flatBack = z < 0 ? 0.94 : 1;
      p.setXYZ(i, x * jaw * 0.078, y * 0.108, z * flatBack * (y < 0 ? 1 - 0.12 * y * y : 1) * 0.096);
    }
    skull.computeVertexNormals();
    head.add(mesh(skull, skin));
    const part = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m = skin) => { const o = mesh(new T.SphereGeometry(1, 28, 20), m, x, y, z); o.scale.set(sx, sy, sz); head.add(o); return o; };
    part(0.011, 0.03, 0.02, 0, 0.0, 0.088);                            // สันจมูก
    part(0.016, 0.014, 0.017, 0, -0.026, 0.1);                         // ปลายจมูก
    for (const sx of [-1, 1]) {
      part(0.012, 0.024, 0.014, sx * 0.079, 0, -0.005);                // หู
      const eye = mesh(new T.SphereGeometry(0.0105, 24, 16), sclera, sx * 0.031, 0.012, 0.078); eye.scale.y = 0.62; head.add(eye);
      const ir = mesh(new T.SphereGeometry(0.0058, 20, 12), iris, sx * 0.031, 0.012, 0.0862); ir.scale.z = 0.45; head.add(ir);
      const brow = mesh(new T.SphereGeometry(1, 16, 8), browMat, sx * 0.032, 0.031, 0.093); brow.scale.set(0.018, 0.0032, 0.006); brow.rotation.z = sx * -0.12; head.add(brow);
    }
    part(0.02, 0.0055, 0.008, 0, -0.054, 0.088, lips);               // ปาก
    // ผม: ครอบด้านบน-หลัง
    const hairG = new T.SphereGeometry(1, 48, 24, 0, PI * 2, 0, PI * 0.6);
    const hair = mesh(hairG, hairMat, 0, 0.012, -0.014); hair.scale.set(0.085, 0.114, 0.103); hair.castShadow = false; hair.rotation.x = -0.62; head.add(hair);
    // คอ + ตัว (ทรงกลึง แบนหน้า-หลัง)
    grp.add(mesh(new T.CylinderGeometry(0.05, 0.058, 0.12, 24), skin, 0, 1.49, -0.012));
    const prof = [[0.0, 0.0], [0.15, 0.0], [0.16, 0.12], [0.15, 0.3], [0.165, 0.42], [0.2, 0.5], [0.19, 0.56], [0.06, 0.6], [0.0, 0.6]].map(([r, y]) => new T.Vector2(r, y));
    const torso = mesh(new T.LatheGeometry(prof, 40), shirt, 0, 0.86, 0); torso.scale.z = 0.62; grp.add(torso);
    for (const sx of [-1, 1]) {
      const sh = mesh(new T.SphereGeometry(0.055, 20, 14), shirt, sx * 0.175, 1.385, 0); grp.add(sh);
      const arm = mesh(new T.CylinderGeometry(0.042, 0.034, 0.58, 16), shirt, sx * 0.205, 1.09, 0); arm.rotation.z = sx * 0.08; grp.add(arm);
      grp.add(mesh(new T.SphereGeometry(0.038, 16, 12), skin, sx * 0.228, 0.77, 0));
      grp.add(mesh(new T.CylinderGeometry(0.075, 0.055, 0.86, 18), pants, sx * 0.085, 0.45, 0));
      grp.add(mesh(new T.BoxGeometry(0.09, 0.06, 0.24), pants, sx * 0.085, 0.03, 0.04));
    }
    return grp;
  }

  // ── หุ่นผู้หญิงหน้าสมจริง (เจ้าของเลือก 2026-11-29) — ไฟล์ public/models/studio-woman.glb (CC BY-NC-SA · ดู LICENSE ข้างไฟล์)
  //   โหลดครั้งแรกที่เลือก "คน" · ระหว่างโหลด / โหลดไม่ได้ = ใช้หุ่นประกอบเดิม (buildPerson) · ใช้ตัวเดียวทั้ง หน้า / ครึ่งตัว / เต็มตัว
  let woman: any = null; let womanState: "idle" | "loading" | "ready" | "failed" = "idle";
  let skinMat: any = null;
  let womanMeshes: any[] = []; let headKey = "0,0";
  /** หันหน้า/เงย-ก้ม: หมุนจุดรอบคอ ตามน้ำหนัก (คอล่าง 0 → คาง 1) — ตัวไม่ขยับ */
  function poseHead(yaw: number, nod: number) {
    const k = `${yaw},${nod}`; if (k === headKey) return; headKey = k;
    const N = [0, 1.5, -0.01], Y = rad(yaw), X = -rad(nod);
    for (const o of womanMeshes) {
      const g = o.geometry, p0 = g.userData.p0 as Float32Array, n0 = g.userData.n0 as Float32Array | undefined, w = g.userData.w as Float32Array;
      const P = g.attributes.position.array as Float32Array, Nn = g.attributes.normal?.array as Float32Array | undefined;
      for (let i = 0; i < w.length; i++) {
        const j = i * 3, ww = w[i];
        if (ww === 0) { P[j] = p0[j]; P[j + 1] = p0[j + 1]; P[j + 2] = p0[j + 2]; if (Nn && n0) { Nn[j] = n0[j]; Nn[j + 1] = n0[j + 1]; Nn[j + 2] = n0[j + 2]; } continue; }
        const cy = Math.cos(Y * ww), sy = Math.sin(Y * ww), cx = Math.cos(X * ww), sx = Math.sin(X * ww);
        const rot = (x: number, y: number, z: number): [number, number, number] => { const y1 = y * cx - z * sx, z1 = y * sx + z * cx; return [x * cy + z1 * sy, y1, -x * sy + z1 * cy]; };
        const [x, y, z] = rot(p0[j] - N[0], p0[j + 1] - N[1], p0[j + 2] - N[2]);
        P[j] = x + N[0]; P[j + 1] = y + N[1]; P[j + 2] = z + N[2];
        if (Nn && n0) { const n = rot(n0[j], n0[j + 1], n0[j + 2]); Nn[j] = n[0]; Nn[j + 1] = n[1]; Nn[j + 2] = n[2]; }
      }
      g.attributes.position.needsUpdate = true; if (g.attributes.normal) g.attributes.normal.needsUpdate = true;
    }
  }
  const HAIR_TINT = new T.Color(0.1, 0.07, 0.055);
  let last: [StudioSetup, StudioResult] | null = null;
  let disposed = false;
  function loadWoman() {
    if (womanState !== "idle") return;
    womanState = "loading";
    loadGltfLoader().then((TT) => new TT.GLTFLoader().load(WOMAN_SRC, (gltf: any) => {
      if (disposed) return;
      const root = gltf.scene;
      root.rotation.y = -PI / 2;                        // ต้นฉบับหันไปทางแกน X → หันหน้าเข้ากล้อง (+Z)
      root.updateMatrixWorld(true);
      const eyeBox = new T.Box3();
      root.traverse((o: any) => { if (o.isMesh && /eyes_inner/.test(o.material?.name)) eyeBox.expandByObject(o); });
      if (eyeBox.isEmpty()) eyeBox.setFromObject(root);
      const e = eyeBox.getCenter(new T.Vector3());
      const k = 1.632 / e.y;                            // ตาอยู่ระดับเดียวกับหุ่นเดิม (กรอบภาพ/จุดเล็งไฟเดิมใช้ได้เลย)
      const g = new T.Group(); g.add(root);
      g.scale.setScalar(k);
      g.position.set(-e.x * k, 0, -e.z * k + 0.07);
      root.traverse((o: any) => {
        if (!o.isMesh) return;
        const m = o.material; const n = String(m?.name ?? "");
        o.castShadow = !/hair_outer|eyelash|tear|eyes_outer/.test(n); o.receiveShadow = true;
        if (/hair_inner/.test(n)) { m.alphaTest = 0.4; m.transparent = false; }
        if (/hair|eyelash/.test(n)) m.color.multiply(HAIR_TINT);         // ต้นฉบับผมบลอนด์ → ผมดำอมน้ำตาล
        if (n === "cloth") m.emissiveIntensity = 0;                        // ปิดไฟเรืองแสงบนคอเสื้อ (จะได้เห็นผลของไฟสตูดิโออย่างเดียว)
        if (n === "body") { skinMat = m; m.envMap = cubeRT.texture; m.envMapIntensity = 0.15; m.userData.base = m.color.clone(); }
        if (/eyes_outer|tear/.test(n)) { m.envMap = cubeRT.texture; m.envMapIntensity = 1.6; m.roughness = Math.min(m.roughness, 0.05); }
        if (/eyes_inner/.test(n)) { m.envMap = cubeRT.texture; m.envMapIntensity = 0.4; }
        m.needsUpdate = true;
      });
      // ทำให้หันหน้าแยกจากตัวได้: แปลงจุดของหุ่นเป็นพิกัดจริง (เมตร) แล้วหมุนเฉพาะช่วงคอขึ้นไป (หุ่นไม่มีโครงกระดูก)
      g.updateMatrixWorld(true);
      const pivot = new T.Group(); const meshes: any[] = [];
      g.traverse((o: any) => { if (o.isMesh) meshes.push(o); });
      const seen = new Set<any>();
      const toFloat = (a: any) => {
        if (!a) return null;
        const arr = (a.isInterleavedBufferAttribute ? a.data.array : a.array) as ArrayLike<number>;
        const div = arr instanceof Int16Array ? 32767 : arr instanceof Int8Array ? 127 : arr instanceof Uint16Array ? 65535 : arr instanceof Uint8Array ? 255 : 1;
        const out = new Float32Array(a.count * 3);
        for (let i = 0; i < a.count; i++) {
          const v = [a.getX(i), a.getY(i), a.getZ(i)];
          for (let c = 0; c < 3; c++) out[i * 3 + c] = a.normalized ? Math.max(-1, v[c] / div) : v[c];
        }
        return new T.BufferAttribute(out, 3);
      };
      for (const o of meshes) {
        let geo = o.geometry; if (seen.has(geo)) geo = geo.clone(); seen.add(geo);
        geo.setAttribute("position", toFloat(geo.attributes.position));
        if (geo.attributes.normal) geo.setAttribute("normal", toFloat(geo.attributes.normal));
        if (geo.attributes.tangent) { geo.deleteAttribute("tangent"); if (o.material.vertexTangents) { o.material.vertexTangents = false; o.material.needsUpdate = true; } }   // จุดหมุนได้ = ใช้ทิศผิวคำนวณเอง
        geo.applyMatrix4(o.matrixWorld); o.geometry = geo;
        o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.frustumCulled = false;
        pivot.add(o);
        const P = geo.attributes.position.array as Float32Array;
        const w = new Float32Array(geo.attributes.position.count);
        for (let i = 0; i < w.length; i++) w[i] = smooth(1.42, 1.53, P[i * 3 + 1]);
        geo.userData.p0 = P.slice(); geo.userData.n0 = (geo.attributes.normal?.array as Float32Array | undefined)?.slice(); geo.userData.w = w;
      }
      womanMeshes = meshes;
      woman = pivot; womanState = "ready";
      if (last) update(last[0], last[1], blurFrac, subjFrac);
    }, undefined, () => { womanState = "failed"; })).catch(() => { womanState = "failed"; });
  }
  // โมเดลสินค้าจากคลังโมเดล 3D กลาง (แทนกระเป๋าที่วาด) — โหลดครั้งเดียวต่อไฟล์ · ขนาด = สูงจริงที่ตั้งในคลัง
  const prodModels = new Map<string, { state: "loading" | "ready" | "failed"; obj: any }>();
  function loadProdModel(ref: string) {
    if (prodModels.has(ref)) return;
    prodModels.set(ref, { state: "loading", obj: null });
    void signRefs([ref]).then((m) => {
      const url = m[ref]; if (!url) throw new Error("no url");
      return loadGltfLoader().then((TT) => new Promise<any>((res, rej) => new TT.GLTFLoader().load(url, res, undefined, rej)));
    }).then((gltf: any) => {
      if (disposed) return;
      gltf.scene.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material && "envMap" in o.material) { o.material.envMap = cubeRT.texture; o.material.envMapIntensity = 0.4; } } });
      prodModels.set(ref, { state: "ready", obj: gltf.scene });
      if (last) update(last[0], last[1], blurFrac, subjFrac);
    }).catch(() => { prodModels.set(ref, { state: "failed", obj: null }); });
  }
  function buildProdModel(s: StudioSetup, src: any) {
    const g = new T.Group(), inner = src.clone(true);
    g.add(inner); inner.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(inner), size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
    const k = bagHeight(s) / Math.max(1e-4, size.y);
    inner.position.set(-c.x, -box.min.y, -c.z); g.scale.setScalar(k);
    g.userData.shared = true;   // วัสดุ/รูปทรงใช้ร่วมกับตัวที่โหลดไว้ — ห้าม dispose ตอนเปลี่ยนตัวแบบ
    return g;
  }
  /** สีผิว: คูณสีจากภาพผิวต้นฉบับ (ผิวขาว) ด้วยอัตราส่วนเทียบผิวขาว */
  function tintSkin(skin: StudioSetup["skin"]) {
    if (!skinMat?.userData.base) return;
    const L = SKIN.light, S = SKIN[skin];
    skinMat.color.copy(skinMat.userData.base).multiply(new T.Color(lin(S[0]) / lin(L[0]), lin(S[1]) / lin(L[1]), lin(S[2]) / lin(L[2])));
  }

  // ── ไฟ (เก็บไว้ตาม id เพื่อไม่สร้างเงาใหม่ทุกครั้งที่ลาก)
  type Rig = { spot: any; subs: any[]; panel: any; shapeKey: string };
  const rigs = new Map<string, Rig>();
  // คนเพิ่ม + พร็อพ (ช็อตลิสต์ 2026-12-16 ข้อ 3) — สร้างใหม่เมื่อรายการเปลี่ยน · อยู่เลเยอร์ฉากหลัง (เบลอตามฉากหลัง)
  const cast = new T.Group(); scene.add(cast);
  let castKey = "";
  const castMat = {
    wood: new T.MeshStandardMaterial({ color: srgb("#8a6a4a"), roughness: 0.7 }),
    fabric: new T.MeshStandardMaterial({ color: srgb("#7d8694"), roughness: 0.95 }),
    white: new T.MeshStandardMaterial({ color: srgb("#e8e6e1"), roughness: 0.6 }),
  };
  function propBox(w: number, h: number, d: number, m: any, x = 0, y = 0, z = 0) {
    const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.castShadow = true; o.receiveShadow = true; return o;
  }
  function buildExtra(s: StudioSetup, e: NonNullable<StudioSetup["extras"]>[number]): any {
    const g = new T.Group();
    if (e.kind === "person") {
      if (womanState === "ready" && woman) { const c = woman.clone(true); c.rotation.set(0, 0, 0); c.position.set(0, 0, 0); g.add(c); g.userData.shared = true; }
      else g.add(buildPerson(s));
    } else if (e.kind === "table") {
      g.add(propBox(1.2, 0.04, 0.7, castMat.wood, 0, 0.71));
      for (const [x, z] of [[-0.55, -0.3], [0.55, -0.3], [-0.55, 0.3], [0.55, 0.3]]) g.add(propBox(0.05, 0.71, 0.05, castMat.wood, x, 0, z));
    } else if (e.kind === "sofa") {
      g.add(propBox(1.8, 0.42, 0.85, castMat.fabric)); g.add(propBox(1.8, 0.45, 0.2, castMat.fabric, 0, 0.42, -0.33));
      g.add(propBox(0.18, 0.22, 0.85, castMat.fabric, -0.81, 0.42)); g.add(propBox(0.18, 0.22, 0.85, castMat.fabric, 0.81, 0.42));
    } else if (e.kind === "chair") {
      g.add(propBox(0.46, 0.04, 0.46, castMat.wood, 0, 0.45)); g.add(propBox(0.46, 0.45, 0.04, castMat.wood, 0, 0.49, -0.21));
      for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) g.add(propBox(0.04, 0.45, 0.04, castMat.wood, x, 0, z));
    } else if (e.kind === "stand") {
      g.add(propBox(0.5, 0.6, 0.5, castMat.white));
    } else if (e.kind === "model" && e.model) {
      loadProdModel(e.model.ref);
      const pm = prodModels.get(e.model.ref);
      if (pm?.state === "ready") {
        const inner = pm.obj.clone(true); g.add(inner); inner.updateMatrixWorld(true);
        const b = new T.Box3().setFromObject(inner), sz = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
        inner.position.set(-c.x, -b.min.y, -c.z); g.scale.setScalar(e.model.h / 100 / Math.max(1e-4, sz.y));
        g.userData.shared = true;
      } else g.add(propBox(0.4, e.model.h / 100, 0.4, castMat.white));
    }
    const [x, z] = [e.d * Math.sin(rad(e.a)), e.d * Math.cos(rad(e.a))];
    g.position.set(x, 0, z); g.rotation.y = rad(e.turn);
    return g;
  }
  const extras = new T.Group(); scene.add(extras);   // รีเฟล็ก / V-flat / flag — สร้างใหม่ทุกครั้ง (เบา ไม่มีเงา)
  const panelMatCache: any[] = [];

  function panelGeometry(l: StudioLight) {
    const key = l.type === "window" && l.mod !== "diff" ? "window" : fitMod(l.type, l.mod);
    const M = modSpec(l); const sz = M.size;
    if (M.shape === "rect") return new T.PlaneGeometry(sz * 0.75, sz * 1.1);
    if (M.shape === "strip") return new T.PlaneGeometry(sz * 0.45, sz * 2);
    if (M.shape === "round") return new T.CircleGeometry(sz / 2, key === "octa" ? 8 : 20);
    if (M.shape === "ring") return new T.RingGeometry(sz * 0.1, sz / 2, 32);
    if (M.shape === "window") {
      // หน้าต่าง 4 บาน (มีกรอบกลาง) → แววตาเห็นเป็นกรอบหน้าต่าง
      const w = sz * 0.36, h = sz * 0.5, gap = sz * 0.03; const parts: any[] = [];
      for (const ix of [-1, 1]) for (const iy of [-1, 1]) { const g = new T.PlaneGeometry(w, h); g.translate(ix * (w / 2 + gap), iy * (h / 2 + gap), 0); parts.push(g); }
      const merged = mergeGeoms(parts); parts.forEach((g) => g.dispose()); return merged;
    }
    return new T.CircleGeometry(Math.max(0.04, sz / 2), 16);
  }
  function mergeGeoms(gs: any[]) {
    const pos: number[] = []; const idx: number[] = []; let off = 0;
    for (const g of gs) {
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
      const ix = g.index ? Array.from(g.index.array as ArrayLike<number>) : Array.from({ length: p.count }, (_, i) => i);
      ix.forEach((v) => idx.push(v + off)); off += p.count;
    }
    const out = new T.BufferGeometry(); out.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); out.setIndex(idx); return out;
  }

  let raf = 0;
  const bgObjs = new Set<any>([floor, cove, wall]);
  const draw = () => {
    raf = 0;
    if (subject) subject.visible = false;
    cubeCam.update(renderer, scene);
    if (subject) subject.visible = true;
    // ไฟทุกดวง + ของที่ทำเงา (flag/สกริม/ขาไฟ) ต้องอยู่เลเยอร์ตัวแบบด้วย ตัวแบบจะได้รับแสง/เงาครบตอนแยกวาด
    scene.traverse((o: any) => { if (o.isLight || (o.isMesh && o.castShadow && !bgObjs.has(o) && !o.layers.test(subjMask))) o.layers.enable(SUBJ_L); });
    const px = blurFrac * canvas.height, spx = subjFrac * canvas.height;
    if (!canBlur || (px < 0.6 && spx < 0.6)) {
      over.style.display = "none";
      camera.layers.set(0); camera.layers.enable(SUBJ_L);
      renderer.render(scene, camera);
      return;
    }
    // 1) ตัวแบบอย่างเดียว (พื้นโปร่ง) → เก็บไว้ · เงาคิดจากตัวแบบ + ของที่บังแสง
    const bgCol = scene.background; scene.background = null; renderer.setClearColor(0x000000, 0);
    camera.layers.set(SUBJ_L); renderer.render(scene, camera);
    if (buf.width !== canvas.width || buf.height !== canvas.height) { buf.width = canvas.width; buf.height = canvas.height; }
    bctx!.clearRect(0, 0, buf.width, buf.height); bctx!.drawImage(canvas, 0, 0);
    // 2) ฉากหลังอย่างเดียว (ใช้เงาชุดเดิม → เงาตัวแบบยังตกบนฉาก)
    scene.background = bgCol; renderer.setClearColor(0x000000, 1);
    camera.layers.set(0); renderer.shadowMap.autoUpdate = false; renderer.render(scene, camera); renderer.shadowMap.autoUpdate = true;
    if (over.width !== canvas.width || over.height !== canvas.height) { over.width = canvas.width; over.height = canvas.height; }
    const c = octx!;
    c.filter = "none"; c.drawImage(canvas, 0, 0);
    if (px >= 0.6) { c.filter = `blur(${px.toFixed(1)}px)`; c.drawImage(canvas, 0, 0); }
    c.filter = spx >= 0.6 ? `blur(${spx.toFixed(1)}px)` : "none"; c.drawImage(buf, 0, 0);
    c.filter = "none";
    over.style.display = "block";
    camera.layers.set(0); camera.layers.enable(SUBJ_L);
  };
  const subjMask = (() => { const l = new T.Layers(); l.set(SUBJ_L); return l; })();
  const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };

  function update(s: StudioSetup, r: StudioResult, blur = 0, blurSubj = 0) {
    last = [s, r]; blurFrac = blur; subjFrac = blurSubj;
    const fr = framing(s);
    const aim = fr.aim;
    const wb = r.wbRgb, ex = r.exposure;
    // ฉาก
    const BD = backdropOf(s);
    const outdoor = s.location === "outdoor";
    wall.visible = !outdoor;
    scene.background = outdoor ? rgbColor(s.sun.sky === "overcast" ? [196, 204, 212] : [168, 206, 238]).multiplyScalar(Math.max(0.75, Math.min(1.2, 0.7 + r.bgE * 0.5))) : null;
    if (outdoor) {
      sweepMat.color.copy(rgbColor([88, 122, 58])); wallMat.map = null;
    } else if (BD.cyc && !BD.pattern) {
      sweepMat.color.copy(rgbColor(BD.rgb)); wallMat.color.copy(sweepMat.color); wallMat.map = null;
    } else if (BD.cyc) {                                   // ไล่เทา: ผนังมีลาย พื้นสีกลาง
      sweepMat.color.copy(rgbColor([70, 70, 70])); wallMat.color.setRGB(1, 1, 1); wallMat.map = wallTexture(BD.pattern!);
    } else {                                               // ผนังลาย + พื้นปูน
      sweepMat.color.copy(rgbColor([118, 115, 110])); wallMat.color.setRGB(1, 1, 1); wallMat.map = wallTexture(BD.pattern!);
    }
    wallMat.needsUpdate = true;
    cove.visible = BD.cyc && !outdoor;
    cove.position.set(0, CYC_R, -s.bgDist + CYC_R);
    wall.position.z = -s.bgDist;
    if (wallCyc !== BD.cyc) {                              // ฉากโค้ง: ผนังเริ่มเหนือโค้ง
      wallCyc = BD.cyc; wall.geometry.dispose(); wall.geometry = new T.PlaneGeometry(14, BD.cyc ? 7 - CYC_R : 7);
      wall.position.y = BD.cyc ? CYC_R + (7 - CYC_R) / 2 : 3.5;
    }
    // ตัวแบบ
    const person = s.subject !== "bag";
    if (person) loadWoman();
    const useWoman = person && womanState === "ready";
    const pm = !person && s.bag.model ? s.bag.model : null;
    if (pm) loadProdModel(pm.ref);
    const prod = pm && prodModels.get(pm.ref)?.state === "ready" ? prodModels.get(pm.ref)!.obj : null;
    const sk = useWoman ? "woman" : prod ? JSON.stringify(["model", pm!.ref, pm!.h]) : JSON.stringify([person || { ...s.bag, model: null }, s.skin]);
    if (sk !== subjectKey) {
      if (subject) { scene.remove(subject); if (subject !== woman && !subject.userData.shared) disposeTree(subject); }
      subject = useWoman ? woman : prod ? buildProdModel(s, prod) : person ? buildPerson(s) : buildBag(s);
      subject.traverse((o: any) => o.layers.set(SUBJ_L));
      scene.add(subject); subjectKey = sk; headKey = "";
    }
    if (useWoman) tintSkin(s.skin);
    // ท่าตัวแบบ: หันทั้งตัว + หันหน้า/เงย-ก้ม
    subject.rotation.y = rad(s.pose.turn);
    if (useWoman) poseHead(s.pose.head, s.pose.nod);
    else if (subject.userData.head) { subject.userData.head.rotation.set(-rad(s.pose.nod), rad(s.pose.head), 0, "YXZ"); }
    cubeCam.position.set(aim[0], aim[1], aim[2] + (s.subject === "bag" ? 0.02 : 0.08));
    // คนเพิ่ม + พร็อพ
    const ex2 = s.extras ?? [];
    const ck = JSON.stringify([ex2, womanState, ex2.map((e) => (e.model ? prodModels.get(e.model.ref)?.state ?? "" : "")), s.skin]);
    if (ck !== castKey) {
      castKey = ck;
      while (cast.children.length) { const c = cast.children.pop(); if (!c.userData.shared) disposeTree(c); }
      for (const e of ex2) cast.add(buildExtra(s, e));
    }
    // กล้อง: เลนส์ (ฟูลเฟรม สูง 24 มม.) → มุมรับภาพ · ระยะถอยให้ตัวแบบเต็มกรอบเท่าเดิม (เลนส์ยาว = ถอยไกล ฉากหลังแคบลง)
    const fov = 2 * Math.atan(12 / s.lens);
    // ล็อกระยะกล้อง (camDist) = กล้องยืนที่เดิม เปลี่ยนเลนส์แล้วตัวแบบใหญ่/เล็กลง
    const dist = s.camDist != null ? s.camDist : fr.frameH / 2 / Math.tan(fov / 2);
    camera.fov = (fov * 180) / PI;
    const t = fr.target;
    const cp = posAround(t, s.camA, s.camH, dist);
    camera.position.set(cp[0], Math.max(0.04, cp[1]), cp[2]);
    camera.lookAt(t[0], t[1], t[2]);
    camera.near = Math.max(0.03, dist * 0.05); camera.far = dist + 30;
    camera.updateProjectionMatrix();
    // ไฟห้อง/แสงสะท้อนรอบห้อง
    const amb = [0, 1, 2].map((j) => 1 / Math.max(0.02, lin(wb[j])) * lin(255));
    ambient.color.setRGB(amb[0], amb[1], amb[2]);
    ambient.intensity = r.fillFloor * ex * PI;
    // แดด + ฟ้า (กลางแจ้ง)
    const sunR = r.lights.find((l) => l.id === SUN_ID);
    if (sunR && r.sun) {
      const sp = posAround(aim, r.sun.az, r.sun.el, 12);
      sunDL.position.set(...sp); sunDL.target.position.set(aim[0], aim[1], aim[2]);
      const tt = lightTint(sunR.rgb, wb); sunDL.color.setRGB(tt[0], tt[1], tt[2]);
      sunDL.intensity = (sunR.blocked ? sunR.e / 0.06 : sunR.e) * ex * PI;   // flag บังด้วยรูปทรงจริง
      sunDL.shadow.radius = 1 + sunR.soft * 16;
    } else sunDL.intensity = 0;
    if (r.sky) {
      const tt = lightTint(r.sky.rgb, wb); skyHemi.color.setRGB(tt[0], tt[1], tt[2]);
      skyHemi.intensity = r.sky.e * ex * PI * 0.9;
    } else skyHemi.intensity = 0;

    // ไฟ: เรียงตามความแรง → 4 ดวงแรงสุดมีเงา (กันการ์ดจอมือถือเกินขีด)
    const lights = s.items.filter((i): i is StudioLight => i.kind === "light");
    const res = new Map(r.lights.map((l) => [l.id, l]));
    const rank = [...lights].sort((a, b) => (res.get(b.id)?.e ?? 0) - (res.get(a.id)?.e ?? 0)).map((l) => l.id);
    const alive = new Set(lights.filter((l) => res.has(l.id)).map((l) => l.id));   // แฟลชที่พักไว้ (วิดีโอ) = ถอดไฟออก
    for (const [id, rg] of rigs) if (!alive.has(id)) {
      scene.remove(rg.spot, rg.spot.target, rg.panel, ...rg.subs); rg.spot.shadow.map?.dispose?.(); rg.panel.geometry.dispose(); rg.panel.material.dispose(); rigs.delete(id);
    }
    for (const l of lights) {
      const lr = res.get(l.id); if (!lr) continue;
      const key = l.type === "window" && l.mod !== "diff" ? "window" : fitMod(l.type, l.mod);
      const M = modSpec(l);
      let rg = rigs.get(l.id);
      const shapeKey = `${l.type}:${key}`;
      if (!rg) {
        const spot = new T.SpotLight(0xffffff, 1, 0, PI / 4, 0.5, 2);
        spot.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
        spot.shadow.bias = -0.0008; spot.shadow.normalBias = 0.02;
        spot.shadow.camera.near = 0.1; spot.shadow.camera.far = 20;
        scene.add(spot, spot.target);
        const subs = [0, 1].map(() => { const p = new T.PointLight(0xffffff, 0, 0, 2); scene.add(p); return p; });
        const pm = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
        panelMatCache.push(pm);
        const panel = new T.Mesh(panelGeometry(l), pm); panel.layers.set(1); scene.add(panel);
        rg = { spot, subs, panel, shapeKey }; rigs.set(l.id, rg);
      } else if (rg.shapeKey !== shapeKey) {
        rg.panel.geometry.dispose(); rg.panel.geometry = panelGeometry(l); rg.shapeKey = shapeKey;
      }
      const d = Math.max(0.3, l.d);
      const pos = posAround(aim, l.a, l.h, d);
      const tint = lightTint(lr.rgb, wb);
      // flag บังด้วยรูปทรงจริงในภาพ 3D (ไม่หักซ้ำ) · เอียงหัวไฟ: ลำแสงของสปอตไลต์จางที่ขอบเอง (ไม่หัก beam ซ้ำ)
      // ไฟส่องฉาก: หันไปที่ฉากหลัง · ความแรงตั้งให้แสงบนฉาก = ค่าเดียวกับตัวคำนวณ (ตัวแบบอยู่นอกลำเอง)
      const bgAim = l.aim === "bg" && s.location !== "outdoor";
      const tgt: [number, number, number] = bgAim ? [0, Math.max(0.3, aim[1] * 0.85), -s.bgDist] : [aim[0], aim[1], aim[2]];
      const eU = (lr.blocked ? lr.e / 0.06 : lr.e) / Math.max(0.05, lr.beam ?? 1);
      const dT = Math.hypot(tgt[0] - pos[0], tgt[1] - pos[1], tgt[2] - pos[2]);
      const I = bgAim ? lr.bgE * ex * dT * dT * PI : eU * ex * d * d * PI;   // ความแรงที่ทำให้ ณ ตัวแบบ = ค่าเดียวกับจอ 2D
      const softSplit = lr.soft > 0.22 ? Math.min(0.6, lr.soft * 0.7) : 0;
      rg.spot.color.setRGB(tint[0], tint[1], tint[2]);
      rg.spot.intensity = I * (1 - softSplit);
      rg.spot.position.set(...pos);
      // เอียงหัวไฟ: เลื่อนจุดเล็งขึ้น/ลงจากตัวแบบ
      const tiltOff = bgAim ? 0 : Math.hypot(aim[0] - pos[0], aim[1] - pos[1], aim[2] - pos[2]) * Math.tan(rad(l.tilt ?? 0));
      rg.spot.target.position.set(tgt[0], tgt[1] + tiltOff, tgt[2]);
      rg.spot.angle = Math.min(rad(80), rad(M.spread));
      rg.spot.penumbra = key === "snoot" ? 0.25 : key === "grid" || key === "barn" ? 0.45 : 0.8;
      const shadowOn = rank.indexOf(l.id) < MAX_SHADOWS;
      rg.spot.castShadow = shadowOn;
      rg.spot.shadow.radius = 1 + lr.soft * 14;
      // แหล่งแสงใหญ่: แบ่งแสงไป 2 จุดที่ขอบตัวปรับแสง → เงาไล่นุ่ม แสงห่อรอบตัวแบบ
      const to = new T.Vector3(tgt[0] - pos[0], tgt[1] - pos[1], tgt[2] - pos[2]).normalize();
      const vertical = M.shape === "rect" || M.shape === "strip" || M.shape === "window";
      const up = new T.Vector3(0, 1, 0);
      const side = new T.Vector3().crossVectors(to, up).normalize();
      const axis = vertical ? new T.Vector3().crossVectors(side, to).normalize() : side;
      const half = (M.shape === "strip" ? M.size : M.size * 0.55) * 0.5;
      rg.subs.forEach((p: any, i: number) => {
        const sg = i ? 1 : -1;
        p.position.set(pos[0] + axis.x * half * sg, pos[1] + axis.y * half * sg, pos[2] + axis.z * half * sg);
        p.color.setRGB(tint[0], tint[1], tint[2]);
        p.intensity = bgAim ? 0 : ((I * softSplit) / 2) * (lr.beam ?? 1);   // จุดข้างไม่มีทิศ — ไฟส่องฉากไม่ใช้ (กันโดนตัวแบบ)   // จุดข้าง (ไม่มีทิศ) ใช้แสงที่ถึงตัวแบบจริง
      });
      // ตัวปรับแสง (เห็นในแววตา/ผิวเงา): หันหน้าเข้าหาตัวแบบ · สว่างตามความแรง
      rg.panel.position.set(...pos); rg.panel.lookAt(tgt[0], tgt[1] + tiltOff, tgt[2]);
      const glow = Math.min(1, 0.35 + eU * ex * 0.9) * (lr.blocked ? 0.5 : 1);
      const mx = Math.max(...tint);
      rg.panel.material.color.setRGB((tint[0] / mx) * glow, (tint[1] / mx) * glow, (tint[2] / mx) * glow);
    }

    // รีเฟล็ก / V-flat / flag
    while (extras.children.length) { const c = extras.children.pop(); disposeTree(c); }
    let bi = 0;
    for (const it of s.items) {
      if (it.kind === "light") continue;
      const p = posAround(aim, it.a, it.kind === "flag" ? 0 : -5, it.d);
      if (it.kind === "scrim") {
        // สกริม: ผ้าขาวโปร่ง (แดดสูง = ขึงเหนือหัว) · ความนุ่มของเงาคิดไว้แล้วในตัวคำนวณ → วาดให้เห็นในแววตาเท่านั้น
        const sc = new T.Mesh(new T.PlaneGeometry(1.2, 1.2), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: T.DoubleSide }));
        const over = (r.sun?.el ?? 0) > 50;
        sc.position.set(over ? aim[0] : p[0], over ? aim[1] + 0.75 : p[1] + 0.3, over ? aim[2] : p[2]);
        if (over) sc.rotation.x = -PI / 2; else sc.lookAt(aim[0], sc.position.y, aim[2]);
        sc.layers.set(1); extras.add(sc);
        continue;
      }
      if (it.kind === "flag") {
        // แผ่นบัง: กล้องมองไม่เห็น (ไม่วาดสี) แต่บังแสงจริง
        const f = new T.Mesh(new T.PlaneGeometry(0.6, s.subject === "bag" ? 0.9 : 1.6), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide }));
        f.position.set(p[0], s.subject === "bag" ? 0.45 : aim[1] - 0.2, p[2]); f.lookAt(aim[0], f.position.y, aim[2]); f.castShadow = true; extras.add(f);
        continue;
      }
      const C = CONTROLS[it.kind];
      const isV = it.kind === "vflat";
      const panel = new T.Mesh(isV ? new T.PlaneGeometry(1, 2) : new T.CircleGeometry(0.5, 32),
        new T.MeshBasicMaterial({ color: isV ? 0x000000 : rgbColor(C.k ? kelvinRgb(C.k) : [255, 255, 255]).multiplyScalar(it.kind === "refl-silver" ? 0.75 : 0.45), side: T.DoubleSide }));
      panel.position.set(p[0], isV ? Math.max(1, aim[1]) : p[1], p[2]); panel.lookAt(aim[0], panel.position.y, aim[2]); panel.layers.set(1); extras.add(panel);
      if (!isV) {
        const b = r.bounce[bi++];
        if (b && b.e > 0) {
          const dl = new T.DirectionalLight(0xffffff, b.e * ex * PI);
          const tt = lightTint(b.rgb, wb); dl.color.setRGB(tt[0], tt[1], tt[2]);
          dl.position.set(p[0], p[1], p[2]); dl.target.position.set(aim[0], aim[1], aim[2]);
          extras.add(dl, dl.target);
        }
      }
    }
    schedule();
  }

  function resize() {
    const w = box.clientWidth || 400;
    renderer.setSize(w, Math.round((w * 3) / 4), false);
    camera.aspect = 4 / 3; camera.updateProjectionMatrix();
    schedule();
  }

  function dispose() {
    if (raf) cancelAnimationFrame(raf);
    disposed = true;
    over.remove();
    if (woman && subject !== woman) disposeTree(woman);
    canvas.removeEventListener("webglcontextlost", onCtxLost);
    for (const rg of rigs.values()) { rg.spot.shadow.map?.dispose?.(); rg.panel.geometry.dispose(); }
    panelMatCache.forEach((m) => m.dispose());
    prodModels.forEach((p) => { if (p.obj) disposeTree(p.obj); });
    disposeTree(scene);
    texCache.forEach((t) => t.dispose());
    cubeRT.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
  }

  /** วาดเดี๋ยวนี้แล้วคัดลอกภาพ (เครื่องมือจำภาพ/เตือนแสง/วัดแสง) — ต้องอ่านทันทีหลังวาด ไม่งั้นภาพ WebGL ถูกล้าง */
  function capture(): HTMLCanvasElement {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    draw();
    const src = over.style.display === "block" ? over : canvas;
    const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
    c.getContext("2d")!.drawImage(src, 0, 0);
    return c;
  }
  resize();
  return { update, resize, dispose, capture };
}

/** มีการ์ดจอ 3D ไหม (ไม่ได้ = ใช้จอ 2D) */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

export function Studio3D({ s, r, blur = 0, blurSubj = 0, onReady, onFail, captureRef }: { s: StudioSetup; r: StudioResult; blur?: number; blurSubj?: number; onReady?: () => void; onFail: () => void; captureRef?: { current: (() => HTMLCanvasElement | null) | null } }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const latest = useRef({ s, r, blur, blurSubj });
  latest.current = { s, r, blur, blurSubj };
  const cbs = useRef({ onReady, onFail });
  cbs.current = { onReady, onFail };

  useEffect(() => {
    let alive = true; let ro: ResizeObserver | null = null;
    loadThree().then((T) => {
      if (!alive || !canvasRef.current || !boxRef.current) return;
      let st: Stage;
      try { st = createStage(T, canvasRef.current, boxRef.current, () => cbs.current.onFail()); }
      catch { cbs.current.onFail(); return; }
      stageRef.current = st;
      st.update(latest.current.s, latest.current.r, latest.current.blur, latest.current.blurSubj);
      ro = new ResizeObserver(() => st.resize()); ro.observe(boxRef.current);
      requestAnimationFrame(() => alive && cbs.current.onReady?.());
    }).catch(() => alive && cbs.current.onFail());
    return () => { alive = false; ro?.disconnect(); stageRef.current?.dispose(); stageRef.current = null; };
  }, []);

  useEffect(() => { stageRef.current?.update(s, r, blur, blurSubj); }, [s, r, blur, blurSubj]);
  useEffect(() => {
    if (!captureRef) return;
    captureRef.current = () => { const st = stageRef.current; if (!st) return null; st.update(latest.current.s, latest.current.r, latest.current.blur, latest.current.blurSubj); return st.capture(); };
    return () => { captureRef.current = null; };
  }, [captureRef]);

  return (
    <div ref={boxRef} className="relative w-full overflow-hidden rounded-lg bg-slate-900">
      <canvas ref={canvasRef} className="block h-auto w-full" style={{ aspectRatio: "4 / 3" }} role="img" aria-label={tr("ภาพจากกล้องแบบ 3 มิติ", "3D camera view")} />
      {s.subject !== "bag" && (
        <a href="https://sketchfab.com/3d-models/scifi-girl-v01-96340701c2ed4d37851c7d9109eee9c0" target="_blank" rel="noopener noreferrer"
          className="absolute bottom-1 left-1.5 z-10 rounded bg-black/40 px-1.5 py-0.5 text-[10px] leading-tight text-white/75 hover:text-white">
          {tr("หุ่น: Scifi Girl v.01 โดย patrix · CC BY-NC-SA 4.0 (ดัดแปลง)", "Model: Scifi Girl v.01 by patrix · CC BY-NC-SA 4.0 (modified)")}
        </a>
      )}
    </div>
  );
}
