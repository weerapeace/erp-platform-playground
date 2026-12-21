"use client";

/**
 * 📦 Box Studio — ทดลองพับ 3D (three r128 จาก public/vendor ผ่าน lib/three-loader · โหลดเฉพาะตอนเปิด)
 *   mesh สร้างจากรูปแผงจริง (ขอบลาด ร่องเว้า มุมบาก) หนาตามวัสดุ · แผงหมุนรอบขอบร่วม (bodyMatrices ใน lib/box-studio)
 *   มุมคำนวณจากค่า slider ตรง ๆ ทุกเฟรม (ย้อนได้ ไม่สะสม) · ฐานไม่เคลื่อน · ปีกกาวเป็นลูกของผนังหน้า/หลัง (สีเขียว)
 *   หมุน (ลาก) · ซูม (ลูกกลิ้ง/ปุ่ม) · มุมหน้า ข้าง บน ไอโซเมตริก · แยกชิ้น · ดูภายใน · คลิกผนัง = เลือกแผงเดียวกันใน 2D
 *   เส้นพับที่เลือกใน 2D = แกนพับสีม่วงใน 3D · เปิด WebGL ไม่ได้ = แจ้งในช่องนี้ แบบ 2D/ส่งออกยังใช้ได้
 *   แบบชุดใหม่ (ฝาครอบ · ลิ้นชัก · ถาดช่องตาราง) ใช้ฉากจาก kitScene (ตำแหน่งทุกชิ้นคำนวณในสูตรกลาง) · ช่องเจาะเป็นรูจริงใน mesh · แผ่นใสโปร่ง
 *   การพับเป็นการจำลองตำแหน่ง ไม่ใช่ผลทดสอบแรง · ตรวจชนแบบประมาณจากกฎขนาด
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { loadThree, type Three } from "@/lib/three-loader";
import {
  bMatrices, bodyMatrices, currentPhase, foldAngles, flat3, isKit, kitScene, mul4, phasesFor, placeMatrices, tr4, apply4,
  type BoxDoc, type Generated, type Mat4, type Part, type PartCode,
} from "@/lib/box-studio";
import type { Selection } from "./flat-view";
import { useArtwork3D } from "./artwork-3d";
import { lookCanvas, materialLook } from "@/lib/box-texture";
import { COLORS, slabGeometry, TEX_MM, TEXTURED } from "./box-thumb-3d";

/** ภาพ 3D ปัจจุบัน (PNG) สำหรับส่งออก/ใส่หน้าแรก PDF — null = ยังไม่เปิด 3D */
export const fold3dSnapshot: { current: null | (() => string | null) } = { current: null };

const EXPLODE_DIR: Record<string, [number, number, number]> = {
  back: [0, 0, -1], front: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0],
  flapBL: [0.5, 0, -1], flapBR: [-0.5, 0, -1], flapFL: [0.5, 0, 1], flapFR: [-0.5, 0, 1],
};

type Rig = { T: Three; renderer: Three; scene: Three; camera: Three; root: Three; hemi: Three; sun: Three; amb: Three; th: number; ph: number; dist: number; raycaster: Three };

