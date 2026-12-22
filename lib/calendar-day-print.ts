/**
 * พิมพ์รายการของวันจากปฏิทินบอร์ดจ่ายงาน/โกดัง QC — หน้าพิมพ์ app/print/calendar-day · ตั้งค่าด้วยของกลาง ListPrintPanel
 * ข้อมูล = รายการที่เห็นในป๊อปวัน (DayItemsModal) ฝากไว้ใน localStorage ของเครื่อง → พิมพ์ตรงกับที่เห็นพอดี ไม่ดึงฐานข้อมูลซ้ำ
 */
import { tr } from "@/lib/lang";
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";

/** here = มาถึงแผนกนี้แล้ว · todo = ยังไม่ถึง/ยังไม่ส่ง · shipped = ส่งลูกค้าแล้ว */
export type CalendarDayState = "here" | "todo" | "shipped";
export type CalendarDayPrintRow = { sku: string; name: string; mo: string; lot: string; desk: string; status: string; qty: number; img: string | null };
export type CalendarDayPrint = { title: string; subtitle: string; rows: CalendarDayPrintRow[] };

const KEY = "calendar-day-print";
export function saveCalendarDayPrint(p: CalendarDayPrint): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}
export function readCalendarDayPrint(): CalendarDayPrint | null {
  try { const p = JSON.parse(localStorage.getItem(KEY) ?? "null"); return p && Array.isArray(p.rows) ? p as CalendarDayPrint : null; } catch { return null; }
}

export const cdPrintColumns = (): ListPrintColumn[] => [
  { key: "img", label: tr("รูป", "Image") },
  { key: "sku", label: tr("รหัส", "Code"), mono: true, widthMm: 30, minMm: 20 },
  { key: "name", label: tr("สินค้า", "Product") },
  { key: "mo", label: tr("ใบสั่งผลิต", "Production order"), mono: true, widthMm: 32, minMm: 22 },
  { key: "desk", label: tr("โต๊ะ", "Desk"), widthMm: 24, minMm: 14 },
  { key: "status", label: tr("สถานะ", "Status"), widthMm: 20, minMm: 14 },
  { key: "qty", label: tr("จำนวน", "Qty"), widthMm: 16, align: "right" },
];
export const cdPrintSorts = () => [{ value: "", label: tr("ตามปฏิทิน", "Calendar order") }, { value: "code", label: tr("รหัสสินค้า", "Product code") }, { value: "desk", label: tr("โต๊ะ", "Desk") }];
export const cdPrintGroups = () => [{ value: "", label: tr("ไม่จัดกลุ่ม", "No grouping") }];
export const cdPrintDefaults = (): ListPrintSettings => defaultListPrintSettings(cdPrintColumns(), { orientation: "portrait", image: "m", density: "normal", signature: false,
  columns: [...cdPrintColumns().map((c) => ({ key: c.key, on: true })), { key: "x_check", on: true }],   // x_check = ช่องติ๊ก "ตรวจแล้ว" ของกลาง
});
export const cdPrintPresets = (): ListPrintPreset[] => [
  { id: "cd-normal", name: tr("ปกติ มีรูป", "Normal, with images"), settings: { orientation: "portrait", density: "normal", image: "m" } },
  { id: "cd-compact", name: tr("แน่น ไม่มีรูป", "Compact, no images"), settings: { orientation: "portrait", density: "compact", image: "none" } },
];

export function buildCalendarDayPrint(input: { data: CalendarDayPrint; settings: ListPrintSettings; printedAt: string; origin: string }): { html: string; groupCounts: number[] } {
  const { data, settings: s } = input;
  const title = s.title.trim() || data.title;
  const rows = [...data.rows];
  if (s.sortBy === "code") rows.sort((a, b) => a.sku.localeCompare(b.sku));
  else if (s.sortBy === "desk") rows.sort((a, b) => a.desk.localeCompare(b.desk, "th") || a.sku.localeCompare(b.sku));
  const num = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH");
  const src = (u: string) => { try { return new URL(u, input.origin).href; } catch { return ""; } };
  const total = num(rows.reduce((n, r) => n + (r.qty || 0), 0));
  // โต๊ะ/สถานะ ที่ว่างทั้งใบ = ไม่ต้องมีคอลัมน์ (เช่น ปฏิทินบอร์ดจ่ายงานไม่มีสถานะ QC)
  const cols = resolveListColumns(s, cdPrintColumns()).filter((c) => (c.key !== "desk" && c.key !== "status") || rows.some((r) => r[c.key as "desk" | "status"]));
  const table = renderListTable(fitListColumns(cols, s), rows.map((r) => ({
    img: r.img && src(r.img) ? `<img class="thumb" src="${esc(src(r.img))}" alt="" />` : `<span class="no-img">—</span>`,
    sku: `<b class="mono">${esc(r.sku || "—")}</b>`,
    name: esc(r.name),
    mo: `${esc(r.mo)}${r.lot ? `<br><span class="sub">${esc(r.lot)}</span>` : ""}`,
    desk: esc(r.desk), status: esc(r.status), qty: `<b>${num(r.qty)}</b>`,
  })), { label: tr("รวม", "Total"), cells: { qty: total } });
  const body = rows.length ? table : `<div class="wb-empty">${tr("ไม่มีรายการ", "Nothing to print")}</div>`;
  const sub = [data.subtitle, tr(`${rows.length} ใบ`, `${rows.length} docs`), tr(`${total} ชิ้น`, `${total} pcs`)].filter(Boolean).join(" · ");
  const header = `<div class="wb-head"><div><div class="wb-title">${esc(title)}</div><div class="wb-sub">${esc(sub)}</div></div><div class="wb-no">${tr("พิมพ์", "Printed")} ${esc(input.printedAt)}</div></div>`;
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: CSS + listPrintCss(s) };
  return { html: buildReportHtml(tpl, { header, body }, title), groupCounts: [rows.length + 1] };
}

const CSS = `
.doc { color: #111827; }
.wb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 4mm; border-bottom: 2px solid #111827; padding-bottom: 3mm; margin-bottom: 3mm; }
.wb-title { font-weight: 800; }
.wb-sub { font-size: 10px; color: #6b7280; margin-top: 1mm; }
.wb-no { text-align: right; font-size: 10px; color: #6b7280; white-space: nowrap; }
.wb-t { width: 100%; border-collapse: collapse; }
.wb-t th, .wb-t td { border: 1px solid #cbd5e1; vertical-align: top; }
.wb-t th { background: #f1f5f9; font-weight: 700; text-align: left; }
.wb-t .mono { font-family: ui-monospace, monospace; }
.wb-t .sub { font-size: 0.85em; color: #64748b; }
.no-img { color: #cbd5e1; }
.wb-empty { padding: 10mm 0; text-align: center; color: #94a3b8; }
`;
