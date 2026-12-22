/**
 * 🪑 Furniture Studio — ใบพิมพ์ (HTML → แสดงใน PrintFrame ของกลาง · พิมพ์/บันทึก JPG/PDF จากแถบพิมพ์กลาง)
 *   cutSheetHtml : รายการตัดไม้ + ผังจัดลงแผ่น + อุปกรณ์/ต้นทุน
 *   manualHtml   : คู่มือประกอบ ขั้นละ 1 ภาพ (ภาพจาก 3D) + ชิ้นที่ใช้ + อุปกรณ์ในขั้นนั้น
 *   ตัวเลขทุกตัวมาจาก lib/furniture-studio (ตัวเดียวกับหน้าจอ)
 */
import { HARDWARE, type AsmStep, type CostLine, type CutRow, type FurnPart, type PackResult } from "@/lib/furniture-studio";

type Lang = "th" | "en";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const L = (lang: Lang, th: string, en: string) => (lang === "en" ? en : th);
const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

const CSS = `
*{box-sizing:border-box} body{margin:0;font-family:"Sarabun","Noto Sans Thai",system-ui,sans-serif;color:#1f2937;font-size:12px;background:#f1f5f9}
.doc{width:210mm;margin:0 auto;background:#fff}
.page{width:210mm;min-height:297mm;padding:12mm;page-break-after:always;position:relative}
.page:last-child{page-break-after:auto}
h1{font-size:20px;margin:0 0 2px} h2{font-size:15px;margin:14px 0 6px} .muted{color:#64748b}
table{width:100%;border-collapse:collapse;margin-top:4px} th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f1f5f9;font-weight:600} td.n{text-align:right;white-space:nowrap}
.sheets{display:grid;grid-template-columns:repeat(3,1fr);gap:8px} .sheet{border:1px solid #e2e8f0;border-radius:6px;padding:6px;break-inside:avoid}
.step{display:grid;grid-template-columns:1fr 62mm;gap:10px;border:1px solid #e2e8f0;border-radius:8px;padding:8px;margin-bottom:10px;break-inside:avoid}
.step img{width:100%;border-radius:6px;background:#f8fafc}
.num{display:inline-flex;width:26px;height:26px;border-radius:50%;background:#1d4ed8;color:#fff;align-items:center;justify-content:center;font-weight:700;margin-right:6px}
.chip{display:inline-block;border:1px solid #cbd5e1;border-radius:4px;padding:1px 5px;margin:1px 2px 1px 0;font-size:11px}
.foot{position:absolute;bottom:8mm;left:12mm;right:12mm;font-size:10px;color:#94a3b8;display:flex;justify-content:space-between}
@media print{body{background:#fff}.doc{width:auto}@page{size:A4;margin:0}}
`;

function head(title: string, sub: string) {
  return `<h1>${esc(title)}</h1><div class="muted">${esc(sub)}</div>`;
}

