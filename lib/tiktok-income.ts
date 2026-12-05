/**
 * ค่าธรรมเนียม/เงินที่ร้านได้จริงของ 1 ออเดอร์ TikTok — แปลงคำตอบ "Get Order Statement Transactions" เป็นรูปเดียวกับ Shopee/Lazada
 * (pure · ห้าม import "@/..." · เทสต์ lib/__tests__/tiktok-income.test.ts)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 3.3 · ข้อเสนอ 2) — เก็บที่ platform_orders.raw.tiktok_income = { escrow, lines, rows, paid }
 *   escrow = Σ settlement_amount (เงินที่ร้านได้จริง) · lines = ช่องเงินรายย่อย (key = ชื่อช่องของ TikTok) · rows = จำนวนรายการ (0 = ยังไม่ตัดรอบ)
 *   หมวดของแต่ละช่อง = tiktokDedCat ใน lib/order-profit-calc · ส่วนที่จัดหมวดไม่ได้ไปอยู่ "อื่น ๆ" (ยอดรวมยังตรงเงินเข้าร้านเสมอ)
 * ⚠️ ตอนเขียน (5 ธ.ค. 69) แอปยังไม่มีสิทธิ์การเงิน เลยยังไม่เคยเห็นคำตอบจริง → อ่านแบบยืดหยุ่น:
 *   เก็บเฉพาะช่องเงิน "ชั้นล่างสุด" (กันนับซ้ำยอดรวมกับรายย่อย) · ข้ามรายการต่อ SKU (ซ้ำกับรายการระดับออเดอร์) · เก็บชื่อช่องที่เจอไว้ใน keys ให้ปรับทีหลังได้
 */
import type { IncomeLine, OrderIncome } from "./marketing-profit-calc";

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const TOTAL_KEY = /^(settlement_amount|revenue_amount|net_sales_amount|total_.*|.*_total_amount)$/;
const AMOUNT_KEY = /_amount$|_fee$/;

/** มีช่องเงินในชั้นลูกไหม (ถ้ามี = ชั้นนี้เป็นยอดรวม ไม่เก็บ) */
function hasAmountChild(o: Record<string, unknown>): boolean {
  return Object.entries(o).some(([k, v]) => isObj(v) && !/sku/i.test(k) && (Object.keys(v).some((kk) => AMOUNT_KEY.test(kk) && num(v[kk]) != null) || hasAmountChild(v)));
}

function walk(o: Record<string, unknown>, path: string, out: Map<string, number>, top: boolean) {
  const leaf = !hasAmountChild(o);
  for (const [k, v] of Object.entries(o)) {
    if (/sku/i.test(k)) continue;                                   // รายการต่อ SKU ซ้ำกับระดับออเดอร์
    if (isObj(v)) { walk(v, path ? `${path}.${k}` : k, out, false); continue; }
    if (!leaf || !AMOUNT_KEY.test(k)) continue;
    if (top && TOTAL_KEY.test(k)) continue;
    const n = num(v); if (n == null || n === 0) continue;
    const key = path ? `${path.split(".").pop()}.${k}` : k;
    out.set(key, (out.get(key) ?? 0) + n);
  }
}

const label = (key: string) => key.split(".").pop()!.replace(/_amount$|_fee$/, (m) => (m === "_fee" ? " fee" : "")).replace(/_/g, " ");

export type TtsIncome = OrderIncome & { paid: boolean; keys: string[] };

/** คำตอบ data ของ Get Order Statement Transactions → รายได้ของออเดอร์ · ไม่มีรายการ = ยังไม่ตัดรอบ (rows 0) */
export function ttsIncomeOf(data: unknown, catOf: (key: string) => string | null = () => "other"): TtsIncome {
  const d = isObj(data) ? data : {};
  const list = (Array.isArray(d.statement_transactions) ? d.statement_transactions : Array.isArray(d.transactions) ? d.transactions : isObj(d.order_statement) ? [d.order_statement] : []) as unknown[];
  const txs = list.filter(isObj);
  if (!txs.length) return { escrow: null, lines: [], rows: 0, paid: false, keys: [] };
  let escrow = 0, revenue = 0, hasRevenue = false;
  const acc = new Map<string, number>();
  for (const tx of txs) {
    escrow += num(tx.settlement_amount) ?? 0;
    const rv = num(tx.revenue_amount); if (rv != null) { revenue += rv; hasRevenue = true; }
    walk(tx, "", acc, true);
  }
  let lines: IncomeLine[] = [...acc].map(([key, amount]) => ({ key, label: label(key), amount: Math.round(amount * 100) / 100 }));
  // เครื่องหมาย: ปกติค่าธรรมเนียมติดลบ — ถ้าค่าใช้จ่ายทั้งหมดเป็นบวกแต่เงินเข้าร้าน < รายได้ = TikTok ส่งเป็นบวก → กลับเครื่องหมายให้เป็นค่าใช้จ่าย
  const costLines = lines.filter((l) => catOf(l.key) != null);
  if (hasRevenue && escrow < revenue && costLines.length && costLines.every((l) => l.amount > 0)) {
    const flip = new Set(costLines.map((l) => l.key));
    lines = lines.map((l) => (flip.has(l.key) ? { ...l, amount: -l.amount } : l));
  }
  return { escrow: Math.round(escrow * 100) / 100, lines, rows: txs.length, paid: true, keys: [...acc.keys()] };
}
