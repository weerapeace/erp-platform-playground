/**
 * อ่านตารางออเดอร์จาก Excel / Google Sheet (pure · มีเทสต์) — ใช้กับ "สร้างออเดอร์เอง" ในศูนย์ออเดอร์
 *   readLineSheet  = แบบ A: สินค้าหลายแถวในออเดอร์เดียว
 *   readOrderSheet = แบบ B: หลายออเดอร์ (แถวที่เลขที่ออเดอร์เดียวกัน = ออเดอร์เดียวกัน)
 * จับคู่คอลัมน์จาก "ชื่อหัวตาราง" (สลับลำดับได้) · ไม่มีหัว = เรียงตามแม่แบบ
 * การแยกข้อความ/ไฟล์เป็นช่อง ๆ ใช้ของกลาง lib/paste-table + lib/sheet-file
 */
import { isNumericCell, parseNumberCell } from "@/lib/paste-table";
import { EMPTY_SHIP_TO, type ShipTo } from "@/lib/order-shipping";

export type SheetField =
  | "order_no" | "channel" | "name" | "phone" | "address" | "subdistrict" | "district" | "province" | "postal"
  | "sku" | "product" | "qty" | "price" | "cod" | "note";

const ALIASES: Record<SheetField, string[]> = {
  order_no: ["เลขที่ออเดอร์", "เลขออเดอร์", "เลขที่คำสั่งซื้อ", "หมายเลขคำสั่งซื้อ", "หมายเลขออเดอร์", "ออเดอร์", "เลขอ้างอิง", "อ้างอิง", "orderno", "ordernumber", "orderid", "order", "ref", "reference"],
  channel: ["ลูกค้าสั่งทาง", "ช่องทาง", "ช่องทางการขาย", "ช่องทางขาย", "channel", "saleschannel"],
  name: ["ชื่อผู้รับ", "ชื่อลูกค้า", "ลูกค้า", "ผู้รับ", "ชื่อ", "ชื่อนามสกุล", "recipient", "customer", "customername", "name"],
  phone: ["เบอร์โทร", "เบอร์", "เบอร์โทรศัพท์", "โทรศัพท์", "โทร", "เบอร์ผู้รับ", "phone", "tel", "mobile", "telephone"],
  address: ["ที่อยู่", "ที่อยู่ผู้รับ", "ที่อยู่จัดส่ง", "บ้านเลขที่", "address", "shippingaddress"],
  subdistrict: ["ตำบล", "แขวง", "ตำบลแขวง", "แขวงตำบล", "subdistrict"],
  district: ["อำเภอ", "เขต", "อำเภอเขต", "เขตอำเภอ", "district"],
  province: ["จังหวัด", "province"],
  postal: ["รหัสไปรษณีย์", "ไปรษณีย์", "postal", "postalcode", "postcode", "zip", "zipcode"],
  sku: ["รหัสสินค้า", "รหัส", "sku", "skucode", "code", "productcode", "บาร์โค้ด", "barcode"],
  product: ["ชื่อสินค้า", "สินค้า", "รายการ", "รายการสินค้า", "product", "productname", "item"],
  qty: ["จำนวน", "จำนวนชิ้น", "qty", "quantity"],
  price: ["ราคา", "ราคาชิ้น", "ราคาต่อชิ้น", "ราคาหน่วย", "ราคาต่อหน่วย", "ราคาขาย", "price", "unitprice"],
  cod: ["เก็บเงินปลายทาง", "ยอดเก็บปลายทาง", "ปลายทาง", "cod"],
  note: ["หมายเหตุ", "โน้ต", "note", "remark", "remarks"],
};
const normHead = (s: unknown) => String(s ?? "").toLowerCase().replace(/\([^)]*\)/g, "").replace(/[\s./\\_\-*:·]+/g, "");
const HEAD = new Map<string, SheetField>(
  (Object.entries(ALIASES) as [SheetField, string[]][]).flatMap(([f, list]) => list.map((a) => [normHead(a), f] as [string, SheetField])),
);

export const LINE_SHEET_HEADERS = ["รหัสสินค้า", "จำนวน", "ราคา/ชิ้น", "ชื่อสินค้า"];
export const LINE_SHEET_SAMPLE = ["TTM130-01", "2", "590", ""];
const LINE_ORDER: SheetField[] = ["sku", "qty", "price", "product"];

