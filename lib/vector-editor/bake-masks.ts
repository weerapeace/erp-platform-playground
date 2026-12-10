/**
 * อบ "หน้ากากความโปร่งใส" (soft mask / SMask ของ PDF) เข้าไปในรูปเป็น PNG แบบมีพื้นใส — ก่อนแยกรูปออกจาก SVG (import.ts)
 *
 * ทำไม: MuPDF แปลงรูปที่มี SMask เป็น  <mask id="m"><g transform="T"><image (รูปเทา)/></g></mask>  +  <g mask="url(#m)"><g transform="T"><image (รูปถ่าย JPEG)/></g></g>
 *   ตัววาดบนผ้าใบ (scene.ts) ไม่รองรับ mask → วาดรูปถ่ายเต็มกรอบ = พื้นดำ ขอบห่วง/ของกลม ๆ แตกเป็นหยัก (บั๊กเจ้าของ 2026-12-10)
 *   แก้ที่ต้นทาง: เอาความสว่างของรูปหน้ากาก (luminance — แบบที่ SVG ใช้) มาคูณเป็นช่องใสของรูปถ่าย → PNG RGBA → ลบ mask ทิ้ง
 *   ผลคือ บันทึก/ส่งออก/ภาพย่อ ใช้รูปที่มีพื้นใสแล้ว ไม่ต้องรองรับ mask ทุกที่
 *
 * อบเฉพาะคู่ที่ "ตรงกันชัด ๆ": หน้ากากมีรูปเดียวล้วน ๆ และชิ้นที่ใช้หน้ากากก็มีรูปเดียว ตำแหน่ง/ขนาดเหมือนกัน · ไม่ตรง = ปล่อยไว้ตามเดิม (นับใน skipped)
 * codec ส่งเข้ามาได้ (เทสต์ใน Node ใช้ sharp) · ไม่ส่ง = ใช้ของเบราว์เซอร์ (createImageBitmap + canvas) · ไม่มีทั้งคู่ = ไม่อบ
 */
import { attr, delAttr, localTag, parseXml, serializeXml, setAttr, type XEl, type XNode } from "./svg-xml";

export type RgbaImage = { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
export type ImageCodec = {
  decode: (bytes: Uint8Array, mime: string) => Promise<RgbaImage>;
  encodePng: (img: RgbaImage) => Promise<Uint8Array>;
};

const DRAWABLE = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "use", "image"]);
const DATA_URI = /^data:(image\/[a-z0-9.+-]+);base64,/i;

type Found = { image: XEl; chain: string };

/** รวบรวม transform จากชั้นลูกลงไปถึงรูป + ตำแหน่ง/ขนาดของรูป (ใช้เทียบว่ารูปกับหน้ากากวางตรงกัน) · ไม่ใช่รูปเดียวล้วน ๆ = null */
function singleImage(children: XNode[]): Found | null {
  const imgs: Found[] = [];
  let other = 0;
  const walk = (nodes: XNode[], chain: string) => {
    for (const n of nodes) {
      if (n.t !== "el") continue;
      const tag = localTag(n.tag);
      if (tag === "defs" || tag === "clippath" || tag === "mask") continue;
      const here = chain + "|" + (attr(n, "transform") ?? "") + (attr(n, "clip-path") ? `c:${attr(n, "clip-path")}` : "");
      if (tag === "image") imgs.push({ image: n, chain: `${here}|${attr(n, "x") ?? 0},${attr(n, "y") ?? 0},${attr(n, "width")},${attr(n, "height")}` });
      else if (DRAWABLE.has(tag)) other++;
      else walk(n.children, here);
    }
  };
  walk(children, "");
  return imgs.length === 1 && other === 0 ? imgs[0] : null;
}

const hrefKey = (el: XEl) => (attr(el, "xlink:href") != null ? "xlink:href" : "href");

