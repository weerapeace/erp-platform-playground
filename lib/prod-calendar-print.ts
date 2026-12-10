/**
 * 🖨 ปฏิทินงานผลิต — ส่งออก (เจ้าของเลือก 2026-12-10 รอบ 3)
 *   JPEG เรียบ = ตารางเดือนอย่างเดียว ช่องวันบอกแค่จำนวนงาน (แดง = วันนั้นมีเลยกำหนด) → SaveImageButton ของกลาง
 *   PDF ละเอียด = A4 แนวนอน หน้าแรกตารางเดือน · หน้าถัดไปรายการรายวัน (วันที่/ประเภท/เลขใบ/สินค้า/จำนวน/ลูกค้าหรือช่าง/สถานะ/ช่อง ☐) · รูปสินค้าเปิดปิดได้ (ขนาดรูปในแผงพิมพ์)
 *   ตั้งค่าหน้าพิมพ์ = ของกลาง lib/list-print (ListPrintPanel) · หน้าพิมพ์ app/print/prod-calendar · pure ไม่มี React
 */
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  LIST_GROUP_ROW, defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns, signatureHtml,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";
import { CAL_KINDS, CAL_KIND_COLOR, countByDay, eventKind, monthCells, type CalKind, type ProdEvent } from "@/lib/prod-calendar";

const KIND_TH: Record<CalKind, string> = { so: "ส่งลูกค้า", mo: "ใบผลิตต้องเสร็จ", wo: "ช่างต้องส่งงานคืน", overdue: "เลยกำหนด" };
const BASE_TH: Record<ProdEvent["base"], string> = { so: "ส่งลูกค้า", mo: "ใบผลิต", wo: "ช่างส่งคืน" };
const DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const MONTH_TH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const monthTitle = (ym: string) => `${MONTH_TH[+ym.slice(5, 7) - 1]} ${+ym.slice(0, 4) + 543}`;
export const PROD_CAL_TITLE = "ปฏิทินงานผลิต";

