"use client";
/**
 * 🧵 ใบสั่งปัก (ข้อเสนอ 2) — /print/embroidery/<id>
 *   รูปฝีเข็ม + ขนาดจริง + ลำดับสีด้าย (รหัสด้าย/จำนวนฝี) + จำนวนฝีรวม/เปลี่ยนด้าย/เวลา + หมายเหตุ + สินค้าที่ผูก — แนบไปกับไฟล์ .DST
 *   ใช้ PrintFrame / PrintDocLinkButton กลาง · บันทึกประวัติพิมพ์ usePrintLog("emb_sheet")
 *   แผงตั้งค่าขวา = ของกลาง DocPrintPanel (optionsOnly) · ตัวเลือกอยู่ที่ DOC_OPTIONS.emb_sheet (lib/doc-print-prefs)
 *   (เจ้าของขอ 2026-12-04: เปิด/ปิดได้ทุกส่วน · รูปขนาดจริง 1:1 + เส้นบอกกว้าง×สูง + แถบสเกล 1 ซม. + กากบาทกึ่งกลาง · ช่องสีใหญ่ · ซ่อนชนิดฝีได้)
 */
import { useEffect, useMemo, useState } from "react";
import { PrintFrame, PrintDocLinkButton, printReportHtmlInNewWindow } from "@/components/report";
import { usePrintLog } from "@/components/report/use-print-log";
import { DocPrintPanel, useDocPrintPrefs } from "@/components/doc-print-settings";
import { Icon } from "@/components/icon";
import { docFileName } from "@/lib/print-filename";
import { docOption, type DocPrintPrefs } from "@/lib/doc-print-prefs";
import { buildPlan, cleanSettings, dstFileName, STITCH_TYPES, type EmbPlan } from "@/lib/embroidery";
import { API, api, downloadDst, downloadPes, downloadShopFile, fmtNum, thaiDate, type Design } from "./shared";
import { nearestPec, PEC_THREADS } from "@/lib/embroidery-pes";
import { b64ToBytes, readShopFile } from "@/lib/embroidery-shop";
import { planBitmap } from "./real-view";
import { OtherFormatsMenu } from "./other-formats";

const ENTITY = "emb_sheet";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** รูปฝีเข็ม (พื้นสีผ้า) — ขอบรูปห่างลาย pad มม. ทุกด้าน · w/h = ขนาดลายจริง (มม.) → วางบนกระดาษเป็นมม.ได้ตรง 1:1 */
export type SheetImage = { src: string; w: number; h: number; pad: number };
function planImage(plan: EmbPlan, fabric = "#ffffff", maxPx = 1800): SheetImage | null {
  // วาดแบบเหมือนด้ายจริง (ของกลาง planBitmap ตัวเดียวกับภาพบนเสื้อ/บนผ้า)
  const b = planBitmap(plan, 24, 2, maxPx, fabric);
  return b ? { src: b.cv.toDataURL("image/png"), w: b.w, h: b.h, pad: b.pad } : null;
}

// พื้นที่กระดาษ A4 (มม.) หลังหักขอบ 12 มม. — แนวตั้งเผื่อกล่องขอบ .doc บนจอ
const PORTRAIT = { w: 170, h: 250 };
const LANDSCAPE = { w: 270, h: 180 };
const FIT_MAX_H = 120;

