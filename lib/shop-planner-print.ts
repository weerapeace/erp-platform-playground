/**
 * 🛋️ แอปจัดร้าน รอบ 3 — ใบสรุปผัง · ภาพผัง 2D (SVG) · แผ่น Excel  (pure ไม่มี React)
 *   เจ้าของเลือก 2026-12-02: ข้อ 1 ภาพผัง 2D · 2 ภาพ 3D มุมที่เปิดอยู่ · 3 ตารางกระเป๋าบนชั้น · 5 Excel 2 แผ่น · 6 บันทึกรูปผัง PNG
 *   หน้าพิมพ์ = app/print/shop-planner (ตั้งค่า = ของกลาง lib/list-print + ListPrintPanel · JPG = SaveImageButton)
 *   ภาพผัง 2D = planSvg ตัวเดียว ใช้ทั้งในใบพิมพ์ และปุ่ม "บันทึกรูปผัง" (app/misc/shop-planner/plan-export)
 *   Excel = ของกลาง lib/export exportWorkbook (บันทึก audit การส่งออก)
 */
import { buildReportHtml, type ReportTemplate } from "@/lib/template";
import {
  LIST_GROUP_ROW, LIST_TOTAL_ROW, defaultListPrintSettings, escapeHtml as esc, fitListColumns, listPrintCss, listSummaryHtml, renderListTable, resolveListColumns, signatureHtml,
  type ListPrintColumn, type ListPrintPreset, type ListPrintSettings,
} from "@/lib/list-print";
import type { ExportSheet } from "@/lib/export";
import { CATALOG_BY_KEY, CATALOG_GROUPS, areaStats, itemBox, openingSpan, shelfLevels, type PlanData, type PlanItem, type Wall } from "@/lib/shop-planner";

// ─── ภาพผัง 2D (มองจากบน) ──────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{6}$/i;
/** สีเข้มขึ้นสำหรับเส้นขอบ */
function darker(hex: string, k = 0.6): string {
  if (!HEX.test(hex)) return "#64748b";
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, "0");
  return `#${c(16)}${c(8)}${c(0)}`;
}

/**
 * SVG ผังห้อง หน่วย ซม. (viewBox) — ผนัง (ข้ามด้านที่เอาออก) · ประตู/หน้าต่าง · ชิ้นทุกชิ้นตามสี + ชื่อ · ป้ายจำนวนกระเป๋า · ขนาดห้อง
 * widthPx = ความกว้างรูป (ใส่ตอนแปลงเป็น PNG) · ไม่ใส่ = ยืดตามกรอบ
 */
