/**
 * 🖨 งานพิมพ์ของศูนย์ออเดอร์แพลตฟอร์ม (เฟส A3 · 2026-11-10) — pure ไม่มี React · มีเทสต์
 *
 *   ใบหยิบรวม (pick)  = รวมสินค้าทุกออเดอร์ที่เลือกเป็นรหัสละบรรทัด → หยิบทีเดียว · ตั้งค่าหน้าพิมพ์ด้วยของกลาง lib/list-print (ListPrintPanel)
 *   ใบแพ็ก (pack)      = ออเดอร์ละกล่อง 2 ใบ/แผ่น A4 · ช่องติ๊กต่อรายการ · บาร์โค้ดเลขออเดอร์ (หน้าเว็บสร้าง SVG ส่งมา)
 *   ใบปะหน้า (label)   = ของจริงต้องใช้ไฟล์ของ Shopee (มีเลขพัสดุ/บาร์โค้ดขนส่ง) — ดึงได้หลังเชื่อม Shopee (เฟส B)
 *                        โหมดทดลอง = ใบตัวอย่าง 100×150 มม. จัดวางตามใบจริงของ Shopee/TikTok/Lazada + ลายน้ำ "จำลอง ห้ามใช้ส่งจริง" (2026-12-01)
 * หน้าพิมพ์: app/print/platform-orders
 */
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, renderListTable, resolveListColumns, signatureHtml,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";

export type PrintOrderItem = { sku_code: string | null; name: string | null; variant?: string | null; qty: number; /** รูปสินค้า (คีย์ R2) — ใบหยิบรวมโชว์ได้ (ตั้งค่า › รูปสินค้า) */ image_key?: string | null };
export type PrintOrder = {
  id: string; order_no: string | null; customer_name: string | null; ordered_at: string | null; ship_by_at: string | null;
  carrier: string | null; tracking_no: string | null; note?: string | null; items: PrintOrderItem[];
  recipient?: { name: string; phone: string; address: string } | null;
  /** ยอดเก็บเงินปลายทาง (ใบตัวอย่างโชว์กล่อง COD) */
  cod_amount?: number | null;
};
export type PickRow = { key: string; sku: string; name: string; variant: string; qty: number; orders: string[]; image_key: string | null };

const dateTh = (iso: string | null | undefined) => {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }) : "";
};

/** รวมรายการทุกออเดอร์ → รหัส(+ตัวเลือก)ละบรรทัด · ไม่มีรหัส = ใช้ชื่อ */
export function pickRows(orders: PrintOrder[]): PickRow[] {
  const m = new Map<string, PickRow>();
  for (const o of orders) for (const it of o.items) {
    const sku = (it.sku_code ?? "").trim();
    const variant = (it.variant ?? "").trim();
    const name = (it.name ?? "").trim() || sku || "สินค้า";
    const key = `${sku || name}|${variant}`;
    const row = m.get(key) ?? { key, sku, name, variant, qty: 0, orders: [], image_key: null };
    if (!row.image_key && it.image_key) row.image_key = it.image_key;
    row.qty += Number(it.qty) || 0;
    const no = o.order_no ?? o.id;
    if (!row.orders.includes(no)) row.orders.push(no);
    m.set(key, row);
  }
  return [...m.values()];
}

export function pickColumns(): ListPrintColumn[] {
  return [
    { key: "done", label: "หยิบแล้ว", blank: "box", widthMm: 13, align: "center" },
    { key: "img", label: "รูป" },
    { key: "sku", label: "รหัส", mono: true, widthMm: 30, minMm: 20 },
    { key: "name", label: "สินค้า" },
    { key: "variant", label: "ตัวเลือก", widthMm: 28, minMm: 16 },
    { key: "qty", label: "จำนวน", widthMm: 16, align: "right" },
    { key: "orders", label: "ออเดอร์", widthMm: 46, minMm: 24 },
  ];
}
export const PICK_TITLE = "ใบหยิบสินค้ารวม (ออเดอร์ออนไลน์)";
export const PICK_SORTS = [{ value: "", label: "รหัสสินค้า" }, { value: "qty", label: "จำนวนมากก่อน" }, { value: "name", label: "ชื่อสินค้า" }];
export const PICK_GROUPS = [{ value: "", label: "ไม่จัดกลุ่ม" }];
export const pickDefaults = (): ListPrintSettings => defaultListPrintSettings(pickColumns(), {
  orientation: "portrait", image: "none", density: "normal", signature: true,
  columns: pickColumns().map((c) => ({ key: c.key, on: true })),
});
export const PICK_PRESETS: ListPrintPreset[] = [
  { id: "pick-normal", name: "ปกติ (ค่าเริ่ม)", settings: { orientation: "portrait", density: "normal" } },
  { id: "pick-big", name: "ตัวใหญ่ อ่านง่ายหน้าชั้นวาง", settings: { orientation: "portrait", density: "airy", fontPx: 14 } },
];

