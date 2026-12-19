/**
 * ใบพิมพ์สรุปรายเดือน QC — /print/qc-monthly (เจ้าของเลือก 2026-12-19 · หัวข้อ 3 ใบรายช่าง 1 คน 1 หน้า ไว้คุยกับพนักงาน)
 *   mode "all"     = สรุปทั้งเดือน 1 ชุด (ตัวเลขรวม · รายช่าง · สาเหตุ · สินค้า · ซ่อม · ความเร็ว · ส่งออก)
 *   mode "workers" = ใบรายช่าง (1 ช่าง 1 หน้า): ตัวเลขของช่าง · เทียบเดือนก่อน · สาเหตุ · งานที่ส่งตรวจ · ช่องลงชื่อ
 *   ใช้แม่แบบกลาง lib/template (buildReportHtml / buildReportHtmlMulti) · ข้อความทุกช่อง escape ก่อนใส่
 */
import { buildReportHtml, buildReportHtmlMulti, type ReportTemplate } from "@/lib/template";
import type { QcMonthSummary } from "@/lib/qc-monthly-summary";

export type QcPrintSheet = {
  worker: string; summary: QcMonthSummary;
  jobs: { day: string; sku: string | null; sku_name: string | null; good: number; bad: number }[];
  defects: { day: string; sku: string | null; reason: string | null; qty: number }[];
};
type L = (th: string, en: string) => string;

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const f = (v: number) => v.toLocaleString("th-TH");
const d2 = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export const QC_PRINT_CSS = `
  body { font-size: 11px; color: #1e293b; }
  .q-head { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #334155; padding-bottom:6px; margin-bottom:10px; }
  .q-title { font-size:17px; font-weight:700; } .q-sub { color:#64748b; }
  .q-kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:6px; margin-bottom:10px; }
  .q-kpi { border:1px solid #cbd5e1; border-radius:6px; padding:5px 7px; } .q-kpi b { display:block; font-size:16px; } .q-kpi span { color:#64748b; font-size:10px; }
  .q-sec { margin:10px 0 4px; font-weight:700; font-size:12px; border-left:3px solid #6366f1; padding-left:6px; }
  table.q { width:100%; border-collapse:collapse; } table.q th, table.q td { border-bottom:1px solid #e2e8f0; padding:3px 5px; text-align:left; vertical-align:top; }
  table.q th { background:#f1f5f9; font-weight:600; } table.q td.n, table.q th.n { text-align:right; font-variant-numeric:tabular-nums; }
  .q-two { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  .q-bad { color:#e11d48; font-weight:600; } .q-muted { color:#94a3b8; }
  .q-notes { border:1px solid #cbd5e1; border-radius:6px; height:70px; margin-top:4px; }
  .q-sign { display:grid; grid-template-columns:1fr 1fr; gap:30px; margin-top:18px; text-align:center; }
  .q-sign div { border-top:1px dotted #64748b; padding-top:4px; margin-top:30px; }
`;

