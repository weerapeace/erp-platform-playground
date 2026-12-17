"use client";

/**
 * 🛋️ แอปจัดร้าน — มุมมอง 3D (ข้อมูลชุดเดียวกับผัง 2D · หน่วยซม.)
 *   แบบ The Sims (เจ้าของขอ 2026-12-02): ลากชิ้น = ย้ายบนพื้น (ปัด 5 ซม. · Alt = ไม่ปัด) · ปุ่มหมุน ⟲ ⟳ ข้างล่าง (หรือกด R)
 *   ลากพื้นที่ว่าง = หมุนกล้อง · คลิกขวาลาก / Shift+ลาก = เลื่อนกล้อง · ลูกกลิ้ง = ซูม · คลิกชิ้น = เลือก
 *   ไลบรารี 3D ตัวกลาง lib/three-loader (three r128 ใน public/vendor · โหลดเฉพาะตอนเปิดแท็บ 3D) — ห้ามลงแพ็กเกจ three ซ้ำ
 *   ผนังโปร่งใส ผนังด้านที่หันหากล้องซ่อนเอง · ผนังที่เอาออก (openWalls) ไม่วาด
 *   ของบนชั้น (goods) = กล่องขนาดจริง + รูปปกสินค้าด้านหน้า · โมเดล .glb ที่อัปเอง ย่อ/ขยายให้พอดีกล่อง ก×ล×ส ของชิ้น
 */
import { homeModel } from "./home-model";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { loadGltfLoader, loadThree, type Three } from "@/lib/three-loader";
import { r2ImageUrl, r2ReadableUrl } from "@/lib/r2-image";
import { areaStats, CATALOG_BY_KEY, goodHeight, goodSide, goodSpan, goodYaw, kelvinHex, lightCfg, openingSpan, placeInRoom, shelfBoardCount, levelBox, levelDef, shelfLevels, sideWidth, signCfg, SHOP_CATALOG, type GoodSide, type LevelDef, type PlanData, type PlanItem, type SignCfg, type Surf, type Wall } from "@/lib/shop-planner";

type Rig = {
  T: Three; renderer: Three; scene: Three; camera: Three; root: Three; walls: { mesh: Three; nx: number; nz: number }[]; hemi: Three; sun: Three;
  th: number; ph: number; dist: number; target: { x: number; y: number; z: number }; fitted: boolean;
};

const WALL_ORDER: Wall[] = ["n", "s", "w", "e"];

// ── คลังรูปที่โหลดแล้ว (ใช้ซ้ำทั้งหน้า ไม่ทิ้งตอนวาดใหม่) ──
const texCache = new Map<string, Three>();
/** ภาพ 3D มุมที่เปิดอยู่ตอนนี้ (รอบ 3: ใส่ในใบพิมพ์ / บันทึกรูปผัง) — null = ยังไม่ได้เปิดมุม 3D · ซ่อนกรอบชิ้นที่เลือกก่อนถ่าย */
export const plan3dSnapshot: { current: null | ((type?: "image/jpeg" | "image/png") => string | null) } = { current: null };
const modelCache = new Map<string, { state: "loading" | "ok" | "error"; scene?: Three; size?: { x: number; y: number; z: number } }>();
/** ref ไฟล์ → ลิงก์ที่โหลดโมเดลสำเร็จล่าสุด — ลิงก์ชั่วคราวเปลี่ยนทุก ~8 นาที แต่โมเดลเดิมใช้ต่อได้ ไม่ต้องโหลดใหม่ / ไม่กะพริบเป็นกล่อง */
const refUrl = new Map<string, string>();
function modelForRef(ref: string, url: string | null | undefined) {
  const cur = url ? modelCache.get(url) : undefined;
  if (cur?.state === "ok" && url) { refUrl.set(ref, url); return cur; }
  const old = refUrl.get(ref);
  const prev = old ? modelCache.get(old) : undefined;
  return prev?.state === "ok" ? prev : cur;
}