export function buildPickPrint(input: {
  orders: PrintOrder[]; settings: ListPrintSettings; printedAt: string; shop: string;
  company?: { name: string; logo_key: string | null } | null; origin?: string;
}): { html: string; title: string; groupCounts: number[]; lines: number; pieces: number } {
  const s = input.settings;
  const title = s.title.trim() || PICK_TITLE;
  const rows = pickRows(input.orders);
  const sorted = [...rows].sort((a, b) =>
    s.sortBy === "qty" ? b.qty - a.qty || a.sku.localeCompare(b.sku)
    : s.sortBy === "name" ? a.name.localeCompare(b.name, "th") || a.sku.localeCompare(b.sku)
    : (a.sku || a.name).localeCompare(b.sku || b.name));
  const cols = fitListColumns(resolveListColumns(s, pickColumns()), s);
  const pieces = rows.reduce((a, r) => a + r.qty, 0);
  const table = renderListTable(cols, sorted.map((r) => ({
    img: r.image_key && input.origin ? `<img class="thumb" src="${esc(`${input.origin}/api/r2-image?key=${encodeURIComponent(r.image_key)}&w=200`)}" alt="" />` : `<span class="no-img">—</span>`,
    sku: r.sku ? `<b class="mono">${esc(r.sku)}</b>` : `<span class="no-img">—</span>`,
    name: esc(r.name), variant: esc(r.variant), qty: `<b class="pk-q">${r.qty.toLocaleString("th-TH")}</b>`,
    orders: `<span class="sub">${esc(r.orders.join(", "))}</span>`,
  })), { label: "รวม", cells: { qty: `<b class="pk-q">${pieces.toLocaleString("th-TH")}</b>` } });
  const body = (rows.length ? table : `<div class="wb-empty">ไม่มีรายการ</div>`) + (s.signature ? signatureHtml(["ผู้หยิบ", "ผู้ตรวจ"]) : "");
  const co = input.company;
  const coHtml = co ? `<div class="wb-co">${co.logo_key && input.origin ? `<img class="wb-logo" src="${esc(`${input.origin}/api/r2-image?key=${encodeURIComponent(co.logo_key)}&w=300`)}" alt="" />` : ""}<div class="wb-co-name">${esc(co.name)}</div></div>` : "";
  const sub = `${input.shop} · ${input.orders.length.toLocaleString("th-TH")} ออเดอร์ · ${rows.length.toLocaleString("th-TH")} รายการ · ${pieces.toLocaleString("th-TH")} ชิ้น`;
  const header = `<div class="wb-head"><div>${coHtml}<div class="wb-title">${esc(title)}</div><div class="wb-sub">${esc(sub)}</div></div><div class="wb-no">พิมพ์ ${esc(input.printedAt)}</div></div>`;
  const tpl: ReportTemplate = { paper_size: s.paper, orientation: s.orientation, header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "", custom_css: PICK_CSS + listPrintCss(s) };
  return { html: buildReportHtml(tpl, { header, body }, `${title} ${input.printedAt.replace(/\//g, "-")}`), title, groupCounts: [rows.length + 1], lines: rows.length, pieces };
}

const PICK_CSS = `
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
.pk-q { font-size: 1.15em; }
.no-img { color: #cbd5e1; }
.wb-empty { padding: 10mm 0; text-align: center; color: #94a3b8; }
`;

const PAGE_CSS = `*{box-sizing:border-box}body{margin:0;font-family:"Sarabun","Noto Sans Thai",sans-serif;color:#111}`;

