/**
 * 🖼 อ่านไฟล์ .psd ในเครื่องผู้ใช้ (ไม่อัปไฟล์ใหญ่ขึ้นเว็บ) + วาดเลเยอร์/กลุ่มเป็นรูป
 *   ตัวอ่าน = ag-psd 34.2.0 (MIT) วางสำเร็จรูปใน public/vendor — ไม่ผ่านขั้น build (กัน build บน Vercel หน่วยความจำหมด)
 *   โหลดครั้งแรกตอนเปิดไฟล์ PSD เท่านั้น (~1MB)
 * วาดกลุ่ม: เรียงล่าง → บน · ความทึบ · โหมดผสมสีที่ canvas มี · clipping mask · layer mask
 * ไม่รองรับ: เอฟเฟกต์เลเยอร์ (เงา/ขอบ/เรืองแสง) — ag-psd ไม่วางให้ · ตัวอักษร = ใช้รูปที่ Photoshop เก็บไว้ในไฟล์
 */
import { canvasBlend, nodeBounds, opacity01, toNodes, type AgLayerLike, type PsdNode } from "@/lib/psd-layers";

const AG_PSD_SRC = "/vendor/ag-psd-34.2.0.js";

type AgMask = { canvas?: HTMLCanvasElement; left?: number; top?: number; defaultColor?: number; disabled?: boolean };
export type AgLayer = AgLayerLike & { canvas?: HTMLCanvasElement; opacity?: number; blendMode?: string; clipping?: boolean; mask?: AgMask; children?: AgLayer[] };
type AgPsd = { width: number; height: number; canvas?: HTMLCanvasElement; children?: AgLayer[] };
type AgModule = { readPsd: (buf: ArrayBuffer, opts?: Record<string, unknown>) => AgPsd };

let loader: Promise<AgModule> | null = null;
/** โหลดตัวอ่าน PSD (ag-psd · ครั้งเดียว) — ใช้ร่วมกับ lib/file-preview (ภาพรวมที่ฝังในไฟล์) */
export function loadAgPsd(): Promise<AgModule> {
  const w = window as unknown as { agPsd?: AgModule };
  if (w.agPsd) return Promise.resolve(w.agPsd);
  loader ??= new Promise<AgModule>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = AG_PSD_SRC; s.async = true;
    s.onload = () => (w.agPsd ? resolve(w.agPsd) : reject(new Error("โหลดตัวอ่าน PSD ไม่สำเร็จ")));
    s.onerror = () => reject(new Error("โหลดตัวอ่าน PSD ไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่"));
    document.head.appendChild(s);
  }).catch((e) => { loader = null; throw e; });
  return loader;
}

export type OpenedPsd = {
  width: number; height: number;
  nodes: PsdNode[];
  /** ภาพรวมทั้งแผ่น (ใช้ดูตัวอย่าง) */
  composite: HTMLCanvasElement;
  /** วาดเลเยอร์/กลุ่มเป็นรูปเดียว · คืนรูป + ตำแหน่งบนแผ่น (px) · ไม่มีรูป = null */
  render: (id: string) => { canvas: HTMLCanvasElement; left: number; top: number } | null;
};

export async function openPsd(file: File): Promise<OpenedPsd> {
  const ag = await loadAgPsd();
  let psd: AgPsd;
  try { psd = ag.readPsd(await file.arrayBuffer(), { skipThumbnail: true }); }
  catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(/color mode|bits|bitsPerChannel/i.test(msg)
      ? `ไฟล์ PSD แบบนี้ยังอ่านไม่ได้ (${msg}) — ลองบันทึกเป็น RGB 8 bit ใน Photoshop`
      : `อ่านไฟล์ PSD ไม่ได้ — ${msg}`);
  }
  if (!psd.width || !psd.height) throw new Error("ไฟล์ PSD ไม่มีขนาดแผ่น");
  const nodes = toNodes(psd.children);
  const raw = new Map<string, AgLayer>();
  const index = (list: AgLayer[] | undefined, prefix: string) => (list ?? []).forEach((l, i) => {
    const id = prefix ? `${prefix}.${i}` : String(i);
    raw.set(id, l);
    if (l.children) index(l.children, id);
  });
  index(psd.children, "");
  const nodeById = new Map<string, PsdNode>();
  const walk = (list: PsdNode[]) => list.forEach((n) => { nodeById.set(n.id, n); walk(n.children); });
  walk(nodes);

  const render = (id: string) => {
    const n = nodeById.get(id); if (!n) return null;
    return drawNode(n, raw, true);
  };

  let composite = psd.canvas;
  if (!composite) {   // บันทึกแบบไม่ "Maximize Compatibility" = ไม่มีภาพรวม → วาดจากเลเยอร์เอง
    composite = blank(psd.width, psd.height);
    const ctx = composite.getContext("2d")!;
    for (const n of nodes) {
      const r = drawNode(n, raw, false); if (!r) continue;
      const l = raw.get(n.id);
      ctx.globalAlpha = opacity01(l?.opacity); ctx.globalCompositeOperation = canvasBlend(l?.blendMode);
      ctx.drawImage(r.canvas, r.left, r.top);
    }
  }
  return { width: psd.width, height: psd.height, nodes, composite, render };
}