export const ORDER_SHEET_HEADERS = ["เลขที่ออเดอร์", "ชื่อผู้รับ", "เบอร์โทร", "ที่อยู่", "รหัสไปรษณีย์", "รหัสสินค้า", "จำนวน", "ราคา/ชิ้น", "เก็บเงินปลายทาง", "ช่องทาง", "หมายเหตุ"];
export const ORDER_SHEET_SAMPLE = [
  ["A-1001", "สมชาย ใจดี", "081-234-5678", "99/1 ถ.สีลม แขวงสีลม เขตบางรัก กรุงเทพมหานคร", "10500", "TTM130-01", "2", "590", "", "Facebook", ""],
  ["A-1001", "", "", "", "", "PIX10-06", "1", "", "", "", ""],
];
const ORDER_ORDER: SheetField[] = ["order_no", "name", "phone", "address", "postal", "sku", "qty", "price", "cod", "channel", "note"];

type Mapped = { rows: Partial<Record<SheetField, string>>[]; unused: string[]; hasHeader: boolean; fields: Set<SheetField> };

/** หาแถวหัวตาราง (5 แถวแรก เผื่อมีชื่อเรื่องอยู่บน) แล้วจับคู่คอลัมน์ */
function mapGrid(grid: string[][], fallback: SheetField[], minHits: number): Mapped {
  for (let i = 0; i < Math.min(5, grid.length); i++) {
    const cols = grid[i].map((c) => HEAD.get(normHead(c)));
    const fields = new Set(cols.filter((c): c is SheetField => !!c));
    if (fields.size < minHits) continue;
    const used = new Set<SheetField>();
    const pick = cols.map((f) => { if (!f || used.has(f)) return undefined; used.add(f); return f; });   // หัวซ้ำ = ใช้คอลัมน์แรก
    return {
      hasHeader: true, fields,
      unused: grid[i].filter((c, k) => String(c ?? "").trim() && !pick[k]),
      rows: grid.slice(i + 1).map((r) => toRow(r, pick)).filter((r) => Object.values(r).some(Boolean)),
    };
  }
  return { hasHeader: false, fields: new Set(fallback), unused: [], rows: grid.map((r) => toRow(r, fallback)).filter((r) => Object.values(r).some(Boolean)) };
}
const toRow = (cells: string[], pick: (SheetField | undefined)[]) => {
  const o: Partial<Record<SheetField, string>> = {};
  pick.forEach((f, k) => { if (f) o[f] = String(cells[k] ?? "").trim(); });
  return o;
};

/** ว่าง = 1 · อ่านไม่ออก = 0 (หน้าจอจะเตือนให้แก้) */
const qtyOf = (v: string | undefined) => (!v ? 1 : isNumericCell(v) ? parseNumberCell(v) : 0);
/** ว่าง = null (ดึงราคาขายจากระบบ) · 0 = ของแถมจริง · อ่านไม่ออก = NaN */
const priceOf = (v: string | undefined): number | null => (!v || v === "-" ? null : isNumericCell(v) ? parseNumberCell(v) : Number.NaN);

export type SheetLine = { sku: string; name: string; qty: number; price: number | null; note: string };
const lineOf = (r: Partial<Record<SheetField, string>>): SheetLine => ({ sku: r.sku ?? "", name: r.product ?? "", qty: qtyOf(r.qty), price: priceOf(r.price), note: r.note ?? "" });

export function readLineSheet(grid: string[][]): { lines: SheetLine[]; unused: string[] } {
  // คอลัมน์เดียวที่เป็นหัว "รหัสสินค้า" ก็นับ (วางเฉพาะรหัส)
  // ไม่มีหัว + ช่องที่ 2 เป็นข้อความ = เรียงแบบ รหัส · ชื่อ · จำนวน · ราคา
  const second = grid.map((r) => r[1]).filter(Boolean);
  const named = second.length > 0 && second.filter((v) => !isNumericCell(v)).length > second.length / 2;
  const m = mapGrid(grid, named ? ["sku", "product", "qty", "price"] : LINE_ORDER, 1);
  return { lines: m.rows.map(lineOf).filter((l) => l.sku || l.name), unused: m.unused };
}

/** Excel ตัด 0 หน้าเบอร์ทิ้ง (812345678) → เติมคืน */
export function restorePhone(v: string | undefined): string {
  const s = String(v ?? "").trim();
  const d = s.replace(/\D/g, "");
  if (/^[689]\d{8}$/.test(d) || /^[2-7]\d{7}$/.test(d)) return `0${d}`;
  return s;
}

const codWords = /^(cod|ใช่|yes|y|true|เก็บ|เก็บเงินปลายทาง|ปลายทาง|✓|x)$/i;
/** ช่องเก็บเงินปลายทาง: ตัวเลข = ยอดนั้น · คำว่า ใช่/COD = ยอดรวมทั้งใบ ("total") · ว่าง/ไม่ = 0 · อ่านไม่ออก = null */
export function readCod(v: string | undefined): number | "total" | null {
  const s = String(v ?? "").trim();
  if (!s || s === "-" || /^(ไม่|ไม่ใช่|no|n|false)$/i.test(s)) return 0;
  if (codWords.test(s)) return "total";
  return isNumericCell(s) ? parseNumberCell(s) : null;
}