export function planSvg(p: PlanData, opts: { widthPx?: number } = {}): string {
  const { w, d } = p.room;
  const pad = Math.max(40, Math.round(Math.max(w, d) * 0.06));
  const vbW = w + pad * 2, vbH = d + pad * 2;
  const fs = Math.max(10, Math.round(Math.max(w, d) / 45));
  const open = new Set<Wall>(p.openWalls ?? []);
  const wallT = Math.max(6, Math.round(Math.max(w, d) / 120));
  const parts: string[] = [];
  parts.push(`<rect x="0" y="0" width="${w}" height="${d}" fill="#f8fafc" />`);
  // ตาราง 1 ม.
  for (let x = 100; x < w; x += 100) parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${d}" stroke="#e2e8f0" stroke-width="1" />`);
  for (let y = 100; y < d; y += 100) parts.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />`);
  const wallLine: Record<Wall, [number, number, number, number]> = { n: [0, 0, w, 0], s: [0, d, w, d], w: [0, 0, 0, d], e: [w, 0, w, d] };
  for (const k of ["n", "s", "w", "e"] as Wall[]) {
    const [x1, y1, x2, y2] = wallLine[k];
    parts.push(open.has(k)
      ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#94a3b8" stroke-width="2" stroke-dasharray="10 8" />`
      : `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#334155" stroke-width="${wallT}" stroke-linecap="square" />`);
  }
  for (const o of p.openings) {
    if (open.has(o.wall)) continue;
    const s = openingSpan(o, p.room);
    if (o.kind === "door") {
      parts.push(`<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#f8fafc" stroke-width="${wallT + 2}" />`);
      parts.push(`<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 4" />`);
      parts.push(`<text x="${(s.x1 + s.x2) / 2}" y="${(s.y1 + s.y2) / 2 + (o.wall === "s" ? -fs * 0.6 : o.wall === "n" ? fs * 1.3 : 0)}" text-anchor="middle" font-size="${fs * 0.9}" fill="#b45309">ประตู</text>`);
    } else {
      parts.push(`<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#bae6fd" stroke-width="${wallT}" />`);
      parts.push(`<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#0284c7" stroke-width="2" />`);
    }
  }
  // ของตั้งพื้นก่อน ของลอย/ติดเพดานทีหลัง (ทับด้านบน)
  const items = [...p.items].sort((a, b) => a.elev - b.elev);
  for (const it of items) {
    const b = itemBox(it);
    const bw = b.x2 - b.x1, bh = b.y2 - b.y1;
    const fill = HEX.test(it.color) ? it.color : "#cbd5e1";
    const floating = it.elev >= 60;
    parts.push(`<rect x="${b.x1}" y="${b.y1}" width="${bw}" height="${bh}" fill="${fill}" fill-opacity="${floating ? 0.35 : 0.85}" stroke="${darker(fill)}" stroke-width="2"${floating ? ` stroke-dasharray="6 4"` : ""} rx="2" />`);
    const label = it.name.length > 18 ? `${it.name.slice(0, 17)}…` : it.name;
    const tfs = Math.max(7, Math.min(fs, (bw / Math.max(3, label.length)) * 1.7, bh * 0.45));
    if (bw > 18 && bh > 10) parts.push(`<text x="${it.x}" y="${it.y + tfs * 0.35}" text-anchor="middle" font-size="${tfs.toFixed(1)}" fill="#0f172a">${esc(label)}</text>`);
    const n = it.goods?.length ?? 0;
    if (n) {
      const r = Math.max(8, fs * 0.75);
      parts.push(`<circle cx="${b.x2 - r * 0.4}" cy="${b.y1 + r * 0.4}" r="${r}" fill="#7c3aed" /><text x="${b.x2 - r * 0.4}" y="${b.y1 + r * 0.4 + r * 0.38}" text-anchor="middle" font-size="${(r * 1.05).toFixed(1)}" fill="#fff">${n}</text>`);
    }
  }
  // ขนาดห้อง
  parts.push(`<text x="${w / 2}" y="${-pad * 0.35}" text-anchor="middle" font-size="${fs}" fill="#475569">${w} ซม.</text>`);
  parts.push(`<text x="${-pad * 0.35}" y="${d / 2}" text-anchor="middle" font-size="${fs}" fill="#475569" transform="rotate(-90 ${-pad * 0.35} ${d / 2})">${d} ซม.</text>`);
  parts.push(`<text x="${w / 2}" y="${d + pad * 0.7}" text-anchor="middle" font-size="${fs * 0.85}" fill="#94a3b8">หน้าร้าน</text>`);
  const size = opts.widthPx ? ` width="${opts.widthPx}" height="${Math.round((opts.widthPx * vbH) / vbW)}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${vbW} ${vbH}"${size} font-family="Sarabun, Tahoma, sans-serif"><rect x="${-pad}" y="${-pad}" width="${vbW}" height="${vbH}" fill="#ffffff" />${parts.join("")}</svg>`;
}

// ─── แถวสรุป (ใช้ทั้งใบพิมพ์และ Excel) ─────────────────────────────────────

export type FurnitureRow = { key: string; cat: string; name: string; group: string; size: string; qty: number; unit: number; total: number };
export type GoodsRow = { key: string; code: string; name: string; img: string | null; size: string; est: boolean; qty: number; places: { name: string; qty: number }[] };

const GROUP_LABEL: Record<string, string> = Object.fromEntries(CATALOG_GROUPS.map((g) => [g.key, g.label]));