/** ตารางเดือน (ช่องละจำนวนงาน · แดง = มีเลยกำหนด · today ไฮไลต์) */
export function monthGridHtml(ym: string, events: ProdEvent[], kinds: Set<CalKind>, today: string): string {
  const cells = monthCells(ym, 1);
  const cnt = countByDay(events, kinds);
  const head = [1, 2, 3, 4, 5, 6, 0].map((d) => `<th>${DOW[d]}</th>`).join("");
  let rows = "";
  for (let w = 0; w < 6; w++) {
    const week = cells.slice(w * 7, w * 7 + 7);
    if (w === 5 && week.every((d) => d.slice(0, 7) !== ym)) break;
    rows += "<tr>" + week.map((d) => {
      const c = cnt.get(d);
      const out = d.slice(0, 7) !== ym;
      const cls = ["pc-d", out ? "out" : "", d === today ? "today" : "", c?.overdue ? "late" : ""].filter(Boolean).join(" ");
      const kindsHtml = c ? CAL_KINDS.filter((k) => c.byKind[k]).map((k) => `<span class="pc-k" style="background:${CAL_KIND_COLOR[k]}"></span>${c.byKind[k]}`).join(" ") : "";
      return `<td class="${cls}"><div class="pc-dn">${+d.slice(8, 10)}</div>${c ? `<div class="pc-n">${c.n} งาน</div><div class="pc-ks">${kindsHtml}</div>` : ""}</td>`;
    }).join("") + "</tr>";
  }
  const legend = CAL_KINDS.filter((k) => kinds.has(k)).map((k) => `<span class="pc-lg"><span class="pc-k" style="background:${CAL_KIND_COLOR[k]}"></span>${KIND_TH[k]}</span>`).join("");
  return `<div class="pc-legend">${legend}</div><table class="pc-grid"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export const PROD_CAL_CSS = `
.doc { color: #111827; }
.pc-head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111827; padding-bottom: 2mm; margin-bottom: 3mm; }
.pc-title { font-weight: 800; font-size: 1.4em; }
.pc-sub { font-size: 10px; color: #6b7280; }
.pc-legend { display: flex; gap: 4mm; font-size: 10px; margin-bottom: 2mm; }
.pc-lg { display: inline-flex; align-items: center; gap: 1mm; }
.pc-k { display: inline-block; width: 2.4mm; height: 2.4mm; border-radius: 0.6mm; vertical-align: middle; margin-right: 0.6mm; }
.pc-grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
.pc-grid th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 1mm; font-size: 11px; }
.pc-grid td { border: 1px solid #cbd5e1; height: 22mm; vertical-align: top; padding: 1mm 1.4mm; }
.pc-grid td.out { color: #cbd5e1; background: #fafafa; }
.pc-grid td.today { box-shadow: inset 0 0 0 2px #6366f1; }
.pc-grid td.late { background: #fef2f2; }
.pc-grid td.late .pc-n { color: #dc2626; }
.pc-dn { font-weight: 700; font-size: 11px; }
.pc-n { font-weight: 800; font-size: 15px; margin-top: 1mm; }
.pc-ks { font-size: 9px; color: #475569; margin-top: 0.6mm; }
.pc-break { break-before: page; page-break-before: always; }
.wb-t { width: 100%; border-collapse: collapse; }
.wb-t th, .wb-t td { border: 1px solid #cbd5e1; vertical-align: top; }
.wb-t th { background: #f1f5f9; font-weight: 700; text-align: left; }
.wb-t .mono { font-family: ui-monospace, monospace; }
.wb-t .sub { font-size: 0.85em; color: #64748b; }
.late-t { color: #dc2626; font-weight: 700; }
td.img, th.img { text-align: center; }
.thumb { object-fit: cover; border: 1px solid #e2e8f0; border-radius: 3px; display: block; margin: 0 auto; }
.no-img { color: #cbd5e1; }
`;

/** รูป JPEG เรียบ (ตารางเดือนอย่างเดียว) — html เต็มหน้า A4 แนวนอน */
export function buildProdCalendarImage(input: { ym: string; events: ProdEvent[]; kinds: Set<CalKind>; today: string }): string {
  const header = `<div class="pc-head"><div class="pc-title">${esc(PROD_CAL_TITLE)} · ${esc(monthTitle(input.ym))}</div><div class="pc-sub">ตัวเลข = จำนวนงานในวันนั้น · ช่องแดง = มีงานเลยกำหนด</div></div>`;
  const tpl: ReportTemplate = { paper_size: "A4", orientation: "landscape", header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: PROD_CAL_CSS };
  return buildReportHtml(tpl, { header, body: monthGridHtml(input.ym, input.events, input.kinds, input.today) }, `${PROD_CAL_TITLE} ${input.ym}`);
}

/** คอลัมน์รายการรายวัน */
export function prodCalColumns(): ListPrintColumn[] {
  return [
    { key: "done", label: "เช็ก", blank: "box", widthMm: 10, align: "center" },
    { key: "date", label: "วันที่", widthMm: 18 },
    { key: "kind", label: "ประเภท", widthMm: 24 },
    { key: "no", label: "เลขใบ", mono: true, widthMm: 30 },
    { key: "img", label: "รูป" },
    { key: "product", label: "สินค้า" },
    { key: "qty", label: "จำนวน", align: "right", widthMm: 16 },
    { key: "who", label: "ลูกค้า / ช่าง", widthMm: 36 },
    { key: "status", label: "สถานะ", widthMm: 20 },
  ];
}
const ON = new Set(["done", "date", "kind", "no", "img", "product", "qty", "who", "status"]);
export const prodCalDefaults = (): ListPrintSettings => defaultListPrintSettings(prodCalColumns(), {
  orientation: "landscape", image: "s", signature: false, columns: prodCalColumns().map((c) => ({ key: c.key, on: ON.has(c.key) })),
});
export const PROD_CAL_PRESETS: ListPrintPreset[] = [
  { id: "prod-cal-full", name: "ละเอียด มีรูปสินค้า (ค่าเริ่ม)", settings: { orientation: "landscape", image: "s", density: "normal" } },
  { id: "prod-cal-noimg", name: "ไม่มีรูป ประหยัดหมึก", settings: { orientation: "landscape", image: "none", density: "compact", fontPx: 10 } },
];
const STATUS_TH: Record<string, string> = { confirmed: "ยืนยันแล้ว", draft: "เปิดอยู่", in_progress: "กำลังทำ", dispatched: "อยู่กับช่าง" };
const thDate = (d: string) => `${+d.slice(8, 10)}/${+d.slice(5, 7)}/${(+d.slice(0, 4) + 543) % 100}`;

/** PDF ละเอียด: หน้าแรกตารางเดือน · หน้าถัดไปรายการรายวัน (เฉพาะวันในเดือนที่เลือก) */
export function buildProdCalendarPrint(input: {
  ym: string; events: ProdEvent[]; kinds: Set<CalKind>; today: string; settings: ListPrintSettings; printedAt: string; origin: string;
  company?: { name: string; logo_key: string | null } | null;
}): { html: string; groupCounts: number[]; rows: number; moIds: string[] } {
  const { settings: s, origin } = input;
  const title = s.title.trim() || PROD_CAL_TITLE;
  const inMonth = input.events.filter((e) => e.date && e.date.slice(0, 7) === input.ym && input.kinds.has(eventKind(e)))
    .sort((a, b) => a.date!.localeCompare(b.date!) || a.base.localeCompare(b.base) || a.no.localeCompare(b.no));
  const img = (u: string | null | undefined) => (u ? `<img class="thumb" src="${esc(`${u.startsWith("/") ? origin : ""}${u}`)}" alt="" />` : `<span class="no-img">—</span>`);
  const byDay = new Map<string, ProdEvent[]>();
  for (const e of inMonth) byDay.set(e.date!, [...(byDay.get(e.date!) ?? []), e]);
  const rows: Record<string, string>[] = [];
  const counts: number[] = [];
  for (const [d, list] of byDay) {
    rows.push({ [LIST_GROUP_ROW]: `${esc(thDate(d))} — ${list.length} งาน${list.some((e) => e.overdue) ? ` <span class="late-t">มีเลยกำหนด</span>` : ""}` });
    for (const e of list) rows.push({
      date: esc(thDate(d)),
      kind: `${esc(BASE_TH[e.base])}${e.overdue ? ` <span class="late-t">เลยกำหนด</span>` : ""}`,
      no: `<b class="mono">${esc(e.no)}</b>${e.mo_no && e.mo_no !== e.no ? `<div class="sub mono">${esc(e.mo_no)}</div>` : ""}`,
      img: img(e.image_url),
      product: `${esc(e.sku)}<div class="sub">${esc(e.name)}</div>`,
      qty: esc(e.qty.toLocaleString("th-TH")),
      who: esc(e.who || "—"),
      status: esc(STATUS_TH[e.status] ?? e.status),
    });
    counts.push(list.length + 1);
  }
  const cols = fitListColumns(resolveListColumns(s, prodCalColumns()), s);
  const co = input.company;
  const coHtml = co ? `<div>${co.logo_key ? `<img style="height:9mm" src="${esc(`${origin}/api/r2-image?key=${encodeURIComponent(co.logo_key)}&w=300`)}" alt="" />` : ""}<div class="pc-sub">${esc(co.name)}</div></div>` : "";
  const header = `<div class="pc-head"><div>${coHtml}<div class="pc-title">${esc(title)} · ${esc(monthTitle(input.ym))}</div><div class="pc-sub">${inMonth.length.toLocaleString("th-TH")} งาน</div></div><div class="pc-sub">พิมพ์ ${esc(input.printedAt)}</div></div>`;
  let body = monthGridHtml(input.ym, input.events, input.kinds, input.today);
  body += `<div class="pc-break">${rows.length ? renderListTable(cols, rows) : `<div class="pc-sub" style="padding:10mm 0;text-align:center">ไม่มีงานในเดือนนี้</div>`}</div>`;
  if (s.signature) body += signatureHtml(["ผู้ตรวจ", "หัวหน้าผลิต"]);
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: PROD_CAL_CSS + listPrintCss(s) };
  const moIds = [...new Set(inMonth.map((e) => (e.base === "mo" ? e.ref_id : null)).filter((x): x is string => !!x))];
  return { html: buildReportHtml(tpl, { header, body }, `${title} ${input.ym}`), groupCounts: [8, ...(counts.length ? counts : [0])], rows: inMonth.length, moIds };
}
