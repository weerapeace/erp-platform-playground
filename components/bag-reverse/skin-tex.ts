/** ผิววัสดุบนชิ้นผ้า 3 มิติ: ลายจากของกลาง (components/fabric-lay/surface-tex) หรือรูปผ้าของเรา · ขนาดลายเป็น ซม. จริง โดยวัดระยะบนผ้าแล้วเขียนพิกัดลาย (uv) เอง */
import type { Three } from "@/lib/three-loader";
import { onSurface, surfaceOf, type AnySurface } from "@/components/fabric-lay/surface-tex";
import type { PieceSkin } from "@/lib/bag-reverse-look";
import { r2ImageUrl } from "@/lib/r2-image";

/** 1 แผ่นลายกว้าง × สูงกี่ ซม. */
export type Tile = [number, number];
export function createSkins(T: Three, keep: <A extends { dispose: () => void }>(a: A) => A, changed: () => void) {
  const made = new Map<string, { map: Three; bump: Three }>(), photos = new Map<string, Three | null>(), stop = onSurface(changed); let dead = false;
  const texture = (src: HTMLCanvasElement | HTMLImageElement, rgb: boolean, mirror = false) => { const t = keep(new T.Texture(src)) as Three; t.wrapS = t.wrapT = mirror ? T.MirroredRepeatWrapping : T.RepeatWrapping; t.anisotropy = 8; if (rgb) t.encoding = T.sRGBEncoding; t.needsUpdate = true; return t; };
  const pattern = (key: string) => { let x = made.get(key); if (!x) { const s = surfaceOf(key as AnySurface); if (!s) return null; x = { map: texture(s.shade, true), bump: texture(s.bump, false) }; made.set(key, x); } return { ...x, s: surfaceOf(key as AnySurface)! }; };
  /** รูปผ้า: null = กำลังโหลดหรือโหลดไม่ได้ (ใช้สีเรียบไปก่อน) */
  const photo = (key: string, tile: boolean) => {
    const id = key + tile, hit = photos.get(id); if (hit !== undefined) return hit; photos.set(id, null);
    const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => { if (dead) return; photos.set(id, texture(im, true, !tile)); changed(); }; im.src = r2ImageUrl(key, 1200) ?? ""; return null;
  };
  return {
    /** แต่งวัสดุตามผิว · คืนขนาดลาย (ซม.) ไว้เขียน uv · null = ใช้เนื้อผ้าเดิม */
    dress(w: Three, k: PieceSkin): Tile | null {
      if (!k.tex && !k.photo) return null;
      w.normalMap = null; w.roughness = 1 - (0.8 * k.gloss) / 100; w.clearcoat = k.gloss > 70 ? (k.gloss - 70) / 30 : 0; w.clearcoatRoughness = 0.08; w.map = w.bumpMap = null; w.envMapIntensity = 0.9;
      if (k.photo) { const p = photo(k.photo.key, !!k.photo.tile); if (!p) return [1, 1]; w.map = p; w.color = new T.Color(1, 1, 1); return [k.photo.cm, (k.photo.cm * p.image.naturalHeight) / (p.image.naturalWidth || 1)]; }
      const p = pattern(k.tex); if (!p) return [1, 1];
      w.map = p.map; w.bumpMap = p.bump; w.bumpScale = (p.s.height * k.grain) / 100; return [(p.s.cm * k.grain) / 100, (p.s.cmH * k.grain) / 100];
    },
    dispose() { dead = true; stop(); },
  };
}
/** เขียนพิกัดลายจากระยะจริงบนผ้า (กลางชิ้น = 0) · null = กลับไปเป็น 0–1 ของลายทอเดิม */
export function layUv(o: Three, tile: Tile | null, u: 1 | -1, v: 1 | -1, fromTop: boolean) {
  const { nu, nv } = o.userData as { nu: number; nv: number }, uv = o.geometry.attributes.uv, P = o.geometry.attributes.position.array as Float32Array;
  if (!tile) { if (!o.userData.cm) return; o.userData.cm = false; for (let j = 0, n = 0; j < nv; j++) for (let i = 0; i < nu; i++) uv.setXY(n++, i / (nu - 1), j / (nv - 1)); uv.needsUpdate = true; return; }
  const mid = (nu - 1) >> 1, d = (a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), up = [0]; o.userData.cm = true;
  for (let j = 1; j < nv; j++) up.push(up[j - 1] + d(j * nu + mid, (j - 1) * nu + mid)); const base = fromTop ? up[nv - 1] : 0;
  for (let j = 0; j < nv; j++) { const y = ((up[j] - base) * v) / tile[1], r = j * nu; uv.setXY(r + mid, 0, y); for (let i = mid + 1, s = 0; i < nu; i++) { s += d(r + i, r + i - 1); uv.setXY(r + i, (s * u) / tile[0], y); } for (let i = mid - 1, s = 0; i >= 0; i--) { s += d(r + i, r + i + 1); uv.setXY(r + i, (-s * u) / tile[0], y); } }
  uv.needsUpdate = true;
}