function sheetSvg(s: PackResult["sheets"][number], w: number, h: number): string {
  const sc = 160 / Math.max(w, h);
  const W = w * sc, H = h * sc;
  const rects = s.placed.map((p) => {
    const pw = (p.rot ? p.h : p.w) * sc, ph = (p.rot ? p.w : p.h) * sc;
    const x = p.x * sc, y = p.y * sc;
    const fs = Math.max(6, Math.min(11, Math.min(pw, ph) / 2.4));
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" fill="#fde7c7" stroke="#b7791f" stroke-width="0.6"/><text x="${(x + pw / 2).toFixed(1)}" y="${(y + ph / 2 + fs / 3).toFixed(1)}" font-size="${fs.toFixed(1)}" text-anchor="middle" fill="#7c4a03">${esc(p.code)}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="100%" style="max-height:200px"><rect width="${W.toFixed(1)}" height="${H.toFixed(1)}" fill="#f8fafc" stroke="#94a3b8"/>${rects}</svg>`;
}

export function cutSheetHtml(o: {
  lang: Lang; title: string; sub: string; rows: CutRow[]; pack: PackResult; sheet: { w: number; h: number }; kerf: number; cost: { lines: CostLine[]; total: number };
}): string {
  const { lang } = o;
  const matName = (m: string) => (m === "back" ? L(lang, "แผ่นหลัง", "Back") : m === "solid" ? L(lang, "ไม้จริง", "Solid") : L(lang, "ไม้แผ่น", "Board"));
  const rows = o.rows.map((r, i) => `<tr><td class="n">${i + 1}</td><td>${esc(r.codes.join(", "))}</td><td>${esc(lang === "en" ? r.name.en : r.name.th)}</td><td>${matName(r.material)}</td><td class="n">${fmt(r.L, 1)}</td><td class="n">${fmt(r.W, 1)}</td><td class="n">${fmt(r.T, 1)}</td><td class="n">${r.qty}</td><td class="n">${r.bandMm ? fmt(r.bandMm / 1000, 2) : "-"}</td><td></td></tr>`).join("");
  const sheets = o.pack.sheets.map((s, i) => `<div class="sheet"><div><b>${L(lang, "แผ่น", "Sheet")} ${i + 1}</b> · ${matName(s.material)} ${fmt(s.T)} ${L(lang, "มม.", "mm")} · ${s.placed.length} ${L(lang, "ชิ้น", "pcs")}</div>${sheetSvg(s, o.sheet.w, o.sheet.h)}</div>`).join("");
  const big = o.pack.tooBig.length ? `<p style="color:#b91c1c">${L(lang, "ชิ้นที่ใหญ่กว่าแผ่น (ต้องต่อหรือใช้แผ่นใหญ่กว่า):", "Pieces larger than the sheet (join or use a bigger sheet):")} ${esc(o.pack.tooBig.map((p) => p.code).join(", "))}</p>` : "";
  const cost = o.cost.lines.map((l) => `<tr><td>${esc(lang === "en" ? l.name.en : l.name.th)}</td><td class="n">${fmt(l.qty, l.qty % 1 ? 1 : 0)} ${esc(lang === "en" ? l.unit.en : l.unit.th)}</td><td class="n">${fmt(l.price, 2)}</td><td class="n">${fmt(l.total, 2)}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>${CSS}</style></head><body><div class="doc">
<div class="page">${head(o.title, o.sub)}
<h2>${L(lang, "รายการตัดไม้", "Cut list")}</h2>
<table><thead><tr><th>#</th><th>${L(lang, "รหัสชิ้น", "Codes")}</th><th>${L(lang, "ชิ้น", "Part")}</th><th>${L(lang, "วัสดุ", "Material")}</th><th>${L(lang, "ยาว", "L")}</th><th>${L(lang, "กว้าง", "W")}</th><th>${L(lang, "หนา", "T")}</th><th>${L(lang, "จำนวน", "Qty")}</th><th>${L(lang, "ปิดขอบ (ม.)", "Band (m)")}</th><th>${L(lang, "ตัดแล้ว", "Cut")} ☐</th></tr></thead><tbody>${rows}</tbody></table>
<p class="muted">${L(lang, `หน่วย มม. · ลายไม้ตามด้านยาว · ใบเลื่อย ${o.kerf} มม. · แผ่น ${o.sheet.w}×${o.sheet.h} มม. · เศษเหลือ ${o.pack.wastePct}%`, `Units mm · grain along length · saw kerf ${o.kerf} mm · sheet ${o.sheet.w}×${o.sheet.h} mm · waste ${o.pack.wastePct}%`)}</p>
<h2>${L(lang, "ผังจัดลงแผ่น", "Sheet layout")} (${o.pack.sheets.length} ${L(lang, "แผ่น", "sheets")})</h2>${big}<div class="sheets">${sheets}</div>
<h2>${L(lang, "วัสดุ อุปกรณ์ และต้นทุนโดยประมาณ", "Materials, hardware and estimated cost")}</h2>
<table><thead><tr><th>${L(lang, "รายการ", "Item")}</th><th>${L(lang, "จำนวน", "Qty")}</th><th>${L(lang, "ราคา/หน่วย", "Unit price")}</th><th>${L(lang, "รวม (บาท)", "Total (THB)")}</th></tr></thead><tbody>${cost}<tr><th colspan="3" style="text-align:right">${L(lang, "รวมทั้งหมด", "Grand total")}</th><th class="n">${fmt(o.cost.total, 2)}</th></tr></tbody></table>
<div class="foot"><span>Furniture Studio</span><span>${new Date().toLocaleDateString(lang === "en" ? "en-GB" : "th-TH")}</span></div></div>
</div></body></html>`;
}

export function manualHtml(o: {
  lang: Lang; title: string; sub: string; steps: AsmStep[]; parts: FurnPart[]; images: (string | null)[]; cover: string | null;
}): string {
  const { lang } = o;
  const byId = new Map(o.parts.map((p) => [p.id, p]));
  const stepBlocks = o.steps.map((s, i) => {
    const ps = s.partIds.map((id) => byId.get(id)).filter(Boolean) as FurnPart[];
    const hw = s.hardware.map((h) => `<li>${esc(lang === "en" ? HARDWARE[h.id].en : HARDWARE[h.id].th)} × ${h.qty}</li>`).join("");
    return `<div class="step"><div>${o.images[i] ? `<img src="${o.images[i]}" alt="">` : ""}</div><div>
<div style="display:flex;align-items:center;margin-bottom:6px"><span class="num">${s.n}</span><b style="font-size:14px">${esc(lang === "en" ? s.title.en : s.title.th)}</b></div>
<div class="muted">${L(lang, "ชิ้นที่ใช้", "Parts")}</div><div>${ps.map((p) => `<span class="chip"><b>${esc(p.code)}</b> ${esc(lang === "en" ? p.name.en : p.name.th)}</span>`).join("")}</div>
${hw ? `<div class="muted" style="margin-top:6px">${L(lang, "อุปกรณ์", "Hardware")}</div><ul style="margin:2px 0 0 16px;padding:0">${hw}</ul>` : ""}
</div></div>`;
  });
  // ขั้นละประมาณ 3 ขั้นต่อหน้า
  const pages: string[] = [];
  for (let i = 0; i < stepBlocks.length; i += 3) pages.push(stepBlocks.slice(i, i + 3).join(""));
  const partsTable = o.parts.map((p) => `<tr><td><b>${esc(p.code)}</b></td><td>${esc(lang === "en" ? p.name.en : p.name.th)}</td><td class="n">${p.size.map((v) => fmt(v, v % 1 ? 1 : 0)).join(" × ")}</td></tr>`).join("");
  const allHw = new Map<string, number>();
  o.steps.forEach((s) => s.hardware.forEach((h) => allHw.set(h.id, (allHw.get(h.id) ?? 0) + h.qty)));
  const hwRows = [...allHw.entries()].map(([id, q]) => `<tr><td>${esc(lang === "en" ? HARDWARE[id as keyof typeof HARDWARE].en : HARDWARE[id as keyof typeof HARDWARE].th)}</td><td class="n">${q}</td><td>☐</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>${CSS}</style></head><body><div class="doc">
<div class="page">${head(o.title, o.sub)}
${o.cover ? `<img src="${o.cover}" style="width:100%;max-height:120mm;object-fit:contain;margin:8px 0;border-radius:8px;background:#f8fafc" alt="">` : ""}
<h2>${L(lang, "ตรวจของก่อนเริ่ม", "Check the box before you start")}</h2>
<div style="display:grid;grid-template-columns:1.4fr 1fr;gap:10px">
<table><thead><tr><th>${L(lang, "รหัส", "Code")}</th><th>${L(lang, "ชิ้น", "Part")}</th><th>${L(lang, "ขนาด (มม.)", "Size (mm)")}</th></tr></thead><tbody>${partsTable}</tbody></table>
<table><thead><tr><th>${L(lang, "อุปกรณ์", "Hardware")}</th><th>${L(lang, "จำนวน", "Qty")}</th><th>☐</th></tr></thead><tbody>${hwRows}</tbody></table></div>
<p class="muted">${L(lang, "เครื่องมือ: สว่าน/ไขควง · ค้อน · ตลับเมตร · ควรประกอบ 2 คนสำหรับตู้สูง", "Tools: drill/screwdriver · hammer · tape measure · two people for tall cabinets")}</p>
<div class="foot"><span>Furniture Studio</span><span>1</span></div></div>
${pages.map((pg, i) => `<div class="page"><h2 style="margin-top:0">${L(lang, "ขั้นตอนประกอบ", "Assembly steps")}</h2>${pg}<div class="foot"><span>${esc(o.title)}</span><span>${i + 2}</span></div></div>`).join("")}
</div></body></html>`;
}
