"use client";
/**
 * 🎬 จอกล้อง 3D ของ "โหมดวางแผนถ่ายหนัง" (เจ้าของเลือก 2026-12-16)
 *   ฉากสร้างจากผัง (lib/film-plan): ผังห้อง ผนังมีช่องประตู/หน้าต่าง · พื้นตามชนิด · นักแสดง/เฟอร์นิเจอร์ = รูปทรงที่สร้างเอง (ไม่ติดลิขสิทธิ์)
 *   ไฟแต่ละดวง = สปอตไลต์ + ขาตั้งที่กล้องมองเห็นได้จริง (ใช้ดูว่าขาตั้งติดเฟรมไหม) · กล้องตัวอื่นก็มองเห็นกัน
 *   แดด = แสงขนานจากทิศ/มุมสูงตามเวลา ลอดเข้าทางหน้าต่าง (เพดานล่องหนแต่บังแดด) · แสงฟ้าที่ลอดหน้าต่าง = ไฟจุดที่หน้าต่าง
 *   ความสว่างของภาพ = ผลจากตัวคำนวณแสง (exposure ใน lib/film-plan) → ตั้งค่ากล้องผิด ภาพก็มืด/สว่างเกินจริง
 *   ใช้ซ้ำ: ตัวโหลด 3D (lib/three-loader) · โมเดลจากคลังโมเดล 3D กลาง (signRefs) · สีไฟเคลวิน (lib/studio-light)
 *   วาดเฉพาะตอนสั่ง (ไม่วนวาดตลอด) · snapshot() ใช้ทำภาพสตอรี่บอร์ด
 */
import { useEffect, useRef } from "react";
import { loadGltfLoader, loadThree, type Three } from "@/lib/three-loader";
import { signRefs } from "@/components/model-library/shared";
import { SKIN, kelvinRgb } from "@/lib/studio-light";
import { PROPS, TODS, aspectRatio, camFov, exposure, isMoving, openingSpan, planBounds, rad, type FilmActor, type FilmCam, type FilmLight, type FilmPlan, type FilmProp } from "@/lib/film-plan";

export type FilmStage = {
  render: (p: FilmPlan, camId: string | null, t: number) => void;
  snapshot: (p: FilmPlan, camId: string, t: number, w?: number) => string | null;
  dispose: () => void;
};

