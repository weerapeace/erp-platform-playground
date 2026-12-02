/**
 * 🧊 เครื่องวาดผังคลัง 3D (three.js r128 จาก lib/three-loader) — ไม่ผูก React · ใช้ผ่าน components/warehouse-3d
 *
 * รับ "แบบจำลอง" (StageModel: กล่อง/แผ่นพื้น/ป้าย) แล้ววาด · หน้าที่: กล้องหมุน/ซูม/เลื่อน · กดเลือก · ลากย้ายในโหมดจัดผัง
 *   - พิกัดในแบบจำลอง = เมตรตามผัง (x ไปขวา · y ลึกเข้าไป · z สูงขึ้น) นับจากมุมพื้น · เครื่องนี้แปลงเป็นพิกัด three เอง
 *   - กล่อง/แผ่นที่มี dragId เดียวกัน = ลากไปด้วยกัน (เช่น ชั้นวาง 1 ตัวมีหลายกล่อง)
 *   - วาดเฉพาะตอนมีอะไรเปลี่ยน (ไม่วนวาดตลอด → ไม่กินแบต)
 * เมาส์: ลากซ้าย = หมุน · ลากขวา/Shift = เลื่อน · ล้อ = ซูม · นิ้ว: 1 นิ้ว = หมุน · 2 นิ้ว = ซูม+เลื่อน
 */
import type { Three } from "@/lib/three-loader";

export type StageBox = {
  x: number; y: number; z: number; w: number; d: number; h: number;
  color: string; opacity?: number;
  /** เส้นขอบเน้น: sel = ที่เลือก (น้ำเงิน) · hit = เจอที่ค้น (ส้ม) */
  outline?: "sel" | "hit" | null;
  pick?: string; dragId?: string;
};
export type StagePlate = { x: number; y: number; z: number; w: number; d: number; color: string; opacity?: number; outline?: "sel" | "hit" | null; pick?: string; dragId?: string; grid?: boolean };
export type StageLabel = { text: string; x: number; y: number; z: number; size?: number; color?: string; bg?: string };
export type StageDraggable = { id: string; x: number; y: number; w: number; d: number; z: number };
export type StageModel = {
  /** เปลี่ยนค่านี้ = จัดกล้องใหม่ (เช่น เปลี่ยนจากภาพรวมตึกไปผังชั้น) */
  viewKey: string;
  area: { w: number; d: number; h: number };
  boxes: StageBox[]; plates: StagePlate[]; labels: StageLabel[];
  draggables: StageDraggable[];
  editable: boolean;
};
export type StageCallbacks = {
  onPick: (pick: string | null) => void;
  canPlace: (id: string, x: number, y: number) => boolean;
  onDragEnd: (id: string, x: number, y: number) => void;
};
export type Stage = { setModel: (m: StageModel) => void; rotate: (deg: number) => void; zoom: (f: number) => void; resetCamera: () => void; dispose: () => void };

const SEL = "#185FA5", HIT = "#BA7517";
const SNAP = 0.5;

