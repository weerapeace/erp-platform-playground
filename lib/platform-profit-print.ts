/**
 * 🖨 ใบพิมพ์รายงานกำไร-ขาดทุนร้านออนไลน์ (เจ้าของเลือก 2026-11-30 ข้อเสนอ 5) — pure ไม่มี React
 *   เปิดจากปุ่ม "พิมพ์" หน้า /master/platform-profit = แท็บที่เปิดอยู่ (ต่อออเดอร์ / ต่อวัน / ต่อร้าน) ตามตัวกรอง
 *   ตั้งค่าหน้าพิมพ์ = ของกลาง lib/list-print (ListPrintPanel) · หน้าพิมพ์ app/print/platform-profit
 *   ไม่มีสิทธิ์ดูต้นทุน = ไม่มีคอลัมน์ต้นทุน/ค่าแพ็ก/กำไรให้เลือกเลย
 */
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns, signatureHtml,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";
import { PROFIT_PRINT_MODE_LABEL, type ProfitPrintMode, type ProfitPrintPayload, type ProfitPrintRow } from "@/lib/platform-profit-print-payload";

export * from "@/lib/platform-profit-print-payload";
const COST_KEYS = new Set(["cost", "pack", "profit", "margin"]);
const baht = (n: number) => Math.round(n).toLocaleString("th-TH");
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dShort = (ymd: string | null | undefined) => (ymd ? `${+ymd.slice(8, 10)} ${TH_M[+ymd.slice(5, 7) - 1]}` : "—");

export function profitPrintColumns(mode: ProfitPrintMode, restricted: boolean): ListPrintColumn[] {
  const head: ListPrintColumn[] = mode === "order"
    ? [{ key: "date", label: "วันที่", widthMm: 16 }, { key: "shop", label: "ร้าน", widthMm: 30, minMm: 20 }, { key: "no", label: "เลขออเดอร์", mono: true, widthMm: 32, minMm: 22 }, { key: "items", label: "สินค้า" }]
    : mode === "day" ? [{ key: "date", label: "วัน", widthMm: 20 }, { key: "orders", label: "ใบ", widthMm: 12, align: "right" }]
    : [{ key: "shop", label: "ร้าน" }, { key: "orders", label: "ใบ", widthMm: 12, align: "right" }];
  const money: ListPrintColumn[] = [
    { key: "sales", label: "ยอดขาย", widthMm: 22, align: "right" },
    { key: "ded", label: "ร้านหัก", widthMm: 22, align: "right" },
    { key: "cost", label: "ต้นทุน", widthMm: 22, align: "right" },
    { key: "pack", label: "ค่าแพ็ก", widthMm: 16, align: "right" },
    { key: "profit", label: "กำไร", widthMm: 22, align: "right" },
    { key: "margin", label: "%", widthMm: 12, align: "right" },
    { key: "note", label: mode === "order" ? "สาเหตุขาดทุน" : "ความครบของข้อมูล", widthMm: 40, minMm: 24 },
  ];
  return [...head, ...money].filter((c) => !(restricted && COST_KEYS.has(c.key)));
}
export const PROFIT_PRINT_TITLE = "รายงานกำไร-ขาดทุนร้านออนไลน์";
export const PROFIT_PRINT_SORTS = [{ value: "", label: "ตามหน้าจอ" }, { value: "profit", label: "กำไรน้อย → มาก" }, { value: "sales", label: "ยอดขายมาก → น้อย" }];
export const profitPrintDefaults = (mode: ProfitPrintMode, restricted: boolean): ListPrintSettings => defaultListPrintSettings(profitPrintColumns(mode, restricted), {
  orientation: mode === "order" ? "landscape" : "portrait", image: "none", groupBy: "", signature: false,
  columns: profitPrintColumns(mode, restricted).map((c) => ({ key: c.key, on: c.key !== "pack" })),
});
export const PROFIT_PRINT_PRESETS: ListPrintPreset[] = [
  { id: "profit-normal", name: "ปกติ", settings: { density: "normal" } },
  { id: "profit-compact", name: "กระชับ (ประหยัดกระดาษ)", settings: { density: "compact", fontPx: 10 } },
];