function blank(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

/** วาด 1 เลเยอร์/กลุ่ม (ยังไม่ใส่ความทึบ/โหมดผสมของตัวเอง — คนวาดทับเป็นคนใส่) · force = วาดแม้ซ่อนอยู่ (ผู้ใช้ติ๊กเอง) */
function drawNode(n: PsdNode, raw: Map<string, AgLayer>, force: boolean): { canvas: HTMLCanvasElement; left: number; top: number } | null {
  if (n.hidden && !force) return null;
  const l = raw.get(n.id);
  if (n.kind === "pixel") {
    if (!l?.canvas) return null;
    return { canvas: applyMask(l.canvas, n.left, n.top, l.mask), left: n.left, top: n.top };
  }
  if (n.kind !== "group") return null;
  const b = nodeBounds({ ...n, hidden: false }); if (!b) return null;
  const out = blank(b.w, b.h);
  const ctx = out.getContext("2d")!;
  // ฐานของ clipping mask ล่าสุด — ชั้นที่ clip วาดลงฐานด้วย source-atop แล้วค่อยวาดฐานลงกลุ่ม
  let base: { canvas: HTMLCanvasElement; left: number; top: number; layer?: AgLayer } | null = null;
  const flush = () => {
    if (!base) return;
    ctx.globalAlpha = opacity01(base.layer?.opacity); ctx.globalCompositeOperation = canvasBlend(base.layer?.blendMode);
    ctx.drawImage(base.canvas, base.left - b.left, base.top - b.top);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    base = null;
  };
  for (const c of n.children) {
    const cl = raw.get(c.id);
    const r = drawNode(c, raw, false);
    if (cl?.clipping && base) {
      if (!r) continue;
      const bctx = base.canvas.getContext("2d")!;
      bctx.globalAlpha = opacity01(cl.opacity); bctx.globalCompositeOperation = "source-atop";
      bctx.drawImage(r.canvas, r.left - base.left, r.top - base.top);
      bctx.globalAlpha = 1; bctx.globalCompositeOperation = "source-over";
      continue;
    }
    flush();
    if (!r) continue;
    // คัดลอกก่อน — ชั้น clip จะวาดทับลงไป (ห้ามแก้รูปต้นฉบับของเลเยอร์)
    const copy = blank(r.canvas.width, r.canvas.height);
    copy.getContext("2d")!.drawImage(r.canvas, 0, 0);
    base = { canvas: copy, left: r.left, top: r.top, layer: cl };
  }
  flush();
  return { canvas: applyMask(out, b.left, b.top, l?.mask), left: b.left, top: b.top };
}

/** layer mask (สีเทา = ความทึบ) → ตัดส่วนที่ถูกบังออก · ไม่มี/ปิดอยู่ = คืนรูปเดิม */
function applyMask(src: HTMLCanvasElement, left: number, top: number, mask?: AgMask): HTMLCanvasElement {
  if (!mask?.canvas || mask.disabled) return src;
  const w = src.width, h = src.height;
  const m = blank(w, h);
  const mctx = m.getContext("2d")!;
  const def = mask.defaultColor ?? 255;
  mctx.fillStyle = `rgb(${def},${def},${def})`; mctx.fillRect(0, 0, w, h);
  mctx.drawImage(mask.canvas, (mask.left ?? 0) - left, (mask.top ?? 0) - top);
  const md = mctx.getImageData(0, 0, w, h);
  for (let i = 0; i < md.data.length; i += 4) { md.data[i + 3] = md.data[i]; }   // สีเทา → ความทึบ
  mctx.putImageData(md, 0, 0);
  const out = blank(w, h);
  const octx = out.getContext("2d")!;
  octx.drawImage(src, 0, 0);
  octx.globalCompositeOperation = "destination-in";
  octx.drawImage(m, 0, 0);
  return out;
}
