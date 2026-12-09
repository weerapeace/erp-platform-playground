/**
 * Vector Editor — เปิดไฟล์ Photoshop (.psd) เป็นเลเยอร์ (เซสชัน 1b)
 *   ตัวอ่าน = ag-psd 34.2.0 (MIT) ใน public/vendor (ตัวเดียวกับตัวแยกชิ้น components/psd-splitter) — ไม่ผ่าน webpack (กัน build หนัก)
 *   รันใน Web Worker ได้ (importScripts) · ในหน้าเว็บใช้แท็ก script · ไม่แตะ DOM อื่น
 *   เลเยอร์รูป = รูปฝัง (PNG) ตำแหน่งเดิม · เลเยอร์ข้อความ = <text> (แก้ข้อความได้) · shape / vector mask = เส้น <path>
 *   โฟลเดอร์ชั้นบนสุด = เลเยอร์ของ Vector Editor · ความทึบ/ซ่อนตามไฟล์ · layer mask = ตัดความทึบในรูปให้แล้ว
 *   ไม่รองรับ: เอฟเฟกต์เลเยอร์ (เงา/ขอบ) · โหมดผสมสี · clipping mask → แจ้งเป็นภาษาคน
 * ผลลัพธ์เข้า import.ts → prepareSvgPage เหมือนไฟล์ชนิดอื่น
 */
import type { VImage } from "./import-svg";

const AG_PSD_SRC = "/vendor/ag-psd-34.2.0.js";
const MAX_IMAGE_LAYERS = 400;