/** เฟอร์นิเจอร์รวมแถว ชื่อ+ขนาด+ราคา+ชนิด เดียวกัน · ไม่นับเสา/โครงสร้างที่ราคา 0 (แบบเดียวกับ planSummary) */
export function furnitureRows(p: PlanData): FurnitureRow[] {
  const map = new Map<string, FurnitureRow>();
  for (const it of p.items) {
    const c = CATALOG_BY_KEY[it.cat];
    if (c?.structural && !it.price) continue;
    const size = `${it.w}×${it.d}×${it.h}`;
    const key = `${it.cat}|${it.name}|${size}|${it.price}`;
    const row = map.get(key) ?? { key, cat: it.cat, name: it.name, group: GROUP_LABEL[c?.group ?? "structure"] ?? "อื่น ๆ", size, qty: 0, unit: it.price, total: 0 };
    row.qty += 1; row.total = row.qty * row.unit;
    map.set(key, row);
  }
  const order = CATALOG_GROUPS.map((g) => g.label);
  return [...map.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.name.localeCompare(b.name, "th"));
}

/** กระเป๋ารวมตามรุ่น + บอกว่าวางที่ชิ้นไหนกี่ใบ */
export function goodsRows(p: PlanData): GoodsRow[] {
  const map = new Map<string, GoodsRow>();
  for (const it of p.items) for (const g of it.goods ?? []) {
    const key = g.sid ?? g.pid ?? `${g.code}|${g.name}`;
    const row = map.get(key) ?? { key, code: g.code, name: g.name, img: g.img, size: `${g.L}×${g.H}×${g.T}`, est: false, qty: 0, places: [] };
    row.qty++; row.est ||= !!g.est;
    const pl = row.places.find((x) => x.name === it.name);
    if (pl) pl.qty++; else row.places.push({ name: it.name, qty: 1 });
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty || a.code.localeCompare(b.code));
}

export const placesText = (r: Pick<GoodsRow, "places">) => r.places.map((x) => `${x.name} ×${x.qty}`).join(", ");
const baht = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });

// ─── ใบพิมพ์ ───────────────────────────────────────────────────────────────

export const SHOP_PLAN_PRINT_TITLE = "สรุปผังร้าน";
export const SHOP_PLAN_PRINT_GROUPS = [{ value: "kind", label: "เฟอร์นิเจอร์ / กระเป๋า" }];
export const SHOP_PLAN_PRINT_SORTS = [{ value: "", label: "ตามหมวด (กระเป๋า: มากไปน้อย)" }, { value: "name", label: "ชื่อ ก-ฮ" }];

export function shopPlanPrintColumns(): ListPrintColumn[] {
  return [
    { key: "img", label: "รูป" },
    { key: "code", label: "รหัส", mono: true, widthMm: 24, minMm: 18 },
    { key: "name", label: "รายการ" },
    { key: "size", label: "ขนาด (ซม.)", widthMm: 26, minMm: 20 },
    { key: "place", label: "วางที่", widthMm: 34 },
    { key: "qty", label: "จำนวน", align: "right", widthMm: 14 },
    { key: "unit", label: "ราคา/ชิ้น", align: "right", widthMm: 20 },
    { key: "total", label: "ราคารวม", align: "right", widthMm: 22 },
    { key: "note", label: "หมายเหตุ", blank: "line", widthMm: 30 },
  ];
}
const ON_BY_DEFAULT = new Set(["img", "code", "name", "size", "place", "qty", "total"]);
export const shopPlanPrintDefaults = (): ListPrintSettings => defaultListPrintSettings(shopPlanPrintColumns(), {
  orientation: "portrait", image: "s", groupBy: "kind", pageBreakPerGroup: false, signature: true,
  columns: shopPlanPrintColumns().map((c) => ({ key: c.key, on: ON_BY_DEFAULT.has(c.key) })),
});
export const SHOP_PLAN_PRINT_PRESETS: ListPrintPreset[] = [
  { id: "shop-plan-default", name: "มีรูป + ภาพผัง (ค่าเริ่ม)", settings: { orientation: "portrait", image: "s", density: "normal" } },
  { id: "shop-plan-landscape", name: "แนวนอน ภาพผังใหญ่", settings: { orientation: "landscape", image: "s", density: "normal" } },
  { id: "shop-plan-compact", name: "กระชับ ไม่มีรูป (ประหยัดกระดาษ)", settings: { orientation: "portrait", image: "none", density: "compact", fontPx: 10 } },
];

