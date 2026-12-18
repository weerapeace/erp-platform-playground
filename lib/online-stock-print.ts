/**
 * พิมพ์รายการสต็อกขายออนไลน์ (ข้อเสนอ 6) — ใบรายการใกล้หมด/หมด/ทั้งกลุ่ม · ตั้งค่าหน้าพิมพ์ด้วยของกลาง ListPrintPanel
 * หน้าพิมพ์: app/print/online-stock · ข้อมูล = /api/online-stock (กรองกลุ่มด้วย lib/online-stock inView)
 * 2 ภาษา: ป้ายทั้งหมดเป็นฟังก์ชัน (เรียกตอน render) ใช้ tr() · 2026-12-16
 */
import { tr } from "@/lib/lang";
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";
import { ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, FLAG_META, deriveStock, coverLabel, suggestRefillQty, type OnlineStockRow } from "@/lib/online-stock";

export const osPrintTitle = () => tr("รายการคลังสินค้าออนไลน์", "Online warehouse list");

export function osPrintColumns(): ListPrintColumn[] {
  return [
    { key: "img", label: tr("รูป", "Image") },
    { key: "sku", label: tr("รหัส", "Code"), mono: true, widthMm: 30, minMm: 20 },
    { key: "name", label: tr("สินค้า", "Product") },
    { key: "sold", label: tr("ขาย 30 วัน", "Sold 30d"), widthMm: 16, align: "right" },
    { key: "pending", label: tr("รอส่ง", "To ship"), widthMm: 12, align: "right" },
    ...ONLINE_STOCK_SHOPS.map((s) => ({ key: s, label: STOCK_SHOP_LABEL[s], widthMm: 14, align: "right" as const })),
    { key: "cover", label: tr("พอขาย", "Days left"), widthMm: 16, align: "right" },
    { key: "refill", label: tr("แนะนำเติม", "Suggested refill"), widthMm: 16, align: "right" },
    { key: "flags", label: tr("ป้ายเตือน", "Alerts"), widthMm: 34, minMm: 20 },
    { key: "note", label: tr("จดเพิ่ม", "Notes"), blank: "line", widthMm: 25 },
  ];
}
export const osPrintSorts = () => [{ value: "", label: tr("ขายมากก่อน", "Best sellers first") }, { value: "cover", label: tr("ใกล้หมดก่อน (พอขายน้อยสุด)", "Running out first (fewest days left)") }, { value: "code", label: tr("รหัสสินค้า", "Product code") }];
export const osPrintGroups = () => [{ value: "", label: tr("ไม่จัดกลุ่ม", "No grouping") }];
export const osPrintDefaults = (): ListPrintSettings => defaultListPrintSettings(osPrintColumns(), {
  orientation: "landscape", image: "none", density: "normal", signature: false,
  columns: osPrintColumns().map((c) => ({ key: c.key, on: c.key !== "img" && c.key !== "note" })),
});
export const osPrintPresets = (): ListPrintPreset[] => [
  { id: "os-normal", name: tr("ปกติ (ค่าเริ่ม)", "Normal (default)"), settings: { orientation: "landscape", density: "normal" } },
  { id: "os-compact", name: tr("แน่น ประหยัดกระดาษ", "Compact, saves paper"), settings: { orientation: "portrait", density: "compact" } },
];

export function buildOnlineStockPrint(input: { rows: OnlineStockRow[]; settings: ListPrintSettings; printedAt: string; subtitle: string; origin?: string; windowDays?: number }): { html: string; title: string; groupCounts: number[]; lines: number } {
  const s = input.settings;
  const title = s.title.trim() || osPrintTitle();
  const enriched = input.rows.map((r) => ({ r, d: deriveStock(r, input.windowDays) }));
  const sorted = [...enriched].sort((a, b) =>
    s.sortBy === "cover" ? (a.d.coverDays ?? Infinity) - (b.d.coverDays ?? Infinity) || b.r.sold - a.r.sold
    : s.sortBy === "code" ? a.r.code.localeCompare(b.r.code)
    : b.r.sold - a.r.sold || a.r.code.localeCompare(b.r.code));
  const cols = fitListColumns(resolveListColumns(s, osPrintColumns()), s);
  const num = (n: number | null | undefined) => (n == null ? `<span class="no-img">–</span>` : n.toLocaleString("th-TH"));
  const table = renderListTable(cols, sorted.map(({ r, d }) => ({
    img: r.image_key && input.origin ? `<img class="thumb" src="${esc(`${input.origin}/api/r2-image?key=${encodeURIComponent(r.image_key)}&w=200`)}" alt="" />` : `<span class="no-img">—</span>`,
    sku: `<b class="mono">${esc(r.code)}</b>`,
    name: esc([r.name, r.color].filter(Boolean).join(" · ") || r.parent_code || ""),
    sold: num(r.sold), pending: r.pending ? num(r.pending) : "",
    ...Object.fromEntries(ONLINE_STOCK_SHOPS.map((sh) => [sh, r.shops[sh] ? num(r.shops[sh]!.stock) : `<span class="no-img">${tr("ไม่ลง", "not listed")}</span>`])),
    cover: esc(coverLabel(d.coverDays)),
    refill: d.perDay > 0 ? num(suggestRefillQty(r, d)) : "",
    flags: `<span class="sub">${esc(d.flags.map((f) => tr(FLAG_META[f].label, FLAG_META[f].label_en)).join(", "))}</span>`,
    note: "",
  })));
  const body = sorted.length ? table : `<div class="wb-empty">${tr("ไม่มีรายการ", "Nothing to print")}</div>`;
  const sub = tr(`${input.subtitle} · ${sorted.length.toLocaleString("th-TH")} รายการ · ยอด = ที่แต่ละร้านแสดง ณ เวลาที่ดึงล่าสุด`, `${input.subtitle} · ${sorted.length.toLocaleString("th-TH")} items · stock = what each shop showed at the last pull`);
  const header = `<div class="wb-head"><div><div class="wb-title">${esc(title)}</div><div class="wb-sub">${esc(sub)}</div></div><div class="wb-no">${tr("พิมพ์", "Printed")} ${esc(input.printedAt)}</div></div>`;
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: OS_CSS + listPrintCss(s) };
  return { html: buildReportHtml(tpl, { header, body }, `${title} ${input.printedAt.replace(/\//g, "-")}`), title, groupCounts: [sorted.length + 1], lines: sorted.length };
}

const OS_CSS = `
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