type FigOpts = { dims: boolean; scaleBar: boolean; center: boolean; real: boolean };
/** รูป + เส้นบอกขนาด/สเกล/กากบาท เป็น SVG หน่วยมม. · s = มาตราส่วนบนกระดาษ (1 = ขนาดจริง) */
function figureSvg(img: SheetImage, s: number, o: FigOpts): { svg: string; wMm: number; hMm: number } {
  const p = img.pad, IW = img.w + p * 2, IH = img.h + p * 2;
  const mL = o.dims ? 9 / s : 0, mT = o.dims ? 9 / s : 0, mB = o.scaleBar ? 8 / s : 0;
  const VW = IW + mL, VH = IH + mT + mB;
  const fs = 3.2 / s, sw = 0.25 / s, tk = 1.6 / s, red = "#dc2626";
  const parts: string[] = [
    `<image href="${img.src}" x="0" y="0" width="${r2(IW)}" height="${r2(IH)}" preserveAspectRatio="none"/>`,
    `<rect x="0" y="0" width="${r2(IW)}" height="${r2(IH)}" fill="none" stroke="#cbd5e1" stroke-width="${r2(sw)}"/>`,
  ];
  if (o.center) {
    const cx = p + img.w / 2, cy = p + img.h / 2, da = `${r2(2 / s)} ${r2(1.2 / s)}`;
    parts.push(`<g stroke="#475569" stroke-width="${r2(sw)}" stroke-dasharray="${da}"><line x1="${r2(cx)}" y1="0" x2="${r2(cx)}" y2="${r2(IH)}"/><line x1="0" y1="${r2(cy)}" x2="${r2(IW)}" y2="${r2(cy)}"/></g>`);
  }
  if (o.dims) {
    const yT = -4 / s, xL = -4 / s;
    parts.push(`<g stroke="${red}" stroke-width="${r2(sw * 1.4)}">`
      + `<line x1="${r2(p)}" y1="${r2(yT)}" x2="${r2(p + img.w)}" y2="${r2(yT)}"/><line x1="${r2(p)}" y1="${r2(yT - tk)}" x2="${r2(p)}" y2="${r2(yT + tk)}"/><line x1="${r2(p + img.w)}" y1="${r2(yT - tk)}" x2="${r2(p + img.w)}" y2="${r2(yT + tk)}"/>`
      + `<line x1="${r2(xL)}" y1="${r2(p)}" x2="${r2(xL)}" y2="${r2(p + img.h)}"/><line x1="${r2(xL - tk)}" y1="${r2(p)}" x2="${r2(xL + tk)}" y2="${r2(p)}"/><line x1="${r2(xL - tk)}" y1="${r2(p + img.h)}" x2="${r2(xL + tk)}" y2="${r2(p + img.h)}"/>`
      + `</g>`
      + `<text x="${r2(p + img.w / 2)}" y="${r2(yT - 1.4 / s)}" font-size="${r2(fs)}" fill="${red}" text-anchor="middle">กว้าง ${(img.w / 10).toFixed(1)} ซม.</text>`
      + `<text x="${r2(xL - 1.4 / s)}" y="${r2(p + img.h / 2)}" font-size="${r2(fs)}" fill="${red}" text-anchor="middle" transform="rotate(-90 ${r2(xL - 1.4 / s)} ${r2(p + img.h / 2)})">สูง ${(img.h / 10).toFixed(1)} ซม.</text>`);
  }
  if (o.scaleBar) {
    const y = IH + 2.5 / s, bh = 1.5 / s;
    parts.push(`<rect x="0" y="${r2(y)}" width="5" height="${r2(bh)}" fill="#111"/><rect x="5" y="${r2(y)}" width="5" height="${r2(bh)}" fill="#fff" stroke="#111" stroke-width="${r2(sw)}"/>`
      + `<text x="${r2(10 + 1.5 / s)}" y="${r2(y + bh)}" font-size="${r2(fs * 0.9)}" fill="#111">1 ซม.${o.real ? " — วัดได้ 1 ซม. = พิมพ์ขนาดจริงถูกต้อง" : " (ตามสเกลรูป)"}</text>`);
  }
  const wMm = r2(VW * s), hMm = r2(VH * s);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${wMm}mm" height="${hMm}mm" viewBox="${r2(-mL)} ${r2(-mT)} ${r2(VW)} ${r2(VH)}" style="font-family:Sarabun,'Noto Sans Thai',sans-serif;display:block;margin:0 auto">${parts.join("")}</svg>`, wMm, hMm };
}

/** มาตราส่วนให้รูป (รวมเส้นบอกขนาด) พอดีกรอบ w×h มม. */
function fitScale(img: SheetImage, box: { w: number; h: number }, o: FigOpts): number {
  const IW = img.w + img.pad * 2, IH = img.h + img.pad * 2;
  const extW = o.dims ? 9 : 0, extH = (o.dims ? 9 : 0) + (o.scaleBar ? 8 : 0);   // เส้นบอกขนาดกว้างคงที่บนกระดาษ (มม.)
  return Math.max(0.01, Math.min((box.w - extW) / IW, (box.h - extH) / IH));
}

