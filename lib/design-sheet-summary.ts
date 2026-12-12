/**
 * 📋 สรุปงาน (ใบงานออกแบบ) — ของกลาง · ฟังก์ชันล้วน (ใช้ได้ทั้งหน้าจอและ API)
 * ชนิดข้อมูล · คอลัมน์ที่เลือกโชว์ได้ · ตรวจค่าก่อนบันทึก · แตก "1 ใบงาน → หลายแถวตามรูป" · หน้าตาสรุป (HTML ชุดเดียว)
 * หน้าตาเดียวใช้ทั้ง: ตัวอย่างบนจอ (iframe) · พิมพ์/PDF · แปลงเป็นรูป (lib/html-to-png) — แก้ที่นี่เปลี่ยนทุกที่
 * ฉบับลูกค้า: ตัดคอลัมน์ภายในอัตโนมัติ (ไม่ขยับกี่วัน / โน้ตภายใน / รายละเอียด) · ไม่มีต้นทุนในสรุปนี้เลย
 * 🧾 รายการที่เสนอ (เจ้าของขอ 2026-12-11): จากรอบเสนอราคาของใบงาน (design_sheet_quotes) — ชื่อ × จำนวน (มีจำนวนค่อยโชว์)
 *   · เลือกครั้งที่ได้ (ไม่เลือก = ครั้งล่าสุด) · แก้ชื่อ/จำนวน/ซ่อนบรรทัด เฉพาะในสรุปนี้ (item.quote.edits) ใบเสนอราคาจริงไม่เปลี่ยน
 *   · ราคาเสนอ: ฉบับภายใน = คอลัมน์ "quote_price" · ฉบับลูกค้า = ต้องติ๊ก "quote_price_customer" แยกต่างหาก (ค่าเริ่มต้นไม่โชว์)
 *   · ต้นทุน (design_sheet_quotes.price) ไม่เคยเข้ามาในไฟล์นี้ · คนไม่มีสิทธิ์ดูราคา → ผู้เรียกส่ง price = null มา
 * doc: docs/design-sheet-summary.md
 */

export type SummaryAudience = "internal" | "customer";

export type SummaryItem = {
  sheet_id: string;
  /** รูปที่เลือก (ลิงก์ในระบบ /api/r2-image?key=…) เรียงตามลำดับที่กดเลือก */
  images: string[];
  /** true = แยก 1 แถวต่อรูป (เช่น กระเป๋า 3 ใบในงานเดียว) */
  split: boolean;
  /** ชื่อสินค้าที่แก้เฉพาะในสรุปนี้ (ไม่เปลี่ยนชื่อใบงานจริง) · ไม่มี = ใช้ชื่อใบงาน · split = ชื่อหลักหน้าชื่อชิ้น */
  title?: string;
  /** ชื่อที่โชว์ — split: ต่อรูป · ไม่ split: [0] = ชื่อแทนชื่อใบงาน (ว่าง = ใช้ชื่อใบงาน) */
  labels: string[];
  /** หมายเหตุ (โชว์ได้ทั้ง 2 ฉบับ) — split: ต่อรูป · ไม่ split: [0] */
  notes: string[];
  /** 🧾 รายการที่เสนอ — เลือกครั้งที่ + แก้/ซ่อนบรรทัด เฉพาะในสรุปนี้ (ไม่มี = ครั้งล่าสุด ไม่แก้) */
  quote?: SummaryQuotePick;
};

export type SummaryQuoteEdit = { label?: string; qty?: number | null; hidden?: boolean };
export type SummaryQuotePick = { batch?: number; edits?: Record<string, SummaryQuoteEdit> };

/** 1 บรรทัดรายการที่เสนอ · key = round (หรือ round:ลำดับสี) คงที่ใช้ผูกการแก้ · price = ราคาเสนอ/ชิ้น (null = ไม่มี/ไม่มีสิทธิ์) */
export type SummaryQuoteLine = { key: string; label: string; qty: number | null; price: number | null };
/** 1 "ครั้งที่" เสนอราคาของใบงาน */
export type SummaryQuoteBatch = { batch: number; status: string; date: string | null; lines: SummaryQuoteLine[] };
/** แถวรอบเสนอราคาดิบ (เฉพาะช่องที่ใช้ — ไม่มีต้นทุน) */
export type RawSheetQuoteRow = {
  round: number; batch: number | null; parent_code: string | null; qty: number | string | null;
  offered_price: number | string | null; status: string | null; quote_date: string | null;
  colors?: { name?: string | null; qty?: number | null; delta?: number | null }[] | null;
};