export function Plan3D({ data, selectedId, onSelect, readOnly, onDragStart, onMove, onElev, onRotate, height, modelUrls }: {
  data: PlanData;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  readOnly?: boolean;
  onDragStart?: () => void;
  /** วางชิ้นที่ลากเสร็จ (เรียกครั้งเดียวตอนปล่อย) */
  onMove?: (id: string, x: number, y: number) => void;
  /** ยกขึ้น-ลง (ลูกศรเขียว Y) — ความสูงจากพื้นใหม่ (ซม.) เรียกครั้งเดียวตอนปล่อย */
  onElev?: (id: string, elev: number) => void;
  onRotate?: (id: string, dir: 1 | -1) => void;
  height: number | string;
  /** ref ไฟล์โมเดล → ลิงก์เปิดไฟล์ */
  modelUrls?: Record<string, string | null | undefined>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);   // โมเดล/รูปโหลดเสร็จ → วาดใหม่
  const [lightMode, setLightMode] = useState(false);   // รอบ 4: โหมด "ดูแสง" — ห้องมืดลง เห็นแสงจากไฟที่วาง + เงา
  const [lightNote, setLightNote] = useState<string | null>(null);
  const [showDims, setShowDims] = useState(false);   // ปุ่ม "ขนาด" — โชว์ขนาดห้อง/พื้นที่ + ขนาดทุกชิ้น
  const dataRef = useRef(data); dataRef.current = data;
  const roRef = useRef(readOnly); roRef.current = readOnly;
  const cb = useRef({ onSelect, onDragStart, onMove, onElev }); cb.current = { onSelect, onDragStart, onMove, onElev };

  const render = () => {
    const r = rig.current;
    if (!r) return;
    const { camera: c, target: t } = r;
    c.position.set(t.x + r.dist * Math.sin(r.ph) * Math.sin(r.th), t.y + r.dist * Math.cos(r.ph), t.z + r.dist * Math.sin(r.ph) * Math.cos(r.th));
    c.lookAt(t.x, t.y, t.z);
    // ซ่อนผนังที่อยู่ระหว่างกล้องกับห้อง
    const dx = c.position.x - t.x, dz = c.position.z - t.z;
    for (const w of r.walls) w.mesh.visible = w.nx * dx + w.nz * dz < 0;
    r.renderer.render(r.scene, c);
  };
  const renderRef = useRef(render); renderRef.current = render;

  // สร้างฉากครั้งเดียว
  useEffect(() => {
    let alive = true;
    let cleanup = () => {};
    loadThree().then((T) => {
      if (!alive || !host.current) return;
      const el = host.current;
      const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      renderer.setClearColor(0xf1f5f9);
      el.appendChild(renderer.domElement);
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(45, 1, 5, 20000);
      const hemi = new T.HemisphereLight(0xffffff, 0xd6d3cc, 0.75); scene.add(hemi);
      const sun = new T.DirectionalLight(0xffffff, 0.55); sun.position.set(400, 900, 600); scene.add(sun);
      const root = new T.Group(); scene.add(root);
      rig.current = { T, renderer, scene, camera, root, walls: [], hemi, sun, th: 0.6, ph: 0.95, dist: 900, target: { x: 0, y: 60, z: 0 }, fitted: false };

      const size = () => {
        const w = el.clientWidth || 300, h = el.clientHeight || 300;
        renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); renderRef.current();
      };
      const ro = new ResizeObserver(size); ro.observe(el);

      const rayAt = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), rig.current!.camera);
        return ray;
      };
      const floorPoint = (e: PointerEvent): { x: number; z: number } | null => {
        const p = new T.Vector3();
        return rayAt(e).ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p) ? { x: p.x, z: p.z } : null;
      };

      type Drag =
        | { kind: "orbit" | "pan"; x: number; y: number; th: number; ph: number; t: { x: number; y: number; z: number }; moved: boolean }
        | { kind: "item"; id: string; group: Three; off: { x: number; z: number }; x: number; y: number; moved: boolean; pos: { x: number; y: number } }
        | { kind: "axis"; axis: "x" | "y" | "z"; id: string; group: Three; gizmo: Three; plane: Three; start: { x: number; y: number; z: number }; it0: { x: number; y: number; elev: number }; x: number; y: number; moved: boolean; pos: { x: number; y: number; elev: number } };
      let drag: Drag | null = null;
      const down = (e: PointerEvent) => {
        const r = rig.current!;
        el.setPointerCapture(e.pointerId);
        const pan = e.button === 2 || e.shiftKey;
        if (!pan && !roRef.current) {
          // ลูกศร X Y Z ของชิ้นที่เลือก (ลากแล้วขยับแนวเดียว — แบบโปรแกรม 3D)
          const gizmo = r.root.children.find((c: Three) => c.userData?.gizmo);
          const gh = gizmo ? rayAt(e).intersectObjects(gizmo.children, true).find((h: { object: Three }) => h.object.userData?.axis) : null;
          const git = gizmo ? dataRef.current.items.find((i) => i.id === gizmo.userData.itemId) : null;
          if (gh && git) {
            const axis = gh.object.userData.axis as "x" | "y" | "z";
            const c = r.camera.position;
            const n = axis === "y" ? new T.Vector3(c.x - git.x, 0, c.z - git.y).normalize() : new T.Vector3(0, 1, 0);
            const at = new T.Vector3(git.x, gizmo.position.y, git.y);
            const plane = new T.Plane().setFromNormalAndCoplanarPoint(n.lengthSq() ? n : new T.Vector3(0, 0, 1), at);
            const p0 = new T.Vector3();
            if (rayAt(e).ray.intersectPlane(plane, p0)) {
              const group = r.root.children.find((g: Three) => g.userData?.itemId === git.id);
              drag = { kind: "axis", axis, id: git.id, group, gizmo, plane, start: { x: p0.x, y: p0.y, z: p0.z }, it0: { x: git.x, y: git.y, elev: git.elev }, x: e.clientX, y: e.clientY, moved: false, pos: { x: git.x, y: git.y, elev: git.elev } };
              return;
            }
          }
          const hit = rayAt(e).intersectObjects(r.root.children.filter((c: Three) => !c.userData?.gizmo), true).find((h: { object: Three }) => findItemId(h.object));
          const id = hit ? findItemId(hit.object) : null;
          const it = id ? dataRef.current.items.find((i) => i.id === id) : null;
          const fp = floorPoint(e);
          if (it && fp) {
            const group = r.root.children.find((c: Three) => c.userData?.itemId === id);
            drag = { kind: "item", id: it.id, group, off: { x: it.x - fp.x, z: it.y - fp.z }, x: e.clientX, y: e.clientY, moved: false, pos: { x: it.x, y: it.y } };
            cb.current.onSelect(it.id);
            return;
          }
        }
        drag = { kind: pan ? "pan" : "orbit", x: e.clientX, y: e.clientY, th: r.th, ph: r.ph, t: { ...r.target }, moved: false };
      };
      const move = (e: PointerEvent) => {
        if (!drag) return;
        const r = rig.current!;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) <= 3) return;
        drag.moved = true;
        if (drag.kind === "axis") {
          const it = dataRef.current.items.find((i) => i.id === (drag as { id: string }).id);
          const p = new T.Vector3();
          if (!it || !drag.group || !rayAt(e).ray.intersectPlane(drag.plane, p)) return;
          const snap = (v: number) => (e.altKey ? Math.round(v * 10) / 10 : Math.round(v));
          if (drag.axis === "y") {
            const elev = Math.max(0, Math.min(dataRef.current.room.h - it.h, snap(drag.it0.elev + (p.y - drag.start.y))));
            drag.pos = { ...drag.pos, elev };
          } else {
            const nx = drag.axis === "x" ? drag.it0.x + (p.x - drag.start.x) : drag.it0.x;
            const ny = drag.axis === "z" ? drag.it0.y + (p.z - drag.start.z) : drag.it0.y;
            const pos = placeInRoom({ ...it, x: snap(nx), y: snap(ny) }, dataRef.current.room, e.altKey ? 0 : 1, e.altKey ? 0 : 8);
            drag.pos = { ...drag.pos, x: drag.axis === "x" ? pos.x : drag.it0.x, y: drag.axis === "z" ? pos.y : drag.it0.y };
          }
          drag.group.position.set(drag.pos.x, drag.pos.elev, drag.pos.y);
          drag.gizmo.position.set(drag.pos.x, drag.pos.elev + it.h + 3, drag.pos.y);
          const helper = r.root.children.find((c: Three) => c.userData?.selHelper);
          if (helper) helper.box.setFromObject(drag.group);
          renderRef.current();
          return;
        }
        if (drag.kind === "item") {
          const it = dataRef.current.items.find((i) => i.id === (drag as { id: string }).id);
          const fp = floorPoint(e);
          if (!it || !fp || !drag.group) return;
          const pos = placeInRoom({ ...it, x: fp.x + drag.off.x, y: fp.z + drag.off.z }, dataRef.current.room, e.altKey ? 0 : 5, e.altKey ? 0 : 8);
          drag.pos = pos;
          drag.group.position.x = pos.x; drag.group.position.z = pos.y;
          const helper = r.root.children.find((c: Three) => c.userData?.selHelper);
          if (helper) helper.box.setFromObject(drag.group);
        } else if (drag.kind === "orbit") {
          r.th = drag.th - dx * 0.008;
          r.ph = Math.max(0.12, Math.min(1.5, drag.ph - dy * 0.008));
        } else {
          // เลื่อนกล้องขนานพื้น
          const k = r.dist / 900;
          const cos = Math.cos(r.th), sin = Math.sin(r.th);
          // ขวาของกล้อง = (cos, -sin) · หน้ากล้อง (บนพื้น) = (-sin, -cos)
          r.target = { x: drag.t.x - cos * dx * k - sin * dy * k, y: drag.t.y, z: drag.t.z + sin * dx * k - cos * dy * k };
        }
        renderRef.current();
      };
      const up = (e: PointerEvent) => {
        const d = drag; drag = null;
        if (!d) return;
        if (d.kind === "item") {
          if (d.moved) { cb.current.onDragStart?.(); cb.current.onMove?.(d.id, d.pos.x, d.pos.y); }
          return;
        }
        if (d.kind === "axis") {
          if (!d.moved) return;
          cb.current.onDragStart?.();
          if (d.axis === "y") cb.current.onElev?.(d.id, d.pos.elev);
          else cb.current.onMove?.(d.id, d.pos.x, d.pos.y);
          return;
        }
        if (d.moved || d.kind === "pan") return;
        const hit = rayAt(e).intersectObjects(rig.current!.root.children, true).find((h: { object: Three }) => findItemId(h.object));
        cb.current.onSelect(hit ? findItemId(hit.object) : null);
      };
      const wheel = (e: WheelEvent) => {
        e.preventDefault();
        const r = rig.current!;
        r.dist = Math.max(150, Math.min(8000, r.dist * (e.deltaY > 0 ? 1.12 : 1 / 1.12)));
        renderRef.current();
      };
      const ctx = (e: MouseEvent) => e.preventDefault();
      el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
      el.addEventListener("wheel", wheel, { passive: false }); el.addEventListener("contextmenu", ctx);
      size();
      plan3dSnapshot.current = (type = "image/jpeg") => {
        const r = rig.current; if (!r) return null;
        const helpers = r.root.children.filter((c: Three) => c.userData?.selHelper);
        helpers.forEach((h: Three) => { h.visible = false; });
        renderRef.current();
        let url: string | null = null;
        try { url = renderer.domElement.toDataURL(type, 0.9); } catch { url = null; }
        helpers.forEach((h: Three) => { h.visible = true; });
        renderRef.current();
        return url;
      };
      setReady(true);
      cleanup = () => {
        plan3dSnapshot.current = null;
        ro.disconnect();
        el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
        el.removeEventListener("wheel", wheel); el.removeEventListener("contextmenu", ctx);
        disposeGroup(root);
        renderer.dispose();
        renderer.domElement.remove();
        rig.current = null;
      };
    }).catch(() => alive && setErr("โหลดภาพ 3D ไม่ได้ — ลองรีเฟรชหน้า"));
    return () => { alive = false; cleanup(); };
  }, []);

  // โหลดโมเดล .glb ที่ยังไม่มี
  useEffect(() => {
    if (!ready) return;
    const urls = new Set(data.items.map((it) => (it.model && modelForRef(it.model.ref, null)?.state !== "ok" ? modelUrls?.[it.model.ref] : null)).filter((u): u is string => !!u));
    for (const url of urls) {
      if (modelCache.has(url)) continue;
      void ensureModel(url).then(() => setTick((t) => t + 1));
    }
  }, [data.items, modelUrls, ready]);

  // วาดห้อง + ชิ้นใหม่ทุกครั้งที่ข้อมูล/ชิ้นที่เลือกเปลี่ยน
  useEffect(() => {
    const r = rig.current;
    if (!r || !ready) return;
    const { T, root } = r;
    disposeGroup(root);
    const { room } = data;
    const open = new Set(data.openWalls ?? []);
    if (!r.fitted) {
      r.target = { x: room.w / 2, y: Math.min(80, room.h / 3), z: room.d / 2 };
      r.dist = Math.max(room.w, room.d) * 1.5;
      r.fitted = true;
    }

    const mat = (color: string | number, extra: Record<string, unknown> = {}) => new T.MeshLambertMaterial({ color, ...extra });
    const onTex = () => setTick((t) => t + 1);
    const surf = data.surfaces;
    r.hemi.intensity = lightMode ? 0.07 : 0.75;
    r.sun.intensity = lightMode ? 0 : 0.55;
    r.renderer.setClearColor(lightMode ? 0x1b1f27 : 0xf1f5f9);
    const floor = new T.Mesh(new T.BoxGeometry(room.w, 2, room.d), surfMat(T, surf?.floor, "#e9e5dc", room.w, room.d, modelUrls, onTex));
    floor.position.set(room.w / 2, -1, room.d / 2); root.add(floor);
    floor.receiveShadow = true;
    if (!surf?.floor?.tex) {
      const grid = new T.GridHelper(Math.max(room.w, room.d), Math.round(Math.max(room.w, room.d) / 50), 0xcfcac0, 0xdedad2);
      grid.position.set(room.w / 2, 0.3, room.d / 2);
      grid.scale.set(room.w / Math.max(room.w, room.d), 1, room.d / Math.max(room.w, room.d));
      if (lightMode) { grid.material.transparent = true; grid.material.opacity = 0.15; }
      root.add(grid);
    }

    // ผนัง 4 ด้าน (โปร่ง) — nx/nz = ทิศชี้ออกนอกห้อง · ผนังที่เอาออกไม่วาด
    r.walls = [];
    const plainWall = mat(0xf5f3ee, { transparent: true, opacity: lightMode ? 0.9 : 0.55, side: T.DoubleSide });
    const walls: [number, number, number, number, number][] = [
      [room.w / 2, room.h / 2, -5, room.w, 10], [room.w / 2, room.h / 2, room.d + 5, room.w, 10],
      [-5, room.h / 2, room.d / 2, 10, room.d], [room.w + 5, room.h / 2, room.d / 2, 10, room.d],
    ];
    const normals = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const wallByKey = new Map<Wall, Three>();
    walls.forEach(([x, y, z, w, d], i) => {
      if (open.has(WALL_ORDER[i])) return;
      const ws = surf?.walls?.[WALL_ORDER[i]] ?? surf?.wall;
      const m = new T.Mesh(new T.BoxGeometry(w, room.h, d), ws ? surfMat(T, ws, "#f5f3ee", Math.max(w, d), room.h, modelUrls, onTex) : plainWall);
      m.receiveShadow = true;
      m.position.set(x, y, z); root.add(m);
      r.walls.push({ mesh: m, nx: normals[i][0], nz: normals[i][1] });
      wallByKey.set(WALL_ORDER[i], m);
    });
    // ประตู/หน้าต่าง = แผ่นสีบนผนัง (อยู่ในกลุ่มผนังเพื่อซ่อนพร้อมผนัง)
    data.openings.forEach((o) => {
      const wall = wallByKey.get(o.wall);
      if (!wall) return;
      const s = openingSpan(o, room);
      const horiz = o.wall === "n" || o.wall === "s";
      const len = horiz ? s.x2 - s.x1 : s.y2 - s.y1;
      const m = new T.Mesh(new T.BoxGeometry(horiz ? len : 12, o.height, horiz ? 12 : len), mat(o.kind === "door" ? 0x8b6a4f : 0x9fd3f0, { transparent: o.kind === "window", opacity: 0.7 }));
      m.position.set((s.x1 + s.x2) / 2, o.sill + o.height / 2, (s.y1 + s.y2) / 2);
      wall.add(m);
      m.position.sub(wall.position);
    });

    let lightCount = 0, shadowCount = 0;
    const MAX_LIGHTS = 24, MAX_SHADOWS = 6;
    for (const it of data.items) {
      const url = it.model ? modelUrls?.[it.model.ref] : null;
      const model = it.model ? modelForRef(it.model.ref, url) : undefined;
      const g = model?.state === "ok" ? buildModel(T, it, model) : buildItem(T, it, mat);
      if (it.goods?.length) addGoods(T, g, it, mat, onTex);
      const sc = signCfg(it);
      if (sc) addSignFace(T, g, it, sc, modelUrls, onTex);
      const lc = lightCfg(it);
      if (lc && lightMode && lightCount < MAX_LIGHTS) {
        const res = addLights(T, g, it, lc, MAX_LIGHTS - lightCount, shadowCount < MAX_SHADOWS ? MAX_SHADOWS - shadowCount : 0);
        lightCount += res.lights; shadowCount += res.shadows;
      }
      if (lightMode) g.traverse((n: Three) => { if (n.isMesh) { n.castShadow = !lc; n.receiveShadow = true; } });
      g.userData.itemId = it.id;
      g.position.set(it.x, it.elev, it.y);
      g.rotation.y = -(it.rot * Math.PI) / 180;
      root.add(g);
      if (it.id === selectedId) {
        const helper = new T.Box3Helper(new T.Box3().setFromObject(g), 0x4f46e5);
        helper.userData.selHelper = true;
        root.add(helper);
        if (!readOnly) root.add(buildGizmo(T, it));
      }
    }
    if (showDims) addDimensions(T, root, data);
    const lightItems = data.items.filter((it) => lightCfg(it)).length;
    setLightNote(lightMode ? (lightItems === 0 ? "ยังไม่มีไฟในผัง — เพิ่มจากคลังหมวด \"ไฟ\"" : lightItems > lightCount ? `แสดงแสง ${lightCount} ดวงแรก (เครื่องรับไหว)` : null) : null);
    render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, selectedId, ready, tick, modelUrls, lightMode, showDims]);

  const zoom = (f: number) => { const r = rig.current; if (!r) return; r.dist = Math.max(150, Math.min(8000, r.dist * f)); render(); };
  const reset = () => { const r = rig.current; if (!r) return; const { room } = dataRef.current; r.th = 0.6; r.ph = 0.95; r.target = { x: room.w / 2, y: Math.min(80, room.h / 3), z: room.d / 2 }; r.dist = Math.max(room.w, room.d) * 1.5; render(); };
  const top = () => { const r = rig.current; if (!r) return; r.th = 0; r.ph = 0.12; render(); };
  const eye = () => { const r = rig.current; if (!r) return; r.ph = 1.45; r.dist = Math.max(dataRef.current.room.w, dataRef.current.room.d) * 0.9; render(); };
  const sel = data.items.find((i) => i.id === selectedId);
  const modelState = sel?.model ? modelForRef(sel.model.ref, modelUrls?.[sel.model.ref])?.state ?? "loading" : null;
  const btn = "flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white/95 px-2 text-xs text-slate-700 shadow-sm hover:bg-slate-50";

  return (
    <div className="relative w-full" style={{ height }}>
      <div ref={host} className="h-full w-full touch-none overflow-hidden rounded-lg" data-shop-3d />
      {!ready && !err && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">กำลังโหลดภาพ 3D…</div>}
      {err && <div className="absolute inset-0 flex items-center justify-center text-sm text-rose-600">{err}</div>}
      {sel && !readOnly && onRotate && (
        <div className="absolute bottom-2 left-2 flex items-center gap-1">
          <button type="button" onClick={() => onRotate(sel.id, -1)} className={btn} title="หมุนซ้าย 90°"><Icon value="i:arrow-back-up" /> หมุนซ้าย</button>
          <button type="button" onClick={() => onRotate(sel.id, 1)} className={btn} title="หมุนขวา 90° (R)"><Icon value="i:arrow-forward-up" /> หมุนขวา</button>
          {modelState === "loading" && <span className="rounded bg-white/90 px-2 py-1 text-[11px] text-slate-500">กำลังโหลดโมเดล…</span>}
          {modelState === "error" && <span className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-600">เปิดโมเดลไม่ได้ — โชว์เป็นกล่องแทน</span>}
        </div>
      )}
      <div className="absolute bottom-2 right-2 flex gap-1">
        <button type="button" onClick={() => zoom(1 / 1.2)} className={`${btn} w-8 !px-0`} aria-label="ซูมเข้า"><Icon value="i:zoom-in" /></button>
        <button type="button" onClick={() => zoom(1.2)} className={`${btn} w-8 !px-0`} aria-label="ซูมออก"><Icon value="i:zoom-out" /></button>
        <button type="button" onClick={() => setLightMode((v) => !v)} className={`${btn} ${lightMode ? "!border-amber-400 !bg-amber-100 !text-amber-900" : ""}`} title="ห้องมืดลง เห็นเฉพาะแสงจากไฟที่วาง + เงา"><Icon value="i:bulb" /> {lightMode ? "ดูแสงอยู่" : "ดูแสง"}</button>
        <button type="button" onClick={() => setShowDims((v) => !v)} className={`${btn} ${showDims ? "!border-indigo-400 !bg-indigo-50 !text-indigo-800" : ""}`} title="โชว์/ซ่อน ขนาดห้อง พื้นที่ และขนาดเฟอร์นิเจอร์"><Icon value="i:ruler-measure" /> ขนาด</button>
        <button type="button" onClick={eye} className={btn}>มุมคนเดิน</button>
        <button type="button" onClick={top} className={btn}>มองบน</button>
        <button type="button" onClick={reset} className={btn}>มุมเริ่มต้น</button>
      </div>
      {lightNote && <div className="pointer-events-none absolute left-2 top-8 rounded bg-amber-50/95 px-2 py-0.5 text-[11px] text-amber-800">{lightNote}</div>}
      <div className="pointer-events-none absolute left-2 top-2 rounded bg-white/85 px-2 py-0.5 text-[11px] text-slate-500">
        {readOnly ? "ลากเพื่อหมุนกล้อง · ลูกกลิ้ง = ซูม" : sel ? "ลูกศร: แดง = ซ้าย-ขวา · เขียว = ขึ้น-ลง · ฟ้า = หน้า-หลัง (Alt = ไม่ปัด) · ลากชิ้น = ย้ายบนพื้น" : "ลากชิ้น = ย้าย · ลากที่ว่าง = หมุนกล้อง · คลิกขวาลาก = เลื่อน · ลูกกลิ้ง = ซูม"}
      </div>
    </div>
  );
}

/** ป้ายตัวหนังสือลอย (หันหากล้องเสมอ · ไม่โดนบัง) — สูง hCm ซม. */
function textLabel(T: Three, text: string, hCm: number, opts: { bg?: string; fg?: string } = {}): Three {
  const lines = text.split("\n");
  const fs = 48, padX = 18, lh = fs * 1.2;
  const cv = document.createElement("canvas");
  const ctx0 = cv.getContext("2d")!;
  ctx0.font = `600 ${fs}px Sarabun, Tahoma, sans-serif`;
  const w = Math.ceil(Math.max(...lines.map((l) => ctx0.measureText(l).width)) + padX * 2);
  const h = Math.ceil(lh * lines.length + 16);
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = opts.bg ?? "rgba(30,41,59,0.86)";
  ctx.beginPath(); ctx.roundRect?.(0, 0, w, h, 14); ctx.fill();
  ctx.font = `600 ${fs}px Sarabun, Tahoma, sans-serif`; ctx.fillStyle = opts.fg ?? "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, w / 2, 8 + lh * (i + 0.5)));
  const tex = new T.CanvasTexture(cv);
  const mat = new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  mat.__ownMap = true;
  const sp = new T.Sprite(mat);
  const sh = hCm * lines.length;
  sp.scale.set((sh * w) / h, sh, 1);
  sp.renderOrder = 998;
  return sp;
}

/** เส้นบอกขนาดห้อง + พื้นที่ + ขนาดทุกชิ้น (ปุ่ม "ขนาด") */
function addDimensions(T: Three, root: Three, p: PlanData) {
  const { w, d } = p.room;
  const big = Math.max(w, d);
  const g = new T.Group();
  const lineMat = new T.LineBasicMaterial({ color: 0x4f46e5, depthTest: false });
  const seg = (a: number[], b: number[]) => { const geo = new T.BufferGeometry().setFromPoints([new T.Vector3(a[0], a[1], a[2]), new T.Vector3(b[0], b[1], b[2])]); const l = new T.Line(geo, lineMat); l.renderOrder = 997; g.add(l); };
  const off = Math.max(20, big * 0.04), tick = off * 0.4;
  // กว้าง (หน้าร้าน) + ลึก (ซ้าย)
  seg([0, 1, d + off], [w, 1, d + off]); seg([0, 1, d + off - tick], [0, 1, d + off + tick]); seg([w, 1, d + off - tick], [w, 1, d + off + tick]);
  seg([-off, 1, 0], [-off, 1, d]); seg([-off - tick, 1, 0], [-off + tick, 1, 0]); seg([-off - tick, 1, d], [-off + tick, 1, d]);
  const lh = Math.max(9, big * 0.022);
  const lw = textLabel(T, `กว้าง ${w} ซม.`, lh, { bg: "rgba(79,70,229,0.92)" }); lw.position.set(w / 2, lh, d + off); g.add(lw);
  const ld = textLabel(T, `ลึก ${d} ซม.`, lh, { bg: "rgba(79,70,229,0.92)" }); ld.position.set(-off, lh, d / 2); g.add(ld);
  const a = areaStats(p);
  const la = textLabel(T, `พื้นที่ ${a.room} ตร.ม.\nของตั้งพื้น ${a.used} ตร.ม. (${a.pct}%)`, lh * 0.9, { bg: "rgba(15,23,42,0.78)" });
  la.position.set(w / 2, 2, d / 2); g.add(la);
  for (const it of p.items) {
    const t = textLabel(T, `${it.w}×${it.d}×${it.h}`, Math.max(6, Math.min(14, Math.max(it.w, it.d) * 0.09)));
    t.position.set(it.x, it.elev + it.h + 8, it.y);
    g.add(t);
  }
  root.add(g);
}

/** ลูกศร X (แดง ซ้าย-ขวา) · Y (เขียว ขึ้น-ลง) · Z (ฟ้า หน้า-หลัง) เหนือชิ้นที่เลือก — วาดทับทุกอย่าง (ไม่โดนบัง) */
function buildGizmo(T: Three, it: PlanItem): Three {
  const g = new T.Group();
  g.userData.gizmo = true;
  g.userData.itemId = it.id;
  const L = Math.max(35, Math.min(120, Math.max(it.w, it.d, it.h) * 0.55));
  const r = Math.max(1.2, L * 0.035);
  const axes: { axis: "x" | "y" | "z"; color: number; rot: [number, number, number] }[] = [
    { axis: "x", color: 0xef4444, rot: [0, 0, -Math.PI / 2] },
    { axis: "y", color: 0x22c55e, rot: [0, 0, 0] },
    { axis: "z", color: 0x3b82f6, rot: [Math.PI / 2, 0, 0] },
  ];
  for (const a of axes) {
    const arm = new T.Group();
    const mat = new T.MeshBasicMaterial({ color: a.color, depthTest: false, transparent: true, opacity: 0.95 });
    const shaft = new T.Mesh(new T.CylinderGeometry(r, r, L, 10), mat); shaft.position.y = L / 2;
    const tip = new T.Mesh(new T.ConeGeometry(r * 3, r * 7, 14), mat); tip.position.y = L + r * 3.5;
    const grab = new T.Mesh(new T.CylinderGeometry(r * 4, r * 4, L + r * 7, 8), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
    grab.position.y = (L + r * 7) / 2;
    for (const m of [shaft, tip, grab]) { m.userData.axis = a.axis; m.renderOrder = 999; arm.add(m); }
    arm.rotation.set(...a.rot);
    g.add(arm);
  }
  const ball = new T.Mesh(new T.SphereGeometry(r * 2.2, 12, 10), new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
  ball.renderOrder = 999; g.add(ball);
  g.position.set(it.x, it.elev + it.h + 3, it.y);
  return g;
}

function findItemId(o: Three): string | null {
  let cur = o;
  while (cur) { if (cur.userData?.itemId) return cur.userData.itemId as string; cur = cur.parent; }
  return null;
}

function disposeGroup(g: Three) {
  while (g.children.length) {
    const c = g.children.pop();
    c.traverse?.((n: Three) => {
      n.shadow?.map?.dispose?.();
      if (n.userData?.ownMat) { (Array.isArray(n.material) ? n.material : [n.material]).forEach((m: Three) => m?.dispose?.()); }
      if (n.userData?.sharedModel) return;   // โมเดลที่ cache ไว้ ใช้ซ้ำ
      n.geometry?.dispose?.();
      if (n.material && !n.material.__shared) { if (n.material.__ownMap) n.material.map?.dispose?.(); n.material.dispose?.(); }
    });
  }
}

/** โมเดล .glb → ย่อ/ขยายให้พอดีกล่อง ก×ล×ส ของชิ้น (ตั้งบนพื้น กึ่งกลาง) */
function buildModel(T: Three, it: PlanItem, m: { scene?: Three; size?: { x: number; y: number; z: number } }): Three {
  const g = new T.Group();
  const s = m.size!;
  const inner = m.scene!.clone(true);
  const mc = it.modelColor;
  inner.traverse((n: Three) => {
    n.userData.sharedModel = true;
    if (!mc || !n.isMesh || !n.material) return;
    const recolor = (mm: Three) => { const c = mm.clone(); if (mc.mode === "solid") c.map = null; c.color?.set?.(mc.color); c.needsUpdate = true; return c; };
    n.material = Array.isArray(n.material) ? n.material.map(recolor) : recolor(n.material);
    n.userData.ownMat = true;
  });
  inner.scale.set(it.w / s.x, it.h / s.y, it.d / s.z);
  const box = new T.Box3().setFromObject(inner);
  const c = new T.Vector3(); box.getCenter(c);
  inner.position.set(-c.x, -box.min.y, -c.z);
  g.add(inner);
  return g;
}

/** ของบนชั้น = กล่องขนาดจริง + รูปปกด้านหน้า (หันหน้า) — ตำแหน่งในพิกัดของชิ้น */
/** ฐานหมุนของแต่ละฝั่ง (ใบหันหน้าออกฝั่งนั้น) */
const SIDE_ROT: Record<GoodSide, number> = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };
function addGoods(T: Three, g: Three, it: PlanItem, mat: (c: string | number, extra?: Record<string, unknown>) => Three, onTex: () => void) {
  const levels = new Map(shelfLevels(it).map((l) => [l.index, l]));
  for (const good of it.goods ?? []) {
    const lv = levels.get(good.level);
    if (!lv) continue;
    const side = goodSide(good);
    const inner = sideWidth(it, side);
    const s = goodSpan(good);
    const h = goodHeight(good);
    const y = lv.hang ? Math.max(h / 2, lv.y - 2 - h / 2) : lv.y + h / 2;
    // u = ซ้าย→ขวาเมื่อมองจากฝั่งนั้น · v = ระยะจากกลางชิ้นออกไปทางฝั่งนั้น
    const u = -inner / 2 + good.x;
    // ขอบชั้นฝั่งนั้น (ชั้นขั้นบันได: ยาว/ลึก/ถอยจากหน้า ตามที่ตั้ง)
    const b = levelBox(it, lv);
    const W = sideWidth(it, "front");
    const edge = side === "front" ? it.d / 2 - b.inset : side === "back" ? -(it.d / 2 - b.inset - b.d) : side === "left" ? W / 2 - b.x : -W / 2 + b.x + b.w;
    const v = lv.hang ? 0 : edge - (good.z ?? 0) - s.d / 2 - 1;
    const pos = side === "front" ? [u, v] : side === "back" ? [-u, -v] : side === "left" ? [-v, u] : [v, -u];
    const bag = new T.Group();
    const D = good.lay ? good.H : good.T;
    bag.add(new T.Mesh(new T.BoxGeometry(good.L, h, D), mat(good.est ? "#c4b5fd" : "#a78b6d")));
    if (good.img) {
      const tex = loadTex(T, good.img, onTex);
      if (tex) {
        const face = new T.Mesh(new T.PlaneGeometry(good.L, good.H), new T.MeshBasicMaterial({ map: tex, transparent: true }));
        if (good.lay) { face.rotation.x = -Math.PI / 2; face.position.set(0, h / 2 + 0.3, 0); }
        else face.position.set(0, 0, D / 2 + 0.3);
        bag.add(face);
      }
    }
    bag.userData.goodId = good.id;
    bag.position.set(pos[0], y, pos[1]);
    bag.rotation.y = SIDE_ROT[side] - (goodYaw(good) * Math.PI) / 180;
    g.add(bag);
  }
}

// ── รอบ 4: พื้น/ผนัง · ป้าย · ไฟ ─────────────────────────────────────────────

/** วัสดุพื้น/ผนัง: สี หรือรูปลายซ้ำทุก tile ซม. (รูปจากตัวอัปกลาง → ลิงก์ใน urls) */
function surfMat(T: Three, s: Surf | undefined, def: string, wcm: number, hcm: number, urls: Record<string, string | null | undefined> | undefined, onTex: () => void): Three {
  const url = s?.tex ? urls?.[s.tex] : null;
  const base = url && s?.tex ? loadUrlTex(T, url, onTex, s.tex) : null;
  if (base) {
    const t = base.clone(); t.needsUpdate = true;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    const tile = s?.tile || 60;
    t.repeat.set(Math.max(0.1, wcm / tile), Math.max(0.1, hcm / tile));
    const m = new T.MeshLambertMaterial({ map: t, color: s?.color ?? "#ffffff" });
    m.__ownMap = true;
    return m;
  }
  return new T.MeshLambertMaterial({ color: s?.color ?? def });
}

const urlTexCache = new Map<string, Three>();
function loadUrlTex(T: Three, url: string, onLoad: () => void, key = url): Three | null {
  const hit = urlTexCache.get(key);
  if (hit) return hit.image ? hit : null;
  const loader = new T.TextureLoader();
  loader.setCrossOrigin("anonymous");
  urlTexCache.set(key, loader.load(url, () => onLoad(), undefined, () => { /* เปิดไม่ได้ = ใช้สีแทน */ }));
  return null;
}

const imgCache = new Map<string, HTMLImageElement>();
function loadImg(url: string, onLoad: () => void, key = url): HTMLImageElement | null {
  const hit = imgCache.get(key);
  if (hit) return hit.complete && hit.naturalWidth ? hit : null;
  const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => onLoad(); im.src = url;
  imgCache.set(key, im);
  return null;
}

/** วาดหน้าป้าย (ข้อความ + โลโก้) ลงผืนผ้าใบ → ภาพ */
export function drawSignCanvas(sc: SignCfg, w: number, h: number, logo: HTMLImageElement | null): HTMLCanvasElement {
  const W = 512, H = Math.max(32, Math.min(1024, Math.round((512 * h) / Math.max(1, w))));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = sc.bg; ctx.fillRect(0, 0, W, H);
  let x0 = W * 0.06;
  if (logo) {
    const lh = H * 0.7, lw = (logo.naturalWidth / Math.max(1, logo.naturalHeight)) * lh;
    const lx = sc.text ? x0 : (W - lw) / 2;
    ctx.drawImage(logo, lx, (H - lh) / 2, lw, lh);
    x0 = lx + lw + W * 0.04;
  }
  if (sc.text) {
    const avail = W - x0 - W * 0.06;
    let fs = H * 0.55;
    ctx.font = `700 ${fs}px Sarabun, Tahoma, sans-serif`;
    const tw = ctx.measureText(sc.text).width;
    if (tw > avail) { fs = (fs * avail) / tw; ctx.font = `700 ${fs}px Sarabun, Tahoma, sans-serif`; }
    ctx.fillStyle = sc.fg; ctx.textBaseline = "middle"; ctx.textAlign = logo ? "left" : "center";
    ctx.fillText(sc.text, logo ? x0 : W / 2, H / 2);
  }
  return cv;
}

function addSignFace(T: Three, g: Three, it: PlanItem, sc: SignCfg, urls: Record<string, string | null | undefined> | undefined, onTex: () => void) {
  const url = sc.logo ? urls?.[sc.logo] : null;
  const logo = url && sc.logo ? loadImg(url, onTex, sc.logo) : null;
  const tex = new T.CanvasTexture(drawSignCanvas(sc, it.w, it.h, logo));
  const material = sc.glow ? new T.MeshBasicMaterial({ map: tex }) : new T.MeshLambertMaterial({ map: tex });
  material.__ownMap = true;
  const face = new T.Mesh(new T.PlaneGeometry(it.w * 0.98, it.h * 0.96), material);
  face.position.set(0, it.h / 2, it.d / 2 + 0.2);
  g.add(face);
  if (it.cat === "sign-hang") {
    const back = new T.Mesh(new T.PlaneGeometry(it.w * 0.98, it.h * 0.96), material.clone());
    back.material.__shared = false;
    back.position.set(0, it.h / 2, -it.d / 2 - 0.2); back.rotation.y = Math.PI;
    g.add(back);
  }
  if (sc.glow) {
    const pl = new T.PointLight(0xffffff, 0.35, 250, 2);
    pl.position.set(0, it.h / 2, it.d / 2 + 15); g.add(pl);
  }
}

/** แสงจากชิ้นไฟ (เฉพาะโหมดดูแสง) — พิกัดในชิ้น: ด้านหน้า = +z · คืนจำนวนดวง/ดวงที่มีเงา */
function addLights(T: Three, g: Three, it: PlanItem, lc: NonNullable<ReturnType<typeof lightCfg>>, maxLights: number, maxShadows: number): { lights: number; shadows: number } {
  const color = kelvinHex(lc.kelvin);
  let lights = 0, shadows = 0;
  const spot = (x: number, intensity: number, beam: number, tilt: number, shadow: boolean) => {
    if (lights >= maxLights) return;
    const s = new T.SpotLight(color, intensity, 900, (Math.min(160, beam) / 2) * (Math.PI / 180), 0.45, 1.2);
    s.position.set(x, 0, 0);
    const tgt = new T.Object3D();
    const tr = (tilt * Math.PI) / 180;
    tgt.position.set(x, -100 * Math.cos(tr), 100 * Math.sin(tr));
    g.add(tgt); s.target = tgt;
    if (shadow && shadows < maxShadows) {
      s.castShadow = true; s.shadow.mapSize.set(512, 512); s.shadow.camera.near = 5; s.shadow.camera.far = 900; s.shadow.bias = -0.0008;
      shadows++;
    }
    g.add(s); lights++;
  };
  if (lc.kind === "track") {
    for (let i = 0; i < 4; i++) spot(-it.w * 0.375 + (i * it.w * 0.75) / 3, lc.power * 0.9, lc.beam, lc.tilt, true);
  } else if (lc.kind === "strip") {
    const n = Math.max(1, Math.min(4, Math.round(it.w / 50)));
    for (let i = 0; i < n; i++) spot(n === 1 ? 0 : -it.w / 2 + ((i + 0.5) * it.w) / n, lc.power * 0.55, lc.beam, lc.tilt, false);
  } else if (lc.kind === "point") {
    const p = new T.PointLight(color, lc.power * 1.1, 700, 1.4);
    p.position.set(0, it.h * 0.3, 0); g.add(p); lights++;
  } else {
    spot(0, lc.power * 1.3, lc.beam, lc.tilt, true);
  }
  // ตัวโคมสว่างขึ้นในโหมดดูแสง
  g.traverse((n: Three) => { if (n.isMesh && n.material?.emissive) { n.material.emissive.set(color); n.material.emissiveIntensity = 1; } });
  return { lights, shadows };
}

// ── โหลดโมเดลครั้งเดียวต่อไฟล์ (ใช้ทั้งภาพ 3D และภาพด้านหน้าในป๊อปจัดกระเป๋า) ──
const modelPromise = new Map<string, Promise<void>>();
function ensureModel(url: string): Promise<void> {
  const hit = modelPromise.get(url);
  if (hit) return hit;
  modelCache.set(url, { state: "loading" });
  const p = loadGltfLoader().then((T) => new Promise<void>((resolve) => {
    new T.GLTFLoader().load(url, (gltf: Three) => {
      const box = new T.Box3().setFromObject(gltf.scene);
      const s = new T.Vector3(); box.getSize(s);
      modelCache.set(url, { state: "ok", scene: gltf.scene, size: { x: s.x || 1, y: s.y || 1, z: s.z || 1 } });
      resolve();
    }, undefined, () => { modelCache.set(url, { state: "error" }); resolve(); });
  })).catch(() => { modelCache.set(url, { state: "error" }); });
  modelPromise.set(url, p);
  return p;
}

let viewRenderer: Three | null = null;
/**
 * ภาพด้านหน้า/หลัง/ซ้าย/ขวา ของชิ้น (มองตรง ไม่มีมุมเอียง · สเกลจริง) — ใช้เป็นพื้นหลังในป๊อปจัดกระเป๋า + รูปโมเดลในคลัง
 * คืน dataURL PNG พื้นใส · กว้าง = ก (หน้า/หลัง) หรือ ลึก (ซ้าย/ขวา) · สูง = ส ของชิ้น
 */
export async function renderItemView(it: PlanItem, side: GoodSide | "34", modelUrl: string | null, maxPx = 1200): Promise<string | null> {
  const T = await loadThree();
  if (modelUrl) await ensureModel(modelUrl);
  const m = modelUrl ? modelCache.get(modelUrl) : undefined;
  const mat = (color: string | number, extra: Record<string, unknown> = {}) => new T.MeshLambertMaterial({ color, ...extra });
  const g = m?.state === "ok" ? buildModel(T, it, m) : buildItem(T, it, mat);
  const W = side === "front" || side === "back" ? it.w : side === "34" ? Math.max(it.w, it.d) * 1.25 : it.d;
  const scale = Math.min(6, maxPx / Math.max(W, it.h));
  let pw = Math.max(16, Math.round(W * scale)), ph = Math.max(16, Math.round(it.h * scale));
  if (side === "34") { pw = Math.round(Math.min(maxPx, 1000)); ph = Math.round(pw * 0.8); }
  viewRenderer ??= new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
  const r = viewRenderer;
  r.setPixelRatio(1); r.setSize(pw, ph); r.setClearColor(0xffffff, 0);
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xffffff, 0xd6d3cc, 0.85));
  const sun = new T.DirectionalLight(0xffffff, 0.45); scene.add(sun);
  scene.add(g);
  const far = Math.max(it.w, it.d) * 2 + 500;
  let cam: Three;
  let p: number[];
  if (side === "34") {
    // มุมเฉียงหน้า-ซ้าย สูงกว่าตาเล็กน้อย (ภาพแนบให้ AI ดูทรง)
    const R = Math.max(it.w, it.d, it.h) * 1.9;
    cam = new T.PerspectiveCamera(32, pw / ph, 1, 20000);
    p = [-R * 0.62, 0, R * 0.78];
    cam.position.set(p[0], it.h * 0.5 + R * 0.35, p[2]); cam.lookAt(0, it.h * 0.45, 0);
  } else {
    cam = new T.OrthographicCamera(-W / 2, W / 2, it.h / 2, -it.h / 2, 1, 10000);
    p = side === "front" ? [0, 0, far] : side === "back" ? [0, 0, -far] : side === "left" ? [-far, 0, 0] : [far, 0, 0];
    cam.position.set(p[0], it.h / 2, p[2]); cam.lookAt(0, it.h / 2, 0);
  }
  sun.position.set(p[0] * 0.5 + 200, it.h * 2 + 300, p[2] * 0.5 + 200);
  r.render(scene, cam);
  const url = r.domElement.toDataURL("image/png");
  disposeGroup(scene);
  return url;
}