function head(title: string, sub: string, printedAt: string, l: L): string {
  return `<div class="q-head"><div><div class="q-title">${esc(title)}</div><div class="q-sub">${esc(sub)}</div></div><div class="q-sub">${esc(l("พิมพ์", "Printed"))} ${esc(printedAt)}</div></div>`;
}
function kpis(s: QcMonthSummary, l: L): string {
  const ch = s.totals.changePct === null ? "" : ` · ${s.totals.changePct > 0 ? l("เพิ่ม", "up") : s.totals.changePct < 0 ? l("ลด", "down") : l("เท่าเดิม", "same")} ${Math.abs(s.totals.changePct)}%`;
  return `<div class="q-kpis">
    <div class="q-kpi"><span>${esc(l("ส่งตรวจ", "Inspected"))}</span><b>${f(s.totals.inspected)}</b><span>${esc(l("เดือนก่อน", "Last month"))} ${f(s.totals.prevInspected)}</span></div>
    <div class="q-kpi"><span>${esc(l("ผ่าน", "Passed"))}</span><b>${f(s.totals.good)}</b><span>${s.totals.inspected ? (100 - s.totals.pct).toFixed(1) + "%" : "—"}</span></div>
    <div class="q-kpi"><span>${esc(l("เสีย", "Defects"))}</span><b class="q-bad">${f(s.totals.bad)}</b><span>${s.totals.pct}%${esc(ch)}</span></div>
    <div class="q-kpi"><span>${esc(l("ซ่อมได้ / ทิ้ง", "Repaired / scrapped"))}</span><b>${f(s.repair.fixed)} / ${f(s.repair.scrapped)}</b><span>${esc(l("ส่งซ่อม", "Sent"))} ${f(s.repair.sent)}</span></div>
  </div>`;
}
function table(cols: { h: string; n?: boolean }[], rows: (string | number)[][], empty: string): string {
  if (!rows.length) return `<div class="q-muted">${esc(empty)}</div>`;
  return `<table class="q"><thead><tr>${cols.map((c) => `<th${c.n ? ' class="n"' : ""}>${esc(c.h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td${cols[i]?.n ? ' class="n"' : ""}>${typeof v === "number" ? f(v) : v}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
const reasonsTable = (s: QcMonthSummary, l: L, withWorker = true) => table(
  withWorker ? [{ h: l("สาเหตุ", "Reason") }, { h: l("ชิ้น", "Pcs"), n: true }, { h: l("เจอบ่อย", "Most often") }] : [{ h: l("สาเหตุ", "Reason") }, { h: l("ชิ้น", "Pcs"), n: true }],
  s.reasons.map((r) => withWorker ? [esc(r.reason), r.qty, esc(r.topWorker ?? "—")] : [esc(r.reason), r.qty]), l("ไม่มีของเสีย", "No defects"));

const TPL = (body: string): ReportTemplate => ({ paper_size: "A4", orientation: "portrait", header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: QC_PRINT_CSS + body });

/** สรุปทั้งเดือน */
export function buildQcMonthlyPrint(s: QcMonthSummary, o: { monthLabel: string; worker: string | null; printedAt: string; l: L }): string {
  const { l } = o;
  const title = `${l("สรุป QC ประจำเดือน", "Monthly QC summary")} ${o.monthLabel}`;
  const sub = o.worker ? `${l("ช่าง", "Worker")}: ${o.worker}` : l("ทุกช่าง", "All workers");
  const body = [
    kpis(s, l),
    `<div class="q-sec">${esc(l("รายช่าง (เรียงคน % เสียมากสุดก่อน)", "By worker (highest defect % first)"))}</div>`,
    table([{ h: l("ช่าง", "Worker") }, { h: l("ส่งตรวจ", "Inspected"), n: true }, { h: l("ผ่าน", "Passed"), n: true }, { h: l("เสีย", "Defect"), n: true }, { h: "%", n: true }],
      s.workers.map((w) => [esc(w.name), w.inspected, w.good, w.bad, `${w.pct}%`]), l("ยังไม่มีงานตรวจ", "No inspections")),
    `<div class="q-two"><div><div class="q-sec">${esc(l("สาเหตุของเสียยอดนิยม", "Top defect reasons"))}</div>${reasonsTable(s, l)}</div>`,
    `<div><div class="q-sec">${esc(l("สินค้าที่เสียบ่อย", "Products with most defects"))}</div>${table([{ h: "SKU" }, { h: l("ตรวจ", "Insp."), n: true }, { h: l("เสีย", "Defect"), n: true }, { h: "%", n: true }],
      s.skus.slice(0, 15).map((x) => [`${esc(x.sku)}<br/><span class="q-muted">${esc(x.name)}</span>`, x.inspected, x.bad, `${x.pct}%`]), l("ไม่มีสินค้าที่เสีย", "None"))}</div></div>`,
    `<div class="q-two"><div><div class="q-sec">${esc(l("ความเร็ว QC", "QC speed"))}</div>`
      + `<div>${esc(l("ของอยู่ใน QC เฉลี่ย", "Avg time in QC"))}: <b>${s.speed.avgWaitDays === null ? "—" : `${s.speed.avgWaitDays} ${esc(l("วัน", "days"))}`}</b> · ${esc(l("ค้างเกิน 7 วันตอนนี้", "Over 7 days now"))}: <b>${f(s.speed.staleNow)}</b></div>`
      + table([{ h: l("คนตรวจ", "Inspector") }, { h: l("ชิ้น", "Pcs"), n: true }, { h: l("วัน", "Days"), n: true }, { h: l("ต่อวัน", "Per day"), n: true }], s.speed.inspectors.map((i) => [esc(i.name), i.pieces, i.days, i.perDay]), "—") + `</div>`,
    `<div><div class="q-sec">${esc(l("ส่งออกจาก QC", "Shipped from QC"))}</div>`
      + `<div>${esc(l("เข้าคลังขาย", "To sales WH"))} <b>${f(s.ship.toSalesWh)}</b> · ${esc(l("ส่งลูกค้า", "To customer"))} <b>${f(s.ship.toSell)}</b> · ${esc(l("ทันนัด", "On time"))} <b>${s.ship.onTimePct === null ? "—" : s.ship.onTimePct + "%"}</b>${s.ship.withDue ? ` (${s.ship.onTime}/${s.ship.withDue})` : ""}</div>`
      + table([{ h: l("ใบสั่งผลิต", "MO") }, { h: l("นัดส่ง", "Due") }, { h: l("ส่งจริง", "Shipped") }, { h: l("ช้า (วัน)", "Late (d)"), n: true }], s.ship.lateList.map((x) => [esc(x.mo_no), esc(x.due), esc(x.shipped), x.daysLate]), l("ไม่มีงานส่งช้า", "Nothing late")) + `</div></div>`,
    `<div class="q-sec">${esc(l("งานซ่อม", "Repairs"))}</div><div>${esc(l("ส่งซ่อม", "Sent"))} ${f(s.repair.sent)} · ${esc(l("ซ่อมได้", "Fixed"))} ${f(s.repair.fixed)} · ${esc(l("ทิ้ง", "Scrapped"))} ${f(s.repair.scrapped)} · ${esc(l("ยกเลิก", "Cancelled"))} ${f(s.repair.cancelled)}${s.repair.byRepairer.length ? ` · ${esc(l("ใครซ่อม", "By"))}: ${s.repair.byRepairer.map((r) => `${esc(r.name)} (${f(r.sent)})`).join(", ")}` : ""}</div>`,
    `<div class="q-sec">${esc(l("แนวโน้ม % เสีย 6 เดือน", "6-month defect % trend"))}</div>`
      + table([{ h: l("ช่าง", "Worker") }, ...s.trend.months.map((m) => ({ h: `${m.slice(5)}/${m.slice(2, 4)}`, n: true }))], s.trend.workers.map((w) => [esc(w.name), ...w.pcts.map((p) => (p === null ? `<span class="q-muted">—</span>` : `${p}%`))]), "—"),
  ].join("");
  return buildReportHtml(TPL(""), { header: head(title, sub, o.printedAt, l), body }, title);
}

/** ใบรายช่าง 1 คน 1 หน้า */
export function buildQcWorkerSheets(sheets: QcPrintSheet[], o: { monthLabel: string; printedAt: string; l: L }): string {
  const { l } = o;
  const title = `${l("ใบสรุปงาน QC รายช่าง", "QC worker sheet")} ${o.monthLabel}`;
  const pages = sheets.map((sh) => {
    const s = sh.summary;
    const body = [
      kpis(s, l),
      `<div class="q-two"><div><div class="q-sec">${esc(l("ของเสียแยกสาเหตุ", "Defects by reason"))}</div>${reasonsTable(s, l, false)}</div>`,
      `<div><div class="q-sec">${esc(l("สินค้าที่เสีย", "Defective products"))}</div>${table([{ h: "SKU" }, { h: l("เสีย", "Defect"), n: true }, { h: "%", n: true }], s.skus.slice(0, 10).map((x) => [esc(x.sku), x.bad, `${x.pct}%`]), l("ไม่มี", "None"))}</div></div>`,
      `<div class="q-sec">${esc(l("งานที่ส่งตรวจเดือนนี้", "Work inspected this month"))}</div>`,
      table([{ h: l("วันที่", "Date") }, { h: "SKU" }, { h: l("ชื่อสินค้า", "Product") }, { h: l("ผ่าน", "Passed"), n: true }, { h: l("เสีย", "Defect"), n: true }],
        sh.jobs.slice(0, 40).map((j) => [esc(d2(j.day)), esc(j.sku ?? "—"), esc(j.sku_name ?? ""), j.good, j.bad ? `<span class="q-bad">${f(j.bad)}</span>` : "0"]), l("ไม่มีงานส่งตรวจ", "No work inspected"))
        + (sh.jobs.length > 40 ? `<div class="q-muted">${esc(l(`…และอีก ${sh.jobs.length - 40} รายการ`, `…and ${sh.jobs.length - 40} more`))}</div>` : ""),
      `<div class="q-sec">${esc(l("บันทึกการคุย / สิ่งที่ต้องปรับ", "Notes / improvements"))}</div><div class="q-notes"></div>`,
      `<div class="q-sign"><div>${esc(l("ช่าง", "Worker"))}</div><div>${esc(l("หัวหน้า QC", "QC lead"))}</div></div>`,
    ].join("");
    return { header: head(`${sh.worker}`, title, o.printedAt, l), body };
  });
  if (!pages.length) return buildReportHtml(TPL(""), { header: head(title, "", o.printedAt, l), body: `<div class="q-muted">${esc(l("เดือนนี้ไม่มีงานของช่าง", "No worker activity this month"))}</div>` }, title);
  return buildReportHtmlMulti(TPL(""), pages, title);
}
