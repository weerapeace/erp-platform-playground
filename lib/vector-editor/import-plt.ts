/**
 * Vector Editor เซสชัน 9 — อ่านไฟล์ PLT / HPGL (ไฟล์พล็อตเตอร์/เครื่องตัด) → SVG หน่วยมิลลิเมตร (pure)
 *   รองรับ: IN · SP (เลือกปากกา = เลเยอร์) · PU/PD/PA/PR (ยก/วาง · พิกัดสัมบูรณ์/สัมพัทธ์) · CI (วงกลม) · AA/AR (โค้ง) · LB (ข้อความ · จบด้วย ETX) · DT
 *   ข้าม: LT (ชนิดเส้น) · SI/DI (ขนาด/ทิศข้อความ) · VS/FS (ความเร็ว/แรงกด) · คำสั่ง ESC ของเครื่อง (ล้างทิ้ง) · ไม่รู้จัก = นับไว้แจ้งผู้ใช้
 *   หน่วย HPGL: 40 หน่วย = 1 มม. (มาตรฐาน) · แกน y ขึ้น → กลับเป็นแกน y ลงของ SVG
 */
export const HPGL_UNITS_PER_MM = 40;

/** สีปากกา 1-8 ตามธรรมเนียม HPGL (ปากกา 0 = ไม่มีปากกา) */
export const PEN_COLORS: Record<number, string> = { 1: "#000000", 2: "#ff0000", 3: "#00a000", 4: "#0000ff", 5: "#00a0a0", 6: "#ff00ff", 7: "#c0a000", 8: "#808080" };
export const penColor = (n: number) => PEN_COLORS[n] ?? PEN_COLORS[((n - 1) % 8) + 1] ?? "#000000";

type Pt = [number, number];
export type PltPath = { pen: number; pts: Pt[]; closed: boolean };
export type PltCircle = { pen: number; c: Pt; r: number };
export type PltText = { pen: number; at: Pt; s: string };
export type PltDrawing = { paths: PltPath[]; circles: PltCircle[]; texts: PltText[]; pens: number[]; box: { minX: number; minY: number; maxX: number; maxY: number } | null; unknown: string[] };

/** หัวไฟล์ดูเป็น HPGL ไหม (IN; / SP / PU / PD ต้นไฟล์ หรือมีคำสั่ง ESC.) */
export function looksLikeHpgl(head: string): boolean {
  const t = head.replace(/\x1b[.%][^:;A-Za-z]*[:;A-Za-z]?/g, "").replace(/^[\s\x00-\x1f]+/, "");
  return /^(IN|DF|SP|PU|PD|PA|PR|IP|SC|VS|CO)\s*[-\d;,]/i.test(t) || /^(IN|DF)\s*;/i.test(t);
}

