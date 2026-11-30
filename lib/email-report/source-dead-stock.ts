/**
 * 💤 แหล่งข้อมูลรายงานอัตโนมัติ "สินค้าจมทุน + ขายดีประจำเดือน" — ส่งวันที่ 1 ของทุกเดือน (ข้อเสนอ 1 · เจ้าของเลือก 2026-11-30)
 * หน้าตาแบบตาราง (ReportTable กลาง) → อีเมล / LINE / Discord วาดจากตัวเดียวกัน
 * ตัวนับ = ของกลาง lib/dead-stock-server (ตัวเดียวกับหน้า /master/dead-stock) → ตัวเลขตรงกันเสมอ
 *   ตาราง 2 ช่วง: ขายดีเดือนที่แล้ว (10 อันดับ) · ไม่ขาย 1 เดือน เรียงมูลค่าตามราคากลางมากสุด
 *   ⚠️ ไม่มีต้นทุนในรายงานนี้ (ส่งออกไปกลุ่ม LINE/อีเมล = ข้อมูลอ่อนไหวหลุดได้) — ดูต้นทุนในหน้าเว็บตามสิทธิ์
 * ลงทะเบียนใน SOURCES (lib/email-report/sources) + ประกาศตัวเลือกใน EMAIL_REPORT_SOURCES (lib/email-report/shared)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { absoluteUrl } from "@/lib/app-url";
import { r2ImageUrl } from "@/lib/r2-image";
import { DEAD_STOCK_PATH, idleLabel, isDeadIn, prevMonth, summarizeDead, thMonth } from "@/lib/dead-stock";
import { loadDeadStock, type DeadStockResult } from "@/lib/dead-stock-server";
import { IMG_SIZE_PX, type EmailReportFilters, type ResolvedReportOptions } from "@/lib/email-report/shared";
import type { BuiltReport, ReportStat, ReportTable, ReportTableColumn, ReportTableRow } from "@/lib/email-report/render";

type Admin = ReturnType<typeof supabaseAdmin>;
export const DEAD_STOCK_SOURCE = "dead_stock_monthly";
/** รายงานนี้ใช้ช่วง "ไม่ขาย 1 เดือน" */
const PERIOD = "30" as const;
/** แถว "จมทุน" ที่โชว์ในข้อความมากสุด (ที่เหลืออยู่ใน Excel แนบ) */
export const DEAD_ROWS_MAX = 30;

