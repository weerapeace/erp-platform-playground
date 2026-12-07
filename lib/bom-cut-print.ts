/**
 * 🖨 ใบตัด (มุมมองช่างตัด) — พิมพ์จากหน้า /master/bom/view แท็บ "ช่างตัด" · ตั้งค่าหน้าพิมพ์ด้วยของกลาง ListPrintPanel
 * หน้าพิมพ์: app/print/bom-cut-sheet · ข้อมูล = GET /api/bom/role-view · แถวจาก lib/bom-role-view cutterRows (ไม่มีรหัส/ราคา)
 */
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns, signatureHtml,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";
import type { CutRow } from "@/lib/bom-role-view";

export const CUT_PRINT_TITLE = "ใบตัด";

export function cutPrintColumns(): ListPrintColumn[] {
  return [
    { key: "img", label: "รูป" },
    { key: "mat", label: "วัสดุ" },
    { key: "piece", label: "ชิ้น", widthMm: 28, minMm: 16 },
    { key: "size", label: "ขนาดตัด (ซม.)", widthMm: 28, minMm: 20 },
    { key: "pcs", label: "ชิ้น/ใบ", widthMm: 14, align: "right" },
    { key: "qty", label: "ใช้ต่อใบ", widthMm: 22, align: "right" },
    { key: "total", label: "ตัดทั้งหมด", widthMm: 20, align: "right" },
    { key: "check", label: "ตัดแล้ว", blank: "box", widthMm: 14 },
    { key: "note", label: "หมายเหตุ", blank: "line", widthMm: 25 },
  ];
}
export const CUT_PRINT_SORTS = [{ value: "", label: "ตามลำดับในสูตร" }, { value: "material", label: "ตามวัสดุ" }];
export const CUT_PRINT_GROUPS = [{ value: "", label: "ไม่จัดกลุ่ม" }, { value: "type", label: "ตามชนิดวัสดุ" }];
export const cutPrintDefaults = (): ListPrintSettings => defaultListPrintSettings(cutPrintColumns(), {
  orientation: "portrait", image: "m", density: "normal", signature: true,
  columns: cutPrintColumns().map((c) => ({ key: c.key, on: c.key !== "note" })),
});
export const CUT_PRINT_PRESETS: ListPrintPreset[] = [
  { id: "cut-normal", name: "ปกติ มีรูป (ค่าเริ่ม)", settings: { image: "m", density: "normal" } },
  { id: "cut-compact", name: "แน่น ไม่มีรูป", settings: { image: "none", density: "compact" } },
];

export function buildCutSheetPrint(input: {
  rows: CutRow[]; settings: ListPrintSettings; printedAt: string; product: string; bomCode: string; produceQty: number; origin?: string;
}): { html: string; title: string; groupCounts: number[]; lines: number } {
  const s = input.settings;
  const title = s.title.trim() || CUT_PRINT_TITLE;
  const n = input.produceQty > 0 ? input.produceQty : 0;
  const sorted = s.sortBy === "material" ? [...input.rows].sort((a, b) => a.material.localeCompare(b.material, "th")) : input.rows;
  const groups = new Map<string, CutRow[]>();
  for (const r of sorted) {
    const g = s.groupBy === "type" ? (r.material_type || "อื่น ๆ") : "";
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  const cols = fitListColumns(resolveListColumns(s, cutPrintColumns()), s);
  const fq = (v: number | null) => (v == null ? `<span class="no-img">–</span>` : v.toLocaleString("th-TH", { maximumFractionDigits: 4 }));
  const tables: string[] = [];
  for (const [g, rs] of groups) {
    const body = renderListTable(cols, rs.map((r) => ({
      img: r.image_key && input.origin ? `<img class="thumb" src="${esc(`${input.origin}/api/r2-image?key=${encodeURIComponent(r.image_key)}&w=200`)}" alt="" />` : `<span class="no-img">—</span>`,
      mat: `${esc(r.material)}${r.optional ? ` <span class="sub">(ไม่บังคับ)</span>` : ""}`,
      piece: esc(r.piece ?? ""),
      size: r.size ? `${esc(r.size.replace(" ซม.", ""))}${r.no_rotate ? ` <span class="sub">ห้ามหมุน</span>` : ""}` : `<span class="no-img">–</span>`,
      pcs: fq(r.pieces),
      qty: `${fq(r.qty)} <span class="sub">${esc(r.uom ?? "")}</span>`,
      total: n && r.pieces != null ? fq(r.pieces * n) : n && r.qty != null ? `${fq(Math.round(r.qty * n * 10000) / 10000)} <span class="sub">${esc(r.uom ?? "")}</span>` : "",
      check: "", note: "",
    })));
    tables.push(`${g ? `<div class="grp">${esc(g)}</div>` : ""}${body}`);
  }
  const bodyHtml = (sorted.length ? tables.join("") : `<div class="wb-empty">สูตรนี้ยังไม่มีวัตถุดิบ</div>`) + (s.signature ? signatureHtml(["ผู้ตัด", "ผู้ตรวจ"]) : "");
  const sub = `${input.product} · สูตร ${input.bomCode}${n ? ` · ผลิต ${n.toLocaleString("th-TH")} ใบ` : ""} · ${sorted.length} รายการ`;
  const header = `<div class="wb-head"><div><div class="wb-title">${esc(title)}</div><div class="wb-sub">${esc(sub)}</div></div><div class="wb-no">พิมพ์ ${esc(input.printedAt)}</div></div>`;
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: CUT_CSS + listPrintCss(s) };
  return { html: buildReportHtml(tpl, { header, body: bodyHtml }, `${title} ${input.bomCode}`), title, groupCounts: [...groups.values()].map((g) => g.length + 1), lines: sorted.length };
}

const CUT_CSS = `
.doc { color: #111827; }
.wb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 4mm; border-bottom: 2px solid #111827; padding-bottom: 3mm; margin-bottom: 3mm; }
.wb-title { font-weight: 800; }
.wb-sub { font-size: 10px; color: #6b7280; margin-top: 1mm; }
.wb-no { text-align: right; font-size: 10px; color: #6b7280; white-space: nowrap; }
.grp { font-weight: 700; margin: 3mm 0 1mm; }
.wb-t { width: 100%; border-collapse: collapse; }
.wb-t th, .wb-t td { border: 1px solid #cbd5e1; vertical-align: top; }
.wb-t th { background: #f1f5f9; font-weight: 700; text-align: left; }
.wb-t .sub { font-size: 0.85em; color: #64748b; }
.no-img { color: #cbd5e1; }
.wb-empty { padding: 10mm 0; text-align: center; color: #94a3b8; }
`;