function b64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(b64, "base64"));
  const s = atob(b64); const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function bytesToB64(b: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(b).toString("base64");
  let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function dataOf(el: XEl): { mime: string; bytes: Uint8Array } | null {
  const v = attr(el, hrefKey(el)) ?? "";
  const m = DATA_URI.exec(v);
  return m ? { mime: m[1].toLowerCase(), bytes: b64ToBytes(v.slice(m[0].length)) } : null;
}

/** ช่องใส = ความสว่างของหน้ากาก × ช่องใสเดิมของหน้ากาก × ช่องใสเดิมของรูป (หน้ากากขนาดไม่เท่า = ย่อ/ขยายแบบจุดใกล้สุด) */
export function applyLuminanceMask(img: RgbaImage, mask: RgbaImage): RgbaImage {
  const out = new Uint8ClampedArray(img.data);
  const { width: w, height: h } = img;
  for (let y = 0; y < h; y++) {
    const my = Math.min(mask.height - 1, Math.floor(((y + 0.5) * mask.height) / h));
    for (let x = 0; x < w; x++) {
      const mx = Math.min(mask.width - 1, Math.floor(((x + 0.5) * mask.width) / w));
      const mi = (my * mask.width + mx) * 4, i = (y * w + x) * 4;
      const lum = (0.2125 * mask.data[mi] + 0.7154 * mask.data[mi + 1] + 0.0721 * mask.data[mi + 2]) * (mask.data[mi + 3] / 255);
      out[i + 3] = Math.round((out[i + 3] * lum) / 255);
    }
  }
  return { width: w, height: h, data: out };
}

/** ตัวแปลงรูปของเบราว์เซอร์ · ไม่มี (Node/เครื่องเก่า) = null */
export function browserImageCodec(): ImageCodec | null {
  if (typeof createImageBitmap !== "function") return null;
  const canvas = (w: number, h: number): OffscreenCanvas | HTMLCanvasElement => {
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
    if (typeof document === "undefined") throw new Error("no canvas");
    const c = document.createElement("canvas"); c.width = w; c.height = h; return c;
  };
  const ctx2d = (c: OffscreenCanvas | HTMLCanvasElement) => c.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  return {
    async decode(bytes, mime) {
      const bmp = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      const c = canvas(bmp.width, bmp.height), g = ctx2d(c);
      if (!g) throw new Error("no 2d context");
      g.drawImage(bmp, 0, 0); bmp.close?.();
      const d = g.getImageData(0, 0, c.width, c.height);
      return { width: d.width, height: d.height, data: d.data };
    },
    async encodePng(img) {
      const c = canvas(img.width, img.height), g = ctx2d(c);
      if (!g) throw new Error("no 2d context");
      g.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      const blob = "convertToBlob" in c ? await c.convertToBlob({ type: "image/png" })
        : await new Promise<Blob>((ok, bad) => (c as HTMLCanvasElement).toBlob((b) => (b ? ok(b) : bad(new Error("toBlob"))), "image/png"));
      return new Uint8Array(await blob.arrayBuffer());
    },
  };
}

/** SVG (จาก MuPDF · รูปยังเป็น data:) → SVG ที่อบหน้ากากเข้ารูปแล้ว */
export async function bakeSoftMasks(svg: string, codec: ImageCodec | null = browserImageCodec()): Promise<{ svg: string; baked: number; skipped: number }> {
  if (!codec || !svg.includes("<mask")) return { svg, baked: 0, skipped: 0 };
  const roots = parseXml(svg);
  const masks = new Map<string, { el: XEl; parent: XEl; found: Found | null }>();
  const users: { el: XEl; id: string }[] = [];
  const walk = (nodes: XNode[], parent: XEl | null) => {
    for (const n of nodes) {
      if (n.t !== "el") continue;
      const tag = localTag(n.tag);
      if (tag === "mask" && parent) { const id = attr(n, "id"); if (id) masks.set(id, { el: n, parent, found: singleImage(n.children) }); continue; }
      const m = /^url\(#([^)]+)\)$/.exec((attr(n, "mask") ?? "").trim());
      if (m) users.push({ el: n, id: m[1] });
      walk(n.children, n);
    }
  };
  walk(roots, null);
  if (!users.length) return { svg, baked: 0, skipped: 0 };

  let baked = 0, skipped = 0;
  const left = new Map<string, number>();
  for (const u of users) left.set(u.id, (left.get(u.id) ?? 0) + 1);
  for (const u of users) {
    const mk = masks.get(u.id);
    const target = singleImage(u.el.children);
    const mt = attr(mk?.el ?? ({ attrs: [] } as unknown as XEl), "mask-type");
    if (!mk?.found || !target || target.chain !== mk.found.chain || mt === "alpha") { skipped++; continue; }
    const src = dataOf(target.image), msk = dataOf(mk.found.image);
    if (!src || !msk) { skipped++; continue; }
    try {
      const [img, mask] = await Promise.all([codec.decode(src.bytes, src.mime), codec.decode(msk.bytes, msk.mime)]);
      const png = await codec.encodePng(applyLuminanceMask(img, mask));
      setAttr(target.image, hrefKey(target.image), `data:image/png;base64,${bytesToB64(png)}`);
      delAttr(u.el, "mask");
      baked++;
      left.set(u.id, (left.get(u.id) ?? 1) - 1);
    } catch { skipped++; }
  }
  // หน้ากากที่ไม่มีใครใช้แล้ว → ลบ (รูปหน้ากากจะไม่โผล่ในรายการรูปของไฟล์)
  for (const [id, m] of masks) if ((left.get(id) ?? 0) <= 0 && users.some((u) => u.id === id)) m.parent.children = m.parent.children.filter((c) => c !== m.el);
  return { svg: baked ? serializeXml(roots) : svg, baked, skipped };
}