/** ใบแพ็ก: ออเดอร์ละใบ 2 ใบ/แผ่น A4 (มีเส้นตัด) · barcodes = SVG ต่อเลขออเดอร์ */
export function packSlipsHtml(orders: PrintOrder[], opts: { shop: string; barcodes?: Record<string, string>; title?: string }): string {
  const bc = opts.barcodes ?? {};
  const slip = (o: PrintOrder) => {
    const no = o.order_no ?? o.id;
    const pcs = o.items.reduce((a, i) => a + (Number(i.qty) || 0), 0);
    return `<section class="slip">
      <div class="hd"><div><div class="t">ใบแพ็กสินค้า</div><div class="s">${esc(opts.shop)}</div></div><div class="bc">${bc[no] ?? ""}<div class="no">${esc(no)}</div></div></div>
      <div class="meta">ผู้ซื้อ <b>${esc(o.customer_name ?? "—")}</b>${o.ship_by_at ? ` · ส่งภายใน <b>${esc(dateTh(o.ship_by_at))}</b>` : ""}${o.tracking_no ? ` · พัสดุ ${esc(o.tracking_no)}` : ""}</div>
      <table><thead><tr><th style="width:9mm">✓</th><th style="width:30mm">รหัส</th><th>สินค้า</th><th style="width:16mm;text-align:right">จำนวน</th></tr></thead><tbody>
      ${o.items.map((i) => `<tr><td><span class="box"></span></td><td class="mono">${esc(i.sku_code ?? "")}</td><td>${esc(i.name ?? "")}${i.variant ? ` <span class="v">(${esc(i.variant)})</span>` : ""}</td><td style="text-align:right"><b>${Number(i.qty) || 0}</b></td></tr>`).join("")}
      </tbody></table>
      <div class="sum">รวม ${pcs} ชิ้น</div>
      ${o.note ? `<div class="note">หมายเหตุผู้ซื้อ: ${esc(o.note)}</div>` : ""}
      <div class="sign">ผู้แพ็ก ________________ &nbsp; วันที่ ____________</div>
    </section>`;
  };
  const pages: string[] = [];
  for (let i = 0; i < orders.length; i += 2) pages.push(`<div class="page">${orders.slice(i, i + 2).map(slip).join("")}</div>`);
  const css = `${PAGE_CSS}@page{size:A4;margin:8mm}.page{page-break-after:always;break-after:page;display:flex;flex-direction:column;gap:6mm}.page:last-child{page-break-after:auto;break-after:auto}
.slip{height:136mm;border:1.5px solid #111;border-radius:2mm;padding:4mm;display:flex;flex-direction:column;gap:2mm;overflow:hidden}
.slip+.slip{border-top-style:dashed}.hd{display:flex;justify-content:space-between;align-items:flex-start;gap:4mm}.t{font-size:15pt;font-weight:700}.s{font-size:10pt;color:#555}
.bc{text-align:right}.bc svg{height:11mm;max-width:60mm}.no{font-family:monospace;font-size:11pt}.meta{font-size:10.5pt}
table{width:100%;border-collapse:collapse;font-size:11pt}th,td{border-bottom:1px solid #ccc;padding:1.3mm 1mm;text-align:left;vertical-align:top}th{font-size:9.5pt;color:#555}
.mono{font-family:monospace}.box{display:inline-block;width:4mm;height:4mm;border:1.5px solid #333}.v{color:#555}.sum{font-size:10pt;color:#444}.note{font-size:10pt;border:1px solid #999;padding:1.5mm;border-radius:1mm}
.sign{margin-top:auto;font-size:10pt;color:#444}`;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(opts.title ?? "ใบแพ็กสินค้า")}</title><style>${css}</style></head><body>${pages.join("") || "<p>ไม่มีออเดอร์</p>"}</body></html>`;
}

/** ใบปะหน้าของการจองขนส่งแบบจำลอง (ศูนย์ออเดอร์ › จัดส่ง ขั้น 1) 100×150 มม. — ที่อยู่/เลขพัสดุจริงของออเดอร์ แต่ลายน้ำ "จำลอง" ห้ามใช้ส่ง */
export type ShipSimLabel = { orderNo: string; name: string; tel: string; address: string; courier: string; tracking: string; cod: number };
export function shippingSimLabelsHtml(list: ShipSimLabel[], opts: { sender: string; barcodes?: Record<string, string> }): string {
  const bc = opts.barcodes ?? {};
  const label = (s: ShipSimLabel) => `<section class="lb"><div class="wm">จำลอง · ห้ามใช้ส่งจริง</div>
      <div class="c">${esc(s.courier)}</div>
      <div class="tr">${esc(s.tracking)}</div>
      <div class="to"><b>ผู้รับ</b> ${esc(s.name)}${s.tel ? ` · ${esc(s.tel)}` : ""}<br>${esc(s.address)}</div>
      ${s.cod > 0 ? `<div class="cod">เก็บเงินปลายทาง ฿${esc(s.cod.toLocaleString("th-TH"))}</div>` : ""}
      <div class="from"><b>ผู้ส่ง</b> ${esc(opts.sender)}</div>
      <div class="ref">${bc[s.tracking] ?? ""}<div>ออเดอร์ ${esc(s.orderNo)}</div></div>
    </section>`;
  const css = `${PAGE_CSS}@page{size:100mm 150mm;margin:0}