function loadTex(T: Three, key: string, onLoad: () => void): Three | null {
  const url = r2ReadableUrl(r2ImageUrl(key, 400) ?? "", typeof window !== "undefined" ? window.location.origin : "");
  if (!url) return null;
  const hit = texCache.get(url);
  if (hit) return hit.image ? hit : null;
  const loader = new T.TextureLoader();
  loader.setCrossOrigin("anonymous");
  const tex = loader.load(url, () => onLoad(), undefined, () => { /* รูปเปิดไม่ได้ = โชว์กล่องเฉย ๆ */ });
  texCache.set(url, tex);
  return null;
}

/** สร้างชิ้น 3D ตามทรงในคลัง — จุดอ้างอิง = กึ่งกลางพื้นของชิ้น · ด้านหน้า = +z */
export function buildItem(T: Three, it: Pick<PlanItem, "cat" | "w" | "d" | "h" | "color"> & { levels?: (number | LevelDef)[] }, mat: (c: string | number, extra?: Record<string, unknown>) => Three): Three {
  const g = new T.Group();
  const home=homeModel(T,it,mat);
  if(home)return home;
  const shape = CATALOG_BY_KEY[it.cat]?.shape ?? "box";
  if (shape === "shelf" && it.levels?.length) {
    // ระดับชั้นที่ตั้งเอง → วาดแผ่นชั้นตามนั้น
    const t0 = Math.min(4, it.w / 10, it.d / 4);
    const add = (bw: number, bh: number, bd: number, x: number, y: number, z: number, c: string = it.color) => { const m = new T.Mesh(new T.BoxGeometry(Math.max(0.5, bw), Math.max(0.5, bh), Math.max(0.5, bd)), mat(c)); m.position.set(x, y, z); g.add(m); };
    add(t0, it.h, it.d, -it.w / 2 + t0 / 2, it.h / 2, 0); add(t0, it.h, it.d, it.w / 2 - t0 / 2, it.h / 2, 0);
    add(it.w, it.h, 2, 0, it.h / 2, -it.d / 2 + 1, shade(it.color, -0.12));
    for (const lv of it.levels.map(levelDef)) {
      const b = levelBox(it, lv);
      const W = it.w - t0 * 2;
      add(b.w, 2.5, Math.max(1, b.d - 2), -W / 2 + b.x + b.w / 2, Math.max(1.25, lv.y - 1.25), it.d / 2 - b.inset - b.d / 2 + 1);
    }
    return g;
  }
  const { w, d, h, color } = it;
  const box = (bw: number, bh: number, bd: number, x: number, y: number, z: number, c: string | number = color, extra?: Record<string, unknown>) => {
    const m = new T.Mesh(new T.BoxGeometry(Math.max(0.5, bw), Math.max(0.5, bh), Math.max(0.5, bd)), mat(c, extra));
    m.position.set(x, y, z); g.add(m); return m;
  };
  const cyl = (r1: number, r2: number, ch: number, y: number, c: string | number = color, sx = 1, sz = 1) => {
    const m = new T.Mesh(new T.CylinderGeometry(r1, r2, Math.max(0.5, ch), 24), mat(c));
    m.position.set(0, y, 0); m.scale.set(sx, 1, sz); g.add(m); return m;
  };
  const t = Math.min(4, w / 10, d / 4);
  switch (shape) {
    case "shelf": {
      // โครงข้าง + หลัง + แผ่นชั้น (จำนวนตาม shelfBoardCount — ตรงกับตอนวางของ) เปิดด้านหน้า
      box(t, h, d, -w / 2 + t / 2, h / 2, 0); box(t, h, d, w / 2 - t / 2, h / 2, 0);
      box(w, h, 2, 0, h / 2, -d / 2 + 1, shade(color, -0.12));
      const n = shelfBoardCount(h);
      for (let i = 0; i <= n; i++) box(w - t * 2, 2.5, d - 2, 0, Math.min(h - 1.25, 1.25 + (i * (h - 2.5)) / n), 1);
      break;
    }
    case "rack": {
      box(3, h, 3, -w / 2 + 2, h / 2, 0, "#57534e"); box(3, h, 3, w / 2 - 2, h / 2, 0, "#57534e");
      box(w, 3, 3, 0, h - 2, 0, "#57534e"); box(w, 2, d, 0, 2, 0, "#78716c");
      break;
    }
    case "table": {
      box(w, 4, d, 0, h - 2, 0);
      const lx = w / 2 - 4, lz = d / 2 - 4;
      [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]].forEach(([x, z]) => box(4, h - 4, 4, x, (h - 4) / 2, z, shade(color, -0.25)));
      break;
    }
    case "round": cyl(w / 2, w / 2, h, h / 2, color, 1, d / w); break;
    case "column": box(w, h, d, 0, h / 2, 0); break;
    case "plant": {
      cyl(w * 0.22, w * 0.18, h * 0.25, h * 0.125, "#a8a29e");
      const m = new T.Mesh(new T.SphereGeometry(w / 2, 16, 12), mat(color)); m.position.set(0, h * 0.62, 0); m.scale.set(1, (h * 0.75) / w, d / w); g.add(m);
      break;
    }
    case "mannequin": {
      const s = h / 180;
      cyl(w * 0.18, w * 0.25, h * 0.05, h * 0.025, "#a8a29e");
      cyl(2 * s, 2 * s, h * 0.45, h * 0.27, "#a8a29e");
      cyl(w * 0.28, w * 0.22, h * 0.32, h * 0.62, color, 1, 0.7);
      const head = new T.Mesh(new T.SphereGeometry(w * 0.17, 16, 12), mat(color)); head.position.set(0, h * 0.89, 0); g.add(head);
      break;
    }
    case "panel": box(w, h, Math.max(1, d), 0, h / 2, 0, color, /mirror/.test(it.cat) ? { emissive: 0x335577, emissiveIntensity: 0.15 } : undefined); break;
    case "light": {
      box(w, h, d, 0, h / 2, 0, color, { emissive: 0xfff3c4, emissiveIntensity: 0.9 });
      break;
    }
    case "booth": {
      box(w, h, 3, 0, h / 2, -d / 2 + 1.5); box(3, h, d, -w / 2 + 1.5, h / 2, 0); box(3, h, d, w / 2 - 1.5, h / 2, 0);
      box(w - 6, h * 0.85, 1, 0, h * 0.85 / 2 + h * 0.08, d / 2 - 1, shade(color, 0.15), { transparent: true, opacity: 0.6 });
      break;
    }
    default: box(w, h, d, 0, h / 2, 0);
  }
  return g;
}