export type SummaryDoc = {
  title: string;
  audience: SummaryAudience;
  columns: string[];
  items: SummaryItem[];
  note: string;
};

export type SavedSummary = SummaryDoc & {
  id: string;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
};

export type SummaryListItem = { id: string; title: string; audience: SummaryAudience; item_count: number; updated_at: string; created_by_name: string | null };

/** ข้อมูลใบงานที่ใช้วาดสรุป (ดึงสดตอนเปิด) */
export type SummarySheetInfo = {
  id: string; code: string; name: string;
  brand_name: string | null; brand_color: string | null;
  status: string; status_label: string; status_color: string; closed: boolean;
  deadline: string | null; updated_at: string;
  note: string | null; detail_excerpt: string | null;
  /** 🧾 รอบเสนอราคา (เรียงครั้งที่น้อย→มาก) · ไม่มี = ยังไม่โหลด/ไม่มีการเสนอ */
  quotes?: SummaryQuoteBatch[];
};

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** แถวรอบเสนอราคา → ครั้งที่ + บรรทัด (ใช้ทั้งหน้าจอและเซิร์ฟเวอร์) · withPrice=false = ตัดราคาทิ้ง (คนไม่มีสิทธิ์ดูราคา)
 *  บรรทัด: ไม่แยกสี = ชื่อไซส์ (ว่าง = ชื่อใบงาน) × จำนวนของช่อง · แยกสี = 1 สี 1 บรรทัด "ไซส์ — สี" × จำนวนของสี (ราคา = ช่อง + delta) */
export function buildQuoteBatches(rows: RawSheetQuoteRow[], sheetName: string, withPrice: boolean): SummaryQuoteBatch[] {
  const byBatch = new Map<number, SummaryQuoteBatch>();
  for (const r of [...rows].sort((a, b) => a.round - b.round)) {
    const b = r.batch ?? r.round;
    const g = byBatch.get(b) ?? byBatch.set(b, { batch: b, status: r.status ?? "pending", date: r.quote_date ?? null, lines: [] }).get(b)!;
    const base = (r.parent_code ?? "").trim();
    const price = withPrice ? numOrNull(r.offered_price) : null;
    const colors = Array.isArray(r.colors) ? r.colors.filter((c) => c && (String(c.name ?? "").trim() || numOrNull(c.qty) !== null)) : [];
    if (colors.length) {
      colors.forEach((c, i) => {
        const name = String(c.name ?? "").trim() || `สีที่ ${i + 1}`;
        const delta = numOrNull(c.delta) ?? 0;
        g.lines.push({ key: `${r.round}:${i}`, label: base ? `${base} — ${name}` : name, qty: numOrNull(c.qty), price: price === null ? null : price + delta });
      });
    } else {
      g.lines.push({ key: String(r.round), label: base || sheetName, qty: numOrNull(r.qty), price });
    }
  }
  return [...byBatch.values()].sort((a, b) => a.batch - b.batch);
}

/** ครั้งที่ที่ใช้ (ที่เลือกไว้ · ไม่เลือก/หาไม่เจอ = ครั้งล่าสุด) + บรรทัดหลังแก้ · includeHidden = รวมบรรทัดที่ซ่อน (หน้าจอแก้) */
export function resolveQuoteLines(item: Pick<SummaryItem, "quote">, sheet: SummarySheetInfo | null | undefined, includeHidden = false):
  { batch: SummaryQuoteBatch | null; lines: (SummaryQuoteLine & { hidden: boolean; edited: boolean })[] } {
  const batches = sheet?.quotes ?? [];
  if (batches.length === 0) return { batch: null, lines: [] };
  const want = item.quote?.batch;
  const batch = (want !== undefined && batches.find((b) => b.batch === want)) || batches[batches.length - 1];
  const edits = item.quote?.edits ?? {};
  const lines = batch.lines.map((l) => {
    const e = edits[l.key];
    const label = e?.label !== undefined && e.label.trim() ? e.label.trim() : l.label;
    const qty = e && "qty" in e ? (e.qty ?? null) : l.qty;
    return { ...l, label, qty, hidden: !!e?.hidden, edited: !!e && (label !== l.label || qty !== l.qty) };
  });
  return { batch, lines: includeHidden ? lines : lines.filter((l) => !l.hidden) };
}