export type ShopPlanPrintInput = {
  data: PlanData; name: string; branch?: string | null;
  settings: ListPrintSettings;
  /** ข้อ 1 ภาพผัง 2D · ข้อ 2 ภาพ 3D (dataURL จากหน้าผัง) · ข้อ 3 ตารางกระเป๋า */
  show2d: boolean; img3d: string | null; showGoods: boolean;
  /** รูปคลังเฟอร์นิเจอร์ (key → dataURL) */
  thumbs?: Record<string, string>;
  printedAt: string; origin: string;
  company?: { name: string; logo_key: string | null } | null;
};

export function buildShopPlanPrint(input: ShopPlanPrintInput): { html: string; title: string; groupCounts: number[] } {
  const { settings: s, origin, data } = input;
  const title = s.title.trim() || SHOP_PLAN_PRINT_TITLE;
  const cols = resolveListColumns(s, shopPlanPrintColumns());
  const byName = s.sortBy === "name";
  const thumb = (src: string | null) => (src ? `<img class="thumb" src="${esc(src)}" alt="" />` : `<span class="no-img">—</span>`);
  const r2 = (key: string | null) => (key ? `${origin}/api/r2-image?key=${encodeURIComponent(key)}&w=160` : null);

  const furn = furnitureRows(data);
  if (byName) furn.sort((a, b) => a.name.localeCompare(b.name, "th"));
  const goods = input.showGoods ? goodsRows(data) : [];
  if (byName) goods.sort((a, b) => a.name.localeCompare(b.name, "th"));
  const furnQty = furn.reduce((n, r) => n + r.qty, 0), furnTotal = furn.reduce((n, r) => n + r.total, 0);
  const goodsQty = goods.reduce((n, r) => n + r.qty, 0);

  const rows: Record<string, string>[] = [];
  const counts: number[] = [];
  rows.push({ [LIST_GROUP_ROW]: `เฟอร์นิเจอร์ (${furnQty.toLocaleString("th-TH")} ชิ้น)` });
  for (const r of furn) rows.push({
    img: thumb(input.thumbs?.[r.cat] ?? null), code: "", name: `${esc(r.name)} <span class="sub">· ${esc(r.group)}</span>`, size: esc(r.size), place: "",
    qty: String(r.qty), unit: r.unit ? baht(r.unit) : "-", total: r.total ? `<b>${baht(r.total)}</b>` : "-",
  });
  if (!furn.length) rows.push({ name: `<span class="sub">ยังไม่มีเฟอร์นิเจอร์ในผัง</span>` });
  rows.push({ [LIST_TOTAL_ROW]: `รวมเฟอร์นิเจอร์ ${furnQty.toLocaleString("th-TH")} ชิ้น · ประมาณ ${baht(furnTotal)} บาท` });
  counts.push(Math.max(1, furn.length) + 2);
  if (goods.length) {
    rows.push({ [LIST_GROUP_ROW]: `กระเป๋าบนชั้น (${goodsQty.toLocaleString("th-TH")} ใบ · ${goods.length.toLocaleString("th-TH")} รุ่น)` });
    for (const g of goods) rows.push({
      img: thumb(r2(g.img)), code: `<b class="mono">${esc(g.code)}</b>`, name: esc(g.name), size: `${g.est ? "≈" : ""}${esc(g.size)}`, place: esc(placesText(g)),
      qty: String(g.qty), unit: "", total: "",
    });
    rows.push({ [LIST_TOTAL_ROW]: `รวมกระเป๋า ${goodsQty.toLocaleString("th-TH")} ใบ${goods.some((g) => g.est) ? " · ≈ = ขนาดชั่วคราว (รุ่นนี้ยังไม่มีขนาดในข้อมูลสินค้า)" : ""}` });
    counts.push(goods.length + 2);
  }

  const area = areaStats(data);
  const summary = listSummaryHtml([
    { label: "ขนาดห้อง (ซม.)", value: esc(`${data.room.w}×${data.room.d}×${data.room.h}`) },
    { label: "พื้นที่", value: `${area.room} ตร.ม.` },
    { label: "ของตั้งพื้นกิน", value: `${area.pct}%` },
    { label: "เฟอร์นิเจอร์", value: `${furnQty.toLocaleString("th-TH")} ชิ้น` },
    { label: "ราคาประมาณ", value: `${baht(furnTotal)} บาท` },
    ...(goodsQty ? [{ label: "กระเป๋าบนชั้น", value: `${goodsQty.toLocaleString("th-TH")} ใบ` }] : []),
  ]);
  const pics = [
    input.show2d ? `<figure class="sp-fig">${planSvg(data)}<figcaption>ผังมองจากบน (ตารางละ 1 ม.)</figcaption></figure>` : "",
    input.img3d ? `<figure class="sp-fig"><img src="${esc(input.img3d)}" alt="" /><figcaption>ภาพ 3D</figcaption></figure>` : "",
  ].filter(Boolean);
  const picsHtml = pics.length ? `<div class="sp-pics${pics.length > 1 ? " two" : ""}">${pics.join("")}</div>` : "";

  let body = summary + picsHtml + renderListTable(fitListColumns(cols, s), rows);
  if (s.signature) body += signatureHtml(["ผู้จัดผัง", "ผู้อนุมัติ"]);
  const co = input.company;
  const coHtml = co ? `<div class="wb-co">${co.logo_key ? `<img class="wb-logo" src="${esc(`${origin}/api/r2-image?key=${encodeURIComponent(co.logo_key)}&w=300`)}" alt="" />` : ""}<div class="wb-co-name">${esc(co.name)}</div></div>` : "";
  const sub = [input.name, input.branch].filter(Boolean).join(" · ");
  const header = `<div class="wb-head"><div>${coHtml}<div class="wb-title">${esc(title)}</div><div class="wb-sub">${esc(sub)}</div></div>`
    + `<div class="wb-no">พิมพ์ ${esc(input.printedAt)}</div></div>`;
  const tpl: ReportTemplate = {
    paper_size: s.paper, orientation: s.orientation,
    header_html: "{{{header}}}", body_html: "{{{body}}}", footer_html: "",
    custom_css: SHOP_PLAN_CSS + listPrintCss(s),
  };
  return { html: buildReportHtml(tpl, { header, body }, `${title} ${input.name} ${input.printedAt.replace(/\//g, "-")}`), title, groupCounts: counts };
}