export function Fold3D({ doc, g, pct, explode, inside, sel, onSelect, height }: {
  doc: BoxDoc; g: Generated; pct: number; explode: boolean; inside: boolean;
  sel: Selection; onSelect: (s: Selection) => void; height: number | string;
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  // ตัวเลือกการแสดง (จำในเครื่องนี้): แสงเท่ากันทุกด้าน · สีแยกชิ้น เปิด/ปิด
  const [even, setEven] = useLocalFlag("box-studio:3d-even", false);
  const [colors, setColors] = useLocalFlag("box-studio:3d-colors", true);
  const cbSel = useRef(onSelect); cbSel.current = onSelect;

  const render = () => {
    const r = rig.current; if (!r) return;
    const c = r.camera;
    c.position.set(r.dist * Math.sin(r.ph) * Math.sin(r.th), r.dist * Math.cos(r.ph) + 40, r.dist * Math.sin(r.ph) * Math.cos(r.th));
    c.lookAt(0, 40, 0);
    r.renderer.render(r.scene, c);
  };
  const renderRef = useRef(render); renderRef.current = render;

  // ฉาก (สร้างครั้งเดียว)
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    loadThree().then((T) => {
      if (disposed || !host.current) return;
      let renderer: Three;
      try { renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false }); }
      catch { setErr(t("เครื่องนี้เปิดภาพ 3D (WebGL) ไม่ได้ — แบบ 2D และการส่งออกยังใช้ได้ งานของคุณยังอยู่", "This device can't open 3D (WebGL) — 2D and exports still work, your work is kept")); return; }
      const el = host.current;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(el.clientWidth || 400, el.clientHeight || 300);
      renderer.setClearColor(0xf8fafc);
      el.appendChild(renderer.domElement);
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(35, (el.clientWidth || 400) / (el.clientHeight || 300), 1, 20000);
      const hemi = new T.HemisphereLight(0xffffff, 0x9a8f80, 0.85); scene.add(hemi);
      const amb = new T.AmbientLight(0xffffff, 0); scene.add(amb);   // ใช้ตอน "แสงเท่ากันทุกด้าน"
      const sun = new T.DirectionalLight(0xffffff, 0.55); sun.position.set(300, 600, 400); scene.add(sun);
      const grid = new T.GridHelper(1200, 24, 0xe2e8f0, 0xeef2f7); grid.position.y = -6; scene.add(grid);
      const root = new T.Group(); scene.add(root);
      rig.current = { T, renderer, scene, camera, root, hemi, sun, amb, th: 0.75, ph: 1.05, dist: 900, raycaster: new T.Raycaster() };
      fold3dSnapshot.current = () => { renderRef.current(); try { return renderer.domElement.toDataURL("image/png"); } catch { return null; } };

      // หมุน/ซูม/คลิกเลือก
      let drag: { x: number; y: number; moved: boolean } | null = null;
      const cv = renderer.domElement as HTMLCanvasElement;
      cv.style.touchAction = "none";
      const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => {
        const r = rig.current; if (!drag || !r) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        r.th -= dx * 0.008; r.ph = Math.min(Math.PI - 0.05, Math.max(0.05, r.ph - dy * 0.008));
        drag.x = e.clientX; drag.y = e.clientY; renderRef.current();
      };
      const up = (e: PointerEvent) => {
        const r = rig.current; const wasDrag = drag?.moved; drag = null;
        if (!r || wasDrag) return;
        const rect = cv.getBoundingClientRect();
        const m = new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        r.raycaster.setFromCamera(m, r.camera);
        const hit = r.raycaster.intersectObjects(r.root.children, true).find((h: Three) => h.object.visible && h.object.userData.pick);
        cbSel.current(hit ? { panel: hit.object.userData.pick as string, crease: null } : { panel: null, crease: null });
      };
      const wheel = (e: WheelEvent) => { e.preventDefault(); const r = rig.current; if (!r) return; r.dist = Math.min(6000, Math.max(150, r.dist * (e.deltaY > 0 ? 1.1 : 0.9))); renderRef.current(); };
      cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up);
      cv.addEventListener("wheel", wheel, { passive: false });
      const ro = new ResizeObserver(() => {
        const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
        renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); renderRef.current();
      });
      ro.observe(el);
      cleanup = () => {
        ro.disconnect(); cv.removeEventListener("wheel", wheel);
        renderer.dispose(); el.removeChild(renderer.domElement);
        if (fold3dSnapshot.current) fold3dSnapshot.current = null;
      };
      setReady(true);
    }).catch(() => setErr(t("โหลดตัวแสดงภาพ 3D ไม่สำเร็จ — แบบ 2D และการส่งออกยังใช้ได้", "Couldn't load the 3D viewer — 2D and exports still work")));
    return () => { disposed = true; cleanup(); rig.current = null; };
  }, [t]);

  // สร้าง mesh ใหม่เมื่อรูปชิ้นเปลี่ยน (ขนาด/ตัวเลือก) — ตำแหน่งพับอัปเดตแยก
  const texRef = useRef<Three | null>(null);
  useEffect(() => () => { texRef.current?.dispose(); }, []);
  const meshes = useRef<{ obj: Three; kind: "body" | "place" | "B" | "kit"; id: string; code?: PartCode; index?: number }[]>([]);
  const kit = isKit(doc.templateId);
  const geoKey = JSON.stringify([colors, doc.material, doc.templateId, doc.options.window, doc.options.film, doc.options.lid, doc.options.pullHoles, doc.options.gridX, doc.options.gridZ, doc.parameters, doc.options.rails, doc.options.dividers, doc.options.railLayersPerSide, doc.options.reinforcements, doc.options.dividerPositionsFromFront.length, doc.options.spareDividers, g.divider?.width]);
  useEffect(() => {
    const r = rig.current; if (!r || !ready) return;
    const T = r.T, p = doc.parameters;
    for (const m of meshes.current) { r.root.remove(m.obj); m.obj.geometry?.dispose(); m.obj.material?.dispose(); }
    meshes.current = [];
    // ลายผิววัสดุ (lib/box-texture): ลูกฟูกเห็นลอน · กระดาษแข็งเห็นเนื้อ — UV ของ ExtrudeGeometry เป็น มม. → repeat = 1/ขนาดลาย
    texRef.current?.dispose();
    const tex = new T.CanvasTexture(lookCanvas(materialLook(doc.material, p.t), 256, TEX_MM));
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(1 / TEX_MM, 1 / TEX_MM);
    if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    texRef.current = tex;
    const mat = (c: number) => c === 0xffffff
      ? new T.MeshLambertMaterial({ color: c, map: tex, side: T.DoubleSide, transparent: true, opacity: 1 })
      : new T.MeshLambertMaterial({ color: c, side: T.DoubleSide, transparent: true, opacity: 1 });
    // ปิดสี = ทุกชิ้นเป็นเนื้อกระดาษ (แผ่นใสยังโปร่งให้เห็น)
    const tone = (key: string) => (!colors && key !== "film" ? 0xffffff : TEXTURED.has(key) ? 0xffffff : COLORS[key] ?? 0xffffff);
    const edges = (geo: Three, obj: Three) => { const e = new T.LineSegments(new T.EdgesGeometry(geo, 30), new T.LineBasicMaterial({ color: 0x6b5a45 })); e.userData.edge = true; obj.add(e); };
    const add = (geo: Three, color: number, pick: string, meta: Omit<(typeof meshes.current)[number], "obj">) => {
      const m = new T.Mesh(geo, mat(color)); m.matrixAutoUpdate = false; m.userData.pick = pick; m.userData.base = color; edges(geo, m);
      r.root.add(m); meshes.current.push({ obj: m, ...meta });
    };
    if (kit) {
      // แบบชุดใหม่: geometry ตามรูปแผงบนกระดาษ (ตำแหน่ง/มุมมาจาก kitScene ทุกเฟรม)
      for (const pc of kitScene(doc, g, 100)) {
        const color = pc.tone === "flap" ? (colors ? COLORS.flap : 0xffffff) : tone(pc.tone);
        add(slabGeometry(T, pc.poly, pc.thick, 0, 0, pc.holes), color, pc.pick, { kind: "kit", id: pc.key, code: pc.code });
      }
      renderRef.current();
      return;
    }
    // ตัวกล่อง: geometry ในพิกัดโลกตอนราบ (x−cx, y−cy)
    for (const pn of g.body.panels) add(slabGeometry(T, pn.poly, p.t, g.geo.cx, g.geo.cy), pn.id.startsWith("flap") && colors ? COLORS.flap : tone("body"), pn.id, { kind: "body", id: pn.id });
    // ชิ้นอื่น (local u,v)
    const partBy = new Map<PartCode, Part>(g.parts.map((x) => [x.code, x]));
    for (const pl of placeMatrices(doc, g, 100)) {
      const part = partBy.get(pl.code); if (!part) continue;
      add(slabGeometry(T, part.outline, p.t), tone(pl.code), pl.code, { kind: "place", id: `${pl.code}-${pl.index}`, code: pl.code, index: pl.index });
    }
    const B = partBy.get("B");
    if (B) for (const pn of B.panels) add(slabGeometry(T, pn.poly, p.t), colors ? COLORS.B : 0xffffff, "B", { kind: "B", id: pn.id });
    renderRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoKey, ready]);
  useArtwork3D({ rig, meshes, doc, g, ready, geoKey, render: () => renderRef.current() });   // ลายบนผิวกล่อง (รอบ 3)

  // ตำแหน่งพับ / แยกชิ้น / ดูภายใน / เลือก — ทุกครั้งคำนวณจากค่า slider ตรง ๆ
  useEffect(() => {
    const r = rig.current; if (!r || !ready) return;
    const p = doc.parameters;
    const oldHinge = r.root.getObjectByName("hinge"); if (oldHinge) { r.root.remove(oldHinge); oldHinge.geometry.dispose(); }
    if (kit) {
      const sc = new Map(kitScene(doc, g, pct, explode ? 40 : 0).map((x) => [x.key, x]));
      for (const m of meshes.current) {
        const pc = sc.get(m.id);
        m.obj.visible = !!pc && pc.opacity > 0;
        if (!pc) continue;
        m.obj.matrix.fromArray(pc.m);
        const isSel = !!sel.panel && m.obj.userData.pick === sel.panel;
        m.obj.material.color.setHex(isSel ? COLORS.sel : m.obj.userData.base);
        const see = inside && (pc.code === "lid" || (pc.code === "body" && pc.panel !== "base"));
        m.obj.material.opacity = pc.tone === "film" ? 0.35 * pc.opacity : see ? 0.28 : pc.opacity;
        m.obj.material.depthWrite = !(see || pc.tone === "film");
      }
      const c = sel.crease ? g.body.creases.find((x) => x.id === sel.crease) : null;
      const pc = c ? sc.get(`body:${c.panels[0]}`) : null;
      if (c && pc) {
        const a = apply4(pc.m, [c.a[0], 0, c.a[1]]), b = apply4(pc.m, [c.b[0], 0, c.b[1]]);
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const geo = new r.T.BufferGeometry().setFromPoints([new r.T.Vector3(a[0] - dx * 0.2, a[1] - dy * 0.2 + p.t, a[2] - dz * 0.2), new r.T.Vector3(b[0] + dx * 0.2, b[1] + dy * 0.2 + p.t, b[2] + dz * 0.2)]);
        const line = new r.T.Line(geo, new r.T.LineBasicMaterial({ color: 0x7c3aed, depthTest: false }));
        line.name = "hinge"; line.renderOrder = 10; r.root.add(line);
      }
      renderRef.current();
      return;
    }
    const A = foldAngles(doc.options, pct);
    const ex = explode ? 40 : 0;
    const bm = bodyMatrices(p, A);
    const pm = new Map(placeMatrices(doc, g, pct, ex).map((x) => [`${x.code}-${x.index}`, x]));
    const bb = doc.options.reinforcements.includes("B") ? bMatrices(doc, pct, ex) : null;
    for (const m of meshes.current) {
      let mtx: Mat4 | null = null, vis = true;
      if (m.kind === "body") {
        const d = EXPLODE_DIR[m.id];
        mtx = d && ex ? mul4(tr4(d[0] * ex, 0, d[2] * ex), bm[m.id]) : bm[m.id];
      } else if (m.kind === "place") {
        const x = pm.get(m.id); vis = !!x && x.opacity > 0; mtx = x?.m ?? null;
      } else if (bb) {
        vis = bb.opacity > 0;
        mtx = m.id === "B-out" ? bb.out : m.id === "B-in" ? bb.inner : bb.ridge;
      }
      if (mtx) m.obj.matrix.fromArray(mtx);
      m.obj.visible = vis;
      const isSel = !!sel.panel && (m.obj.userData.pick === sel.panel);
      m.obj.material.color.setHex(isSel ? COLORS.sel : m.obj.userData.base);
      const wall = m.kind === "body" && m.id !== "base";
      m.obj.material.opacity = inside && (wall || m.code === "C" || m.code === "B" || m.kind === "B") ? 0.28 : 1;
      m.obj.material.depthWrite = !(inside && wall);
    }
    // แกนพับที่เลือก
    const c = sel.crease ? g.body.creases.find((x) => x.id === sel.crease) : null;
    if (c) {
      const m = bm[c.panels[0]];
      const a = apply4(m, flat3(g.geo, c.a)), b = apply4(m, flat3(g.geo, c.b));
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const geo = new r.T.BufferGeometry().setFromPoints([new r.T.Vector3(a[0] - dx * 0.2, a[1] - dy * 0.2 + p.t, a[2] - dz * 0.2), new r.T.Vector3(b[0] + dx * 0.2, b[1] + dy * 0.2 + p.t, b[2] + dz * 0.2)]);
      const line = new r.T.Line(geo, new r.T.LineBasicMaterial({ color: 0x7c3aed, depthTest: false }));
      line.name = "hinge"; line.renderOrder = 10; r.root.add(line);
    }
    renderRef.current();
  }, [doc, g, pct, explode, inside, sel, ready, geoKey]);

  // แสงเท่ากันทุกด้าน = แสงรอบตัวอย่างเดียว (ทุกด้านสว่างเท่ากัน ดูสี/ลายชัด) · ปกติ = แสงฟ้า+แดดเฉียง เห็นมิติ
  useEffect(() => {
    const r = rig.current; if (!r || !ready) return;
    r.hemi.intensity = even ? 0 : 0.85; r.sun.intensity = even ? 0 : 0.55; r.amb.intensity = even ? 1 : 0;
    renderRef.current();
  }, [even, ready]);

  const preset = (k: "front" | "side" | "top" | "iso") => {
    const r = rig.current; if (!r) return;
    if (k === "front") { r.th = 0; r.ph = Math.PI / 2 - 0.02; }
    if (k === "side") { r.th = Math.PI / 2; r.ph = Math.PI / 2 - 0.02; }
    if (k === "top") { r.th = 0; r.ph = 0.06; }
    if (k === "iso") { r.th = 0.75; r.ph = 1.05; }
    renderRef.current();
  };
  const zoom = (f: number) => { const r = rig.current; if (!r) return; r.dist = Math.min(6000, Math.max(150, r.dist * f)); renderRef.current(); };
  const ph = currentPhase(phasesFor(doc), pct);

  return (
    <div className="relative w-full overflow-hidden rounded-lg bg-slate-50" style={{ height }}>
      <div ref={host} className="absolute inset-0" />
      {err && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-500"><div><Icon value="i:cube-off" /><div className="mt-1">{err}</div></div></div>}
      {!err && !ready && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">{t("กำลังโหลดภาพ 3D…", "Loading 3D…")}</div>}
      {!err && <>
        <div className="absolute left-2 top-2 flex flex-wrap gap-1">
          {([["iso", t("ไอโซ", "Iso")], ["front", t("หน้า", "Front")], ["side", t("ข้าง", "Side")], ["top", t("บน", "Top")]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => preset(k)} className="rounded border border-slate-200 bg-white/90 px-1.5 py-0.5 text-[11px] hover:bg-white">{l}</button>
          ))}
        </div>
        <div className="absolute right-2 top-2 flex gap-1">
          <button type="button" aria-pressed={even} onClick={() => setEven(!even)} title={t("แสงเท่ากันทุกด้าน (ไม่มีเงา ดูสี/ลายชัด)", "Even light on every side (no shading)")} className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] hover:bg-white ${even ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white/90"}`}><Icon value="i:sun" /><span className="hidden sm:inline">{t("แสงเท่ากัน", "Even light")}</span></button>
          <button type="button" aria-pressed={colors} onClick={() => setColors(!colors)} title={t("สีแยกชิ้น (ปีกกาว ราง ชิ้นเสริม) — ปิด = เป็นสีกระดาษทั้งหมด", "Part colours (flaps, rails, reinforcements) — off = all board colour")} className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] hover:bg-white ${colors ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white/90"}`}><Icon value="i:palette" /><span className="hidden sm:inline">{colors ? t("สีชิ้น: เปิด", "Colours: on") : t("สีชิ้น: ปิด", "Colours: off")}</span></button>
          <button type="button" onClick={() => zoom(0.85)} className="rounded border border-slate-200 bg-white/90 px-1.5 py-0.5 hover:bg-white" aria-label={t("ซูมเข้า", "Zoom in")}><Icon value="i:zoom-in" /></button>
          <button type="button" onClick={() => zoom(1.18)} className="rounded border border-slate-200 bg-white/90 px-1.5 py-0.5 hover:bg-white" aria-label={t("ซูมออก", "Zoom out")}><Icon value="i:zoom-out" /></button>
        </div>
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap items-end justify-between gap-2 text-[11px]">
          <span className="rounded bg-white/90 px-1.5 py-0.5 text-slate-700">{Math.round(pct)}% · {t(ph.th, ph.en)}</span>
          {colors && <span className="rounded bg-white/90 px-1.5 py-0.5 text-slate-500">
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#7cc36a]" />{t("ปีกกาว (ด้านใน)", "Glue flaps (inside)")}
            {kit ? <>
              {doc.templateId !== "drawer-box" && (doc.templateId === "lid-box" || doc.options.lid) && <><span className="mx-1 ml-2 inline-block h-2 w-2 rounded-sm bg-[#c9a46e]" />{t("ฝา", "Lid")}</>}
              {doc.templateId === "drawer-box" && <><span className="mx-1 ml-2 inline-block h-2 w-2 rounded-sm bg-[#e6c99a]" />{t("ลิ้นชัก", "Drawer")}</>}
              {doc.templateId !== "grid-tray" && doc.options.window && doc.options.film && <><span className="mx-1 ml-2 inline-block h-2 w-2 rounded-sm bg-[#bae6fd]" />{t("แผ่นใส", "Film")}</>}
              {doc.templateId === "grid-tray" && <><span className="mx-1 ml-2 inline-block h-2 w-2 rounded-sm bg-[#f1e3c8]" />{t("แผ่นกั้น", "Dividers")}</>}
            </> : <>
            <span className="mx-1 ml-2 inline-block h-2 w-2 rounded-sm bg-[#b8935e]" />{t("ราง (ด้านใน)", "Rails (inside)")}
            <span className="mx-1 ml-2 inline-block h-2 w-2 rounded-sm bg-[#93c5fd]" />{t("A/C (ด้านนอก)", "A/C (outside)")}
            </>}
          </span>}
        </div>
      </>}
    </div>
  );
}

/** สวิตช์เปิด/ปิดที่จำในเครื่องนี้ (localStorage) */
function useLocalFlag(key: string, init: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(init);
  useEffect(() => { try { const s = localStorage.getItem(key); if (s === "1" || s === "0") setV(s === "1"); } catch { /* ไม่มี */ } }, [key]);
  return [v, (x) => { setV(x); try { localStorage.setItem(key, x ? "1" : "0"); } catch { /* เต็ม */ } }];
}