/** วางรูป: พอดีหน้า / ขนาดจริง (ใหญ่เกิน → แยกหน้าแนวนอน หรือย่อ) — คืนรูปในหน้าแรก + หน้าแนวนอนแยก (ถ้ามี) */
function placeFigure(img: SheetImage, prefs: DocPrintPrefs | null): { inline: string; landscape: string } {
  const opt = (k: string) => docOption(ENTITY, prefs, k);
  const real = opt("img_size") === "real";
  const o: FigOpts = { dims: opt("show_dims") !== false, scaleBar: opt("show_scale") !== false, center: opt("show_center") !== false, real };
  const note = (t: string, warn = false) => `<p class="muted" style="text-align:center;margin:1.5mm 0 0;${warn ? "color:#b45309" : ""}">${t}</p>`;
  const realNote = note("รูปขนาดจริง 1:1 — สั่งพิมพ์ที่ขนาด 100% (ปิด &ldquo;ย่อให้พอดีหน้า&rdquo;) แล้ววัดแถบ 1 ซม. ให้ได้ 1 ซม.");
  if (!real) {
    const s = fitScale(img, { w: PORTRAIT.w, h: FIT_MAX_H }, o);
    return { inline: figureSvg(img, s, o).svg, landscape: "" };
  }
  const one = figureSvg(img, 1, o);
  if (one.wMm <= PORTRAIT.w && one.hMm <= PORTRAIT.h) return { inline: one.svg + realNote, landscape: "" };
  const big = `ลายกว้าง ${(img.w / 10).toFixed(1)} × ${(img.h / 10).toFixed(1)} ซม. ใหญ่กว่ากระดาษ A4`;
  if (opt("img_big") === "page") {
    if (one.wMm <= LANDSCAPE.w && one.hMm <= LANDSCAPE.h) {
      return { inline: note(`${big} — รูปขนาดจริงอยู่หน้าถัดไป (แนวนอน)`, true), landscape: one.svg + realNote };
    }
    const s = fitScale(img, LANDSCAPE, o);
    return { inline: note(`${big} แม้แนวนอน — หน้าถัดไปย่อเหลือ ${Math.round(s * 100)}% (ไม่ใช่ขนาดจริง)`, true), landscape: figureSvg(img, s, { ...o, real: false }).svg };
  }
  const s = fitScale(img, PORTRAIT, o);
  return { inline: figureSvg(img, s, { ...o, real: false }).svg + note(`${big} — ย่อเหลือ ${Math.round(s * 100)}% ให้พอดีหน้า (ไม่ใช่ขนาดจริง)`, true), landscape: "" };
}

const SWATCH_MM: Record<string, number> = { m: 6, l: 10, xl: 14 };

/** B1 แพตเทิร์นตัดผ้าติด ขนาดจริง 1:1 (หน้าแยก) · มีเส้นวัด 50 มม. ไว้เช็กว่าพิมพ์ไม่ย่อ */
function appliquePage(d: Design, plan: EmbPlan): string {
  const ps = plan.pieces.filter((p) => p.type === "applique" && p.rings.length);
  if (!ps.length) return "";
  const pad = 2;
  const figs = ps.map((p) => {
    const xs = p.rings.flat().map((q) => q[0]), ys = p.rings.flat().map((q) => q[1]);
    const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) - x0 + pad, h = Math.max(...ys) - y0 + pad;
    const path = p.rings.map((r) => "M" + r.map((q) => `${(q[0] - x0).toFixed(2)} ${(q[1] - y0).toFixed(2)}`).join("L") + "Z").join("");
    const big = w > 180 ? `<div class="muted">ชิ้นนี้กว้างเกินหน้ากระดาษ — พิมพ์ต่อกระดาษหรือวาดตามขนาด ${(w / 10).toFixed(1)} × ${(h / 10).toFixed(1)} ซม.</div>` : "";
    return `<div style="display:inline-block;margin:0 4mm 4mm 0;vertical-align:top"><svg width="${w.toFixed(2)}mm" height="${h.toFixed(2)}mm" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}"><path d="${path}" fill="${p.color}" fill-opacity="0.15" fill-rule="evenodd" stroke="#111" stroke-width="0.25" stroke-dasharray="1.2 0.8"/></svg><div class="muted">${esc(p.name)} · ${(p.box.w / 10).toFixed(1)} × ${(p.box.h / 10).toFixed(1)} ซม.</div>${big}</div>`;
  }).join("");
  return `<div class="doc" style="break-before:page;margin-top:6mm"><h1 style="font-size:14pt">แพตเทิร์นตัดผ้าติด · ${esc(d.code)} — ขนาดจริง 1:1</h1>
  <div class="muted" style="margin:1mm 0 3mm">ตัดผ้าตามเส้นประ แล้ววางเมื่อเครื่องหยุดหลังเดินเส้นวางผ้า · ตรวจก่อนตัด: เส้นข้างล่างต้องยาว 50 มม. พอดี (ถ้าไม่ตรง ให้พิมพ์แบบ 100% / ไม่ปรับขนาดให้พอดีหน้า)</div>
  <svg width="50mm" height="4mm" viewBox="0 0 50 4" style="display:block;margin-bottom:3mm"><path d="M0 0V4M50 0V4M0 2H50" stroke="#111" stroke-width="0.3"/></svg>${figs}</div>`;
}

