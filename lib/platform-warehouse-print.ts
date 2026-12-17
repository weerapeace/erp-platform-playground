/**
 * ใบแพ็ค / ใบส่งของไปคลังแพลตฟอร์ม (เจ้าของเลือก 2026-12-17 รอบ 1 ข้อ 6) — ตั้งค่าหน้าพิมพ์ด้วยของกลาง ListPrintPanel
 * หน้าพิมพ์: app/print/platform-wh-shipment?id= · ข้อมูล = GET /api/online-stock/platform-wh?id=
 * 2 ภาษา: ป้ายเป็นฟังก์ชัน (เรียกตอน render) ใช้ tr()
 */
import { tr } from "@/lib/lang";
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns, signatureHtml,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";
import { platformWhOf, shipmentStatusLabel } from "@/lib/platform-warehouse";
import type { Shipment } from "@/lib/platform-warehouse-server";

export const pwPrintTitle = () => tr("ใบแพ็คส่งของไปคลังแพลตฟอร์ม", "Packing list to platform warehouse");
export function pwPrintColumns(): ListPrintColumn[] {
  return [
    { key: "no", label: "#", widthMm: 8, align: "right" },
    { key: "img", label: tr("รูป", "Image") },
    { key: "sku", label: tr("รหัส", "Code"), mono: true, widthMm: 34, minMm: 22, locked: true },
    { key: "name", label: tr("สินค้า", "Product") },
    { key: "qty", label: tr("ส่ง", "Sent"), widthMm: 16, align: "right", locked: true },
    { key: "got", label: tr("รับ", "Received"), widthMm: 16, align: "right" },
    { key: "packed", label: tr("แพ็คแล้ว", "Packed"), blank: "box", widthMm: 14 },
    { key: "note", label: tr("หมายเหตุ", "Note"), blank: "line", widthMm: 30 },
  ];
}
export const pwPrintSorts = () => [{ value: "", label: tr("ตามลำดับในใบ", "Shipment order") }, { value: "code", label: tr("รหัสสินค้า", "Product code") }];
export const pwPrintGroups = () => [{ value: "", label: tr("ไม่จัดกลุ่ม", "No grouping") }];
export const pwPrintDefaults = (): ListPrintSettings => defaultListPrintSettings(pwPrintColumns(), {
  orientation: "portrait", image: "s", density: "normal", signature: true,
  columns: pwPrintColumns().map((c) => ({ key: c.key, on: c.key !== "got" })),
});
export const pwPrintPresets = (): ListPrintPreset[] => [
  { id: "pw-pack", name: tr("ใบแพ็ค (ค่าเริ่ม)", "Packing list (default)"), settings: { orientation: "portrait", image: "s" } },
  { id: "pw-compact", name: tr("แน่น ไม่มีรูป", "Compact, no images"), settings: { orientation: "portrait", image: "none", density: "compact" } },
];

export function buildPlatformWhPrint(input: { shipment: Shipment; settings: ListPrintSettings; printedAt: string; origin?: string }): { html: string; title: string; groupCounts: number[]; lines: number } {
  const s = input.settings; const sh = input.shipment;
  const def = platformWhOf(sh.platform_code);
  const title = s.title.trim() || pwPrintTitle();
  const lines = [...(sh.lines ?? [])];
  if (s.sortBy === "code") lines.sort((a, b) => a.code.localeCompare(b.code));
  const cols = fitListColumns(resolveListColumns(s, pwPrintColumns()), s);
  const table = renderListTable(cols, lines.map((l, i) => ({
    no: String(i + 1),
    img: l.image_key && input.origin ? `<img class="thumb" src="${esc(`${input.origin}/api/r2-image?key=${encodeURIComponent(l.image_key)}&w=200`)}" alt="" />` : `<span class="no-img">—</span>`,
    sku: `<b class="mono">${esc(l.code)}</b>`,
    name: esc([l.name, l.color].filter(Boolean).join(" · ")),
    qty: `<b>${l.qty.toLocaleString("th-TH")}</b>`,
    got: l.received_qty === null ? "" : l.received_qty.toLocaleString("th-TH"),
    packed: "", note: esc(l.note ?? ""),
  })));
  const total = lines.reduce((a, l) => a + l.qty, 0);
  const pname = def ? tr(def.label, def.label_en) : sh.platform_code;
  const from = sh.from_warehouse === "WH-FG" ? tr("คลังสินค้าสำเร็จ", "Finished goods") : tr("คลังออนไลน์", "Online warehouse");
  const meta = [
    tr(`ส่งจาก ${from} → คลัง ${pname}`, `From ${from} → ${pname} warehouse`),
    tr(`สถานะ: ${shipmentStatusLabel(sh.status)}`, `Status: ${shipmentStatusLabel(sh.status)}`),
    sh.ref_no ? tr(`เลขอ้างอิง ${pname}: ${sh.ref_no}`, `${pname} ref: ${sh.ref_no}`) : "",
    tr(`${lines.length} รายการ · รวม ${total.toLocaleString("th-TH")} ชิ้น`, `${lines.length} items · ${total.toLocaleString("th-TH")} pcs`),
  ].filter(Boolean).join(" · ");
  const header = `<div class="wb-head"><div><div class="wb-title">${esc(title)}</div><div class="wb-sub">${esc(meta)}</div>${sh.note ? `<div class="wb-sub">${esc(tr("หมายเหตุ", "Note"))}: ${esc(sh.note)}</div>` : ""}</div><div class="wb-no"><b>${esc(sh.doc_no)}</b><br/>${tr("พิมพ์", "Printed")} ${esc(input.printedAt)}</div></div>`;
  const sign = s.signature ? signatureHtml([tr("ผู้แพ็ค", "Packed by"), tr("ผู้ตรวจ", "Checked by"), tr("ผู้รับของ / ขนส่ง", "Received by / carrier")]) : "";
  const body = (lines.length ? table : `<div class="wb-empty">${tr("ไม่มีรายการ", "Nothing to print")}</div>`) + sign;
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: PW_CSS + listPrintCss(s) };
  return { html: buildReportHtml(tpl, { header, body }, `${sh.doc_no} ${input.printedAt.replace(/\//g, "-")}`), title, groupCounts: [lines.length + 3], lines: lines.length };
}

const PW_CSS = `
.doc { color: #111827; }
.wb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 4mm; border-bottom: 2px solid #111827; padding-bottom: 3mm; margin-bottom: 3mm; }
.wb-title { font-weight: 800; }
.wb-sub { font-size: 10px; color: #4b5563; margin-top: 1mm; }
.wb-no { text-align: right; font-size: 10px; color: #6b7280; white-space: nowrap; }
.wb-no b { font-size: 13px; color: #111827; }
.wb-t { width: 100%; border-collapse: collapse; }
.wb-t th, .wb-t td { border: 1px solid #cbd5e1; vertical-align: top; }
.wb-t th { background: #f1f5f9; font-weight: 700; text-align: left; }
.wb-t .mono { font-family: ui-monospace, monospace; }
.no-img { color: #cbd5e1; }
.wb-empty { padding: 10mm 0; text-align: center; color: #94a3b8; }
`;