.lb{position:relative;width:100mm;height:150mm;padding:6mm;border:1px dashed #999;page-break-after:always;break-after:page;overflow:hidden;display:flex;flex-direction:column;gap:3mm}
.lb:last-child{page-break-after:auto;break-after:auto}
.wm{position:absolute;top:62mm;left:-12mm;right:-12mm;transform:rotate(-25deg);text-align:center;font-size:22px;font-weight:700;color:rgba(220,38,38,.38)}
.c{font-size:15px;font-weight:700}.tr{font-family:monospace;font-size:19px;letter-spacing:1px;border:2px solid #111;padding:2mm;text-align:center}
.to{font-size:13.5px;line-height:1.5;flex:1}.cod{font-size:17px;font-weight:800;border:2px solid #111;padding:1.5mm;text-align:center}
.from{font-size:11px;color:#444;border-top:1px dashed #999;padding-top:2mm}.ref{font-size:11px;color:#444}.ref svg{height:10mm;max-width:80mm;display:block}`;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบปะหน้า (จองจำลอง)</title><style>${css}</style></head><body>${list.map(label).join("") || "<p>ไม่มีออเดอร์ที่จองขนส่ง</p>"}</body></html>`;
}

/** หน้าตาใบตัวอย่าง (โหมดทดลอง) — จัดวางตามใบจริงของแต่ละร้าน (เจ้าของ 2026-12-01 ข้อ 4) · ใบจริงใช้ไฟล์ PDF ของร้านเสมอ */
export type DemoLabelStyle = "shopee" | "tiktok" | "lazada";
export const DEMO_LABEL_STYLES: { value: DemoLabelStyle; label: string; brand: string; color: string; carrier: string }[] = [
  { value: "shopee", label: "Shopee", brand: "Shopee", color: "#ee4d2d", carrier: "SPX Express" },
  { value: "tiktok", label: "TikTok", brand: "TikTok Shop", color: "#111111", carrier: "J&T Express" },
  { value: "lazada", label: "Lazada", brand: "Lazada", color: "#0f146d", carrier: "LEX TH" },
];
/** เลขพัสดุของใบตัวอย่าง (ใช้ทั้งในใบ และให้หน้าเว็บสร้างบาร์โค้ด) */
export const demoTrackingOf = (o: Pick<PrintOrder, "tracking_no">, i: number) => o.tracking_no ?? `TH24DEMO${String(i + 1).padStart(4, "0")}`;
/** รหัสคัดแยกตัวอย่าง (ใบจริงร้านพิมพ์ให้) — เอาจากรหัสไปรษณีย์ในที่อยู่ */
export function demoSortCode(address: string, i: number): string {
  const zip = address.match(/\b(\d{5})\b/)?.[1];
  if (!zip) return `TH-${String(i + 1).padStart(2, "0")}`;
  return `${zip.startsWith("10") || zip.startsWith("11") || zip.startsWith("12") ? "BKK" : "UPC"}-${zip.slice(0, 2)} ${zip.slice(3)}`;
}

/** ใบปะหน้าตัวอย่าง (โหมดทดลอง) 100×150 มม. — จัดวางเหมือนใบจริงของร้าน แต่ลายน้ำชัด ห้ามใช้ส่งจริง
 *  barcodes = SVG บาร์โค้ดต่อเลขพัสดุ/เลขออเดอร์ · qrs = SVG QR ต่อเลขออเดอร์ (หน้าเว็บสร้างให้ สแกนได้จริง) */
export function demoLabelsHtml(orders: PrintOrder[], opts: { shop: string; barcodes?: Record<string, string>; qrs?: Record<string, string>; style?: DemoLabelStyle }): string {
  const bc = opts.barcodes ?? {};
  const qr = opts.qrs ?? {};
  const st = DEMO_LABEL_STYLES.find((s) => s.value === opts.style) ?? DEMO_LABEL_STYLES[0];
  const MAX_ITEMS = 5;
  const label = (o: PrintOrder, i: number) => {
    const no = o.order_no ?? o.id;
    const trk = demoTrackingOf(o, i);
    const r = o.recipient ?? { name: o.customer_name ?? "—", phone: "", address: "" };
    const pcs = o.items.reduce((a, it) => a + (Number(it.qty) || 0), 0);
    const cod = Number(o.cod_amount) || 0;
    const carrier = st.value === "shopee" ? o.carrier ?? st.carrier : st.carrier;
    const codBox = `<div class="cod${cod > 0 ? " on" : ""}">${cod > 0 ? `เก็บเงินปลายทาง<b>฿${esc(cod.toLocaleString("th-TH"))}</b>` : `<b>ไม่ต้องเก็บเงิน</b>`}</div>`;
    const items = `<div class="it"><b>รายการสินค้า</b> (${pcs} ชิ้น)${o.items.slice(0, MAX_ITEMS).map((it) =>
      `<div class="il"><span class="mono">${esc(it.sku_code ?? "")}</span> ${esc(it.name ?? "")}${it.variant ? ` (${esc(it.variant)})` : ""} <b>× ${Number(it.qty) || 0}</b></div>`).join("")}${o.items.length > MAX_ITEMS ? `<div class="il">และอีก ${o.items.length - MAX_ITEMS} รายการ</div>` : ""}</div>`;
    const to = `<div class="row to"><b>ผู้รับ</b> ${esc(r.name)}${r.phone ? ` · ${esc(r.phone)}` : ""}<br>${esc(r.address)}</div>`;
    const from = `<div class="row from"><b>ผู้ส่ง</b> ${esc(opts.shop)}<br><span class="mut">ที่อยู่ร้านตามที่ตั้งใน Seller Centre</span></div>`;
    const trkRow = `<div class="row trk"><div class="bcd">${bc[trk] ?? ""}</div><div class="tn">${esc(trk)}</div></div>`;
    const ord = `<div class="row ord"><div class="qr">${qr[no] ?? ""}</div><div>ออเดอร์ <b>${esc(no)}</b>${o.ship_by_at ? `<br>ส่งภายใน ${esc(dateTh(o.ship_by_at))}` : ""}</div></div>`;
    const head = `<div class="row hd"><b class="br" style="color:${st.color}">${esc(st.brand)}</b><b>${esc(carrier)}</b></div>`;
    const sort = `<div class="row sc"><div class="sort">${esc(demoSortCode(r.address, i))}</div>${codBox}</div>`;
    const body = st.value === "tiktok"
      ? `${head}${trkRow}${to}${sort}${items}${from}${ord}`
      : st.value === "lazada"
        ? `${head}${trkRow}${to}${from}${sort}${items}${ord}`
        : `${head}${trkRow}${sort}${to}${from}${ord}${items}`;
    return `<section class="lb"><div class="wm">จำลอง · ห้ามใช้ส่งจริง</div>${body}</section>`;
  };
  const css = `${PAGE_CSS}@page{size:100mm 150mm;margin:0}
.lb{position:relative;width:100mm;height:150mm;padding:3mm;page-break-after:always;break-after:page;overflow:hidden;display:flex;flex-direction:column}
.lb:last-child{page-break-after:auto;break-after:auto}
.lb>.row,.lb>.it{border:1px solid #111;border-top:none;padding:1.6mm 2mm}.lb>.hd{border-top:1px solid #111}
.wm{position:absolute;top:66mm;left:-12mm;right:-12mm;transform:rotate(-25deg);text-align:center;font-size:22px;font-weight:700;color:rgba(220,38,38,.38);z-index:2;pointer-events:none}
.hd{display:flex;justify-content:space-between;align-items:center;font-size:13px}.br{font-size:16px}
.trk{text-align:center}.bcd svg{height:13mm;width:100%;max-width:86mm;display:block;margin:0 auto}.tn{font-family:monospace;font-size:16px;letter-spacing:1px;margin-top:.5mm}
.sc{display:flex;gap:2mm}.sort{flex:1;border:2px solid #111;text-align:center;font-size:22px;font-weight:800;line-height:1.3}
.cod{flex:1;border:2px solid #111;text-align:center;font-size:11px;display:flex;flex-direction:column;justify-content:center}.cod b{font-size:13px}.cod.on b{font-size:17px}
.to{font-size:14px;line-height:1.45}.from{font-size:11px;line-height:1.4}.mut{color:#666}
.ord{display:flex;gap:2.5mm;align-items:center;font-size:11px}.qr{width:17mm;height:17mm;flex:none}.qr svg{width:17mm;height:17mm;display:block}
.it{font-size:12px;line-height:1.4;flex:1;overflow:hidden}.il{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mono{font-family:monospace}`;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบปะหน้า (ตัวอย่าง ${esc(st.label)})</title><style>${css}</style></head><body>${orders.map(label).join("") || "<p>ไม่มีออเดอร์</p>"}</body></html>`;
}
