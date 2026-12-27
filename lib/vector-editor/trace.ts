/**
 * ตัวแปลงรูปเป็นเส้น (ของกลาง · Vector Editor) — ใช้ vtracer (MIT · wasm ในเบราว์เซอร์ · ฟรี ไม่ส่งรูปออกนอกเครื่อง)
 *   เจ้าของเลือก 2026-12-09 · ใช้ครั้งแรกที่ "สร้างฟอนต์เอง" (/design/vector/font-creator) · เซสชัน 8 ของ Editor ใช้ตัวนี้ต่อ
 *
 *   traceImage(img, opts)   → { svg, contours }   รูปขาวดำ/สีเทา → เส้นปิด (มีรูเจาะ เช่น ตัว O)
 *   toInkMask(img, opts)    → รูปขาวดำล้วน (หมึก = ดำ) จากรูปสี/โปร่งใส — เรียกเองได้ถ้าอยากเห็นผลก่อนแปลง
 *   parsePathD / contoursToPathD / contourBounds / normalizeWinding / transformContours  (pure — ใช้กับเส้นจากที่ไหนก็ได้)
 *
 * ตัว wasm อยู่ public/vendor/vectortracer-0.1.2 (ไม่ผ่าน webpack · โหลดครั้งแรกที่เรียก ~130KB)
 * เทสต์ใน Node: ตั้ง globalThis.__VTRACER_URL__ (file URL ของ vectortracer_bg.js) + __VTRACER_WASM__ (bytes)
 * ใช้ที่: lib/font-creator/* · (ต่อไป) Editor เซสชัน 8 "แปลงรูปเป็นเส้น"
 */

export const VTRACER_JS = "/vendor/vectortracer-0.1.2/vectortracer_bg.js";
export const VTRACER_WASM = "/vendor/vectortracer-0.1.2/vectortracer_bg.wasm";

export type Pt = { x: number; y: number };
export type Seg =
  | { t: "L"; x: number; y: number }
  | { t: "Q"; x1: number; y1: number; x: number; y: number }
  | { t: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number };
/** เส้นปิด 1 วง: จุดเริ่ม + ส่วนต่อ (จบที่จุดเริ่มเสมอ) */
export type Contour = { start: Pt; segs: Seg[] };
export type RawImage = { data: Uint8ClampedArray; width: number; height: number };

export type TraceOptions = {
  /** spline = โค้งเนียน (ค่าเริ่ม) · polygon = เส้นตรงหักมุม */
  mode?: "spline" | "polygon";
  /** มุมที่ถือว่าเป็น "มุมแหลม" (องศา) · น้อย = เก็บมุมมาก */
  cornerDeg?: number;
  /** ความยาวขั้นต่ำของช่วงเส้น (px) · มาก = เส้นเรียบขึ้น */
  lengthThreshold?: number;
  spliceDeg?: number;
  /** ทิ้งจุดเล็กกว่ากี่ px (ฝุ่น/สัญญาณรบกวน) */
  filterSpeckle?: number;
  /** ความมืดที่ถือว่าเป็นหมึก 0–255 (ค่าเริ่ม 140) */
  threshold?: number;
  /** หมึกสีขาวบนพื้นดำ */
  invert?: boolean;
};

type BgModule = {
  __wbg_set_wasm: (w: unknown) => void;
  BinaryImageConverter: new (img: RawImage, params: Record<string, unknown>, opts: Record<string, unknown>) => {
    init: () => void; tick: () => boolean; getResult: () => string; free: () => void;
  };
};

let loader: Promise<BgModule> | null = null;
function loadTracer(): Promise<BgModule> {
  const g = globalThis as { __VTRACER_URL__?: string; __VTRACER_WASM__?: Uint8Array };
  loader ??= (async () => {
    // ⚠️ ส่งตัวแปรเปล่าเข้า import() เท่านั้น — ถ้าใส่นิพจน์ (เช่น a ?? b) ตัวแปลงโค้ดจะเขียนใหม่แล้วคอมเมนต์ webpackIgnore หลุด
    //    → webpack ยึด import ไปเอง → บนเว็บจริงพัง "Cannot find module" (เจอ 2026-12-10) · เทสต์ vendor-dynamic-import คอยจับ
    const url: string = g.__VTRACER_URL__ || VTRACER_JS;
    const bg = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as BgModule;
    const bytes = g.__VTRACER_WASM__ ?? new Uint8Array(await (await fetch(VTRACER_WASM)).arrayBuffer());
    const mod = await WebAssembly.compile(bytes as BufferSource);
    const instance = await WebAssembly.instantiate(mod, { "./vectortracer_bg.js": bg as unknown as WebAssembly.ModuleImports });
    bg.__wbg_set_wasm(instance.exports);
    (instance.exports as { __wbindgen_start?: () => void }).__wbindgen_start?.();
    return bg;
  })().catch((e) => {
    loader = null;
    throw new Error("โหลดตัวแปลงเส้นไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่" + (e instanceof Error ? ` (${e.message})` : ""));
  });
  return loader;
}