const SHOP_PLAN_CSS = `
.doc { color: #111827; }
.wb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 4mm; border-bottom: 2px solid #111827; padding-bottom: 3mm; margin-bottom: 3mm; }
.wb-title { font-weight: 800; }
.wb-sub { font-size: 10px; color: #6b7280; margin-top: 1mm; }
.wb-no { text-align: right; font-size: 10px; color: #6b7280; white-space: nowrap; line-height: 1.8; }
.wb-t { width: 100%; border-collapse: collapse; }
.wb-t th, .wb-t td { border: 1px solid #cbd5e1; vertical-align: top; }
.wb-t th { background: #f1f5f9; font-weight: 700; text-align: left; }
.wb-t .mono { font-family: ui-monospace, monospace; }
.wb-t .sub { font-size: 0.9em; color: #64748b; }
.wb-t td.r, .wb-t th.r { text-align: right; }
td.img, th.img { text-align: center; }
.thumb { object-fit: contain; border: 1px solid #e2e8f0; border-radius: 3px; display: block; margin: 0 auto; background: #fff; }
.no-img { color: #cbd5e1; }
.sp-pics { display: grid; grid-template-columns: 1fr; gap: 3mm; margin: 0 0 4mm; break-inside: avoid; page-break-inside: avoid; }
.sp-pics.two { grid-template-columns: 1fr 1fr; }
.sp-fig { margin: 0; border: 1px solid #cbd5e1; border-radius: 1.5mm; padding: 1.5mm; text-align: center; }
.sp-fig svg, .sp-fig img { width: 100%; height: auto; max-height: 120mm; object-fit: contain; display: block; }
.sp-fig figcaption { font-size: 9px; color: #64748b; margin-top: 1mm; }
`;

