"use client";

/**
 * 🛋️ แอปจัดร้าน — มุมมอง 3D (ข้อมูลชุดเดียวกับผัง 2D · หน่วยซม.)
 *   แบบ The Sims (เจ้าของขอ 2026-12-02): ลากชิ้น = ย้ายบนพื้น (ปัด 5 ซม. · Alt = ไม่ปัด) · ปุ่มหมุน ⟲ ⟳ ข้างล่าง (หรือกด R)
 *   ลากพื้นที่ว่าง = หมุนกล้อง · คลิกขวาลาก / Shift+ลาก = เลื่อนกล้อง · ลูกกลิ้ง = ซูม · คลิกชิ้น = เลือก
 *   ไลบรารี 3D ตัวกลาง lib/three-loader (three r128 ใน public/vendor · โหลดเฉพาะตอนเปิดแท็บ 3D) — ห้ามลงแพ็กเกจ three ซ้ำ
 *   ผนังโปร่งใส ผนังด้านที่หันหากล้องซ่อนเอง · ผนังที่เอาออก (openWalls) ไม่วาด
 *   ของบนชั้น (goods) = กล่องขนาดจริง + รูปปกสินค้าด้านหน้า · โมเดล .glb ที่อัปเอง ย่อ/ขยายให้พอดีกล่อง ก×ล×ส ของชิ้น
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { loadGltfLoader, loadThree, type Three } from "@/lib/three-loader";
import { r2ImageUrl, r2ReadableUrl } from "@/lib/r2-image";
import { CATALOG_BY_KEY, goodSpan, openingSpan, placeInRoom, shelfBoardCount, shelfInnerWidth, shelfLevels, SHOP_CATALOG, type PlanData, type PlanItem, type Wall } from "@/lib/shop-planner";

type Rig = {
  T: Three; renderer: Three; scene: Three; camera: Three; root: Three; walls: { mesh: Three; nx: number; nz: number }[];
  th: number; ph: number; dist: number; target: { x: number; y: number; z: number }; fitted: boolean;
};

const WALL_ORDER: Wall[] = ["n", "s", "w", "e"];

// ── คลังรูปที่โหลดแล้ว (ใช้ซ้ำทั้งหน้า ไม่ทิ้งตอนวาดใหม่) ──
const texCache = new Map<string, Three>();
/** ภาพ 3D มุมที่เปิดอยู่ตอนนี้ (รอบ 3: ใส่ในใบพิมพ์ / บันทึกรูปผัง) — null = ยังไม่ได้เปิดมุม 3D · ซ่อนกรอบชิ้นที่เลือกก่อนถ่าย */
export const plan3dSnapshot: { current: null | ((type?: "image/jpeg" | "image/png") => string | null) } = { current: null };
const modelCache = new Map<string, { state: "loading" | "ok" | "error"; scene?: Three; size?: { x: number; y: number; z: number } }>();