/** รูปสี/เทา/โปร่งใส → ขาวดำล้วน (หมึก = ดำ 0 · พื้น = ขาว 255) · พิกเซลโปร่งใส = พื้น */
export function toInkMask(img: RawImage, opts: { threshold?: number; invert?: boolean } = {}): RawImage {
  const th = opts.threshold ?? 140;
  const out = new Uint8ClampedArray(img.width * img.height * 4);
  for (let i = 0; i < out.length; i += 4) {
    const a = img.data[i + 3] / 255;
    // ผสมกับพื้นขาว แล้วคิดความสว่าง
    const lum = (0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]) * a + 255 * (1 - a);
    const ink = opts.invert ? lum > 255 - th : lum < th;
    const v = ink ? 0 : 255;
    out[i] = out[i + 1] = out[i + 2] = v; out[i + 3] = 255;
  }
  return { data: out, width: img.width, height: img.height };
}

/** รูป → เส้น (หน่วย = พิกเซลของรูป · y ชี้ลง) · ทำทีละก้อนแล้วพักให้หน้าจอไม่ค้าง */
export async function traceImage(img: RawImage, opts: TraceOptions = {}): Promise<{ svg: string; contours: Contour[] }> {
  const bg = await loadTracer();
  const mask = toInkMask(img, { threshold: opts.threshold, invert: opts.invert });
  const rad = (d: number) => (d * Math.PI) / 180;
  const conv = new bg.BinaryImageConverter(mask, {
    debug: false, mode: opts.mode ?? "spline",
    cornerThreshold: rad(opts.cornerDeg ?? 60), lengthThreshold: opts.lengthThreshold ?? 4, maxIterations: 10,
    spliceThreshold: rad(opts.spliceDeg ?? 45), filterSpeckle: opts.filterSpeckle ?? 4, pathPrecision: 2,
  }, { invert: false, pathFill: "#000", backgroundColor: undefined, attributes: undefined, scale: 1 });
  try {
    conv.init();
    let t0 = Date.now();
    while (!conv.tick()) {
      if (Date.now() - t0 > 30) { await new Promise((r) => setTimeout(r, 0)); t0 = Date.now(); }
    }
    const svg = conv.getResult();
    return { svg, contours: parseSvgPaths(svg) };
  } finally { conv.free(); }
}

/** อ่าน <path d="…" transform="translate(x,y)"> ทุกตัวใน SVG ที่ vtracer คืนมา → เส้นปิด */
export function parseSvgPaths(svg: string): Contour[] {
  const out: Contour[] = [];
  const re = /<path\b([^>]*)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svg))) {
    const attrs = m[1];
    const d = /\sd="([^"]*)"/.exec(attrs)?.[1];
    if (!d) continue;
    const tr = /translate\(\s*(-?[\d.eE+-]+)[\s,]+(-?[\d.eE+-]+)\s*\)/.exec(attrs);
    out.push(...parsePathD(d, tr ? Number(tr[1]) : 0, tr ? Number(tr[2]) : 0));
  }
  return out;
}