export function parseHpgl(text: string): PltDrawing {
  // ล้างคำสั่งเครื่อง ESC (.X / %-12345X ฯลฯ) — LB ข้อความอ่านแยก (จบด้วย ETX)
  const src = text.replace(/\x1b%-12345X/g, "").replace(/\x1b\.[A-Za-z@][^:;A-Za-z]*[:;]?/g, "").replace(/\x1b[^A-Za-z]*[A-Za-z]/g, "");
  const paths: PltPath[] = [], circles: PltCircle[] = [], texts: PltText[] = [];
  const unknown = new Set<string>();
  const pens = new Set<number>();
  let pen = 1, down = false, rel = false, x = 0, y = 0, term = "\x03";
  let cur: PltPath | null = null;
  const startPath = () => { if (!cur) { cur = { pen, pts: [[x, y]], closed: false }; paths.push(cur); pens.add(pen); } };
  const endPath = () => {
    if (cur) { const p = cur.pts; if (p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1e-6) { p.pop(); cur.closed = true; } }
    cur = null;
  };
  const moveTo = (nx: number, ny: number) => {
    if (down) { startPath(); (cur as PltPath | null)?.pts.push([nx, ny]); } else endPath();
    x = nx; y = ny;
  };
  let i = 0;
  const n = src.length;
  while (i < n) {
    while (i < n && /[\s;,]/.test(src[i])) i++;
    if (i >= n) break;
    const mn = src.slice(i, i + 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(mn)) { i++; continue; }
    i += 2;
    if (mn === "LB") {   // ข้อความถึงตัวจบ (ETX หรือตัวที่ DT ตั้ง)
      const e = src.indexOf(term, i);
      const s = src.slice(i, e < 0 ? n : e);
      i = e < 0 ? n : e + 1;
      if (s.trim()) { texts.push({ pen, at: [x, y], s: s.replace(/[\x00-\x1f]/g, "") }); pens.add(pen); }
      continue;
    }
    if (mn === "DT") { const c = src[i]; if (c && c !== ";") { term = c; i++; } continue; }
    let j = i;
    while (j < n && !/[A-Za-z;]/.test(src[j])) j++;
    const args = src.slice(i, j).split(/[\s,]+/).filter(Boolean).map(Number).filter((v) => Number.isFinite(v));
    i = j;
    switch (mn) {
      case "IN": case "DF": endPath(); pen = 1; down = false; rel = false; x = 0; y = 0; break;
      case "SP": endPath(); pen = Math.max(0, Math.round(args[0] ?? 0)); break;
      case "PU": case "PD": case "PA": case "PR": {
        if (mn === "PU") { down = false; endPath(); }
        if (mn === "PD") down = true;
        if (mn === "PA") rel = false;
        if (mn === "PR") rel = true;
        for (let k = 0; k + 1 < args.length; k += 2) {
          const nx = rel ? x + args[k] : args[k], ny = rel ? y + args[k + 1] : args[k + 1];
          if (pen === 0) { endPath(); x = nx; y = ny; } else moveTo(nx, ny);
        }
        break;
      }
      case "CI": if (args[0] && pen !== 0) { circles.push({ pen, c: [x, y], r: Math.abs(args[0]) }); pens.add(pen); } break;
      case "AA": case "AR": {
        if (args.length < 3) break;
        const cx = mn === "AR" ? x + args[0] : args[0], cy = mn === "AR" ? y + args[1] : args[1];
        const sweep = (args[2] * Math.PI) / 180;
        const r = Math.hypot(x - cx, y - cy), a0 = Math.atan2(y - cy, x - cx);
        const steps = Math.max(4, Math.min(360, Math.ceil(Math.abs(args[2]) / 5)));
        for (let k = 1; k <= steps; k++) { const a = a0 + (sweep * k) / steps; if (pen !== 0) moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); else { x = cx + r * Math.cos(a); y = cy + r * Math.sin(a); } }
        break;
      }
      case "LT": case "SI": case "DI": case "VS": case "FS": case "IP": case "SC": case "PG": case "RO": case "CO": case "WU": case "PW": case "CT": case "SR": case "SS": case "SA": case "DR": break;
      default: unknown.add(mn);
    }
  }
  endPath();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (p: Pt, r = 0) => { minX = Math.min(minX, p[0] - r); minY = Math.min(minY, p[1] - r); maxX = Math.max(maxX, p[0] + r); maxY = Math.max(maxY, p[1] + r); };
  const keep = paths.filter((p) => p.pts.length >= 2);
  for (const p of keep) for (const q of p.pts) add(q);
  for (const c of circles) add(c.c, c.r);
  for (const t of texts) add(t.at);
  return { paths: keep, circles, texts, pens: [...pens].sort((a, b) => a - b), box: Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null, unknown: [...unknown] };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c] as string));
const f3 = (v: number) => String(Math.round(v * 1000) / 1000);

/** ภาพวาด HPGL → SVG หน่วยมม. (viewBox = มม. · กว้าง/สูงเป็น mm) · ปากกาละ 1 เลเยอร์ "ปากกา N" */
export function hpglToSvg(dr: PltDrawing, unitsPerMm = HPGL_UNITS_PER_MM): { svg: string; widthMm: number; heightMm: number } {
  const b = dr.box ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const k = 1 / unitsPerMm;
  const W = Math.max(1, (b.maxX - b.minX) * k), H = Math.max(1, (b.maxY - b.minY) * k);
  const X = (x: number) => f3((x - b.minX) * k), Y = (y: number) => f3((b.maxY - y) * k);
  const layers = dr.pens.map((pen) => {
    const col = penColor(pen);
    const body = [
      ...dr.paths.filter((p) => p.pen === pen).map((p) => `<path d="M${p.pts.map((q) => `${X(q[0])} ${Y(q[1])}`).join(" L")}${p.closed ? " Z" : ""}" fill="none" stroke="${col}" stroke-width="0.25"/>`),
      ...dr.circles.filter((c) => c.pen === pen).map((c) => `<circle cx="${X(c.c[0])}" cy="${Y(c.c[1])}" r="${f3(c.r * k)}" fill="none" stroke="${col}" stroke-width="0.25"/>`),
      ...dr.texts.filter((t) => t.pen === pen).map((t) => `<text x="${X(t.at[0])}" y="${Y(t.at[1])}" font-size="3" font-family="sans-serif" fill="${col}">${esc(t.s)}</text>`),
    ].join("");
    return `<g inkscape:groupmode="layer" inkscape:label="ปากกา ${pen}">${body}</g>`;
  }).join("");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${f3(W)}mm" height="${f3(H)}mm" viewBox="0 0 ${f3(W)} ${f3(H)}">${layers}</svg>`,
    widthMm: W, heightMm: H,
  };
}