/** ปรับสีอ่อน/เข้ม (amt -1..1) */
function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

// ── รูปเฟอร์นิเจอร์ในคลัง (เจ้าของขอ 2026-12-02 "ชั้นวางหรือรายการเฟอ อยากให้มีรูปด้วย") ──
// วาดจากทรง 3D ตัวเดียวกับในผัง ครั้งเดียวต่อการเปิดหน้า แล้วเก็บเป็นรูปเล็ก
let thumbsPromise: Promise<Record<string, string>> | null = null;
export function loadCatalogThumbs(): Promise<Record<string, string>> {
  thumbsPromise ??= loadThree().then(async (T) => {
    const S = 96;
    const canvas = document.createElement("canvas");
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: true });
    renderer.setPixelRatio(1); renderer.setSize(S, S); renderer.setClearColor(0xffffff, 0);
    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xffffff, 0xd6d3cc, 0.8));
    const sun = new T.DirectionalLight(0xffffff, 0.55); sun.position.set(300, 600, 500); scene.add(sun);
    const camera = new T.PerspectiveCamera(30, 1, 1, 5000);
    const mat = (color: string | number, extra: Record<string, unknown> = {}) => new T.MeshLambertMaterial({ color, ...extra });
    const out: Record<string, string> = {};
    let batch=0;
    for (const c of SHOP_CATALOG) {
      if(++batch%6===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
      const g = buildItem(T, { cat: c.key, w: c.w, d: c.d, h: Math.max(c.h, 2), color: c.color }, mat);
      scene.add(g);
      const box = new T.Box3().setFromObject(g);
      const size = new T.Vector3(); box.getSize(size);
      const ctr = new T.Vector3(); box.getCenter(ctr);
      const r = Math.max(size.x, size.y, size.z) * 0.5 + 1;
      const dist = r / Math.sin((30 * Math.PI) / 360) * 1.39;
      camera.position.set(ctr.x + dist * 0.55, ctr.y + dist * 0.45, ctr.z + dist * 0.7);
      camera.lookAt(ctr);
      renderer.render(scene, camera);
      out[c.key] = canvas.toDataURL("image/png");
      scene.remove(g);
      g.traverse((n: Three) => { n.geometry?.dispose?.(); n.material?.dispose?.(); });
    }
    renderer.dispose();
    renderer.forceContextLoss?.();
    return out;
  }).catch((e) => { thumbsPromise = null; throw e; });
  return thumbsPromise;
}