export function createStage(host: HTMLElement, THREE: Three, cb: StageCallbacks): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  const el: HTMLCanvasElement = renderer.domElement;
  el.style.display = "block"; el.style.width = "100%"; el.style.height = "100%"; el.style.touchAction = "none";
  host.appendChild(el);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d6cc, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 0.65);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
  scene.add(sun); scene.add(sun.target);
  const root = new THREE.Group(); scene.add(root);

  let model: StageModel | null = null;
  let viewKey = "";
  const orbit = { theta: Math.PI / 4, phi: 0.95, radius: 30, target: new THREE.Vector3(0, 0, 0) };
  let ox = 0, oy = 0;   // จุดกึ่งกลางพื้น (เมตร) → แปลงเป็นพิกัด three
  const W = (x: number, y: number, z: number) => new THREE.Vector3(x - ox, z, y - oy);
  const groups = new Map<string, Three>();   // dragId → group
  const pickables: Three[] = [];
  const labelSprites: Three[] = [];

  let raf = 0;
  const render = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; renderer.render(scene, cam); }); };

  function applyCamera() {
    const { theta, phi, radius, target } = orbit;
    cam.position.set(target.x + radius * Math.sin(phi) * Math.cos(theta), target.y + radius * Math.cos(phi), target.z + radius * Math.sin(phi) * Math.sin(theta));
    cam.lookAt(target);
    // ป้ายตัวหนังสือ: ขนาดคงที่บนจอ (ไม่เล็กลงจนอ่านไม่ออกตอนซูมออก)
    for (const s of labelSprites) { const k = (s.userData.size as number) * Math.max(0.6, radius / 30); s.scale.set(k * s.userData.aspect, k, 1); }
    render();
  }
  function fitCamera() {
    if (!model) return;
    // ถอยกล้องให้ทั้งกล่อง (กว้าง × ลึก × สูง) อยู่ในจอพอดี
    const { w, d, h } = model.area;
    const r = Math.max(Math.sqrt(w * w + d * d + h * h) / 2, 4);
    const fov = (cam.fov * Math.PI) / 180;
    const fit = r / Math.sin(fov / 2) / Math.min(1, Math.max(cam.aspect, 0.6));
    orbit.radius = fit * 0.82; orbit.target.set(0, h * 0.42, 0);
    orbit.phi = 0.95; orbit.theta = Math.PI / 4;
    applyCamera();
  }

  function size() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); render();
  }
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(size) : null;
  ro?.observe(host); size();

  // ── วาดแบบจำลอง ──────────────────────────────────────────────────────────
  const disposeObj = (o: Three) => o.traverse((c: Three) => { c.geometry?.dispose(); if (c.material) { c.material.map?.dispose(); c.material.dispose(); } });
  function clear() { for (const c of [...root.children]) { root.remove(c); disposeObj(c); } groups.clear(); pickables.length = 0; labelSprites.length = 0; }
  const groupFor = (dragId?: string) => {
    if (!dragId) return root;
    let g = groups.get(dragId);
    if (!g) { g = new THREE.Group(); g.userData.dragId = dragId; root.add(g); groups.set(dragId, g); }
    return g;
  };
  const edges = (geo: Three, color: string, opacity: number) =>
    new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));

  function addBox(b: StageBox) {
    const geo = new THREE.BoxGeometry(Math.max(b.w, 0.01), Math.max(b.h, 0.01), Math.max(b.d, 0.01));
    const op = b.opacity ?? 1;
    const mat = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.85, metalness: 0, transparent: op < 1, opacity: op });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(W(b.x + b.w / 2, b.y + b.d / 2, b.z + b.h / 2));
    mesh.castShadow = op > 0.5; mesh.receiveShadow = true;
    if (b.pick) { mesh.userData.pick = b.pick; mesh.userData.dragId = b.dragId; pickables.push(mesh); }
    const line = edges(geo, b.outline === "sel" ? SEL : b.outline === "hit" ? HIT : "#ffffff", b.outline ? 1 : 0.45 * op);
    line.position.copy(mesh.position);
    const g = groupFor(b.dragId); g.add(mesh); g.add(line);
  }
  function addPlate(p: StagePlate) {
    const geo = new THREE.PlaneGeometry(Math.max(p.w, 0.01), Math.max(p.d, 0.01));
    const op = p.opacity ?? 1;
    const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 1, transparent: op < 1, opacity: op, side: THREE.DoubleSide, depthWrite: op >= 1 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(W(p.x + p.w / 2, p.y + p.d / 2, p.z));
    mesh.receiveShadow = true;
    if (p.pick) { mesh.userData.pick = p.pick; mesh.userData.dragId = p.dragId; pickables.push(mesh); }
    const g = groupFor(p.dragId); g.add(mesh);
    if (p.outline) { const l = edges(geo, p.outline === "sel" ? SEL : HIT, 1); l.rotation.x = -Math.PI / 2; l.position.copy(mesh.position); l.position.y += 0.01; g.add(l); }
    if (p.grid) {
      const pts: number[] = [];
      const y = p.z + 0.005;
      for (let x = Math.ceil(p.x); x <= p.x + p.w + 1e-6; x++) { const a = W(x, p.y, y), b2 = W(x, p.y + p.d, y); pts.push(a.x, a.y, a.z, b2.x, b2.y, b2.z); }
      for (let yy = Math.ceil(p.y); yy <= p.y + p.d + 1e-6; yy++) { const a = W(p.x, yy, y), b2 = W(p.x + p.w, yy, y); pts.push(a.x, a.y, a.z, b2.x, b2.y, b2.z); }
      const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      g.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.07 * op })));
    }
  }
  function addLabel(l: StageLabel) {
    const fs = 44, pad = 14;
    const c = document.createElement("canvas"), ctx = c.getContext("2d")!;
    ctx.font = `500 ${fs}px system-ui, sans-serif`;
    const tw = Math.ceil(ctx.measureText(l.text).width);
    c.width = tw + pad * 2; c.height = fs + pad * 1.4;
    ctx.font = `500 ${fs}px system-ui, sans-serif`;
    if (l.bg !== "none") { ctx.fillStyle = l.bg ?? "rgba(255,255,255,0.88)"; const r = 14; ctx.beginPath(); ctx.moveTo(r, 0); ctx.arcTo(c.width, 0, c.width, c.height, r); ctx.arcTo(c.width, c.height, 0, c.height, r); ctx.arcTo(0, c.height, 0, 0, r); ctx.arcTo(0, 0, c.width, 0, r); ctx.fill(); }
    ctx.fillStyle = l.color ?? "#2C2C2A"; ctx.textBaseline = "middle"; ctx.fillText(l.text, pad, c.height / 2 + 2);
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 10; sp.position.copy(W(l.x, l.y, l.z));
    sp.userData.size = l.size ?? 0.7; sp.userData.aspect = c.width / c.height;
    root.add(sp); labelSprites.push(sp);
  }

  function setModel(m: StageModel) {
    model = m; ox = m.area.w / 2; oy = m.area.d / 2;
    clear();
    m.plates.forEach(addPlate); m.boxes.forEach(addBox); m.labels.forEach(addLabel);
    const span = Math.max(m.area.w, m.area.d, 10);
    sun.position.set(span * 0.6, span * 1.2 + m.area.h, span * 0.4); sun.target.position.set(0, 0, 0);
    const sc = sun.shadow.camera; sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 0.5; sc.far = span * 4 + m.area.h * 2; sc.updateProjectionMatrix();
    if (m.viewKey !== viewKey) { viewKey = m.viewKey; fitCamera(); } else applyCamera();
  }

  // ── เมาส์/นิ้ว ────────────────────────────────────────────────────────────
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pointers = new Map<number, { x: number; y: number }>();
  type Drag =
    | { kind: "orbit" | "pan"; sx: number; sy: number; moved: boolean; theta: number; phi: number; target: Three; pick: string | null }
    | { kind: "object"; sx: number; sy: number; moved: boolean; id: string; start: Three; plane: Three; base: StageDraggable; nx: number; ny: number; pick: string | null }
    | { kind: "pinch"; dist: number; radius: number; mid: { x: number; y: number }; target: Three };
  let drag: Drag | null = null;

  function hitAt(cx: number, cy: number): Three | null {
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const hits = ray.intersectObjects(pickables, false);
    return hits[0]?.object ?? null;
  }
  function onPlane(cx: number, cy: number, plane: Three): Three | null {
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, p) ? p : null;
  }
  const pinchState = () => {
    const [a, b] = [...pointers.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  function onDown(e: PointerEvent) {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      if (drag?.kind === "object") groups.get(drag.id)?.position.set(0, 0, 0);
      const s = pinchState(); drag = { kind: "pinch", dist: s.dist, radius: orbit.radius, mid: s.mid, target: orbit.target.clone() }; return;
    }
    if (pointers.size > 2) return;
    const hit = hitAt(e.clientX, e.clientY);
    const pick = (hit?.userData.pick as string | undefined) ?? null;
    const dragId = hit?.userData.dragId as string | undefined;
    const base = dragId && model?.editable ? model.draggables.find((d) => d.id === dragId) : undefined;
    if (base && e.button === 0) {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -base.z);
      const start = onPlane(e.clientX, e.clientY, plane);
      if (start) { drag = { kind: "object", sx: e.clientX, sy: e.clientY, moved: false, id: base.id, start, plane, base, nx: base.x, ny: base.y, pick }; return; }
    }
    const pan = e.button === 2 || e.shiftKey;
    drag = { kind: pan ? "pan" : "orbit", sx: e.clientX, sy: e.clientY, moved: false, theta: orbit.theta, phi: orbit.phi, target: orbit.target.clone(), pick };
  }
  function onMove(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    if (drag.kind === "pinch") {
      if (pointers.size < 2) return;
      const s = pinchState();
      orbit.radius = Math.min(400, Math.max(3, drag.radius * (drag.dist / Math.max(s.dist, 1))));
      panBy(s.mid.x - drag.mid.x, s.mid.y - drag.mid.y, drag.target);
      applyCamera(); return;
    }
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    if (drag.kind === "orbit") {
      orbit.theta = drag.theta + dx * 0.008;
      orbit.phi = Math.min(1.45, Math.max(0.12, drag.phi - dy * 0.006));
      applyCamera();
    } else if (drag.kind === "pan") {
      panBy(dx, dy, drag.target); applyCamera();
    } else if (drag.kind === "object") {
      const p = onPlane(e.clientX, e.clientY, drag.plane);
      if (!p) return;
      const nx = Math.round((drag.base.x + (p.x - drag.start.x)) / SNAP) * SNAP;
      const ny = Math.round((drag.base.y + (p.z - drag.start.z)) / SNAP) * SNAP;
      if ((nx !== drag.nx || ny !== drag.ny) && cb.canPlace(drag.id, nx, ny)) {
        drag.nx = nx; drag.ny = ny;
        groups.get(drag.id)?.position.set(nx - drag.base.x, 0, ny - drag.base.y);
        el.style.cursor = "grabbing"; render();
      }
    }
  }
  function panBy(dx: number, dy: number, from: Three) {
    const k = orbit.radius / Math.max(host.clientHeight, 1) * 1.1;
    const right = new THREE.Vector3(-Math.sin(orbit.theta), 0, Math.cos(orbit.theta));
    const fwd = new THREE.Vector3(-Math.cos(orbit.theta), 0, -Math.sin(orbit.theta));
    orbit.target.copy(from).addScaledVector(right, -dx * k).addScaledVector(fwd, dy * k);
  }
  function onUp(e: PointerEvent) {
    pointers.delete(e.pointerId);
    const d = drag;
    if (d?.kind === "pinch") { drag = null; return; }   // ยกนิ้วจากการซูม = ไม่นับเป็นการกด
    drag = null; el.style.cursor = "";
    if (!d) return;
    if (d.kind === "object" && d.moved) {
      if (d.nx !== d.base.x || d.ny !== d.base.y) cb.onDragEnd(d.id, d.nx, d.ny);
      else { groups.get(d.id)?.position.set(0, 0, 0); render(); }
      return;
    }
    if (!d.moved) cb.onPick(d.pick);
  }
  function onCancel(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (drag?.kind === "object") { groups.get(drag.id)?.position.set(0, 0, 0); render(); }
    drag = null;
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    orbit.radius = Math.min(400, Math.max(3, orbit.radius * Math.pow(1.0015, e.deltaY)));
    applyCamera();
  }
  const onCtx = (e: Event) => e.preventDefault();
  el.addEventListener("pointerdown", onDown); el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp); el.addEventListener("pointercancel", onCancel);
  el.addEventListener("wheel", onWheel, { passive: false }); el.addEventListener("contextmenu", onCtx);

  return {
    setModel,
    rotate: (deg) => { orbit.theta += (deg * Math.PI) / 180; applyCamera(); },
    zoom: (f) => { orbit.radius = Math.min(400, Math.max(3, orbit.radius * f)); applyCamera(); },
    resetCamera: fitCamera,
    dispose: () => {
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      el.removeEventListener("pointerdown", onDown); el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp); el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("wheel", onWheel); el.removeEventListener("contextmenu", onCtx);
      clear(); renderer.dispose(); el.remove();
    },
  };
}
