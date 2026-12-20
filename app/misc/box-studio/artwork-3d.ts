"use client";
/**
 * 🎨 Box Studio — ลายบนกล่อง 3D: แปะแผ่นภาพบางบน "ด้านพิมพ์" ของแต่ละแผง (ลูกของ mesh แผง → พับตามแผงเอง)
 *   ใช้ใน fold-3d.tsx บรรทัดเดียว: useArtwork3D({ rig, meshes, doc, g, ready, geoKey, render })
 *   ภาพแผงวาดจาก drawSheetArt ชุดเดียวกับ PDF (lib/box-artwork-render) · ดูภายใน = แผ่นลายจางตามผนัง
 */
import { useEffect } from "react";
import type { Three } from "@/lib/three-loader";
import type { BoxDoc, Generated } from "@/lib/box-studio";
import { artKey, hasArtwork } from "@/lib/box-artwork";
import { loadArtAssets, panelTexture } from "@/lib/box-artwork-render";
import { artSheets } from "./artwork-glue";

type MeshRef = { obj: Three; kind: string; id: string; code?: string; index?: number };

export function useArtwork3D({ rig, meshes, doc, g, ready, geoKey, render }: {
  rig: { current: { T: Three } | null };
  meshes: { current: MeshRef[] };
  doc: BoxDoc; g: Generated; ready: boolean; geoKey: string; render: () => void;
}) {
  const artJson = JSON.stringify(doc.artwork ?? null);
  useEffect(() => {
    const r = rig.current;
    if (!r || !ready) return;
    const T = r.T;
    let alive = true;
    const clear = () => {
      for (const m of meshes.current) {
        const old = m.obj.getObjectByName?.("art");
        if (old) { m.obj.remove(old); old.geometry?.dispose(); old.material?.map?.dispose(); old.material?.dispose(); }
      }
    };
    const art = doc.artwork;
    if (!hasArtwork(art)) { clear(); render(); return; }
    void loadArtAssets(art).then((assets) => {
      if (!alive || !art) return;
      clear();
      const sheets = new Map(artSheets(doc, g).map((s) => [s.partCode, s]));
      const parts = new Map(g.parts.map((p) => [p.code as string, p]));
      const t = doc.parameters.t;
      for (const m of meshes.current) {
        // หาชิ้น/แผงของ mesh นี้: ตัวกล่อง (พิกัดลบกึ่งกลางฐาน) · ชิ้นวาง A/C (ทั้งชิ้น · เฉพาะชิ้นแรก) · ชิ้น B / แบบชุดใหม่ (ทีละแผง)
        const code = m.kind === "body" ? "body" : m.kind === "B" ? "B" : m.code ?? "";
        const panelId = m.kind === "kit" ? m.id.slice(m.id.indexOf(":") + 1) : m.id;   // แบบชุดใหม่: id = "ชิ้น:แผง"
        const sheet = sheets.get(code), part = parts.get(code);
        if (!sheet || !part) continue;
        if (m.kind === "place" && m.index !== 0) continue;
        const pn = m.kind === "place" ? part.panels[0] : part.panels.find((p) => p.id === panelId);
        if (!pn) continue;
        const poly = m.kind === "place" ? part.outline : pn.poly;
        const [ox, oy] = m.kind === "body" ? [g.geo.cx, g.geo.cy] : [0, 0];
        const tex = panelTexture(sheet, art, assets, artKey(code, pn.id), poly);
        if (!tex) continue;
        const shape = new T.Shape();
        poly.forEach(([x, y], i) => (i ? shape.lineTo(x - ox, y - oy) : shape.moveTo(x - ox, y - oy)));
        shape.closePath();
        for (const h of m.kind === "place" ? [] : pn.holes ?? []) {   // ช่องหน้าต่าง/รูหูหิ้ว = ไม่มีลาย
          const path = new T.Path();
          h.forEach(([x, y], i) => (i ? path.lineTo(x - ox, y - oy) : path.moveTo(x - ox, y - oy)));
          shape.holes.push(path);
        }
        const geo = new T.ShapeGeometry(shape);
        geo.applyMatrix4(new T.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1));
        // ผิวนอก: มุมมองพิมพ์กลับซ้าย-ขวา = ผิวล่างของแผ่น · แต่ชิ้นที่วางด้วยเมทริกซ์สะท้อน (เช่น B) ผิวกลับกัน
        m.obj.updateMatrixWorld(true);
        const reflected = m.obj.matrixWorld.determinant() < 0;
        geo.translate(0, sheet.mirrored !== reflected ? -0.2 : t + 0.2, 0);
        const map = new T.CanvasTexture(tex.canvas);
        map.flipY = false;
        map.repeat.set(1 / tex.w, 1 / tex.h);
        map.offset.set((ox - tex.minX) / tex.w, (oy - tex.minY) / tex.h);
        map.anisotropy = 4;
        const mat = new T.MeshLambertMaterial({ map, side: T.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
        const plane = new T.Mesh(geo, mat);
        plane.name = "art";
        plane.userData.pick = m.obj.userData.pick;
        plane.onBeforeRender = () => { mat.opacity = m.obj.material.opacity; mat.depthWrite = m.obj.material.depthWrite; };
        m.obj.add(plane);
      }
      render();
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, geoKey, artJson]);
}