export function Plan3D({ data, selectedId, onSelect, readOnly, onDragStart, onMove, onRotate, height, modelUrls }: {
  data: PlanData;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  readOnly?: boolean;
  onDragStart?: () => void;
  /** วางชิ้นที่ลากเสร็จ (เรียกครั้งเดียวตอนปล่อย) */
  onMove?: (id: string, x: number, y: number) => void;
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
  const dataRef = useRef(data); dataRef.current = data;
  const roRef = useRef(readOnly); roRef.current = readOnly;
  const cb = useRef({ onSelect, onDragStart, onMove }); cb.current = { onSelect, onDragStart, onMove };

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
      renderer.setClearColor(0xf1f5f9);
      el.appendChild(renderer.domElement);
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(45, 1, 5, 20000);
      scene.add(new T.HemisphereLight(0xffffff, 0xd6d3cc, 0.75));
      const sun = new T.DirectionalLight(0xffffff, 0.55); sun.position.set(400, 900, 600); scene.add(sun);
      const root = new T.Group(); scene.add(root);
      rig.current = { T, renderer, scene, camera, root, walls: [], th: 0.6, ph: 0.95, dist: 900, target: { x: 0, y: 60, z: 0 }, fitted: false };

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
        | { kind: "item"; id: string; group: Three; off: { x: number; z: number }; x: number; y: number; moved: boolean; pos: { x: number; y: number } };
      let drag: Drag | null = null;
      const down = (e: PointerEvent) => {
        const r = rig.current!;
        el.setPointerCapture(e.pointerId);
        const pan = e.button === 2 || e.shiftKey;
        if (!pan && !roRef.current) {
          const hit = rayAt(e).intersectObjects(r.root.children, true).find((h: { object: Three }) => findItemId(h.object));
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
    const urls = new Set(data.items.map((it) => (it.model ? modelUrls?.[it.model.ref] : null)).filter((u): u is string => !!u));
    for (const url of urls) {
      if (modelCache.has(url)) continue;
      modelCache.set(url, { state: "loading" });
      loadGltfLoader().then((T) => new T.GLTFLoader().load(url, (gltf: Three) => {
        const box = new T.Box3().setFromObject(gltf.scene);
        const s = new T.Vector3(); box.getSize(s);
        modelCache.set(url, { state: "ok", scene: gltf.scene, size: { x: s.x || 1, y: s.y || 1, z: s.z || 1 } });
        setTick((t) => t + 1);
      }, undefined, () => { modelCache.set(url, { state: "error" }); setTick((t) => t + 1); }))
        .catch(() => { modelCache.set(url, { state: "error" }); setTick((t) => t + 1); });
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
    const floor = new T.Mesh(new T.BoxGeometry(room.w, 2, room.d), mat(0xe9e5dc));
    floor.position.set(room.w / 2, -1, room.d / 2); root.add(floor);
    const grid = new T.GridHelper(Math.max(room.w, room.d), Math.round(Math.max(room.w, room.d) / 50), 0xcfcac0, 0xdedad2);
    grid.position.set(room.w / 2, 0.3, room.d / 2);
    grid.scale.set(room.w / Math.max(room.w, room.d), 1, room.d / Math.max(room.w, room.d));
    root.add(grid);

    // ผนัง 4 ด้าน (โปร่ง) — nx/nz = ทิศชี้ออกนอกห้อง · ผนังที่เอาออกไม่วาด
    r.walls = [];
    const wallMat = mat(0xf5f3ee, { transparent: true, opacity: 0.55, side: T.DoubleSide });
    const walls: [number, number, number, number, number][] = [
      [room.w / 2, room.h / 2, -5, room.w, 10], [room.w / 2, room.h / 2, room.d + 5, room.w, 10],
      [-5, room.h / 2, room.d / 2, 10, room.d], [room.w + 5, room.h / 2, room.d / 2, 10, room.d],
    ];
    const normals = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const wallByKey = new Map<Wall, Three>();
    walls.forEach(([x, y, z, w, d], i) => {
      if (open.has(WALL_ORDER[i])) return;
      const m = new T.Mesh(new T.BoxGeometry(w, room.h, d), wallMat);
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

    const onTex = () => setTick((t) => t + 1);
    for (const it of data.items) {
      const url = it.model ? modelUrls?.[it.model.ref] : null;
      const model = url ? modelCache.get(url) : undefined;
      const g = model?.state === "ok" ? buildModel(T, it, model) : buildItem(T, it, mat);
      if (it.goods?.length) addGoods(T, g, it, mat, onTex);
      g.userData.itemId = it.id;
      g.position.set(it.x, it.elev, it.y);
      g.rotation.y = -(it.rot * Math.PI) / 180;
      root.add(g);
      if (it.id === selectedId) {
        const helper = new T.Box3Helper(new T.Box3().setFromObject(g), 0x4f46e5);
        helper.userData.selHelper = true;
        root.add(helper);
      }
    }
    render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, selectedId, ready, tick, modelUrls]);

  const zoom = (f: number) => { const r = rig.current; if (!r) return; r.dist = Math.max(150, Math.min(8000, r.dist * f)); render(); };
  const reset = () => { const r = rig.current; if (!r) return; const { room } = dataRef.current; r.th = 0.6; r.ph = 0.95; r.target = { x: room.w / 2, y: Math.min(80, room.h / 3), z: room.d / 2 }; r.dist = Math.max(room.w, room.d) * 1.5; render(); };
  const top = () => { const r = rig.current; if (!r) return; r.th = 0; r.ph = 0.12; render(); };
  const eye = () => { const r = rig.current; if (!r) return; r.ph = 1.45; r.dist = Math.max(dataRef.current.room.w, dataRef.current.room.d) * 0.9; render(); };
  const sel = data.items.find((i) => i.id === selectedId);
  const modelState = sel?.model ? (modelUrls?.[sel.model.ref] ? modelCache.get(modelUrls[sel.model.ref]!)?.state ?? "loading" : "loading") : null;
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
        <button type="button" onClick={eye} className={btn}>มุมคนเดิน</button>
        <button type="button" onClick={top} className={btn}>มองบน</button>
        <button type="button" onClick={reset} className={btn}>มุมเริ่มต้น</button>
      </div>
      <div className="pointer-events-none absolute left-2 top-2 rounded bg-white/85 px-2 py-0.5 text-[11px] text-slate-500">
        {readOnly ? "ลากเพื่อหมุนกล้อง · ลูกกลิ้ง = ซูม" : "ลากชิ้น = ย้าย · ลากที่ว่าง = หมุนกล้อง · คลิกขวาลาก = เลื่อน · ลูกกลิ้ง = ซูม"}
      </div>
    </div>
  );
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
      if (n.userData?.sharedModel) return;   // โมเดลที่ cache ไว้ ใช้ซ้ำ
      n.geometry?.dispose?.();
      if (n.material && !n.material.__shared) n.material.dispose?.();
    });
  }
}

