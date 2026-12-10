/**
 * Vector Editor — แปลงเส้นขอบทั้งไฟล์เป็นรูปทรง ตอนส่งออก (ตัวเลือก "แปลงเส้นเป็นรูปทรง" สำหรับงานเลเซอร์/โรงงาน) · 2026-12-10
 *   ใช้ตัวแปลงกลาง alignedOutlineD (lib/vector-editor/boolean · Paper.js) — เคารพตำแหน่งเส้น ใน/กลาง/นอก · ปลาย/มุมเส้น
 *   ชิ้นที่มีพื้น = เก็บพื้นไว้ + วางรูปทรงเส้นขอบทับ · ไม่มีพื้น = แทนด้วยรูปทรงเส้นขอบ · เส้นประ = เป็นเส้นทึบ
 *   ทำกับสำเนา SVG (string) ไม่แตะงานในตัวแก้ไข · ใช้ DOMParser (เบราว์เซอร์เท่านั้น)
 */
import { alignedOutlineD, loadPaper } from "./boolean";
import { shapeToPath } from "./geometry";
import { STROKE_ALIGN_ATTR, effectiveAlign, isClosedD, parseStrokeAlign } from "./stroke-align";

const NS = "http://www.w3.org/2000/svg";
const SHAPES = "path,rect,circle,ellipse,line,polyline,polygon";
const SKIP = "defs,clipPath,mask,symbol,pattern,marker";

/** ค่าลักษณะที่สืบทอดได้ (ดู style ก่อน attribute · ไล่ขึ้นไปหาพ่อแม่) */
function prop(el: Element, k: string): string | null {
  for (let e: Element | null = el; e && e.localName !== "svg"; e = e.parentElement) {
    const st = e.getAttribute("style");
    if (st) { const m = new RegExp(`(?:^|;)\s*${k}\s*:\s*([^;]+)`).exec(st); if (m) return m[1].trim(); }
    const a = e.getAttribute(k);
    if (a != null) return a;
  }
  return null;
}

export async function outlineStrokesInSvg(svg: string): Promise<{ svg: string; converted: number }> {
  if (!/stroke/.test(svg)) return { svg, converted: 0 };
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const els = Array.from(doc.querySelectorAll(SHAPES)).filter((e) => !e.parentElement?.closest(SKIP));
  const jobs = els.filter((e) => { const s = prop(e, "stroke"); return s && s !== "none" && s !== "transparent" && (parseFloat(prop(e, "stroke-width") ?? "1") || 0) > 0 && prop(e, "display") !== "none"; });
  if (!jobs.length) return { svg, converted: 0 };
  const sc = await loadPaper();
  let n = 0;
  for (const el of jobs) {
    const t = el.localName;
    const d = t === "path" ? el.getAttribute("d") ?? "" : shapeToPath(t, (k) => el.getAttribute(k));
    if (!d) continue;
    const join = prop(el, "stroke-linejoin"), cap = prop(el, "stroke-linecap");
    const closed = ["rect", "circle", "ellipse", "polygon"].includes(t) || isClosedD(d);
    let out = "";
    try {
      out = alignedOutlineD(sc as never, d, {
        width: parseFloat(prop(el, "stroke-width") ?? "1") || 1,
        join: join === "round" || join === "bevel" ? join : "miter",
        cap: cap === "round" || cap === "square" ? cap : "butt",
        miterLimit: parseFloat(prop(el, "stroke-miterlimit") ?? "4") || 4,
      }, effectiveAlign(parseStrokeAlign(el.getAttribute(STROKE_ALIGN_ATTR)), closed));
    } catch { out = ""; }
    if (!out) continue;
    const p = doc.createElementNS(NS, "path");
    p.setAttribute("d", out);
    for (const k of ["transform", "clip-path", "mask", "opacity", "data-name"]) { const v = el.getAttribute(k); if (v != null) p.setAttribute(k, v); }
    const so = prop(el, "stroke-opacity");
    p.setAttribute("style", `fill:${prop(el, "stroke")};stroke:none${so ? `;fill-opacity:${so}` : ""}`);
    el.after(p);
    const fill = prop(el, "fill");
    if (fill === "none" || t === "line" || t === "polyline") el.remove();
    else { const st0 = (el.getAttribute("style") ?? "").trim(); el.setAttribute("style", `${st0 ? st0.replace(/;?$/, ";") : ""}stroke:none`); el.removeAttribute(STROKE_ALIGN_ATTR); }
    n++;
  }
  return { svg: new XMLSerializer().serializeToString(doc), converted: n };
}