function createFilmStage(T: Three, canvas: HTMLCanvasElement, box: HTMLDivElement, onLost: () => void): FilmStage {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.physicallyCorrectLights = true;
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const mobile = window.matchMedia?.("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  const lost = (e: Event) => { e.preventDefault(); onLost(); };
  canvas.addEventListener("webglcontextlost", lost);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 16 / 9, 0.05, 120);
  const srgb = (h: string | number) => new T.Color(h).convertSRGBToLinear();
  const kcol = (k: number) => { const [r, g, b] = kelvinRgb(k); return new T.Color(r / 255, g / 255, b / 255).convertSRGBToLinear(); };
  const mat = (c: string, rough = 0.8, extra: Record<string, unknown> = {}) => new T.MeshStandardMaterial({ color: srgb(c), roughness: rough, metalness: 0, ...extra });
  const mesh = (g: any, m: any, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };
  const boxM = (w: number, h: number, d: number, m: any, x = 0, y = 0, z = 0) => mesh(new T.BoxGeometry(w, h, d), m, x, y + h / 2, z);
  const disposeTree = (o: any) => o.traverse((c: any) => { if (c.userData?.shared) return; c.geometry?.dispose?.(); (Array.isArray(c.material) ? c.material : c.material ? [c.material] : []).forEach((m: any) => { m.map?.dispose?.(); m.dispose?.(); }); });

  // ── แสงรวม: ฟ้า/ไฟห้อง (ครึ่งทรงกลม) + แดด + แสงสะท้อนเบา ๆ ไม่ให้เงาดำสนิท
  const hemi = new T.HemisphereLight(0xffffff, 0x8a7a66, 0); scene.add(hemi);
  const bounce = new T.AmbientLight(0xffffff, 0); scene.add(bounce);
  const sun = new T.DirectionalLight(0xffffff, 0); sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // ── ห้อง (สร้างใหม่เมื่อผนัง/ประตู/หน้าต่าง/สีเปลี่ยน)
  const room = new T.Group(); scene.add(room); let roomKey = "";
  const floorTex = new Map<string, any>();
  function floorTexture(kind: FilmPlan["floor"]) {
    const hit = floorTex.get(kind); if (hit) return hit;
    const c = document.createElement("canvas"); c.width = 256; c.height = 256; const g = c.getContext("2d")!;
    let r0 = 11; const rand = () => ((r0 = (r0 * 16807) % 2147483647) / 2147483647);
    if (kind === "wood") { for (let y = 0; y < 256; y += 32) for (let x = -(y / 32 % 2) * 64; x < 256; x += 128) { const v = 0.85 + rand() * 0.25; g.fillStyle = `rgb(${Math.round(160 * v)},${Math.round(116 * v)},${Math.round(78 * v)})`; g.fillRect(x + 1, y + 1, 126, 30); } }
    else if (kind === "tile") { g.fillStyle = "#cfcac2"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#e9e5df"; for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) g.fillRect(x + 2, y + 2, 60, 60); }
    else if (kind === "concrete") { g.fillStyle = "#9a958e"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1500; i++) { const v = rand(); g.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.15})` : `rgba(0,0,0,${v * 0.12})`; g.fillRect(rand() * 256, rand() * 256, 3, 3); } }
    else { g.fillStyle = "#7c6f63"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${rand() * 0.08})`; g.fillRect(rand() * 256, rand() * 256, 2, 2); } }
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
    floorTex.set(kind, t); return t;
  }
  let ceiling: any = null;
  function buildRoom(p: FilmPlan) {
    const key = JSON.stringify([p.walls, p.openings, p.wallH, p.wallColor, p.floor]);
    if (key === roomKey) return; roomKey = key;
    room.children.slice().forEach((c: any) => { room.remove(c); disposeTree(c); });
    const b = planBounds(p), W = Math.max(12, b.x1 - b.x0 + 10), D = Math.max(12, b.y1 - b.y0 + 10);
    const tex = floorTexture(p.floor).clone(); tex.needsUpdate = true; tex.repeat.set(W / 2, D / 2);
    const floor = new T.Mesh(new T.PlaneGeometry(W, D), new T.MeshStandardMaterial({ map: tex, roughness: p.floor === "tile" ? 0.35 : 0.8 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set((b.x0 + b.x1) / 2, 0, (b.y0 + b.y1) / 2); floor.receiveShadow = true; room.add(floor);
    const wm = mat(p.wallColor, 0.9), trim = mat("#f4f1ea", 0.6), glass = new T.MeshStandardMaterial({ color: srgb("#bcd6ea"), roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false });
    const H = p.wallH, TH = 0.12;
    for (const w of p.walls) {
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); if (L < 0.05) continue;
      const g = new T.Group(); g.position.set(w.a.x, 0, w.a.y); g.rotation.y = -Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x); room.add(g);
      const ops = p.openings.filter((o) => o.wall === w.id).map((o) => ({ o, u0: Math.max(0, o.t * L - o.w / 2), u1: Math.min(L, o.t * L + o.w / 2) })).sort((x, y) => x.u0 - y.u0);
      const piece = (u0: number, u1: number, y0: number, y1: number, m = wm) => { if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return; g.add(boxM(u1 - u0, y1 - y0, TH, m, (u0 + u1) / 2, y0, 0)); };
      let u = 0;
      for (const { o, u0, u1 } of ops) {
        piece(u, u0, 0, H);
        if (o.kind === "door") { piece(u0, u1, 2.05, H); g.add(boxM(u1 - u0 + 0.08, 0.06, TH + 0.04, trim, (u0 + u1) / 2, 2.05, 0)); }
        else { piece(u0, u1, 0, 0.9); piece(u0, u1, 2.1, H); const gl = new T.Mesh(new T.PlaneGeometry(u1 - u0, 1.2), glass); gl.position.set((u0 + u1) / 2, 1.5, 0); g.add(gl); g.add(boxM(u1 - u0 + 0.06, 0.04, TH + 0.08, trim, (u0 + u1) / 2, 0.88, 0)); }
        u = Math.max(u, u1);
      }
      piece(u, L, 0, H);
    }
    // เพดานล่องหน: กล้องไม่เห็น แต่บังแดด (แดดเข้าได้แค่ทางหน้าต่าง)
    if (p.walls.length >= 3) {
      ceiling = new T.Mesh(new T.PlaneGeometry(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide }));
      ceiling.rotation.x = Math.PI / 2; ceiling.position.set((b.x0 + b.x1) / 2, H + 0.01, (b.y0 + b.y1) / 2); ceiling.castShadow = true; room.add(ceiling);
    } else ceiling = null;
    Object.assign(sun.shadow.camera, { left: -(W / 2), right: W / 2, top: D / 2, bottom: -(D / 2), near: 0.5, far: 80 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  // ── นักแสดง (หุ่นสร้างเอง · ขาแกว่งตอนเดิน · นั่งได้)
  type Cached = { key: string; obj: any };
  const actors = new Map<string, Cached>(); const actorG = new T.Group(); scene.add(actorG);
  function buildActor(a: FilmActor) {
    const g = new T.Group(); const body = new T.Group(); g.add(body);
    const skin = mat(`rgb(${SKIN[a.skin].join(",")})`, 0.55), top = mat(a.outfit, 0.85), pants = mat(a.look === "woman" ? "#3a3f4a" : "#2d3440", 0.9), hair = mat("#2a1d16", 0.5);
    const kid = a.look === "child", fem = a.look === "woman";
    const hip = 0.92, shW = fem ? 0.17 : 0.2;
    const legs: any[] = [];
    for (const sx of [-1, 1]) {
      const pivot = new T.Group(); pivot.position.set(sx * 0.09, hip, 0); body.add(pivot); legs.push(pivot);
      pivot.add(mesh(new T.CylinderGeometry(0.07, 0.055, hip - 0.05, 14), pants, 0, -(hip - 0.05) / 2, 0));
      pivot.add(mesh(new T.BoxGeometry(0.1, 0.07, 0.25), mat("#222", 0.6), 0, -hip + 0.035, 0.05));
    }
    const torsoH = 0.56;
    const torso = mesh(new T.CylinderGeometry(shW, fem ? 0.16 : 0.15, torsoH, 20), top, 0, hip + torsoH / 2, 0); torso.scale.z = 0.62; body.add(torso);
    const arms: any[] = [];
    for (const sx of [-1, 1]) {
      const pivot = new T.Group(); pivot.position.set(sx * (shW + 0.04), hip + torsoH - 0.04, 0); body.add(pivot); arms.push(pivot);
      pivot.add(mesh(new T.CylinderGeometry(0.045, 0.035, 0.58, 12), top, 0, -0.29, 0));
      pivot.add(mesh(new T.SphereGeometry(0.04, 12, 10), skin, 0, -0.6, 0));
    }
    body.add(mesh(new T.CylinderGeometry(0.05, 0.055, 0.1, 12), skin, 0, hip + torsoH + 0.04, 0));
    const head = mesh(new T.SphereGeometry(0.11, 24, 18), skin, 0, hip + torsoH + 0.2, 0); head.scale.set(0.82, 1, 0.92); body.add(head);
    body.add(mesh(new T.SphereGeometry(0.02, 10, 8), skin, 0, hip + torsoH + 0.19, 0.1));   // จมูก = บอกทิศหน้า
    const cap = mesh(new T.SphereGeometry(0.115, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, hip + torsoH + 0.215, -0.01); cap.scale.set(0.86, 1, 0.96); body.add(cap);
    if (fem) body.add(boxM(0.2, 0.3, 0.07, hair, 0, hip + torsoH - 0.04, -0.08));
    const k = a.h / (kid ? 1.62 : 1.72);
    body.scale.setScalar(k);
    g.userData = { legs, arms, body, k, hip };
    return g;
  }
  // ── ของในฉาก (รูปทรงสร้างเอง + โมเดลจากคลัง)
  const props = new Map<string, Cached>(); const propG = new T.Group(); scene.add(propG);
  const lib = new Map<string, { state: "loading" | "ready" | "failed"; obj: any }>();
  let lastArgs: [FilmPlan, string | null, number] | null = null;
  function loadModel(ref: string) {
    if (lib.has(ref)) return;
    lib.set(ref, { state: "loading", obj: null });
    void signRefs([ref]).then((m) => { const url = m[ref]; if (!url) throw new Error("no url"); return loadGltfLoader().then((TT) => new Promise<any>((res, rej) => new TT.GLTFLoader().load(url, res, undefined, rej))); })
      .then((gl: any) => { gl.scene.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); lib.set(ref, { state: "ready", obj: gl.scene }); props.forEach((c) => { c.key = ""; }); if (lastArgs) draw(...lastArgs); })
      .catch(() => lib.set(ref, { state: "failed", obj: null }));
  }
  function buildProp(o: FilmProp) {
    const g = new T.Group(); const S = PROPS[o.kind]; const m = mat(o.color ?? S.color, 0.75);
    const { w, d, h } = S; const dark = mat("#2a2a2a", 0.5), white = mat("#efefef", 0.5);
    const legs4 = (lw: number, ld: number, lh: number, lm = m) => { for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(boxM(0.05, lh, 0.05, lm, x * (lw / 2 - 0.05), 0, z * (ld / 2 - 0.05))); };
    switch (o.kind) {
      case "sofa": g.add(boxM(w, 0.42, d, m)); g.add(boxM(w, 0.45, 0.2, m, 0, 0.42, -d / 2 + 0.1)); g.add(boxM(0.18, 0.22, d, m, -w / 2 + 0.09, 0.42)); g.add(boxM(0.18, 0.22, d, m, w / 2 - 0.09, 0.42)); break;
      case "armchair": g.add(boxM(w, 0.42, d, m)); g.add(boxM(w, 0.45, 0.18, m, 0, 0.42, -d / 2 + 0.09)); g.add(boxM(0.15, 0.2, d, m, -w / 2 + 0.075, 0.42)); g.add(boxM(0.15, 0.2, d, m, w / 2 - 0.075, 0.42)); break;
      case "chair": g.add(boxM(w, 0.04, d, m, 0, 0.45)); g.add(boxM(w, 0.45, 0.04, m, 0, 0.49, -d / 2 + 0.02)); legs4(w, d, 0.45); break;
      case "table": case "desk": case "coffee": g.add(boxM(w, 0.04, d, m, 0, h - 0.04)); legs4(w, d, h - 0.04); break;
      case "bed": g.add(boxM(w, 0.35, d, mat("#8a6a4a", 0.7))); g.add(boxM(w - 0.06, 0.2, d - 0.1, m, 0, 0.35, 0.03)); g.add(boxM(w, 0.9, 0.08, mat("#8a6a4a", 0.7), 0, 0, -d / 2 + 0.04)); g.add(boxM(0.5, 0.1, 0.32, white, -0.35, 0.55, -d / 2 + 0.3)); g.add(boxM(0.5, 0.1, 0.32, white, 0.35, 0.55, -d / 2 + 0.3)); break;
      case "shelf": { g.add(boxM(w, h, 0.03, m, 0, 0, -d / 2 + 0.015)); for (const sx of [-1, 1]) g.add(boxM(0.03, h, d, m, sx * (w / 2 - 0.015))); for (let i = 0; i < 5; i++) g.add(boxM(w, 0.03, d, m, 0, i * (h / 4.6))); const bm = [mat("#b5262b"), mat("#2f4a6b"), mat("#c08a3e"), mat("#2f6b4f")]; for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) g.add(boxM(0.05, 0.26, d * 0.8, bm[(i + j) % 4], -w / 2 + 0.1 + j * 0.08, i * (h / 4.6) + 0.03)); break; }
      case "tvstand": g.add(boxM(w, 0.5, d, m)); g.add(boxM(w * 0.75, 0.7, 0.05, dark, 0, 0.55, 0)); break;
      case "rug": g.add(boxM(w, 0.015, d, m)); break;
      case "counter": g.add(boxM(w, h - 0.04, d, m)); g.add(boxM(w, 0.04, d + 0.03, mat("#6f6a64", 0.3), 0, h - 0.04)); break;
      case "fridge": g.add(boxM(w, h, d, m, 0, 0, 0)); g.add(boxM(0.03, 0.4, 0.03, dark, w / 2 - 0.08, 1.1, d / 2 + 0.02)); break;
      case "plant": g.add(mesh(new T.CylinderGeometry(0.16, 0.12, 0.35, 16), mat("#b07a52", 0.8), 0, 0.175, 0)); { const f = mesh(new T.SphereGeometry(0.32, 16, 12), m, 0, 0.85, 0); f.scale.y = 1.4; g.add(f); } break;
      case "lamp": g.add(mesh(new T.CylinderGeometry(0.15, 0.15, 0.03, 16), dark, 0, 0.015, 0)); g.add(mesh(new T.CylinderGeometry(0.015, 0.015, h - 0.3, 8), dark, 0, (h - 0.3) / 2, 0)); g.add(mesh(new T.CylinderGeometry(0.12, 0.2, 0.3, 16, 1, true), mat(S.color, 0.9, { side: T.DoubleSide, emissive: srgb("#ffd9a0"), emissiveIntensity: 120 }), 0, h - 0.15, 0)); break;
      case "laptop": g.add(boxM(w, 0.015, d, m)); { const s = boxM(w, d, 0.01, dark, 0, 0, -d / 2); s.rotation.x = -0.25; g.add(s); } break;
      case "cup": g.add(mesh(new T.CylinderGeometry(0.04, 0.035, 0.1, 16), m, 0, 0.05, 0)); break;
      case "phone": g.add(boxM(w, 0.01, d, m)); break;
      case "door": g.add(boxM(w, h, d, m)); g.add(mesh(new T.SphereGeometry(0.03, 10, 8), mat("#c9a14a", 0.3), w / 2 - 0.1, 1.0, d / 2 + 0.02)); break;
      case "stand": g.add(boxM(w, h, d, m)); break;
      case "car": g.add(boxM(w, 0.75, d, m, 0, 0.3)); g.add(boxM(w - 0.1, 0.45, d * 0.55, mat("#7f93a8", 0.1), 0, 1.05, -0.1)); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const wh = mesh(new T.CylinderGeometry(0.33, 0.33, 0.22, 18), dark, x * (w / 2 - 0.05), 0.33, z * (d / 2 - 0.75)); wh.rotation.z = Math.PI / 2; g.add(wh); } break;
      case "model": {
        if (o.model) { loadModel(o.model.ref); const L = lib.get(o.model.ref);
          if (L?.state === "ready") { const inner = L.obj.clone(true); inner.traverse((c: any) => { c.userData.shared = true; }); g.add(inner); inner.updateMatrixWorld(true); const bb = new T.Box3().setFromObject(inner), sz = bb.getSize(new T.Vector3()), c = bb.getCenter(new T.Vector3()); inner.position.set(-c.x, -bb.min.y, -c.z); g.scale.setScalar(o.model.h / 100 / Math.max(1e-4, sz.y)); }
          else g.add(boxM(0.35, o.model.h / 100, 0.35, white)); }
        break;
      }
    }
    return g;
  }
  // ── ไฟ + ขาตั้ง
  type LightRig = { key: string; spot: any; gear: any };
  const rigs = new Map<string, LightRig>(); const gearG = new T.Group(); scene.add(gearG);
  function buildGear(l: FilmLight) {
    const g = new T.Group(); const metal = mat("#2b2b2b", 0.5);
    for (let i = 0; i < 3; i++) { const leg = mesh(new T.CylinderGeometry(0.012, 0.012, 0.75, 6), metal); const a = (i / 3) * Math.PI * 2; leg.position.set(Math.cos(a) * 0.22, 0.32, Math.sin(a) * 0.22); leg.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); g.add(leg); }
    const pole = mesh(new T.CylinderGeometry(0.016, 0.016, l.h, 8), metal, 0, l.h / 2, 0); g.add(pole);
    const head = new T.Group(); head.position.y = l.h; g.add(head);
    const glow = new T.MeshStandardMaterial({ color: kcol(l.k), emissive: kcol(l.k), emissiveIntensity: 200 + l.power * 4 });   // ภาพตั้งค่าแสงตามลักซ์จริง (คูณน้อยมาก) → หน้าไฟต้องแรงถึงจะเห็นสว่าง
    if (l.type === "tube") head.add(mesh(new T.CylinderGeometry(0.03, 0.03, 1.2, 10), glow));
    else if (l.soft) { const sb = mesh(new T.BoxGeometry(0.7, 0.7, 0.35), mat("#1c1c1c", 0.7)); head.add(sb); const face = mesh(new T.PlaneGeometry(0.66, 0.66), glow, 0, 0, 0.18); head.add(face); }
    else { head.add(mesh(new T.BoxGeometry(0.2, 0.2, 0.3), mat("#1c1c1c", 0.5))); head.add(mesh(new T.CircleGeometry(0.08, 16), glow, 0, 0, 0.151)); }
    g.traverse((c: any) => { c.castShadow = false; });
    g.userData.head = head;
    return g;
  }
  // ── กล้องตัวอื่น (มองเห็นได้ในเฟรม)
  const camG = new T.Group(); scene.add(camG); let camKey = "";
  function buildCams(p: FilmPlan, active: string | null) {
    const key = JSON.stringify([p.cams.map((c) => [c.id, c.x, c.y, c.h, c.pan, c.tilt, c.rig]), active]);
    if (key === camKey) return; camKey = key;
    camG.children.slice().forEach((c: any) => { camG.remove(c); disposeTree(c); });
    const body = mat("#111", 0.4), metal = mat("#3a3a3a", 0.5);
    for (const c of p.cams) {
      if (c.id === active) continue;
      const g = new T.Group(); g.position.set(c.x, 0, c.y); camG.add(g);
      if (c.rig !== "handheld" && c.rig !== "gimbal") { g.add(mesh(new T.CylinderGeometry(0.02, 0.02, c.h, 8), metal, 0, c.h / 2, 0)); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; const leg = mesh(new T.CylinderGeometry(0.012, 0.012, c.h * 0.9, 6), metal, Math.cos(a) * 0.25, c.h * 0.42, Math.sin(a) * 0.25); leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); g.add(leg); } }
      const head = new T.Group(); head.position.y = c.h; head.rotation.y = rad(90 - c.pan); g.add(head);
      head.add(mesh(new T.BoxGeometry(0.14, 0.12, 0.2), body)); const lens = mesh(new T.CylinderGeometry(0.04, 0.04, 0.14, 12), body, 0, 0, 0.16); lens.rotation.x = Math.PI / 2; head.add(lens);
    }
  }

  let lastSize = "";
  function size(p: FilmPlan, forceW?: number) {
    const ar = aspectRatio(p.video.aspect);
    const w = forceW ?? Math.max(160, box.clientWidth), h = Math.round(w / ar);
    const k = `${w}x${h}`;
    if (k !== lastSize || forceW) { renderer.setSize(w, h, false); lastSize = forceW ? "" : k; }
    camera.aspect = ar;
  }
  function draw(p0: FilmPlan, camId: string | null, t: number) {
    const p = p0;   // ผู้เรียกส่งฉาก ณ เวลา t มาแล้ว (planAt)
    buildRoom(p);
    const tod = TODS[p.tod];
    scene.background = srgb(tod.sky);
    // นักแสดง
    const aliveA = new Set<string>();
    for (const a of p.actors) {
      aliveA.add(a.id);
      const key = JSON.stringify([a.look, a.outfit, a.skin, a.h]);
      let c = actors.get(a.id);
      if (!c || c.key !== key) { if (c) { actorG.remove(c.obj); disposeTree(c.obj); } c = { key, obj: buildActor(a) }; actors.set(a.id, c); actorG.add(c.obj); }
      const o = c.obj; o.position.set(a.x, 0, a.y); o.rotation.y = rad(90 - a.turn);
      const { legs, arms, body, k, hip } = o.userData;
      const walk = isMoving(p0, a.id, t) ? Math.sin(t * 9) * 0.5 : 0;
      const sit = a.pose === "sit";
      legs.forEach((lg: any, i: number) => { lg.rotation.x = sit ? -Math.PI / 2 : (i ? walk : -walk); });
      arms.forEach((ar: any, i: number) => { ar.rotation.x = sit ? -0.5 : (i ? -walk * 0.7 : walk * 0.7); });
      body.position.y = sit ? -(hip - 0.46) * k : 0;
    }
    for (const [id, c] of actors) if (!aliveA.has(id)) { actorG.remove(c.obj); disposeTree(c.obj); actors.delete(id); }
    // ของ
    const aliveP = new Set<string>();
    for (const o of p.props) {
      aliveP.add(o.id);
      const key = JSON.stringify([o.kind, o.color, o.model?.ref, o.model?.h, o.model ? lib.get(o.model.ref)?.state : 0]);
      let c = props.get(o.id);
      if (!c || c.key !== key) { if (c) { propG.remove(c.obj); disposeTree(c.obj); } c = { key, obj: buildProp(o) }; props.set(o.id, c); propG.add(c.obj); }
      c.obj.position.set(o.x, 0, o.y); c.obj.rotation.y = rad(-o.turn);
    }
    for (const [id, c] of props) if (!aliveP.has(id)) { propG.remove(c.obj); disposeTree(c.obj); props.delete(id); }
    // ไฟ
    const aliveL = new Set<string>();
    p.lights.forEach((l, i) => {
      aliveL.add(l.id);
      const key = JSON.stringify([l.type, l.soft, l.h, l.k, Math.round(l.power / 10)]);
      let r = rigs.get(l.id);
      if (!r || r.key !== key) {
        if (r) { scene.remove(r.spot, r.spot.target); r.spot.dispose?.(); gearG.remove(r.gear); disposeTree(r.gear); }
        const spot = new T.SpotLight(0xffffff, 0, 0, 0.6, 0.5, 2);
        spot.castShadow = i < 4; spot.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024); spot.shadow.bias = -0.0006; spot.shadow.radius = l.soft ? 6 : 1;
        scene.add(spot, spot.target);
        r = { key, spot, gear: buildGear(l) }; rigs.set(l.id, r); gearG.add(r.gear);
      }
      const sp = r.spot;
      sp.color = kcol(l.k);
      sp.intensity = FILM_INTENSITY(l);
      sp.angle = rad(l.soft ? 50 : 27); sp.penumbra = l.soft ? 0.7 : 0.3;
      sp.position.set(l.x, l.h, l.y); sp.target.position.set(l.ax, 1.2, l.ay); sp.target.updateMatrixWorld();
      r.gear.position.set(l.x, 0, l.y);
      const head = r.gear.userData.head; head.lookAt(new T.Vector3(l.ax, 1.2, l.ay));
    });
    for (const [id, r] of rigs) if (!aliveL.has(id)) { scene.remove(r.spot, r.spot.target); gearG.remove(r.gear); disposeTree(r.gear); rigs.delete(id); }
    // แดด + แสงฟ้าลอดหน้าต่าง + ไฟห้อง
    const b = planBounds(p), cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
    if (tod.sunLux > 0) {
      const el = rad(tod.elev), az = rad(p.sunAz);
      sun.position.set(cx + Math.cos(az) * Math.cos(el) * 30, Math.sin(el) * 30, cz + Math.sin(az) * Math.cos(el) * 30);
      sun.target.position.set(cx, 0, cz); sun.target.updateMatrixWorld();
      sun.color = kcol(tod.k); sun.intensity = tod.sunLux * (p.walls.length >= 3 ? 0.35 : 0.5);
    } else sun.intensity = 0;
    winLights(p);
    const roomLux = p.roomLights ? 150 : 0;
    hemi.color = kcol(3500); hemi.intensity = roomLux / 3 + (p.walls.length < 3 ? tod.sunLux * 0.02 : 0);
    // กล้อง
    const cam = p.cams.find((c) => c.id === camId) ?? p.cams[0];
    buildCams(p, cam?.id ?? null);
    if (cam) {
      camera.fov = camFov(cam, p.video).v;
      camera.position.set(cam.x, cam.h, cam.y);
      camera.lookAt(cam.x + Math.cos(rad(cam.pan)), cam.h + Math.tan(rad(cam.tilt)), cam.y + Math.sin(rad(cam.pan)));
      // ความสว่างของภาพ = แสงที่ตัวหลักได้รับ เทียบกับค่ากล้อง (ตั้งผิด = ภาพมืด/สว่างเกินจริง)
      const e = exposure(p, cam);
      bounce.intensity = Math.min(e.lux, 4000) * 0.05 + 2;
      renderer.toneMappingExposure = (2.6 / Math.max(20, e.lux)) * Math.pow(2, Math.max(-4, Math.min(4, e.stops)));
    } else { camera.position.set(cx, 8, cz + 6); camera.lookAt(cx, 0, cz); renderer.toneMappingExposure = 0.02; }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  const wins = new Map<string, any>();
  function winLights(p: FilmPlan) {
    const tod = TODS[p.tod]; const alive = new Set<string>();
    for (const o of p.openings) {
      if (o.kind !== "window") continue;
      const sp = openingSpan(p, o); if (!sp) continue;
      alive.add(o.id);
      let L = wins.get(o.id); if (!L) { L = new T.PointLight(0xffffff, 0, 0, 2); scene.add(L); wins.set(o.id, L); }
      const ang = rad(sp.ang + 90), nx = Math.cos(ang), ny = Math.sin(ang);
      // ไปทางในห้อง (ด้านที่มีจุดกึ่งกลางห้อง)
      const b = planBounds(p), inSide = (b.x0 + b.x1) / 2 - sp.c.x, inY = (b.y0 + b.y1) / 2 - sp.c.y; const s = nx * inSide + ny * inY > 0 ? 1 : -1;
      L.position.set(sp.c.x + nx * s * 0.4, 1.6, sp.c.y + ny * s * 0.4);
      L.color = kcol(tod.k + 600); L.intensity = tod.sunLux * 0.12 * o.w * 0.6;
    }
    for (const [id, L] of wins) if (!alive.has(id)) { scene.remove(L); wins.delete(id); }
  }
  return {
    render(p, camId, t) { lastArgs = [p, camId, t]; size(p); draw(p, camId, t); },
    snapshot(p, camId, t, w = 480) {
      try { size(p, w); draw(p, camId, t); const url = canvas.toDataURL("image/jpeg", 0.82); lastSize = ""; if (lastArgs) { size(lastArgs[0]); draw(...lastArgs); } return url; } catch { return null; }
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", lost);
      [room, actorG, propG, gearG, camG].forEach((g) => disposeTree(g));
      floorTex.forEach((t) => t.dispose?.());
      renderer.dispose();
    },
  };
}
/** ความแรงของสปอตไลต์ (แคนเดลา) — ตรงกับสูตรแสงใน luxAt */
function FILM_INTENSITY(l: FilmLight) {
  const base: Record<FilmLight["type"], number> = { cob: 30000, panel: 6000, tube: 1200, window: 9000 };
  return base[l.type] * (l.power / 100) * (l.soft ? 0.45 : 1);
}