export type SheetOrder = { order_no: string; channel: string; ship_to: ShipTo; lines: SheetLine[]; cod: number | "total" | null; note: string; conflict: boolean };

export function readOrderSheet(grid: string[][]): { orders: SheetOrder[]; unused: string[]; error: "no_header" | "missing_columns" | null } {
  const m = mapGrid(grid, ORDER_ORDER, 3);
  if (!m.hasHeader && Math.max(0, ...grid.map((r) => r.length)) < 7) return { orders: [], unused: [], error: "no_header" };
  if (!m.fields.has("name") || !m.fields.has("address") || !(m.fields.has("sku") || m.fields.has("product"))) return { orders: [], unused: m.unused, error: "missing_columns" };
  const orders: SheetOrder[] = [];
  const byKey = new Map<string, SheetOrder>();
  let last: SheetOrder | null = null;
  for (const r of m.rows) {
    const phone = restorePhone(r.phone);
    const who = [r.name, phone, r.address].map((x) => String(x ?? "").trim());
    const blankWho = who.every((x) => !x);
    // ช่องผสานใน Excel: แถวถัดไปว่างหมด = ของออเดอร์ก่อนหน้า · มีเลขที่ = ยึดเลขที่ · ไม่มีเลข = ผู้รับคนเดียวกัน
    const key = r.order_no ? `no:${r.order_no.toLowerCase()}` : blankWho ? "" : `who:${who.join("|")}`;
    let o: SheetOrder | null = key ? byKey.get(key) ?? null : last;
    if (!o) {
      o = { order_no: r.order_no ?? "", channel: "", ship_to: { ...EMPTY_SHIP_TO }, lines: [], cod: 0, note: "", conflict: false };
      orders.push(o);
      if (key) byKey.set(key, o);
    }
    const st = o.ship_to;
    const put = (f: keyof ShipTo, v: string | undefined) => { if (v && !st[f]) st[f] = v; };
    if (r.name && st.name && r.name !== st.name) o.conflict = true;
    if (phone && st.phone && phone.replace(/\D/g, "") !== st.phone.replace(/\D/g, "")) o.conflict = true;
    put("name", r.name); put("phone", phone); put("address", r.address); put("subdistrict", r.subdistrict);
    put("district", r.district); put("province", r.province); put("postal", r.postal);
    if (!o.channel && r.channel) o.channel = r.channel;
    if (r.note && !o.note.includes(r.note)) o.note = [o.note, r.note].filter(Boolean).join(" · ");
    const cod = readCod(r.cod);
    if (cod === null) o.cod = null; else if (cod && !o.cod && o.cod !== null) o.cod = cod;
    const l = lineOf(r);
    if (l.sku || l.name) o.lines.push(l);
    last = o;
  }
  return { orders, unused: m.unused, error: null };
}

/** แถวในฟอร์มสร้างออเดอร์ · missing = รหัสที่วางมาแล้วหาไม่เจอ (ต้องเลือกสินค้าเองก่อนบันทึก) */
export type OrderLine<S extends { id: string } = { id: string }> = { sku: S | null; name: string; qty: string; price: string; missing?: string };

/** รหัสซ้ำ + ราคาเท่ากัน → แถวเดียว บวกจำนวน (ราคาต่าง / ไม่ผูกสินค้า = ไม่รวม) */
export function mergeOrderLines<L extends OrderLine>(lines: L[]): L[] {
  const out: L[] = [];
  const at = new Map<string, number>();
  for (const l of lines) {
    const q = Number(l.qty), k = l.sku && l.qty !== "" && Number.isFinite(q) && q > 0 ? `${l.sku.id}|${l.price === "" ? "" : Number(l.price)}` : "";
    const i = k ? at.get(k) : undefined;
    if (i === undefined) { if (k) at.set(k, out.length); out.push(l); }
    else out[i] = { ...out[i], qty: String(Number(out[i].qty) + q) };
  }
  return out;
}

export type LineProblem = "missing" | "name" | "qty" | "price";
export function lineProblem(l: OrderLine): LineProblem | null {
  if (l.missing && !l.sku) return "missing";
  if (!l.name.trim() && !l.sku) return "name";
  const q = Number(l.qty);
  if (!Number.isInteger(q) || q <= 0) return "qty";
  const p = Number(l.price || 0);
  return Number.isFinite(p) && p >= 0 ? null : "price";
}
export const linesTotal = (lines: OrderLine[]) => Math.round(lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.price) || 0), 0) * 100) / 100;