// ── รอบ 4+: ภาพ 3D ในป๊อปจัดกระเป๋า (เจ้าของขอ 2026-12-03 "อยากให้เปลี่ยนเป็น view 3D จะได้วางง่าย") ──

/** จุดที่ปล่อยของบนผิวชั้น (หน่วยแบบ good: ฝั่งหน้า · u = กลางใบจากซ้าย · frontDist = ระยะจากขอบหน้าชั้นถึงจุด) */
export type ShelfDropPoint = { level: number; u: number; frontDist: number };

/** ตำแหน่งบนชั้นของใบนี้ เมื่อลากไปที่จุด (px, pz) ในพิกัดชิ้น (ใช้กับการลากใน 3D) */
function goodAtPoint(it: PlanItem, good: { side?: GoodSide; level: number } & Parameters<typeof goodSpan>[0], px: number, pz: number): { x: number; z: number } | null {
  const lv = shelfLevels(it).find((l) => l.index === good.level);
  if (!lv) return null;
  const side = goodSide(good);
  const inner = sideWidth(it, side);
  const s = goodSpan(good);
  const b = levelBox(it, lv);
  const W = sideWidth(it, "front");
  const edge = side === "front" ? it.d / 2 - b.inset : side === "back" ? -(it.d / 2 - b.inset - b.d) : side === "left" ? W / 2 - b.x : -W / 2 + b.x + b.w;
  const [u, v] = side === "front" ? [px, pz] : side === "back" ? [-px, -pz] : side === "left" ? [pz, -px] : [-pz, px];
  return { x: Math.round((u + inner / 2) * 2) / 2, z: lv.hang ? 0 : Math.max(0, Math.round((edge - v - s.d / 2 - 1) * 2) / 2) };
}