export function buildProfitPrint(input: { payload: ProfitPrintPayload; settings: ListPrintSettings; printedAt: string; origin: string; company?: { name: string; logo_key: string | null } | null }): { html: string; title: string; groupCounts: number[] } {
  const { payload: p, settings: s, origin } = input;
  const title = s.title.trim() || PROFIT_PRINT_TITLE;
  const cols = resolveListColumns(s, profitPrintColumns(p.mode, p.restricted));
  const sorted = [...p.rows].sort((a, b) => (s.sortBy === "profit" ? (a.profit ?? Infinity) - (b.profit ?? Infinity) : s.sortBy === "sales" ? b.sales - a.sales : 0));
  const est = `<span class="pf-est">*</span>`;
  const cell = (r: ProfitPrintRow): Record<string, string> => ({
    date: esc(dShort(r.date)), shop: esc(r.shop ?? ""), no: esc(r.no ?? "—"), items: esc(r.items ?? ""), orders: r.orders == null ? "" : baht(r.orders),
    sales: baht(r.sales), ded: r.ded == null ? `<span class="pf-mute">ไม่รู้</span>` : baht(r.ded) + (r.dedEst ? est : ""),
    cost: r.cost == null ? `<span class="pf-mute">—</span>` : baht(r.cost) + (r.costEst ? est : ""), pack: r.pack ? baht(r.pack) : "",
    profit: r.profit == null ? `<span class="pf-mute">—</span>` : `<span class="${r.profit < 0 ? "pf-neg" : ""}">${baht(r.profit)}</span>`,
    margin: r.margin == null ? "" : `${Math.round(r.margin * 100)}%`, note: esc(r.note ?? ""),
  });
  const t = p.total;
  const totalCells: Record<string, string> = {
    orders: baht(t.orders), sales: baht(t.sales), ded: baht(t.ded),
    cost: t.cost == null ? "" : baht(t.cost), pack: t.pack ? baht(t.pack) : "", profit: t.profit == null ? "" : baht(t.profit), margin: t.margin == null ? "" : `${Math.round(t.margin * 100)}%`,
    note: t.profitOrders != null ? `กำไรคิดจาก ${baht(t.profitOrders)}/${baht(t.orders)} ใบ` : "",
  };
  const fitted = fitListColumns(cols, s);
  let body = sorted.length ? renderListTable(fitted, sorted.map(cell), { label: `รวม ${baht(t.orders)} ออเดอร์`, cells: totalCells }) : `<div class="wb-empty">ไม่มีรายการ</div>`;
  body += `<p class="pf-foot">* = ประมาณ (ร้านยังไม่ส่งค่าธรรมเนียมจริง / ต้นทุนจากสูตรผลิต) · ยอดขาย = มูลค่าสินค้าหลังส่วนลดร้าน · ร้านหัก = ยอดขาย − เงินเข้าร้าน</p>`;
  if (s.signature) body += signatureHtml(["ผู้จัดทำ", "ผู้ตรวจ"]);
  const co = input.company;
  const coHtml = co ? `<div class="wb-co">${co.logo_key ? `<img class="wb-logo" src="${esc(`${origin}/api/r2-image?key=${encodeURIComponent(co.logo_key)}&w=300`)}" alt="" />` : ""}<div class="wb-co-name">${esc(co.name)}</div></div>` : "";
  const header = `<div class="wb-head"><div>${coHtml}<div class="wb-title">${esc(title)} — ${esc(PROFIT_PRINT_MODE_LABEL[p.mode])}</div><div class="wb-sub">${esc(p.scope)} · ${baht(p.rows.length)} แถว</div></div><div class="wb-no">พิมพ์ ${esc(input.printedAt)}</div></div>`;
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: PF_CSS + listPrintCss(s) };
  return { html: buildReportHtml(tpl, { header, body }, `${title} ${input.printedAt.replace(/\//g, "-")}`), title, groupCounts: [sorted.length + 1] };
}

const PF_CSS = `
.doc { color: #111827; }
.wb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 4mm; border-bottom: 2px solid #111827; padding-bottom: 3mm; margin-bottom: 3mm; }
.wb-title { font-weight: 800; }
.wb-sub { font-size: 10px; color: #6b7280; margin-top: 1mm; }
.wb-no { text-align: right; font-size: 10px; color: #6b7280; white-space: nowrap; }
.wb-t { width: 100%; border-collapse: collapse; }
.wb-t th, .wb-t td { border: 1px solid #cbd5e1; vertical-align: top; }
.wb-t th { background: #f1f5f9; font-weight: 700; text-align: left; }
.wb-t .mono { font-family: ui-monospace, monospace; }
.pf-neg { color: #dc2626; font-weight: 700; }
.pf-mute { color: #94a3b8; }
.pf-est { color: #b45309; font-weight: 700; margin-left: 0.5mm; }
.pf-foot { font-size: 9px; color: #6b7280; margin-top: 2mm; }
.wb-empty { padding: 10mm 0; text-align: center; color: #94a3b8; }
`;
