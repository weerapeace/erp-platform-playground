/** ของที่ลองใส่ในกระเป๋า 3 มิติ (ขนาดจริง) — ตำแหน่งและคำตอบว่าใส่ได้ไหมมาจาก fitStuff ใน lib/bag-reverse-look */
import type { Three } from "@/lib/three-loader";
import type { Placed } from "@/lib/bag-reverse-look";

export function createStuff(T: Three, scene: Three, keep: <A extends { dispose: () => void }>(a: A) => A, colour: (c: string) => Three) {
  const root = new T.Group(), made = new Map<string, Three>(); scene.add(root);
  const slab = (w: number, h: number, d: number, r: number) => { const s = new T.Shape(), x = w / 2, y = h / 2, b = Math.min(0.12, d / 4); s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); const g = keep(new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b * 0.8, bevelThickness: b, bevelSegments: 2 })); (g as Three).translate(0, 0, -d / 2 + b); return g; };
  function build(p: Placed): Three {
    const g = new T.Group(), std = (c: string, o: object = {}) => keep(new T.MeshStandardMaterial({ color: colour(c), roughness: 0.55, ...o })), add = (geo: Three, m: Three, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; }, w = p.side ? p.h : p.w, h = p.side ? p.w : p.h, { d } = p;
    if (p.key === "bottle") { add(keep(new T.CylinderGeometry(w / 2, w / 2, h * 0.76, 32)), std(p.col, { roughness: 0.3 }), 0, -h * 0.12); add(keep(new T.CylinderGeometry(w * 0.26, w / 2, h * 0.12, 32)), std(p.col, { roughness: 0.3 }), 0, h * 0.32); add(keep(new T.CylinderGeometry(w * 0.28, w * 0.28, h * 0.12, 24)), std("#e9e6df"), 0, h * 0.44); }
    else {
      add(slab(w, h, d, p.key === "phone" ? 0.9 : p.key === "note" ? 0.3 : 0.7), std(p.col, { roughness: p.key === "wallet" ? 0.7 : 0.4 }));
      if (p.key === "phone" || p.key === "tablet") add(keep(new T.PlaneGeometry(w - 0.7, h - 0.7)), std("#27394f", { roughness: 0.12 }), 0, 0, d / 2 + 0.01);
      if (p.key === "note") { add(keep(new T.BoxGeometry(w - 0.3, h - 0.3, d * 0.7)), std("#f3efe4"), 0.25, 0, 0); add(keep(new T.BoxGeometry(0.35, h, 0.06)), std("#173a55"), w / 2 - 1.2, 0, d / 2 + 0.03); }
      if (p.key === "wallet") add(keep(new T.BoxGeometry(2.6, 2.4, 0.2)), std("#6b4325"), w / 2 - 1.2, 0, d / 2 + 0.05);
    }
    if (p.side) g.rotation.z = Math.PI / 2; const holder = new T.Group(); holder.add(g); return holder;
  }
  let drop = 0, ids = "";
  return {
    set(list: Placed[], show: boolean, calm: boolean) {
      const ok = list.filter((p) => p.ok), now = ok.map((p) => p.key + p.side).join(); root.visible = show && ok.length > 0; for (const o of made.values()) o.visible = false;
      for (const p of ok) { const k = p.key + p.side; let o = made.get(k); if (!o) { o = build(p); made.set(k, o); root.add(o); } o.visible = true; o.userData.at = [p.x, p.y + p.h / 2, p.z]; }
      if (now !== ids) { ids = now; drop = calm ? 0 : 1; }
    },
    /** หย่อนลงจากด้านบน · true = ยังขยับอยู่ */
    move() { if (!root.visible) return false; const e = drop; drop = drop < 0.01 ? 0 : drop * 0.86; for (const o of made.values()) if (o.visible) o.position.set(o.userData.at[0], o.userData.at[1] + drop * 7, o.userData.at[2]); return e > 0; },
  };
}