/** โชว์ราคาเสนอไหม — ฉบับลูกค้าต้องติ๊ก quote_price_customer แยก (ไม่พ่วงจากฉบับภายใน) */
export const summaryShowsPrice = (doc: Pick<SummaryDoc, "audience" | "columns">) =>
  doc.audience === "customer" ? doc.columns.includes("quote_price_customer") : doc.columns.includes("quote_price");
/** คอลัมน์ที่เป็นตัวเลือกเสริม (ไม่ใช่คอลัมน์ตาราง) */
export const SUMMARY_MODIFIER_COLUMNS = new Set(["quote_price", "quote_price_customer"]);

// ---- คอลัมน์ที่เลือกโชว์ได้ ----
export const SUMMARY_COLUMNS: { key: string; label: string; label_en: string; internalOnly?: boolean; hint?: string; hint_en?: string }[] = [
  { key: "image",     label: "รูป", label_en: "Image" },
  { key: "code",      label: "เลขที่", label_en: "No." },
  { key: "name",      label: "ชื่องาน", label_en: "Job name" },
  { key: "brand",     label: "แบรนด์", label_en: "Brand" },
  { key: "status",    label: "สถานะ", label_en: "Status" },
  { key: "deadline",  label: "กำหนดส่ง", label_en: "Due date" },
  { key: "quote_items", label: "รายการที่เสนอ", label_en: "Quoted items", hint: "จากรอบเสนอราคาของใบงาน · ชื่อ × จำนวน", hint_en: "From the sheet's quote rounds · name × qty" },
  { key: "row_note",  label: "หมายเหตุ", label_en: "Note", hint: "พิมพ์เองต่อแถวในป๊อปนี้", hint_en: "Typed per row in this popup" },
  { key: "stale",     label: "ไม่ขยับกี่วัน", label_en: "Days idle", internalOnly: true },
  { key: "sheet_note", label: "โน้ตภายใน", label_en: "Internal note", internalOnly: true, hint: "โน้ตจากใบงาน", hint_en: "Note from the sheet" },
  { key: "detail",    label: "รายละเอียดงาน", label_en: "Job details", internalOnly: true },
];
const COL_KEYS = new Set([...SUMMARY_COLUMNS.map((c) => c.key), "quote_price", "quote_price_customer"]);
const INTERNAL_ONLY = new Set(SUMMARY_COLUMNS.filter((c) => c.internalOnly).map((c) => c.key));
export const DEFAULT_SUMMARY_COLUMNS: Record<SummaryAudience, string[]> = {
  internal: ["image", "code", "name", "brand", "status", "deadline", "quote_items", "stale", "row_note"],
  customer: ["image", "name", "brand", "deadline", "quote_items", "row_note"],
};
export const AUDIENCE_LABEL: Record<SummaryAudience, string> = { internal: "ฉบับภายใน", customer: "ฉบับลูกค้า" };

/** คอลัมน์ที่โชว์จริง (ฉบับลูกค้าตัดคอลัมน์ภายในเสมอ) เรียงตาม SUMMARY_COLUMNS */
export function visibleColumns(doc: Pick<SummaryDoc, "audience" | "columns">) {
  const want = new Set(doc.columns);
  return SUMMARY_COLUMNS.filter((c) => want.has(c.key) && !SUMMARY_MODIFIER_COLUMNS.has(c.key) && !(doc.audience === "customer" && c.internalOnly));
}

// ---- ตรวจค่าก่อนบันทึก (ใช้ทั้งหน้าจอและ API) ----
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isImageUrl = (u: unknown): u is string => typeof u === "string" && u.startsWith("/api/r2-image?key=") && u.length < 600;
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/** ข้อความหลายบรรทัด (หมายเหตุ) — เก็บการขึ้นบรรทัด · ตัดช่องว่างเกิน · ว่างติดกันเกิน 1 บรรทัดยุบเหลือ 1 */
const clipMulti = (s: unknown, n: number) => String(s ?? "").replace(/\r\n?/g, "\n").split("\n")
  .map((l) => l.replace(/[ \t]+/g, " ").trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);