export function renderSheetHtml(d: Design, plan: EmbPlan, img: SheetImage | null, fileName: string, prefs: DocPrintPrefs | null = null): string {
  const on = (k: string) => docOption(ENTITY, prefs, k) !== false;
  const swMm = SWATCH_MM[String(docOption(ENTITY, prefs, "swatch"))] ?? 10;
  const showBrother = on("show_brother"), showTypes = on("show_types"), showStitches = on("show_stitches");
  const typeCount = (color: string) => {
    const by = new Map<string, number>();
    for (const p of plan.pieces) if (p.color === color && p.type !== "skip") by.set(p.type, (by.get(p.type) ?? 0) + 1);
    return [...by].map(([t, n]) => `${STITCH_TYPES.find((x) => x.key === t)?.th ?? t} ${n}`).join(", ");
  };
  const brother = (hex: string) => { const i = nearestPec(hex); const t = i != null ? PEC_THREADS[i] : null; return t ? `${i} ${t.name}` : "—"; };
  const rows = plan.colors.map((c, i) => `<tr><td class="c">${i + 1}</td><td><span class="cell"><svg class="sw" width="${swMm}mm" height="${swMm}mm" viewBox="0 0 10 10"><rect x="0.3" y="0.3" width="9.4" height="9.4" rx="1.2" fill="${c.color}" stroke="rgba(0,0,0,0.25)" stroke-width="0.3"/></svg><span>${esc(c.color)}</span></span></td><td>${esc(c.thread || "—")}${c.applique === "place" ? `<br><b>หยุดเครื่อง — วางผ้าติด</b> <span class="muted">(เส้นนี้คือเส้นวางผ้า)</span>` : c.applique === "cover" ? `<br><span class="muted">ด้ายเดิม: ปักยึดผ้า + ซิกแซกปิดขอบ</span>` : ""}${showBrother ? `<br><span class="muted">Brother ≈ ${esc(brother(c.color))}</span>` : ""}</td>${showTypes ? `<td>${esc(typeCount(c.color))}</td>` : ""}${showStitches ? `<td class="r">${fmtNum(c.stitches)}</td>` : ""}</tr>`).join("");
  const warns = plan.pieces.filter((p) => p.warn);
  const fig = on("show_image") && img ? placeFigure(img, prefs) : { inline: "", landscape: "" };
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(fileName)}</title><style>
  @page{size:A4;margin:12mm} @page land{size:A4 landscape;margin:12mm}
  body{font-family:Sarabun,"Noto Sans Thai",sans-serif;color:#111;margin:0;background:#f1f5f9;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .doc{width:186mm;margin:0 auto;background:#fff;padding:8mm;box-sizing:border-box} .doc.land{width:273mm;margin-top:6mm;page:land;break-before:page}
  @media screen{.doc.land{width:186mm}.doc.land svg{max-width:100%;height:auto}}
  @media print{body{background:#fff}.doc{padding:0}.doc.land{margin-top:0}}
  h1{font-size:18pt;margin:0} .muted{color:#64748b;font-size:9.5pt} .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:3mm;margin:4mm 0}
  .box{border:1px solid #e2e8f0;border-radius:2mm;padding:2mm 3mm} .box b{display:block;font-size:13pt}
  .fig{margin:3mm 0}
  table{width:100%;border-collapse:collapse;font-size:10pt;margin-top:3mm} th,td{border-bottom:1px solid #e2e8f0;padding:1.5mm 2mm;text-align:left;vertical-align:middle} th{background:#f8fafc}
  .r{text-align:right}.c{text-align:center;width:8mm} .cell{display:inline-flex;align-items:center;gap:2mm} .sw{display:inline-block;flex:none}
  .warn{margin-top:3mm;font-size:9pt;color:#92400e;border:1px solid #fde68a;background:#fffbeb;border-radius:2mm;padding:2mm 3mm}
  </style></head><body><div class="doc">
  ${on("show_head") ? `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:4mm">
    <div><h1>ใบสั่งปัก ${esc(d.code)}</h1><div style="font-size:12pt;margin-top:1mm">${esc(d.name)}</div></div>
    <div class="muted" style="text-align:right">ไฟล์เครื่องปัก: <b>${esc(!d.pieces.length && d.shop_file_name ? d.shop_file_name : `${dstFileName(d.code, d.name)} / .pes`)}</b><br>พิมพ์ ${esc(thaiDate(new Date().toISOString()))}</div>
  </div>
  ${d.parent ? `<div class="muted" style="margin-top:1mm">สินค้า: ${esc(d.parent.code)} ${esc(d.parent.name)}</div>` : ""}` : ""}
  ${on("show_stats") ? `<div class="grid">
    <div class="box"><span class="muted">ขนาดจริง (กว้าง × สูง)</span><b>${(plan.width / 10).toFixed(1)} × ${(plan.height / 10).toFixed(1)} ซม.</b></div>
    <div class="box"><span class="muted">จำนวนฝีเข็ม</span><b>${fmtNum(plan.stitches)}</b></div>
    <div class="box"><span class="muted">สีด้าย / เปลี่ยนด้าย</span><b>${plan.colors.length} / ${plan.colorChanges}</b></div>
    <div class="box"><span class="muted">เวลาปักโดยประมาณ</span><b>~${Math.max(1, Math.round(plan.minutes))} นาที</b></div>
  </div>` : ""}
  ${fig.inline ? `<div class="fig">${fig.inline}</div>` : ""}
  ${on("show_colors") ? `<table><thead><tr><th class="c">ลำดับ</th><th>สี</th><th>รหัสด้าย</th>${showTypes ? "<th>ชนิดฝีเข็ม (ชิ้น)</th>" : ""}${showStitches ? "<th class=\"r\">ฝีเข็ม</th>" : ""}</tr></thead><tbody>${rows}</tbody></table>` : ""}
  ${on("show_note") && d.note ? `<div class="box" style="margin-top:3mm"><span class="muted">หมายเหตุ</span><div>${esc(d.note).replace(/\n/g, "<br>")}</div></div>` : ""}
  ${on("show_warn") && warns.length ? `<div class="warn">ส่วนที่อาจปักไม่ชัด ${warns.length} จุด: ${warns.slice(0, 8).map((w) => esc(`${w.name} (${w.warn})`)).join(" · ")}</div>` : ""}
  ${on("show_foot") ? `<p class="muted" style="margin-top:4mm">${!d.pieces.length ? "ไฟล์ที่ร้านตีบล็อกให้ (ไม่ได้แปลงโดยระบบ)" : `ไฟล์แปลงอัตโนมัติจากลายเวกเตอร์ (ฝีรองพื้น: ${d.settings?.underlay === false ? "ไม่มี" : "มี"} · ซิกแซก${d.settings?.satin_follow === false ? "ทิศเดียว" : "เลี้ยวตามเส้น"} · ขอบรอบพื้นถม ${d.settings?.border_mm ? `${d.settings.border_mm} มม.` : "ไม่มี"} · สีผ้าในภาพ ${esc(d.settings?.fabric ?? "#ffffff")}) — รบกวนปักทดสอบ 1 ชิ้นก่อนผลิตจริง`} · ไฟล์ .DST ไม่เก็บสี ใช้ลำดับสีตามตารางนี้</p>` : ""}
  </div>${appliquePage(d, plan)}${fig.landscape ? `<div class="doc land"><div class="muted" style="margin-bottom:2mm">ใบสั่งปัก ${esc(d.code)} · รูปลาย</div>${fig.landscape}</div>` : ""}</body></html>`;
}

export function EmbroiderySheet({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<Design | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);   // มือถือ: กดเปิดแผงตั้งค่า · จอใหญ่โชว์ตลอด
  const { prefs, setPrefs, saved, setSaved } = useDocPrintPrefs(ENTITY);
  useEffect(() => {
    let alive = true;
    api<Design>(`${API}/${id}`).then((x) => { if (alive) setD(x); }).catch((e) => { if (alive) setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { alive = false; };
  }, [id]);
  // งานที่มีแต่ไฟล์จากร้าน → ใบสั่งปักใช้ฝีเข็มจากไฟล์ร้าน
  const shopOnly = !!d && !d.pieces.length && !!d.shop_file_b64;
  const plan = useMemo(() => {
    if (!d) return null;
    if (!d.pieces.length && d.shop_file_b64) { try { return readShopFile(b64ToBytes(d.shop_file_b64)).plan; } catch { return null; } }
    return buildPlan(d.pieces, cleanSettings(d.settings, d.pieces));
  }, [d]);
  const fileName = d ? docFileName("ใบสั่งปัก", d.code) : "ใบสั่งปัก";
  // วาดรูปครั้งเดียว — ติ๊กตัวเลือกแค่สร้าง HTML ใหม่ (เร็ว)
  const img = useMemo(() => (d && plan ? planImage(plan, cleanSettings(d.settings, d.pieces).fabric) : null), [d, plan]);
  const html = useMemo(() => (d && plan && prefs ? renderSheetHtml(d, plan, img, fileName, prefs) : ""), [d, plan, img, fileName, prefs]);
  const logItems = useMemo(() => (d ? [{ doc_id: d.id, doc_no: d.code }] : []), [d]);
  usePrintLog("emb_sheet", logItems);

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-100 px-4 py-3 md:px-6">
        <button onClick={onBack} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-600 hover:bg-slate-50">← กลับ</button>
        <span className="inline-flex items-center gap-1.5 text-sm text-slate-600"><Icon name="print" /> ใบสั่งปัก {d && <b>{d.code}</b>}</span>
        <div className="flex-1" />
        <button type="button" onClick={() => setPanelOpen((v) => !v)} aria-pressed={panelOpen}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50 lg:hidden">
          <Icon name="settings" /> ตั้งค่า
        </button>
        {d && shopOnly && (
          <button type="button" onClick={() => downloadShopFile(d)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50">
            <Icon name="download" /> ไฟล์จากร้าน
          </button>
        )}
        {d && plan && !shopOnly && (
          <button type="button" onClick={() => downloadDst(plan, d.code, d.name)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50">
            <Icon name="download" /> .DST
          </button>
        )}
        {d && plan && !shopOnly && (
          <button type="button" onClick={() => downloadPes(plan, d.code, d.name)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50">
            <Icon name="download" /> .PES
          </button>
        )}
        {d && plan && !shopOnly && <OtherFormatsMenu plan={plan} code={d.code} name={d.name} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50" />}
        <PrintDocLinkButton html={html} fileName={fileName} className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">พิมพ์ / บันทึก PDF</PrintDocLinkButton>
      </div>
      <div className="flex flex-col gap-4 px-2 py-6 md:px-4 lg:flex-row lg:items-start">
        {prefs && (
          <aside className={`no-print w-full shrink-0 lg:sticky lg:top-20 lg:order-2 lg:block lg:max-h-[calc(100vh-6rem)] lg:w-80 lg:overflow-y-auto ${panelOpen ? "block" : "hidden"}`}>
            <DocPrintPanel entityType={ENTITY} templates={[]} prefs={prefs} saved={saved} onChange={setPrefs} onSaved={setSaved} optionsOnly />
          </aside>
        )}
        <div className="min-w-0 flex-1">
          {err ? <div className="py-20 text-center text-red-500">{err}</div>
            : !html ? <div className="py-20 text-center text-slate-400">กำลังเตรียมใบสั่งปัก…</div>
            : <PrintFrame html={html} fileName={fileName} fit onPrint={() => printReportHtmlInNewWindow(html)} />}
        </div>
      </div>
    </div>
  );
}