/** โมเดล .glb → ย่อ/ขยายให้พอดีกล่อง ก×ล×ส ของชิ้น (ตั้งบนพื้น กึ่งกลาง) */
function buildModel(T: Three, it: PlanItem, m: { scene?: Three; size?: { x: number; y: number; z: number } }): Three {
  const g = new T.Group();
  const s = m.size!;
  const inner = m.scene!.clone(true);
  inner.traverse((n: Three) => { n.userData.sharedModel = true; });
  inner.scale.set(it.w / s.x, it.h / s.y, it.d / s.z);
  const box = new T.Box3().setFromObject(inner);
  const c = new T.Vector3(); box.getCenter(c);
  inner.position.set(-c.x, -box.min.y, -c.z);
  g.add(inner);
  return g;
}

/** ของบนชั้น = กล่องขนาดจริง + รูปปกด้านหน้า (หันหน้า) — ตำแหน่งในพิกัดของชิ้น */
function addGoods(T: Three, g: Three, it: PlanItem, mat: (c: string | number, extra?: Record<string, unknown>) => Three, onTex: () => void) {
  const levels = new Map(shelfLevels(it).map((l) => [l.index, l]));
  const inner = shelfInnerWidth(it);
  for (const good of it.goods ?? []) {
    const lv = levels.get(good.level);
    if (!lv) continue;
    const s = goodSpan(good);
    const x = -inner / 2 + good.x;
    const y = lv.hang ? Math.max(good.H / 2, lv.y - 2 - good.H / 2) : lv.y + good.H / 2;
    const z = lv.hang ? 0 : it.d / 2 - s.d / 2 - 1;
    const body = new T.Mesh(new T.BoxGeometry(s.w, good.H, s.d), mat(good.est ? "#c4b5fd" : "#a78b6d"));
    body.position.set(x, y, z); g.add(body);
    if (good.img) {
      const tex = loadTex(T, good.img, onTex);
      if (tex) {
        const w = good.face === "front" ? good.L : good.T;
        const face = new T.Mesh(new T.PlaneGeometry(w, good.H), new T.MeshBasicMaterial({ map: tex, transparent: true }));
        face.position.set(x, y, z + s.d / 2 + 0.3);
        g.add(face);
      }
    }
  }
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
export function buildItem(T: Three, it: Pick<PlanItem, "cat" | "w" | "d" | "h" | "color">, mat: (c: string | number, extra?: Record<string, unknown>) => Three): Three {
  const g = new T.Group();
  const shape = CATALOG_BY_KEY[it.cat]?.shape ?? "box";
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
  thumbsPromise ??= loadThree().then((T) => {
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
    for (const c of SHOP_CATALOG) {
      const g = buildItem(T, { cat: c.key, w: c.w, d: c.d, h: Math.max(c.h, 2), color: c.color }, mat);
      scene.add(g);
      const box = new T.Box3().setFromObject(g);
      const size = new T.Vector3(); box.getSize(size);
      const ctr = new T.Vector3(); box.getCenter(ctr);
      const r = Math.max(size.x, size.y, size.z) * 0.5 + 1;
      const dist = r / Math.sin((30 * Math.PI) / 360) * 1.05;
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