/** SVG path d → เส้นปิด (รองรับ M L H V C S Q T Z ทั้งตัวใหญ่/เล็ก · A ไม่รองรับ = ข้าม) */
export function parsePathD(d: string, dx = 0, dy = 0): Contour[] {
  const toks = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
  const out: Contour[] = [];
  let i = 0, cmd = "", cx = 0, cy = 0, sx = 0, sy = 0;
  let lastC: Pt | null = null, lastQ: Pt | null = null;
  let cur: Contour | null = null;
  const num = () => Number(toks[i++]);
  const isNum = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]);
  const close = () => {
    if (cur && cur.segs.length) {
      const last = cur.segs[cur.segs.length - 1];
      if (Math.abs(last.x - cur.start.x) > 1e-6 || Math.abs(last.y - cur.start.y) > 1e-6) cur.segs.push({ t: "L", x: cur.start.x, y: cur.start.y });
      out.push(cur);
    }
    cur = null;
  };
  while (i < toks.length) {
    if (!isNum()) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? cx : 0, oy = rel ? cy : 0;
    if (C === "Z") { close(); cx = sx; cy = sy; lastC = lastQ = null; continue; }
    if (!isNum()) { i++; continue; }
    if (C === "M") {
      close();
      cx = ox + num(); cy = oy + num(); sx = cx; sy = cy;
      cur = { start: { x: cx + dx, y: cy + dy }, segs: [] };
      cmd = rel ? "l" : "L"; lastC = lastQ = null; continue;
    }
    cur ??= { start: { x: cx + dx, y: cy + dy }, segs: [] };
    if (C === "L") { cx = ox + num(); cy = oy + num(); cur.segs.push({ t: "L", x: cx + dx, y: cy + dy }); lastC = lastQ = null; }
    else if (C === "H") { cx = ox + num(); cur.segs.push({ t: "L", x: cx + dx, y: cy + dy }); lastC = lastQ = null; }
    else if (C === "V") { cy = oy + num(); cur.segs.push({ t: "L", x: cx + dx, y: cy + dy }); lastC = lastQ = null; }
    else if (C === "C" || C === "S") {
      let x1: number, y1: number;
      if (C === "C") { x1 = ox + num(); y1 = oy + num(); }
      else { x1 = lastC ? 2 * cx - lastC.x : cx; y1 = lastC ? 2 * cy - lastC.y : cy; }
      const x2 = ox + num(), y2 = oy + num(), x = ox + num(), y = oy + num();
      cur.segs.push({ t: "C", x1: x1 + dx, y1: y1 + dy, x2: x2 + dx, y2: y2 + dy, x: x + dx, y: y + dy });
      lastC = { x: x2, y: y2 }; lastQ = null; cx = x; cy = y;
    } else if (C === "Q" || C === "T") {
      let x1: number, y1: number;
      if (C === "Q") { x1 = ox + num(); y1 = oy + num(); }
      else { x1 = lastQ ? 2 * cx - lastQ.x : cx; y1 = lastQ ? 2 * cy - lastQ.y : cy; }
      const x = ox + num(), y = oy + num();
      cur.segs.push({ t: "Q", x1: x1 + dx, y1: y1 + dy, x: x + dx, y: y + dy });
      lastQ = { x: x1, y: y1 }; lastC = null; cx = x; cy = y;
    } else if (C === "A") { for (let k = 0; k < 7 && isNum(); k++) num(); }
    else i++;
  }
  close();
  return out.filter((c) => c.segs.length >= 2);
}

/** เส้นปิด → SVG path d (ทศนิยม 1 ตำแหน่ง) */
export function contoursToPathD(contours: Contour[], digits = 1): string {
  const m = 10 ** digits, r = (v: number) => Math.round(v * m) / m;
  return contours.map((c) => {
    let s = `M${r(c.start.x)} ${r(c.start.y)}`;
    for (const g of c.segs) {
      if (g.t === "L") s += `L${r(g.x)} ${r(g.y)}`;
      else if (g.t === "Q") s += `Q${r(g.x1)} ${r(g.y1)} ${r(g.x)} ${r(g.y)}`;
      else s += `C${r(g.x1)} ${r(g.y1)} ${r(g.x2)} ${r(g.y2)} ${r(g.x)} ${r(g.y)}`;
    }
    return s + "Z";
  }).join("");
}

export type Box = { minX: number; minY: number; maxX: number; maxY: number };
/** กรอบของเส้นทั้งหมด (คิดจากจุดคุมด้วย — ใกล้เคียงพอสำหรับจัดตำแหน่ง) · ไม่มีเส้น = null */
export function contourBounds(contours: Contour[]): Box | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (x: number, y: number) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
  for (const c of contours) {
    add(c.start.x, c.start.y);
    for (const g of c.segs) { add(g.x, g.y); if (g.t !== "L") add(g.x1, g.y1); if (g.t === "C") add(g.x2, g.y2); }
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY };
}