function normalizeQuotePick(raw: unknown): SummaryQuotePick | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const out: SummaryQuotePick = {};
  const b = Number(o.batch);
  if (o.batch !== undefined && o.batch !== null && Number.isInteger(b) && b > 0 && b < 10000) out.batch = b;
  if (o.edits && typeof o.edits === "object") {
    const edits: Record<string, SummaryQuoteEdit> = {};
    for (const [k, v] of Object.entries(o.edits as Record<string, unknown>).slice(0, 200)) {
      if (!/^\d{1,6}(:\d{1,3})?$/.test(k) || !v || typeof v !== "object") continue;
      const e = v as Record<string, unknown>;
      const ed: SummaryQuoteEdit = {};
      const label = clip(e.label, 120); if (label) ed.label = label;
      if ("qty" in e) { const q = numOrNull(e.qty); ed.qty = q !== null && q >= 0 && q < 1e9 ? q : null; }
      if (e.hidden === true) ed.hidden = true;
      if (Object.keys(ed).length) edits[k] = ed;
    }
    if (Object.keys(edits).length) out.edits = edits;
  }
  return Object.keys(out).length ? out : null;
}

export function normalizeSummaryDoc(raw: unknown): { value: SummaryDoc } | { error: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const title = clip(r.title, 120);
  if (!title) return { error: "ตั้งชื่อสรุปก่อน เช่น สรุปส่งคุณเต้ง 21 ต.ค." };
  const audience: SummaryAudience = r.audience === "customer" ? "customer" : "internal";
  const columns = Array.isArray(r.columns) ? [...new Set(r.columns.filter((c): c is string => typeof c === "string" && COL_KEYS.has(c)))] : [];
  if (columns.length === 0) return { error: "เลือกข้อมูลที่จะโชว์อย่างน้อย 1 อย่าง" };
  const rawItems = Array.isArray(r.items) ? r.items : [];
  if (rawItems.length === 0) return { error: "ยังไม่มีใบงานในสรุป" };
  if (rawItems.length > 100) return { error: "ใบงานในสรุปเดียวมากเกินไป (ไม่เกิน 100 ใบ)" };
  const seen = new Set<string>();
  const items: SummaryItem[] = [];
  for (const x of rawItems) {
    const o = (x ?? {}) as Record<string, unknown>;
    const sheet_id = String(o.sheet_id ?? "");
    if (!UUID_RE.test(sheet_id) || seen.has(sheet_id)) continue;
    seen.add(sheet_id);
    const images = Array.isArray(o.images) ? [...new Set(o.images.filter(isImageUrl))].slice(0, 12) : [];
    const strs = (v: unknown, n: number, multi = false) => (Array.isArray(v) ? v.slice(0, 12).map((s) => (multi ? clipMulti(s, n) : clip(s, n))) : []);
    const itemTitle = clip(o.title, 120);
    const quote = normalizeQuotePick(o.quote);
    items.push({
      sheet_id, images, split: o.split === true && images.length >= 2,
      ...(itemTitle ? { title: itemTitle } : {}),
      labels: strs(o.labels, 120), notes: strs(o.notes, 1000, true),
      ...(quote ? { quote } : {}),
    });
  }
  if (items.length === 0) return { error: "ยังไม่มีใบงานในสรุป" };
  return { value: { title, audience, columns, items, note: clipMulti(r.note, 1000) } };
}

// ---- แตกเป็นแถว ----
export type SummaryRow = { key: string; sheet: SummarySheetInfo | null; sheetId: string; images: string[]; title: string; note: string; quoteLines: SummaryQuoteLine[] };