export function webglOk(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

/** จอกล้อง 3D — ผู้เรียกส่ง "ฉาก ณ เวลา t" (planAt) · stageRef ไว้เรียก snapshot ทำสตอรี่บอร์ด */
export function Film3D({ plan, camId, t, onFail, stageRef, onReady }: { plan: FilmPlan; camId: string | null; t: number; onFail: () => void; onReady?: () => void; stageRef?: { current: FilmStage | null } }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stage = useRef<FilmStage | null>(null);
  const last = useRef<[FilmPlan, string | null, number] | null>(null);
  const failRef = useRef(onFail); failRef.current = onFail;
  const readyRef = useRef(onReady); readyRef.current = onReady;
  useEffect(() => {
    let dead = false;
    loadThree().then((T) => {
      if (dead || !canvasRef.current || !boxRef.current) return;
      try {
        stage.current = createFilmStage(T, canvasRef.current, boxRef.current, () => failRef.current());
        if (stageRef) stageRef.current = stage.current;
        if (last.current) stage.current.render(...last.current);
        readyRef.current?.();
      } catch { failRef.current(); }
    }).catch(() => failRef.current());
    const ro = new ResizeObserver(() => { if (stage.current && last.current) stage.current.render(...last.current); });
    if (boxRef.current) ro.observe(boxRef.current);
    return () => { dead = true; ro.disconnect(); stage.current?.dispose(); stage.current = null; if (stageRef) stageRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    last.current = [plan, camId, t];
    const id = requestAnimationFrame(() => stage.current?.render(plan, camId, t));
    return () => cancelAnimationFrame(id);
  }, [plan, camId, t]);
  return (
    <div ref={boxRef} className="relative w-full">
      <canvas ref={canvasRef} className="block h-auto w-full" />
    </div>
  );
}