/** ย้าย/ย่อขยายเส้น: x' = x*sx + tx · y' = y*sy + ty (sy ติดลบ = กลับหัว เช่น พิกเซล → หน่วยฟอนต์) */
export function transformContours(contours: Contour[], sx: number, sy: number, tx: number, ty: number): Contour[] {
  const X = (x: number) => x * sx + tx, Y = (y: number) => y * sy + ty;
  return contours.map((c) => ({
    start: { x: X(c.start.x), y: Y(c.start.y) },
    segs: c.segs.map((g): Seg => g.t === "L" ? { t: "L", x: X(g.x), y: Y(g.y) }
      : g.t === "Q" ? { t: "Q", x1: X(g.x1), y1: Y(g.y1), x: X(g.x), y: Y(g.y) }
      : { t: "C", x1: X(g.x1), y1: Y(g.y1), x2: X(g.x2), y2: Y(g.y2), x: X(g.x), y: Y(g.y) }),
  }));
}

/** จุดบนเส้น (ประมาณ — แบ่งโค้งละ 8 ช่วง) ใช้คิดพื้นที่/ทดสอบอยู่ข้างใน */
export function flattenContour(c: Contour, steps = 8): Pt[] {
  const pts: Pt[] = [c.start];
  let p = c.start;
  for (const g of c.segs) {
    if (g.t === "L") pts.push({ x: g.x, y: g.y });
    else for (let k = 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      if (g.t === "Q") pts.push({ x: u * u * p.x + 2 * u * t * g.x1 + t * t * g.x, y: u * u * p.y + 2 * u * t * g.y1 + t * t * g.y });
      else pts.push({ x: u * u * u * p.x + 3 * u * u * t * g.x1 + 3 * u * t * t * g.x2 + t * t * t * g.x, y: u * u * u * p.y + 3 * u * u * t * g.y1 + 3 * u * t * t * g.y2 + t * t * t * g.y });
    }
    p = { x: g.x, y: g.y };
  }
  return pts;
}

/** พื้นที่มีทิศ (สูตรเชือกผูกรองเท้า) — บวก = ทวนเข็มในแกน y ชี้ขึ้น */
export function signedArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p.x * q.y - q.x * p.y; }
  return a / 2;
}
function inside(pt: Pt, poly: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** กลับทิศเส้นปิด 1 วง */
export function reverseContour(c: Contour): Contour {
  const pts: Pt[] = [c.start, ...c.segs.map((g) => ({ x: g.x, y: g.y }))];
  const segs: Seg[] = [];
  for (let k = c.segs.length - 1; k >= 0; k--) {
    const g = c.segs[k], to = pts[k];
    if (g.t === "L") segs.push({ t: "L", x: to.x, y: to.y });
    else if (g.t === "Q") segs.push({ t: "Q", x1: g.x1, y1: g.y1, x: to.x, y: to.y });
    else segs.push({ t: "C", x1: g.x2, y1: g.y2, x2: g.x1, y2: g.y1, x: to.x, y: to.y });
  }
  return { start: pts[pts.length - 1], segs };
}

/**
 * จัดทิศเส้นให้ถูกกติกาฟอนต์ (แกน y ชี้ขึ้น): วงนอก = ตามเข็ม · รูเจาะ = ทวนเข็ม (ซ้อนลึกสลับไปเรื่อย ๆ)
 *   ไม่จัด = ตัว O / ก บางโปรแกรมเห็นรูถมดำ · ทิ้งวงที่เล็กจนไม่มีพื้นที่
 */
export function normalizeWinding(contours: Contour[]): Contour[] {
  const flat = contours.map((c) => flattenContour(c));
  const areas = flat.map(signedArea);
  return contours.flatMap((c, i) => {
    if (Math.abs(areas[i]) < 1e-3) return [];
    const probe = flat[i][0];
    let depth = 0;
    flat.forEach((poly, j) => { if (j !== i && Math.abs(areas[j]) > Math.abs(areas[i]) && inside(probe, poly)) depth++; });
    const wantCW = depth % 2 === 0;           // y ขึ้น: ตามเข็ม = พื้นที่ติดลบ
    const isCW = areas[i] < 0;
    return [isCW === wantCW ? c : reverseContour(c)];
  });
}