// ─── Excel 2 แผ่น ──────────────────────────────────────────────────────────

const ROT_TEXT = (r: number) => `${((r % 360) + 360) % 360}°`;
function levelLabel(it: PlanItem, level: number): string {
  return shelfLevels(it).find((l) => l.index === level)?.label ?? `ชั้น ${level + 1}`;
}

/** แผ่น "เฟอร์นิเจอร์" (ทีละชิ้น พร้อมตำแหน่ง) + แผ่น "กระเป๋าบนชั้น" (ทีละใบ) — ตัวเลขเป็น number เปิดแล้วรวม/กรองต่อได้ */
export function shopPlanExcelSheets(p: PlanData): ExportSheet[] {
  const furniture = p.items.map((it, i) => ({
    no: i + 1, name: it.name, group: GROUP_LABEL[CATALOG_BY_KEY[it.cat]?.group ?? "structure"] ?? "อื่น ๆ",
    w: it.w, d: it.d, h: it.h, elev: it.elev, x: Math.round(it.x), y: Math.round(it.y), rot: ROT_TEXT(it.rot),
    color: it.color, price: it.price, bags: it.goods?.length ?? 0, model: it.model?.name ?? "", note: it.note ?? "",
  }));
  const bags = p.items.flatMap((it) => (it.goods ?? []).map((g) => ({
    code: g.code, name: g.name, place: it.name, level: levelLabel(it, g.level),
    L: g.L, H: g.H, T: g.T, face: g.face === "front" ? "หันหน้า" : "หันข้าง", x: Math.round(g.x), est: g.est ? "ใช่" : "",
  })));
  return [
    {
      name: "เฟอร์นิเจอร์", rows: furniture,
      columns: [
        { key: "no", header: "ลำดับ", width: 7 }, { key: "name", header: "รายการ", width: 28 }, { key: "group", header: "หมวด", width: 16 },
        { key: "w", header: "กว้าง (ซม.)" }, { key: "d", header: "ลึก (ซม.)" }, { key: "h", header: "สูง (ซม.)" }, { key: "elev", header: "สูงจากพื้น (ซม.)" },
        { key: "x", header: "ตำแหน่งจากผนังซ้าย (ซม.)", width: 22 }, { key: "y", header: "ตำแหน่งจากผนังบน (ซม.)", width: 22 }, { key: "rot", header: "หมุน", width: 8 },
        { key: "color", header: "สี", width: 10 }, { key: "price", header: "ราคา (บาท)" }, { key: "bags", header: "กระเป๋าบนชิ้นนี้ (ใบ)", width: 18 },
        { key: "model", header: "โมเดล 3D", width: 20 }, { key: "note", header: "หมายเหตุ", width: 30 },
      ],
    },
    {
      name: "กระเป๋าบนชั้น", rows: bags,
      columns: [
        { key: "code", header: "รหัสรุ่น", width: 14 }, { key: "name", header: "ชื่อรุ่น", width: 34 }, { key: "place", header: "วางที่", width: 24 }, { key: "level", header: "ชั้น", width: 12 },
        { key: "L", header: "ยาว (ซม.)" }, { key: "H", header: "สูง (ซม.)" }, { key: "T", header: "หนา (ซม.)" }, { key: "face", header: "หัน", width: 10 },
        { key: "x", header: "กลางใบห่างขอบซ้าย (ซม.)", width: 22 }, { key: "est", header: "ขนาดชั่วคราว", width: 12 },
      ],
    },
  ];
}