export function expandRows(doc: Pick<SummaryDoc, "items">, sheets: Map<string, SummarySheetInfo>): SummaryRow[] {
  const rows: SummaryRow[] = [];
  for (const it of doc.items) {
    const sheet = sheets.get(it.sheet_id) ?? null;
    // ชื่อสินค้า: ที่แก้ในสรุป (title) → ชื่อเดิมแบบเก่า (labels[0] ตอนไม่แยก) → ชื่อใบงาน
    const quoteLines = resolveQuoteLines(it, sheet).lines;   // แยกแถว = โชว์ที่แถวแรกของใบ
    const baseName = (it.title ?? "").trim() || (!it.split ? (it.labels[0] ?? "").trim() : "") || sheet?.name || "(ไม่พบใบงาน)";
    if (it.split && it.images.length >= 2) {
      it.images.forEach((img, i) => {
        const label = (it.labels[i] ?? "").trim() || `ชิ้นที่ ${i + 1}`;
        rows.push({ key: `${it.sheet_id}:${i}`, sheet, sheetId: it.sheet_id, images: [img], title: `${baseName} — ${label}`, note: (it.notes[i] ?? "").trim(), quoteLines: i === 0 ? quoteLines : [] });
      });
    } else {
      rows.push({ key: it.sheet_id, sheet, sheetId: it.sheet_id, images: it.images, title: baseName, note: (it.notes[0] ?? "").trim(), quoteLines });
    }
  }
  return rows;
}