type Rgb = { r?: number; g?: number; b?: number };
type Pixels = { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
type Knot = { points: number[] };
type AgLayer = {
  name?: string; hidden?: boolean; opacity?: number; blendMode?: string; clipping?: boolean;
  left?: number; top?: number; right?: number; bottom?: number;
  imageData?: Pixels; children?: AgLayer[];
  mask?: { imageData?: Pixels; left?: number; top?: number; defaultColor?: number; disabled?: boolean };
  text?: { text?: string; transform?: number[]; style?: { font?: { name?: string }; fontSize?: number; fillColor?: Rgb } };
  vectorMask?: { paths?: { open?: boolean; knots?: Knot[] }[] };
  vectorFill?: { type?: string; color?: Rgb };
  vectorStroke?: { strokeEnabled?: boolean; fillEnabled?: boolean; lineWidth?: { value?: number }; content?: { type?: string; color?: Rgb } };
  effects?: unknown;
};
type AgPsd = { width: number; height: number; imageData?: Pixels; children?: AgLayer[]; imageResources?: { resolutionInfo?: { horizontalResolution?: number } } };
type AgModule = { readPsd: (buf: ArrayBuffer | Uint8Array, opts?: Record<string, unknown>) => AgPsd; initializeCanvas?: (create: (w: number, h: number) => unknown, createImageData?: (w: number, h: number) => ImageData) => void };

/** ใน Web Worker ไม่มี document → ให้ ag-psd สร้าง canvas ด้วย OffscreenCanvas (บางส่วนของไฟล์ เช่น ภาพย่อ ยังต้องใช้) */
function initCanvas(ag: AgModule) {
  if (typeof document !== "undefined" || typeof OffscreenCanvas === "undefined" || !ag.initializeCanvas) return;
  ag.initializeCanvas((w, h) => new OffscreenCanvas(Math.max(1, w), Math.max(1, h)), (w, h) => new ImageData(Math.max(1, w), Math.max(1, h)));
}

let loader: Promise<AgModule> | null = null;
function loadAgPsd(): Promise<AgModule> {
  const g = globalThis as unknown as { agPsd?: AgModule; importScripts?: (u: string) => void };
  if (g.agPsd) return Promise.resolve(g.agPsd);
  loader ??= new Promise<AgModule>((resolve, reject) => {
    const fail = () => reject(new Error("โหลดตัวแปลง PSD ไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่"));
    if (typeof document === "undefined") {   // Web Worker
      try { g.importScripts?.(AG_PSD_SRC); } catch { fail(); return; }
      if (g.agPsd) resolve(g.agPsd); else fail();
      return;
    }
    const s = document.createElement("script");
    s.src = AG_PSD_SRC; s.async = true;
    s.onload = () => (g.agPsd ? resolve(g.agPsd) : fail());
    s.onerror = fail;
    document.head.appendChild(s);
  }).catch((e) => { loader = null; throw e; });
  return loader;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
const hex = (c?: Rgb) => {
  if (!c) return "#000000";
  const h = (v?: number) => Math.max(0, Math.min(255, Math.round(v ?? 0))).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
};
const opacity01 = (o?: number) => (o == null ? 1 : o > 1 ? Math.max(0, Math.min(1, o / 255)) : Math.max(0, o));

/** รูป RGBA → PNG bytes (OffscreenCanvas · ใช้ได้ทั้งใน Worker และหน้าเว็บ) */
async function pngBytes(px: Pixels): Promise<Uint8Array> {
  const data = px.data instanceof Uint8ClampedArray ? px.data : new Uint8ClampedArray(px.data.buffer, px.data.byteOffset, px.data.length);
  const img = new ImageData(new Uint8ClampedArray(data), px.width, px.height);
  if (typeof OffscreenCanvas !== "undefined") {
    const c = new OffscreenCanvas(px.width, px.height);
    c.getContext("2d")!.putImageData(img, 0, 0);
    return new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
  }
  const c = document.createElement("canvas");
  c.width = px.width; c.height = px.height;
  c.getContext("2d")!.putImageData(img, 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("แปลงรูปในไฟล์ PSD ไม่สำเร็จ");
  return new Uint8Array(await blob.arrayBuffer());
}

/** layer mask (สีเทา = ความทึบ) → คูณเข้า alpha ของรูปเลเยอร์ (สำเนาใหม่ ไม่แก้ของเดิม) */
function applyMask(px: Pixels, left: number, top: number, mask: AgLayer["mask"]): Pixels {
  if (!mask?.imageData || mask.disabled) return px;
  const m = mask.imageData, ml = mask.left ?? 0, mt = mask.top ?? 0, def = mask.defaultColor ?? 255;
  const out = new Uint8ClampedArray(px.data);
  for (let y = 0; y < px.height; y++) {
    const my = top + y - mt;
    for (let x = 0; x < px.width; x++) {
      const mx = left + x - ml;
      const v = mx >= 0 && my >= 0 && mx < m.width && my < m.height ? m.data[(my * m.width + mx) * 4] : def;
      const i = (y * px.width + x) * 4 + 3;
      out[i] = (out[i] * v) / 255;
    }
  }
  return { width: px.width, height: px.height, data: out };
}

/** vector mask / shape → path d (พิกัดพิกเซลของแผ่น) */
function pathD(vm: AgLayer["vectorMask"]): string {
  const parts: string[] = [];
  for (const p of vm?.paths ?? []) {
    const k = (p.knots ?? []).filter((x) => Array.isArray(x.points) && x.points.length >= 6);
    if (!k.length) continue;
    let d = `M${n2(k[0].points[2])} ${n2(k[0].points[3])}`;
    const seg = (a: Knot, b: Knot) => ` C${n2(a.points[4])} ${n2(a.points[5])} ${n2(b.points[0])} ${n2(b.points[1])} ${n2(b.points[2])} ${n2(b.points[3])}`;
    for (let i = 1; i < k.length; i++) d += seg(k[i - 1], k[i]);
    if (!p.open && k.length > 1) d += seg(k[k.length - 1], k[0]) + "Z";
    parts.push(d);
  }
  return parts.join(" ");
}

export type PsdImportResult = {
  svg: string; images: VImage[];
  counts: { image: number; text: number; shape: number; layers: number };
  notes: { effects: boolean; blend: boolean; clipping: boolean; limited: boolean; composite: boolean; dpi: number };
};

/** PSD (bytes ทั้งไฟล์) → SVG 1 หน้า + รูปฝัง · ล้ม = throw Error ภาษาคน */
export async function psdToSvg(bytes: Uint8Array, onProgress?: (step: string, pct: number) => void): Promise<PsdImportResult> {
  onProgress?.("โหลดตัวอ่าน PSD", 10);
  const ag = await loadAgPsd();
  initCanvas(ag);
  onProgress?.("อ่านเลเยอร์ในไฟล์ PSD", 20);
  let psd: AgPsd;
  // ส่ง ArrayBuffer พอดีไฟล์ (Uint8Array ที่ตัดมาจาก buffer ใหญ่ ag-psd จะอ่านเกิน)
  const buf = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer as ArrayBuffer : bytes.slice().buffer as ArrayBuffer;
  try { psd = ag.readPsd(buf, { useImageData: true, skipThumbnail: true, useRawThumbnail: true }); }
  catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(/color mode|bits|bitsPerChannel/i.test(msg)
      ? `ไฟล์ PSD แบบนี้ยังอ่านไม่ได้ (${msg}) — เปิดใน Photoshop แล้วบันทึกเป็น RGB 8 bit`
      : /large|psb/i.test(msg) ? "ไฟล์ PSB (Large Document) ยังเปิดไม่ได้ — บันทึกเป็น PSD ธรรมดา หรือส่งออกเป็น PDF" : `อ่านไฟล์ PSD ไม่ได้ — ${msg}`);
  }
  const W = psd.width, H = psd.height;
  if (!W || !H) throw new Error("ไฟล์ PSD ไม่มีขนาดแผ่น");
  const dpi = psd.imageResources?.resolutionInfo?.horizontalResolution || 72;
  const images: VImage[] = [];
  const counts = { image: 0, text: 0, shape: 0, layers: 0 };
  const notes = { effects: false, blend: false, clipping: false, limited: false, composite: false, dpi };
  let total = 0;
  const countAll = (l: AgLayer[] | undefined) => (l ?? []).forEach((x) => { total++; countAll(x.children); });
  countAll(psd.children);
  let done = 0;

  const addImage = async (px: Pixels, name: string): Promise<string> => {
    const id = `psd${images.length + 1}`;
    images.push({ id, mime: "image/png", bytes: await pngBytes(px), width: px.width, height: px.height, page: 1, name: `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || id}.png` });
    return id;
  };

  const renderLayer = async (l: AgLayer, depth: number): Promise<string> => {
    done++;
    if (done % 5 === 0) onProgress?.(`แปลงเลเยอร์ ${done}/${total}`, 20 + Math.round((65 * done) / Math.max(1, total)));
    const name = (l.name ?? "").trim() || "เลเยอร์";
    const op = opacity01(l.opacity);
    const common = `data-name="${esc(name)}"${op < 1 ? ` opacity="${n2(op)}"` : ""}${l.hidden ? ` display="none"` : ""}`;
    if (l.effects) notes.effects = true;
    if (l.blendMode && !/^(normal|pass through)$/i.test(l.blendMode)) notes.blend = true;
    if (l.clipping) notes.clipping = true;

    if (Array.isArray(l.children)) {
      const inner: string[] = [];
      for (const c of l.children) inner.push(await renderLayer(c, depth + 1));
      return depth === 0
        ? `<g inkscape:groupmode="layer" inkscape:label="${esc(name)}" ${common}>${inner.join("")}</g>`
        : `<g ${common}>${inner.join("")}</g>`;
    }
    const wrapTop = (body: string) => depth === 0 ? `<g inkscape:groupmode="layer" inkscape:label="${esc(name)}"${l.hidden ? ` display="none"` : ""}>${body}</g>` : body;

    // ข้อความ → <text> (แก้ข้อความได้ · ฟอนต์ตามไฟล์)
    const tx = l.text;
    if (tx?.text?.trim()) {
      counts.text++;
      const tr = tx.transform ?? [1, 0, 0, 1, l.left ?? 0, l.bottom ?? 0];
      const st = tx.style ?? {};
      const fs = (st.fontSize ?? 12) * Math.hypot(tr[0] ?? 1, tr[1] ?? 0);
      const lines = tx.text.replace(/\r\n?/g, "\n").split("\n");
      const tspans = lines.map((ln, i) => `<tspan x="${n2(tr[4] ?? 0)}" dy="${i ? n2(fs * 1.2) : 0}">${esc(ln) || " "}</tspan>`).join("");
      const font = st.font?.name ? ` font-family="${esc(st.font.name)}"` : "";
      return wrapTop(`<text ${common} x="${n2(tr[4] ?? 0)}" y="${n2(tr[5] ?? 0)}" font-size="${n2(fs)}"${font} fill="${hex(st.fillColor)}">${tspans}</text>`);
    }
    // shape (เติมสีทึบ + เส้นจาก vector mask) → <path>
    const d = l.vectorMask ? pathD(l.vectorMask) : "";
    if (d && (l.vectorFill?.type === "color" || l.vectorStroke?.strokeEnabled)) {
      counts.shape++;
      const fill = l.vectorFill?.type === "color" && l.vectorStroke?.fillEnabled !== false ? hex(l.vectorFill.color) : "none";
      const sw = l.vectorStroke?.strokeEnabled ? l.vectorStroke.lineWidth?.value ?? 1 : 0;
      const stroke = sw ? ` stroke="${hex(l.vectorStroke?.content?.color)}" stroke-width="${n2(sw)}"` : "";
      return wrapTop(`<path ${common} d="${d}" fill="${fill}"${stroke}/>`);
    }
    // รูป → รูปฝังตำแหน่งเดิม (layer mask ตัดให้แล้ว · vector mask = clip ด้วยเส้น)
    if (l.imageData && l.imageData.width > 0 && l.imageData.height > 0) {
      if (counts.image >= MAX_IMAGE_LAYERS) { notes.limited = true; return ""; }
      counts.image++;
      const left = l.left ?? 0, top = l.top ?? 0;
      const id = await addImage(applyMask(l.imageData, left, top, l.mask), name);
      const img = `<image href="vector-img:${id}" x="${left}" y="${top}" width="${l.imageData.width}" height="${l.imageData.height}" ${common}/>`;
      if (d) return wrapTop(`<g data-name="${esc(name)}"><clipPath id="clip-${id}"><path d="${d}"/></clipPath><g clip-path="url(#clip-${id})">${img}</g></g>`);
      return wrapTop(img);
    }
    return "";
  };

  const body: string[] = [];
  for (const l of psd.children ?? []) body.push(await renderLayer(l, 0));
  counts.layers = (psd.children ?? []).length;

  // ไม่มีเลเยอร์ (ไฟล์ถูกรวมเลเยอร์แล้ว) → ใช้ภาพรวมทั้งแผ่น
  if (!counts.image && !counts.text && !counts.shape && psd.imageData) {
    notes.composite = true;
    const id = await addImage(psd.imageData, "ภาพรวม");
    body.push(`<g inkscape:groupmode="layer" inkscape:label="ภาพ"><image href="vector-img:${id}" x="0" y="0" width="${W}" height="${H}" data-name="ภาพรวม"/></g>`);
    counts.image = 1;
  }
  if (!body.join("").trim()) throw new Error("ไฟล์ PSD นี้ไม่มีเลเยอร์ที่แสดงได้ (และไม่ได้บันทึกภาพรวมไว้) — เปิดใน Photoshop แล้วบันทึกโดยติ๊ก Maximize Compatibility");

  onProgress?.("รวมเลเยอร์เป็นหน้า", 88);
  const mmW = (W * 25.4) / dpi, mmH = (H * 25.4) / dpi;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 ${W} ${H}" width="${n2(mmW)}mm" height="${n2(mmH)}mm">${body.join("")}</svg>`;
  return { svg, images, counts, notes };
}