const num = (n: number) => Math.round(n).toLocaleString("th-TH");
const baht = (n: number) => `฿${num(n)}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const img = (key: string | null) => { const u = r2ImageUrl(key); return u ? absoluteUrl(u) : null; };

const COLS: Record<string, ReportTableColumn> = {
  img: { key: "img", label: "รูป" }, code: { key: "code", label: "รหัส" }, name: { key: "name", label: "สินค้า" },
  qty: { key: "qty", label: "ชิ้น", align: "right" }, note: { key: "note", label: "หมายเหตุ" }, amt: { key: "amt", label: "บาท", align: "right" },
};

/** ประกอบรายงานจากผลที่โหลดแล้ว (pure · เทสต์ได้) */
export function shapeDeadStock(d: DeadStockResult, opts: ResolvedReportOptions): BuiltReport {
  const fields = opts.row_fields;
  const columns = fields.map((k) => COLS[k]).filter(Boolean).filter((c) => c.key !== "img");
  const dead = d.rows.filter((r) => !r.material && isDeadIn(PERIOD, r))
    .sort((a, b) => (opts.sort_by === "qty" ? b.qty - a.qty : (b.value ?? 0) - (a.value ?? 0) || b.qty - a.qty));
  const sum = summarizeDead(dead, false);
  const m = d.month;
  const change = m.prev.sales > 0 ? Math.round(((m.sales - m.prev.sales) / m.prev.sales) * 100) : null;

  const bestRows: ReportTableRow[] = d.best.map((b, i) => {
    const up = b.prev_qty == null ? null : b.qty - b.prev_qty;
    return {
      id: `b|${b.key}`, imageUrl: img(b.image_key), link: null,
      tones: { note: up == null ? "good" : up >= 0 ? "good" : "danger" },
      cells: { code: `${i + 1}. ${b.code ?? "—"}`, name: clip(b.name, opts.short_names ? 28 : 60), qty: num(b.qty), amt: baht(b.sales),
        note: up == null ? "ใหม่" : `${up >= 0 ? "▲" : "▼"} ${thMonth(m.prev.ym, "short")} ${num(b.prev_qty!)}` },
    };
  });
  // ข้อความ LINE/อีเมลไม่ควรยาวเป็นร้อยแถว → โชว์มูลค่าสูงสุด ≤ DEAD_ROWS_MAX ตัว (ทั้งหมดอยู่ในไฟล์ Excel แนบ)
  const maxDead = Math.max(0, Math.min(DEAD_ROWS_MAX, opts.max_rows - bestRows.length));
  const deadRows: ReportTableRow[] = dead.slice(0, maxDead).map((r) => ({
    id: `d|${r.sku_id}`, imageUrl: img(r.image_key), link: null,
    tones: { note: r.last_sale_at ? "warn" : "danger" },
    cells: { code: r.code, name: clip([r.name, r.color].filter(Boolean).join(" · ") || r.parent_code || "", opts.short_names ? 28 : 60), qty: num(r.qty),
      amt: r.value != null ? baht(r.value) : "–", note: idleLabel(r.idle_days) },
  }));
  const table: ReportTable = {
    columns, imgSize: IMG_SIZE_PX[opts.img_size], totalLabel: "", total: null,
    sections: [
      ...(bestRows.length ? [{ key: "best", label: `🔥 ขายดี ${thMonth(m.ym)} — รวม ${baht(m.sales)} · ${num(m.qty)} ชิ้น`, rows: bestRows }] : []),
      ...(deadRows.length ? [{ key: "dead", label: `💤 ไม่ขาย 1 เดือน — ${num(sum.skus)} SKU · ${num(sum.qty)} ชิ้น · ${baht(sum.value)} (ราคากลาง)${dead.length > deadRows.length ? ` · โชว์ ${num(deadRows.length)} ตัวแรก` : ""}`, rows: deadRows }] : []),
    ],
  };

  const STAT: Record<string, ReportStat> = {
    dead_skus: { label: "ไม่ขาย 1 เดือน (SKU)", value: sum.skus, hint: `${num(sum.models)} รุ่น`, tone: sum.skus ? "warn" : undefined },
    dead_qty: { label: "ชิ้นที่จม", value: sum.qty },
    dead_value: { label: "มูลค่าที่จม (ราคากลาง)", value: sum.value, display: baht(sum.value), tone: "danger" },
    best_sales: { label: `ยอดขาย ${thMonth(m.ym, "short")}`, value: m.sales, display: baht(m.sales), tone: "good", ...(change != null ? { hint: `${change >= 0 ? "+" : ""}${change}% จาก ${thMonth(m.prev.ym, "short")}` } : {}) },
    best_qty: { label: "ชิ้นที่ขายได้", value: m.qty, hint: `${num(m.orders)} ออเดอร์` },
  };
  const alerts: BuiltReport["alerts"] = [];
  if (d.unmatched_items > 0) alerts.push({ tone: "warn", text: `มีรายการขาย ${num(d.unmatched_items)} รายการที่ยังจับคู่ SKU ไม่ได้ — บางตัวที่ขึ้นว่าไม่ขายอาจขายไปแล้ว` });
  const lowBest = d.best.filter((b) => b.stock != null && b.stock <= 3);
  if (lowBest.length) alerts.push({ tone: "danger", text: `ขายดีแต่ใกล้หมด: ${lowBest.map((b) => `${b.code} เหลือ ${num(b.stock!)}`).join(" · ")}` });

  return {
    heading: `สินค้าจมทุน + ขายดี ${thMonth(m.ym)}`,
    subjectCore: `สินค้าจมทุน ${num(sum.skus)} SKU · ${baht(sum.value)} · ขายดี ${thMonth(m.ym, "short")}`,
    total: dead.length + d.best.length,
    shown: deadRows.length + bestRows.length,
    stats: opts.stats.map((k) => STAT[k]).filter(Boolean),
    showImages: fields.includes("img"),
    sections: [],
    table,
    spotlight: d.best.slice(0, 9).map((b, i) => ({ rank: i + 1, title: b.code ?? clip(b.name, 28), sub: clip(b.name, 40), value: `${num(b.qty)} ชิ้น · ${baht(b.sales)}`, imageUrl: img(b.image_key), link: null })),
    export: {
      filename: `สินค้าจมทุน-${m.ym}.xlsx`, sheet: m.ym,
      columns: [
        { key: "code", header: "รหัส" }, { key: "parent", header: "รุ่น" }, { key: "name", header: "สินค้า" }, { key: "qty", header: "คงเหลือ" },
        { key: "last", header: "ขายล่าสุด" }, { key: "idle", header: "ไม่ขายมา (วัน)" }, { key: "price", header: "ราคากลาง" }, { key: "value", header: "มูลค่า (ราคากลาง)" },
      ],
      rows: dead.map((r) => ({
        code: r.code, parent: r.parent_code, name: [r.name, r.color].filter(Boolean).join(" · "), qty: r.qty,
        last: r.last_sale_at ? r.last_sale_at.slice(0, 10) : "ไม่เคยขาย", idle: r.idle_days, price: r.list_price, value: r.value,
      })),
    },
    alerts,
    unit: "รายการ",
    viewAllLink: absoluteUrl(DEAD_STOCK_PATH),
    viewAllLabel: "ดูรายงานเต็ม + กรอกต้นทุนใน ERP",
    emptyText: "ไม่มีสินค้าจมทุนและยังไม่มียอดขายเดือนที่แล้ว",
    tokens: { "จำนวน": sum.skus, "มูลค่า": num(sum.value), "เดือน": thMonth(m.ym, "short"), "ยอดขาย": num(m.sales) },
    fieldFill: { img: dead.filter((r) => r.image_key).length, code: dead.length, name: dead.length, qty: dead.length, note: dead.length, amt: dead.filter((r) => r.value != null).length },
    overdue: 0,
  };
}

/** โหลดข้อมูลแล้วประกอบรายงาน · ขายดี = เดือนที่แล้ว (ส่งวันที่ 1) */
export async function deadStockMonthly(admin: Admin, _filters: EmailReportFilters, opts: ResolvedReportOptions): Promise<BuiltReport> {
  const thisMonth = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7);
  const d = await loadDeadStock(admin, { withCost: false, month: prevMonth(thisMonth) });
  return shapeDeadStock(d, opts);
}