// ---- หน้าตาสรุป (HTML + style ในบรรทัด → ใช้ได้ทั้ง iframe / พิมพ์ / แปลงเป็นรูป) ----
const esc = (s: unknown) => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const safeColor = (c: string | null | undefined) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#94a3b8");
const thDate = (d: Date) => d.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" });
const thShort = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
const todayTH = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const staleDays = (updatedAt: string) => {
  const d = new Date(new Date(updatedAt).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  return Math.max(0, Math.round((new Date(`${todayTH()}T00:00:00Z`).getTime() - new Date(`${d}T00:00:00Z`).getTime()) / 86400000));
};
/** ขอรูปย่อจาก proxy (?w=) ให้เบา */
const thumb = (url: string, w: number) => (url.startsWith("/api/r2-image?") && !/[?&]w=/.test(url) ? `${url}&w=${w}` : url);

export const SUMMARY_FONT = "'Sarabun','Leelawadee UI','Segoe UI',Tahoma,Arial,sans-serif";

/** เนื้อสรุป (div เดียว) — ใช้ทำรูป (ไม่ต้องมี <html>) · หัวเป็นตาราง (อีเมลไม่รองรับ flex) · absUrl = ทำลิงก์รูปเป็นลิงก์เต็ม (อีเมล) */
export function renderSummaryBody(doc: SummaryDoc, sheets: Map<string, SummarySheetInfo>, now = new Date(), opts: { absUrl?: (u: string) => string } = {}): string {
  const abs = opts.absUrl ?? ((u: string) => u);
  const cols = visibleColumns(doc);
  const rows = expandRows(doc, sheets);
  const customer = doc.audience === "customer";
  const imgCol = cols.some((c) => c.key === "image");
  const textCols = cols.filter((c) => c.key !== "image");
  const showPrice = summaryShowsPrice(doc);
  const nf = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
  const quoteCell = (lines: SummaryQuoteLine[]) => lines.map((l) => {
    const p = showPrice && l.price !== null
      ? ` <span style="color:#64748b;white-space:nowrap;">· ฿${nf(l.price)}/ชิ้น${l.qty !== null ? ` = ฿${nf(l.price * l.qty)}` : ""}</span>` : "";
    return `<div style="margin:0 0 2px 0;">• ${esc(l.label)}${l.qty !== null ? ` <b style="white-space:nowrap;">× ${nf(l.qty)}</b>` : ""}${p}</div>`;
  }).join("");
  /** รูปเต็มกรอบ (ตัดขอบ ไม่บีบ) — ห่อกล่องขนาดตายตัว กันตารางบีบรูปตอนคอลัมน์เยอะ */
  const frame = (u: string, size: number) => `<span style="display:inline-block;width:${size}px;height:${size}px;min-width:${size}px;overflow:hidden;border-radius:6px;border:1px solid #e2e8f0;margin:0 4px 4px 0;vertical-align:top;background:#f8fafc;"><img src="${esc(abs(thumb(u, size > 100 ? 240 : 160)))}" alt="" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;max-width:none;object-fit:cover;object-position:center;" /></span>`;

  const cell = (row: SummaryRow, key: string): string => {
    const s = row.sheet;
    switch (key) {
      case "code": return esc(s?.code ?? "—");
      case "name": return `<b style="color:#0f172a;">${esc(row.title)}</b>${!customer && s?.closed ? ` <span style="font-size:11px;color:#94a3b8;">(ปิดงานแล้ว)</span>` : ""}`;
      case "brand": return s?.brand_name ? `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${safeColor(s.brand_color)};margin-right:5px;"></span>${esc(s.brand_name)}` : "—";
      case "status": return s ? `<span style="display:inline-block;white-space:nowrap;padding:2px 8px;border-radius:999px;font-size:11px;background:${safeColor(s.status_color)}1f;color:${safeColor(s.status_color)};">${esc(s.status_label)}</span>` : "—";
      case "deadline": return s?.deadline ? `<span style="white-space:nowrap;">${esc(thShort(s.deadline))}</span>` : "—";
      case "quote_items": return quoteCell(row.quoteLines);
      case "row_note": return row.note ? `<div style="white-space:pre-wrap;">${esc(row.note)}</div>` : "";
      case "stale": { if (!s) return "—"; const d = staleDays(s.updated_at); return d === 0 ? "วันนี้" : `${d} วัน`; }
      case "sheet_note": return s?.note ? `<div style="white-space:pre-wrap;">${esc(s.note)}</div>` : "";
      case "detail": return s?.detail_excerpt ? esc(s.detail_excerpt) : "";
      default: return "";
    }
  };

  const th = (label: string, extra = "") => `<th style="text-align:left;padding:8px 8px;font-size:12px;font-weight:bold;color:#475569;background:#f1f5f9;border-bottom:1px solid #e2e8f0;${extra}">${esc(label)}</th>`;
  const head = `<tr>${th("#", "width:28px;text-align:center;")}${imgCol ? th("รูป") : ""}${textCols.map((c) => th(c.label)).join("")}</tr>`;
  const body = rows.map((row, i) => {
    const imgs = row.images.length
      ? row.images.map((u) => frame(u, row.images.length > 1 ? 72 : 110)).join("")
      : `<div style="width:110px;height:110px;line-height:110px;text-align:center;border-radius:6px;background:#f1f5f9;border:1px solid #e2e8f0;color:#94a3b8;font-size:11px;">ไม่มีรูป</div>`;
    const bg = i % 2 ? "background:#fcfcfd;" : "";
    return `<tr style="${bg}page-break-inside:avoid;break-inside:avoid;">
      <td style="padding:8px;border-bottom:1px solid #f1f5f9;text-align:center;color:#94a3b8;font-size:12px;vertical-align:top;">${i + 1}</td>
      ${imgCol ? `<td style="padding:8px;border-bottom:1px solid #f1f5f9;vertical-align:top;width:${row.images.length > 1 ? 240 : 120}px;min-width:${row.images.length > 1 ? 160 : 120}px;">${imgs}</td>` : ""}
      ${textCols.map((c) => `<td style="padding:8px;border-bottom:1px solid #f1f5f9;vertical-align:top;font-size:13px;color:#334155;line-height:1.45;">${cell(row, c.key)}</td>`).join("")}
    </tr>`;
  }).join("");

  const sheetCount = new Set(rows.map((r) => r.sheetId)).size;
  return `<div style="font-family:${SUMMARY_FONT};color:#0f172a;background:#ffffff;padding:24px;max-width:960px;box-sizing:border-box;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-bottom:2px solid #0f172a;margin-bottom:12px;"><tr>
    <td style="padding:0 12px 10px 0;vertical-align:bottom;">
      <div style="font-size:22px;font-weight:bold;line-height:1.3;">${esc(doc.title)}</div>
      <div style="font-size:13px;color:#64748b;margin-top:2px;">สรุปงานออกแบบ · ${rows.length} รายการ${sheetCount !== rows.length ? ` (จาก ${sheetCount} ใบงาน)` : ""}</div>
    </td>
    <td style="padding:0 0 10px 0;vertical-align:bottom;text-align:right;font-size:12px;color:#64748b;white-space:nowrap;">${esc(thDate(now))}${customer ? "" : `<div style="margin-top:2px;display:inline-block;padding:1px 8px;border-radius:999px;background:#f1f5f9;color:#475569;">${AUDIENCE_LABEL[doc.audience]}</div>`}</td>
  </tr></table>
  ${doc.note ? `<div style="font-size:13px;color:#334155;background:#f8fafc;border-radius:8px;padding:8px 12px;margin-bottom:12px;white-space:pre-wrap;">${esc(doc.note)}</div>` : ""}
  ${rows.length === 0
    ? `<div style="padding:32px;text-align:center;color:#94a3b8;font-size:14px;">ยังไม่มีรายการ</div>`
    : `<table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;">${head}${body}</table>`}
</div>`;
}

/** อีเมลสรุปงาน — ข้อความจากผู้ส่ง (หลายบรรทัด) + สรุปชุดเดียวกับพิมพ์ (รูปเป็นลิงก์เต็ม) + ท้ายอีเมลบอกว่าใครส่ง/ตอบกลับได้ */
export function renderSummaryEmail(doc: SummaryDoc, sheets: Map<string, SummarySheetInfo>, ctx: {
  message: string; senderName: string | null; absUrl: (u: string) => string; now?: Date;
}): { html: string; text: string } {
  const now = ctx.now ?? new Date();
  const msg = clipMulti(ctx.message, 2000);
  const who = ctx.senderName ? esc(ctx.senderName) : "ทีมงาน";
  const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:${SUMMARY_FONT};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;"><tr><td align="center" style="padding:16px 8px;">
<table role="presentation" width="760" cellpadding="0" cellspacing="0" style="width:100%;max-width:760px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
  ${msg ? `<tr><td style="padding:20px 24px 4px 24px;font-size:14px;line-height:1.6;color:#0f172a;white-space:pre-wrap;">${esc(msg)}</td></tr>` : ""}
  <tr><td>${renderSummaryBody(doc, sheets, now, { absUrl: ctx.absUrl })}</td></tr>
  <tr><td style="padding:12px 24px 18px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;">ส่งโดย ${who} · กด "ตอบกลับ" อีเมลนี้เพื่อคุยกับผู้ส่งได้เลย</td></tr>
</table></td></tr></table></body></html>`;
  const rows = expandRows(doc, sheets);
  const text = [
    msg, msg ? "" : null, doc.title, `สรุปงานออกแบบ · ${rows.length} รายการ`, "",
    ...rows.map((r, i) => `${i + 1}. ${r.title}${visibleColumns(doc).some((c) => c.key === "quote_items") && r.quoteLines.length ? `\n${r.quoteLines.map((l) => `   • ${l.label}${l.qty !== null ? ` × ${l.qty.toLocaleString("th-TH")}` : ""}${summaryShowsPrice(doc) && l.price !== null ? ` · ฿${l.price.toLocaleString("th-TH")}/ชิ้น` : ""}`).join("\n")}` : ""}${r.note ? `\n   ${r.note.replace(/\n/g, "\n   ")}` : ""}`),
    "", `ส่งโดย ${ctx.senderName ?? "ทีมงาน"} · ตอบกลับอีเมลนี้ได้เลย`,
  ].filter((l) => l !== null).join("\n");
  return { html, text };
}

/** เอกสารเต็ม (มี <html>/<title> = ชื่อไฟล์ PDF) — ใช้ iframe ตัวอย่าง + พิมพ์ */
export function renderSummaryHtml(doc: SummaryDoc, sheets: Map<string, SummarySheetInfo>, now = new Date()): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(doc.title || "สรุปงาน")}</title>
<style>@page{size:A4;margin:10mm;}html,body{margin:0;background:#f1f5f9;}@media print{html,body{background:#ffffff;}}</style></head>
<body><div style="max-width:960px;margin:0 auto;background:#ffffff;">${renderSummaryBody(doc, sheets, now)}</div></body></html>`;
}

/** พิมพ์หลายสรุปเป็นไฟล์เดียว (ป๊อปดูสรุปทั้งหมด → ติ๊กหลายอัน) — 1 สรุป = ขึ้นหน้าใหม่ */
export function renderSummaryHtmlMulti(parts: { doc: SummaryDoc; sheets: Map<string, SummarySheetInfo> }[], fileTitle: string, now = new Date()): string {
  const bodies = parts.map((p, i) => `<div style="max-width:960px;margin:0 auto 16px auto;background:#ffffff;${i < parts.length - 1 ? "page-break-after:always;break-after:page;" : ""}">${renderSummaryBody(p.doc, p.sheets, now)}</div>`).join("");
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(fileTitle || "สรุปงาน")}</title>
<style>@page{size:A4;margin:10mm;}html,body{margin:0;background:#f1f5f9;}@media print{html,body{background:#ffffff;}}</style></head>
<body>${bodies}</body></html>`;
}