export function GoodsStage3D({ item, modelUrl, selId, readOnly, height = 420, onSelect, onDragStart, onMoveGood, onDropTray, dropMime }: {
  item: PlanItem; modelUrl: string | null; selId: string | null; readOnly?: boolean; height?: number;
  onSelect: (id: string | null) => void; onDragStart: () => void;
  onMoveGood: (id: string, p: { x: number; z: number }) => void;
  /** ปล่อยของจากกล่องฝากบนผิวชั้น */
  onDropTray?: (e: DragEvent, p: ShelfDropPoint) => void; dropMime?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<{ T: Three; renderer: Three; scene: Three; camera: Three; root: Three; th: number; ph: number; dist: number; target: { x: number; y: number; z: number } } | null>(null);
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [over, setOver] = useState(false);
  const itemRef = useRef(item); itemRef.current = item;
  const cb = useRef({ onSelect, onDragStart, onMoveGood, onDropTray }); cb.current = { onSelect, onDragStart, onMoveGood, onDropTray };
  const render = () => {
    const s = st.current; if (!s) return;
    const c = s.camera, t = s.target;
    c.position.set(t.x + s.dist * Math.sin(s.ph) * Math.sin(s.th), t.y + s.dist * Math.cos(s.ph), t.z + s.dist * Math.sin(s.ph) * Math.cos(s.th));
    c.lookAt(t.x, t.y, t.z);
    s.renderer.render(s.scene, c);
  };
  const renderRef = useRef(render); renderRef.current = render;

  useEffect(() => {
    let alive = true, cleanup = () => {};
    loadThree().then((T) => {
      if (!alive || !host.current) return;
      const el = host.current;
      const renderer = new T.WebGLRenderer({ antialias: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setClearColor(0xf8f7f4);
      el.appendChild(renderer.domElement);
      const scene = new T.Scene();
      scene.add(new T.HemisphereLight(0xffffff, 0xd6d3cc, 0.85));
      const sun = new T.DirectionalLight(0xffffff, 0.5); sun.position.set(-300, 600, 500); scene.add(sun);
      const camera = new T.PerspectiveCamera(40, 1, 1, 20000);
      const root = new T.Group(); scene.add(root);
      const it0 = itemRef.current;
      st.current = { T, renderer, scene, camera, root, th: -0.55, ph: 1.05, dist: Math.max(it0.w, it0.d, it0.h) * 2.1, target: { x: 0, y: it0.h * 0.45, z: 0 } };
      const size = () => { const w = el.clientWidth || 300, h = el.clientHeight || 300; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); renderRef.current(); };
      const ro = new ResizeObserver(size); ro.observe(el);
      const ray = (cx: number, cy: number) => {
        const r = renderer.domElement.getBoundingClientRect();
        const rc = new T.Raycaster();
        rc.setFromCamera(new T.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
        return rc;
      };
      const goodOf = (o: Three): string | null => { let c = o; while (c) { if (c.userData?.goodId) return c.userData.goodId as string; c = c.parent; } return null; };
      type D = { kind: "orbit"; x: number; y: number; th: number; ph: number; moved: boolean } | { kind: "good"; id: string; plane: Three; moved: boolean; x: number; y: number };
      let drag: D | null = null;
      const down = (e: PointerEvent) => {
        el.setPointerCapture(e.pointerId);
        const s = st.current!;
        const hit = ray(e.clientX, e.clientY).intersectObjects(s.root.children, true).find((h: { object: Three }) => goodOf(h.object));
        const id = hit ? goodOf(hit.object) : null;
        if (id) {
          cb.current.onSelect(id);
          const g = itemRef.current.goods?.find((x) => x.id === id);
          const lv = g ? shelfLevels(itemRef.current).find((l) => l.index === g.level) : null;
          if (!readOnly && g && lv && !lv.hang) { drag = { kind: "good", id, plane: new T.Plane(new T.Vector3(0, 1, 0), -lv.y), moved: false, x: e.clientX, y: e.clientY }; return; }
        }
        drag = { kind: "orbit", x: e.clientX, y: e.clientY, th: s.th, ph: s.ph, moved: false };
      };
      const move = (e: PointerEvent) => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) <= 3) return;
        if (!drag.moved && drag.kind === "good") cb.current.onDragStart();
        drag.moved = true;
        const s = st.current!;
        if (drag.kind === "orbit") { s.th = drag.th - dx * 0.008; s.ph = Math.max(0.15, Math.min(1.55, drag.ph - dy * 0.008)); renderRef.current(); return; }
        const p = new T.Vector3();
        if (!ray(e.clientX, e.clientY).ray.intersectPlane(drag.plane, p)) return;
        const g = itemRef.current.goods?.find((x) => x.id === (drag as { id: string }).id);
        const pos = g ? goodAtPoint(itemRef.current, g, p.x, p.z) : null;
        if (pos && g) cb.current.onMoveGood(g.id, pos);
      };
      const up = () => { const d = drag; drag = null; if (d?.kind === "orbit" && !d.moved) cb.current.onSelect(null); };
      const wheel = (e: WheelEvent) => { e.preventDefault(); const s = st.current!; s.dist = Math.max(30, Math.min(5000, s.dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); renderRef.current(); };
      // ปล่อยของจากกล่องฝาก → หาผิวชั้นที่ชี้อยู่ (ใกล้กล้องที่สุด ที่อยู่ในช่วงชั้น)
      const dragOver = (e: DragEvent) => { if (!cb.current.onDropTray || !dropMime || !e.dataTransfer?.types.includes(dropMime)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); };
      const dragLeave = () => setOver(false);
      const drop = (e: DragEvent) => {
        if (!cb.current.onDropTray || !dropMime || !e.dataTransfer?.types.includes(dropMime)) return;
        e.preventDefault(); setOver(false);
        const it = itemRef.current;
        const rc = ray(e.clientX, e.clientY);
        let best: { d: number; p: ShelfDropPoint } | null = null;
        const W = sideWidth(it, "front");
        for (const lv of shelfLevels(it)) {
          if (lv.hang) continue;
          const b = levelBox(it, lv);
          const p = new T.Vector3();
          if (!rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -lv.y), p)) continue;
          const x0 = -W / 2 + b.x, zf = it.d / 2 - b.inset;
          if (p.x < x0 - 2 || p.x > x0 + b.w + 2 || p.z > zf + 2 || p.z < zf - b.d - 2) continue;
          const dist = p.distanceTo(st.current!.camera.position);
          if (!best || dist < best.d) best = { d: dist, p: { level: lv.index, u: p.x + W / 2, frontDist: Math.max(0, zf - p.z) } };
        }
        if (best) cb.current.onDropTray(e, best.p);
      };
      el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
      el.addEventListener("wheel", wheel, { passive: false });
      el.addEventListener("dragover", dragOver); el.addEventListener("dragleave", dragLeave); el.addEventListener("drop", drop);
      size(); setReady(true);
      cleanup = () => {
        ro.disconnect();
        el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
        el.removeEventListener("wheel", wheel); el.removeEventListener("dragover", dragOver); el.removeEventListener("dragleave", dragLeave); el.removeEventListener("drop", drop);
        disposeGroup(root); renderer.dispose(); renderer.domElement.remove(); st.current = null;
      };
    }).catch(() => {});
    return () => { alive = false; cleanup(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (modelUrl) void ensureModel(modelUrl).then(() => setTick((t) => t + 1)); }, [modelUrl]);

  // วาดชิ้น + กระเป๋าใหม่เมื่อข้อมูลเปลี่ยน
  useEffect(() => {
    const s = st.current;
    if (!s || !ready) return;
    const { T, root } = s;
    disposeGroup(root);
    const mat = (color: string | number, extra: Record<string, unknown> = {}) => new T.MeshLambertMaterial({ color, ...extra });
    const m = item.model ? modelForRef(item.model.ref, modelUrl) : undefined;
    const g = m?.state === "ok" ? buildModel(T, item, m) : buildItem(T, item, mat);
    if (item.goods?.length) addGoods(T, g, item, mat, () => setTick((t) => t + 1));
    root.add(g);
    // เส้นขอบผิวชั้น (ช่วยเล็งตอนวาง)
    const W = sideWidth(item, "front");
    for (const lv of shelfLevels(item)) {
      if (lv.hang) continue;
      const b = levelBox(item, lv);
      const x0 = -W / 2 + b.x, zf = item.d / 2 - b.inset, y = lv.y + 0.3;
      const pts = [[x0, zf], [x0 + b.w, zf], [x0 + b.w, zf - b.d], [x0, zf - b.d], [x0, zf]].map(([x, z]) => new T.Vector3(x, y, z));
      const line = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.55 }));
      root.add(line);
    }
    if (selId) {
      const sel = g.children.find((c: Three) => c.userData?.goodId === selId);
      if (sel) { const h = new T.Box3Helper(new T.Box3().setFromObject(sel), 0x4f46e5); root.add(h); }
    }
    renderRef.current();
  }, [item, selId, ready, tick, modelUrl]);

  const btn = "rounded-md border border-slate-200 bg-white/95 px-2 py-1 text-[11px] text-slate-600 shadow-sm hover:bg-slate-50";
  const view = (th: number, ph: number) => { const s = st.current; if (!s) return; s.th = th; s.ph = ph; renderRef.current(); };
  return (
    <div className={`relative w-full overflow-hidden rounded-lg border ${over ? "border-indigo-400 ring-2 ring-indigo-200" : "border-slate-200"}`} style={{ height }}>
      <div ref={host} className="h-full w-full touch-none" />
      {!ready && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">กำลังโหลดภาพ 3D…</div>}
      <div className="pointer-events-none absolute left-2 top-2 rounded bg-white/85 px-2 py-0.5 text-[11px] text-slate-500">{readOnly ? "ลากหมุนดู · ลูกกลิ้ง = ซูม" : "ลากกระเป๋า = ย้ายบนผิวชั้น · ลากที่ว่าง = หมุนดู · ลูกกลิ้ง = ซูม · ลากจากกล่องฝากมาวางได้"}</div>
      <div className="absolute bottom-2 right-2 flex gap-1">
        <button type="button" className={btn} onClick={() => view(0, 1.45)}>หน้า</button>
        <button type="button" className={btn} onClick={() => view(Math.PI, 1.45)}>หลัง</button>
        <button type="button" className={btn} onClick={() => view(-Math.PI / 2, 1.45)}>ซ้าย</button>
        <button type="button" className={btn} onClick={() => view(Math.PI / 2, 1.45)}>ขวา</button>
        <button type="button" className={btn} onClick={() => view(0, 0.15)}>บน</button>
        <button type="button" className={btn} onClick={() => view(-0.55, 1.05)}>เฉียง</button>
      </div>
    </div>
  );
}
