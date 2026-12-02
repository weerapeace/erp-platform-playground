"use client";

/**
 * 🛋️ แอปจัดร้าน — มุมมอง 3D (ข้อมูลชุดเดียวกับผัง 2D · หน่วยซม.)
 *   ลากหมุนรอบ · Ctrl/⌘ + ลูกกลิ้ง หรือปุ่ม + − = ซูม · คลิกชิ้น = เลือก (แก้ขนาดในแผงข้าง)
 *   ไลบรารี 3D ตัวกลาง lib/three-loader (three r128 ใน public/vendor · โหลดเฉพาะตอนเปิดแท็บ 3D) — ห้ามลงแพ็กเกจ three ซ้ำ
 *   ผนังโปร่งใส ผนังด้านที่หันหากล้องซ่อนเอง จะได้มองเข้าห้องได้ทุกมุม
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { loadThree, type Three } from "@/lib/three-loader";
import { CATALOG_BY_KEY, footprint, openingSpan, type PlanData, type PlanItem } from "@/lib/shop-planner";

type Rig = {
  T: Three; renderer: Three; scene: Three; camera: Three; root: Three; walls: { mesh: Three; nx: number; nz: number }[];
  th: number; ph: number; dist: number; target: { x: number; y: number; z: number };
};

export function Plan3D({ data, selectedId, onSelect, height }: { data: PlanData; selectedId: string | null; onSelect: (id: string | null) => void; height: number }) {
  const host = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const dataRef = useRef(data); dataRef.current = data;
  const selRef = useRef(selectedId); selRef.current = selectedId;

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
      rig.current = { T, renderer, scene, camera, root, walls: [], th: 0.6, ph: 0.95, dist: 900, target: { x: 0, y: 60, z: 0 } };

      const size = () => {
        const w = el.clientWidth || 300, h = el.clientHeight || 300;
        renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); render();
      };
      const ro = new ResizeObserver(size); ro.observe(el);

      let drag: { x: number; y: number; th: number; ph: number; moved: boolean } | null = null;
      const down = (e: PointerEvent) => { const r = rig.current!; drag = { x: e.clientX, y: e.clientY, th: r.th, ph: r.ph, moved: false }; el.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => {
        if (!drag) return;
        const r = rig.current!;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        r.th = drag.th - dx * 0.008;
        r.ph = Math.max(0.12, Math.min(1.5, drag.ph - dy * 0.008));
        render();
      };
      const up = (e: PointerEvent) => {
        const d = drag; drag = null;
        if (!d || d.moved) return;
        // คลิกเลือกชิ้น
        const r = rig.current!;
        const rect = renderer.domElement.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), r.camera);
        const hit = ray.intersectObjects(r.root.children, true).find((h: { object: Three }) => findItemId(h.object));
        onSelectRef.current(hit ? findItemId(hit.object) : null);
      };
      const wheel = (e: WheelEvent) => {
        if (!(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        const r = rig.current!;
        r.dist = Math.max(150, Math.min(8000, r.dist * (e.deltaY > 0 ? 1.12 : 1 / 1.12)));
        render();
      };
      el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
      el.addEventListener("wheel", wheel, { passive: false });
      size();
      setReady(true);
      cleanup = () => {
        ro.disconnect();
        el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("wheel", wheel);
        disposeGroup(root);
        renderer.dispose();
        renderer.domElement.remove();
        rig.current = null;
      };
    }).catch(() => alive && setErr("โหลดภาพ 3D ไม่ได้ — ลองรีเฟรชหน้า"));
    return () => { alive = false; cleanup(); };
  }, []);

  const onSelectRef = useRef(onSelect); onSelectRef.current = onSelect;

  // วาดห้อง + ชิ้นใหม่ทุกครั้งที่ข้อมูล/ชิ้นที่เลือกเปลี่ยน
  useEffect(() => {
    const r = rig.current;
    if (!r || !ready) return;
    const { T, root } = r;
    disposeGroup(root);
    const { room } = data;
    const firstFit = r.target.x === 0;
    r.target = { x: room.w / 2, y: Math.min(80, room.h / 3), z: room.d / 2 };
    if (firstFit) r.dist = Math.max(room.w, room.d) * 1.5;

    const mat = (color: string | number, extra: Record<string, unknown> = {}) => new T.MeshLambertMaterial({ color, ...extra });
    const floor = new T.Mesh(new T.BoxGeometry(room.w, 2, room.d), mat(0xe9e5dc));
    floor.position.set(room.w / 2, -1, room.d / 2); root.add(floor);
    const grid = new T.GridHelper(Math.max(room.w, room.d), Math.round(Math.max(room.w, room.d) / 50), 0xcfcac0, 0xdedad2);
    grid.position.set(room.w / 2, 0.3, room.d / 2);
    grid.scale.set(room.w / Math.max(room.w, room.d), 1, room.d / Math.max(room.w, room.d));
    root.add(grid);

    // ผนัง 4 ด้าน (โปร่ง) — nx/nz = ทิศชี้ออกนอกห้อง
    r.walls = [];
    const wallMat = mat(0xf5f3ee, { transparent: true, opacity: 0.55, side: T.DoubleSide });
    const walls: [number, number, number, number, number, number][] = [
      [room.w / 2, room.h / 2, -5, room.w, 10, 0], [room.w / 2, room.h / 2, room.d + 5, room.w, 10, 1],
      [-5, room.h / 2, room.d / 2, 10, room.d, 2], [room.w + 5, room.h / 2, room.d / 2, 10, room.d, 3],
    ];
    const normals = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    walls.forEach(([x, y, z, w, d, i]) => {
      const m = new T.Mesh(new T.BoxGeometry(w, room.h, d), wallMat);
      m.position.set(x, y, z); root.add(m);
      r.walls.push({ mesh: m, nx: normals[i][0], nz: normals[i][1] });
    });
    // ประตู/หน้าต่าง = แผ่นสีบนผนัง (อยู่ในกลุ่มผนังเพื่อซ่อนพร้อมผนัง)
    data.openings.forEach((o) => {
      const s = openingSpan(o, room);
      const horiz = o.wall === "n" || o.wall === "s";
      const len = horiz ? s.x2 - s.x1 : s.y2 - s.y1;
      const m = new T.Mesh(new T.BoxGeometry(horiz ? len : 12, o.height, horiz ? 12 : len), mat(o.kind === "door" ? 0x8b6a4f : 0x9fd3f0, { transparent: o.kind === "window", opacity: 0.7 }));
      m.position.set((s.x1 + s.x2) / 2, o.sill + o.height / 2, (s.y1 + s.y2) / 2);
      const wall = r.walls[["n", "s", "w", "e"].indexOf(o.wall)];
      wall.mesh.add(m);
      m.position.sub(wall.mesh.position);
    });

    for (const it of data.items) {
      const g = buildItem(T, it, mat);
      g.userData.itemId = it.id;
      const f = footprint(it);
      g.position.set(it.x, it.elev, it.y);
      g.rotation.y = -(it.rot * Math.PI) / 180;
      if (it.id === selectedId) {
        const box = new T.Box3().setFromObject(g);
        const helper = new T.Box3Helper(box, 0x4f46e5);
        root.add(helper);
      }
      void f;
      root.add(g);
    }
    render();
  }, [data, selectedId, ready]);

  const zoom = (f: number) => { const r = rig.current; if (!r) return; r.dist = Math.max(150, Math.min(8000, r.dist * f)); render(); };
  const reset = () => { const r = rig.current; if (!r) return; r.th = 0.6; r.ph = 0.95; r.dist = Math.max(dataRef.current.room.w, dataRef.current.room.d) * 1.5; render(); };
  const top = () => { const r = rig.current; if (!r) return; r.th = 0; r.ph = 0.12; render(); };
  const eye = () => { const r = rig.current; if (!r) return; r.ph = 1.45; r.dist = Math.max(dataRef.current.room.w, dataRef.current.room.d) * 0.9; render(); };

  return (
    <div className="relative w-full" style={{ height }}>
      <div ref={host} className="h-full w-full touch-none overflow-hidden rounded-lg" data-shop-3d />
      {!ready && !err && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">กำลังโหลดภาพ 3D…</div>}
      {err && <div className="absolute inset-0 flex items-center justify-center text-sm text-rose-600">{err}</div>}
      <div className="absolute bottom-2 right-2 flex gap-1">
        <button type="button" onClick={() => zoom(1 / 1.2)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-700 shadow-sm hover:bg-slate-50" aria-label="ซูมเข้า"><Icon value="i:zoom-in" /></button>
        <button type="button" onClick={() => zoom(1.2)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-700 shadow-sm hover:bg-slate-50" aria-label="ซูมออก"><Icon value="i:zoom-out" /></button>
        <button type="button" onClick={eye} className="h-8 rounded-lg border border-slate-200 bg-white/95 px-2 text-xs text-slate-700 shadow-sm hover:bg-slate-50">มุมคนเดิน</button>
        <button type="button" onClick={top} className="h-8 rounded-lg border border-slate-200 bg-white/95 px-2 text-xs text-slate-700 shadow-sm hover:bg-slate-50">มองบน</button>
        <button type="button" onClick={reset} className="h-8 rounded-lg border border-slate-200 bg-white/95 px-2 text-xs text-slate-700 shadow-sm hover:bg-slate-50">มุมเริ่มต้น</button>
      </div>
      <div className="pointer-events-none absolute left-2 top-2 rounded bg-white/85 px-2 py-0.5 text-[11px] text-slate-500">ลากเพื่อหมุน · Ctrl + ลูกกลิ้ง = ซูม · คลิกชิ้น = เลือก</div>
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
    c.traverse?.((n: Three) => { n.geometry?.dispose?.(); if (n.material && !n.material.__shared) n.material.dispose?.(); });
  }
}

/** สร้างชิ้น 3D ตามทรงในคลัง — จุดอ้างอิง = กึ่งกลางพื้นของชิ้น · ด้านหน้า = +z */
function buildItem(T: Three, it: PlanItem, mat: (c: string | number, extra?: Record<string, unknown>) => Three): Three {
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
      // โครงข้าง + หลัง + ชั้น 4–5 แผ่น (เปิดด้านหน้า)
      box(t, h, d, -w / 2 + t / 2, h / 2, 0); box(t, h, d, w / 2 - t / 2, h / 2, 0);
      box(w, h, 2, 0, h / 2, -d / 2 + 1, shade(color, -0.12));
      const n = Math.max(2, Math.min(6, Math.round(h / 45)));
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
