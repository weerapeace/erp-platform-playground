/**
 * ของกลางฝั่ง server — "บิลจากร้านจีน" (送货单/发货单) ของใบสำคัญรับ
 *   loadShopGroups()   บรรทัดใบสั่งซื้อที่ยังค้างของ "ร้านเดียวกับใบนี้" เท่านั้น (จัดกลุ่ม: สินค้า 1 ตัว × PO 1 ใบ) = เป้าหมายการจับคู่
 *   parseSellerBill()  ให้ AI อ่านรูป/PDF บิล → ชื่อจีน + แปลไทย + จำนวน + ราคา ¥ + เลือกบรรทัด PO ที่น่าจะใช่ (จากรายการที่ส่งให้เท่านั้น)
 *   applySellerBill()  แถวที่คนยืนยันแล้ว → ใส่ลงใบสำคัญ (ผูกบรรทัด PO · แบ่งจำนวนลงใบสั่งผลิตเก่าก่อน) + จำคู่ไว้ใช้ครั้งหน้า
 * กติกาจับคู่ (คะแนน/ระดับความมั่นใจ) อยู่ที่ lib/seller-bill-match.ts (pure) · เอกสาร docs/seller-bill-match.md
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiChat } from "@/lib/paid-services-server";
import type { UseCtx } from "@/lib/paid-services-server";
import { billFileParts } from "@/lib/bill-file-parts";
import { isCNY } from "@/lib/landed-cost";
import { resolveSkuCover, coverUrl } from "@/lib/sku-cover";
import { recomputeVoucher, loadSkus, parentBasis } from "@/lib/purchase-voucher-server";
import { normDate } from "@/lib/delivery-bill";
import { loadSkuCnNames, fillSkuCnNames } from "@/lib/sku-cn-name";
import { createManualPo } from "@/lib/po-manual";
import {
  groupKey, stripCode, matchAndSplit, isFeeName, normalizeBillLine, distributeQty, aliasKeysOf, cnNameForSku, expandAllocRows, collapseAllocRows,
  type PoGroup, type PoGroupLine, type SellerBillLine, type AliasRow,
} from "@/lib/seller-bill-match";
import { BILL_ORDER_RULE, orderByBillPosition } from "@/lib/bill-line-order";
import { summaryFromAi, reconcileBillDiscount, normalizeBillSummary, billNetGoods, type BillSummary } from "@/lib/seller-bill-summary";
import { fxForTargetThb, type ShipMethod } from "@/lib/landed-cost";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const str = (v: unknown) => String(v ?? "").trim();
const chunk = <T,>(arr: T[], size: number): T[][] => { const out: T[][] = []; for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size)); return out; };

/** โมเดลอ่านบิลจีน — ต้องอ่านลายมือ/ตัวจีนได้ดี (ค่าเริ่ม gpt-4.1-mini · เปลี่ยนด้วย env OPENAI_BILL_MODEL) */
export const SELLER_BILL_MODEL = (process.env.OPENAI_BILL_MODEL || "gpt-4.1-mini").trim();
const OPEN_PO_STATUS = ["draft", "purchase", "partial"];
// สะกดเดียวกับ API กลาง cancel-line / po-edit (CLOSED_LINE)
const CLOSED_LINE_STATUS = ["received", "short_closed", "closed_short", "cancelled"];
const MAX_PROMPT_GROUPS = 220;

export type VoucherLite = { id: string; status: string; seller_name: string | null; seller_partner_id: string | null; currency: string;
  /** ★ 2026-11-15 ยืนยันแล้วแต่เปิดแก้อยู่ (lib/voucher-revision voucherEditable) */
  editing_at?: string | null };

export async function loadVoucherLite(admin: Admin, id: string): Promise<VoucherLite | null> {
  const { data } = await admin.from("purchase_vouchers_v2").select("id, status, seller_name, seller_partner_id, currency, editing_at").eq("id", id).maybeSingle();
  const v = data as Row | null;
  if (!v) return null;
  return { id: String(v.id), status: str(v.status) || "draft", seller_name: (v.seller_name as string) ?? null, seller_partner_id: (v.seller_partner_id as string) ?? null, currency: str(v.currency) || "THB", editing_at: (v.editing_at as string) ?? null };
}

/**
 * บรรทัดใบสั่งซื้อที่จับคู่ได้ = PO ที่ยังเปิด (ร่าง/สั่งแล้ว/รับบางส่วน) ของร้านเดียวกับใบ + สกุลเดียวกัน
 *   + บรรทัด PO ที่อยู่ในใบสำคัญนี้แล้ว (มาจากใบรับ) · บรรทัดที่รับครบ/ปิดยอดแล้วไม่นับ
 *   "ค้าง" = จำนวนสั่ง − ที่ออกใบสำคัญใบอื่นไปแล้ว (ใบที่ยกเลิกไม่นับ)
 */
export async function loadShopGroups(admin: Admin, v: VoucherLite): Promise<PoGroup[]> {
  const { data: mine } = await admin.from("purchase_voucher_lines_v2").select("id, po_id, po_line_id, gr_line_id").eq("voucher_id", v.id).not("is_active", "is", false);
  const myLines = (mine ?? []) as Row[];
  const myByPoLine = new Map<string, Row>();
  for (const l of myLines) if (l.po_line_id) myByPoLine.set(String(l.po_line_id), l);

  if (!v.seller_partner_id && !v.seller_name && myLines.length === 0) return [];
  let q = admin.from("purchase_orders_v2").select("id, po_no, order_date, currency, seller_partner_id, seller_name, status")
    .not("is_active", "is", false).in("status", OPEN_PO_STATUS).order("order_date", { ascending: false }).limit(600);
  q = v.seller_partner_id ? q.eq("seller_partner_id", v.seller_partner_id) : q.eq("seller_name", v.seller_name ?? "");
  const { data: pos } = await q;
  const poMap = new Map<string, Row>();
  for (const p of (pos ?? []) as Row[]) if (isCNY(str(p.currency) || "THB") === isCNY(v.currency)) poMap.set(String(p.id), p);
  // PO ของบรรทัดที่อยู่ในใบนี้แล้ว (แม้สถานะ PO จะไม่เปิดแล้ว)
  const extraPo = [...new Set(myLines.map((l) => str(l.po_id)).filter((id) => id && !poMap.has(id)))];
  if (extraPo.length) {
    const { data } = await admin.from("purchase_orders_v2").select("id, po_no, order_date, currency, seller_partner_id, seller_name, status").in("id", extraPo);
    for (const p of (data ?? []) as Row[]) poMap.set(String(p.id), p);
  }
  if (poMap.size === 0) return [];

  const poLines: Row[] = [];
  const res = await Promise.all(chunk([...poMap.keys()], 100).map((ids) => admin.from("purchase_order_lines_v2")
    .select("id, po_id, item_sku_id, item_name, qty, uom, price_est, note, sort_order, line_status, is_active, qty_received")
    .in("po_id", ids).order("sort_order", { ascending: true }).limit(5000)));
  for (const r of res) for (const l of (r.data ?? []) as Row[]) {
    if (l.is_active === false) continue;
    const inMine = myByPoLine.has(String(l.id));
    if (!inMine && CLOSED_LINE_STATUS.includes(str(l.line_status))) continue;
    poLines.push(l);
  }
  if (poLines.length === 0) return [];

  // จำนวนที่ออกใบสำคัญใบอื่นไปแล้ว
  const billed = new Map<string, number>();
  const lineIds = poLines.map((l) => String(l.id));
  const vlRows: Row[] = [];
  for (const ids of chunk(lineIds, 200)) {
    const { data } = await admin.from("purchase_voucher_lines_v2").select("po_line_id, qty, voucher_id").in("po_line_id", ids).neq("voucher_id", v.id).not("is_active", "is", false);
    vlRows.push(...((data ?? []) as Row[]));
  }
  const otherVoucherIds = [...new Set(vlRows.map((r) => String(r.voucher_id)))];
  const cancelled = new Set<string>();
  for (const ids of chunk(otherVoucherIds, 200)) {
    const { data } = await admin.from("purchase_vouchers_v2").select("id, status").in("id", ids);
    for (const r of (data ?? []) as Row[]) if (r.status === "cancelled") cancelled.add(String(r.id));
  }
  for (const r of vlRows) if (!cancelled.has(String(r.voucher_id))) billed.set(String(r.po_line_id), (billed.get(String(r.po_line_id)) ?? 0) + num(r.qty));

  const skuIds = [...new Set(poLines.map((l) => str(l.item_sku_id)).filter(Boolean))];
  const skuMap = await loadSkus(admin, skuIds);
  const cnName = await loadSkuCnNames(admin, skuIds);
  const groups = new Map<string, PoGroup>();
  for (const l of poLines) {
    const po = poMap.get(String(l.po_id)); if (!po) continue;
    const skuId = str(l.item_sku_id) || null;
    const sku = skuId ? skuMap.get(skuId) : undefined;
    const key = groupKey(String(l.po_id), skuId, str(l.item_name));
    const my = myByPoLine.get(String(l.id));
    const remaining = Math.max(0, num(l.qty) - (billed.get(String(l.id)) ?? 0));
    const gl: PoGroupLine = { id: String(l.id), qty: num(l.qty), remaining, qty_received: num(l.qty_received), sort_order: num(l.sort_order), note: (l.note as string) ?? null, voucher_line_id: my ? String(my.id) : null, from_gr: !!my?.gr_line_id };
    const g = groups.get(key);
    if (g) {
      g.lines.push(gl); g.qty_total += gl.qty; g.remaining += remaining; g.in_voucher ||= !!my;
      if (num(l.price_est) > 0 && !(num(g.unit_price) > 0)) g.unit_price = num(l.price_est);
    } else {
      groups.set(key, {
        key, po_id: String(l.po_id), po_no: str(po.po_no), order_date: (po.order_date as string) ?? null,
        item_sku_id: skuId, code: sku ? str(sku.code) : (/^\s*\[([^\]]+)\]/.exec(str(l.item_name))?.[1] ?? ""), item_name: stripCode(str(l.item_name)), name_cn: skuId ? cnName.get(skuId) ?? null : null, uom: (l.uom as string) ?? null,
        unit_price: num(l.price_est) > 0 ? num(l.price_est) : null, qty_total: gl.qty, remaining, lines: [gl], in_voucher: !!my,
        image_url: sku ? coverUrl(resolveSkuCover(sku).key) : null,
      });
    }
  }
  return [...groups.values()].map((g) => ({ ...g, qty_total: Math.round(g.qty_total * 10000) / 10000, remaining: Math.round(g.remaining * 10000) / 10000 }))
    .sort((a, b) => Number(b.in_voucher) - Number(a.in_voucher) || Number(b.remaining > 0) - Number(a.remaining > 0) || str(b.order_date).localeCompare(str(a.order_date)) || a.po_no.localeCompare(b.po_no));
}


export async function loadAliases(admin: Admin, partnerId: string | null): Promise<AliasRow[]> {
  if (!partnerId) return [];
  const { data } = await admin.from("supplier_item_aliases").select("alias_key, item_sku_id, item_name").eq("supplier_partner_id", partnerId).not("is_active", "is", false).limit(2000);
  return ((data ?? []) as Row[]).map((r) => ({ alias_key: str(r.alias_key), item_sku_id: (r.item_sku_id as string) ?? null, item_name: (r.item_name as string) ?? null }));
}

const SYSTEM = `คุณเป็นผู้ช่วยฝ่ายจัดซื้อ อ่าน "บิล / ใบส่งของจากร้านค้าในจีน" (送货单 / 发货单 / 销售单 / 出货单 / 收据) จากรูปหรือ PDF
ร้านขายอะไหล่กระเป๋า เครื่องหนัง ซิป ด้าย ผ้า ของโลหะ (คอหมา ตัวดี ห่วง นมหนู ตาไก่ หางซิป โซ่)
งานของคุณ:
1) ถอด "ทุกรายการสินค้า" ในบิลตามจริง (ชื่อจีน สเปก/สี/ขนาด/เบอร์ จำนวน หน่วย ราคาต่อหน่วย ยอด)
2) แปลชื่อเป็นภาษาไทยแบบที่ร้านเราเรียก
3) เลือก "รายการในใบสั่งซื้อของเรา" ที่เป็นของชิ้นเดียวกัน จากรายการที่ให้ไปเท่านั้น (รหัส P1, P2, …)

ตอบเป็น JSON เท่านั้น:
{
  "is_bill": true,
  "seller_name": "ชื่อร้านตามที่พิมพ์ในบิล (จีน) หรือ null",
  "bill_no": "เลขที่บิล หรือ null",
  "bill_date": "YYYY-MM-DD หรือ null",
  "currency": "CNY",
  "total_amount": ตัวเลขยอดรวมทั้งบิล (合计/总计) หรือ null,
  "payment": { "goods_total": 商品总价 หรือ null, "discounts": [{ "label": "店铺优惠", "amount": 5 }], "ship": 运费 หรือ null, "fee": 支付手续费 หรือ null, "fee_currency": "THB หรือ CNY", "paid_total": 实付款 หรือ null, "paid_currency": "THB หรือ CNY" } หรือ null,
  "lines": [
    { "name_cn": "品名ตามบิล", "spec_cn": "规格/颜色/尺寸/型号 ตามบิล หรือ null", "name_th": "ชื่อแปลไทย", "spec_th": "สเปกแปลไทย หรือ null",
      "qty": ตัวเลข, "unit": "个/条/米/码/卷/包… หรือ null", "unit_price": ตัวเลข, "amount": ตัวเลข,
      "is_fee": false, "candidate": "P12 หรือ null", "confidence": 0.0-1.0, "reason": "เหตุผลสั้น ๆ ภาษาไทย", "page": 1, "line_no": 1, "discount": ส่วนลดของบรรทัด ¥ หรือ null, "discount_pct": ส่วนลด % หรือ null }
  ]
}

กฎ:
- candidate: เลือกได้เฉพาะรหัส P… ในรายการที่ให้ ถ้าไม่มีตัวที่เป็นของชิ้นเดียวกันจริง = null (ห้ามเลือกเพื่อให้ครบ)
  ดูชนิดของ + ขนาด (มม./ซม./เบอร์) + สี + เบอร์สี/รหัส (เช่น #402, G322) + ราคา ประกอบกัน · ชนิดเดียวกันแต่ขนาดหรือสีต่างกัน = ไม่ใช่
- payment: หน้าคำสั่งซื้อ Taobao/1688 มีกล่อง 付款详情 / 订单金额 → 商品总价 = goods_total · ส่วนลดทั้งบิล (店铺优惠 / 平台优惠 / 立减 / 红包 / 优惠券 / 回头客 / 满减) = discounts (ยอดเป็นบวก) · 运费 = ship · 支付手续费 / 手续费 = fee · 实付款 / 实付 = paid_total · สกุลตามที่พิมพ์ (THB / ฿ = "THB" · ¥ = "CNY") · ไม่มีกล่องนี้ = null
  ส่วนลดในกล่อง 付款详情 เป็นของทั้งบิล ห้ามใส่เป็น discount ของบรรทัด · 运费 ในกล่องนี้ไม่ต้องใส่เป็นแถว is_fee
  ราคาต่อหน่วยในแถวให้อ่านราคาที่จ่ายจริงที่พิมพ์ตัวเด่น (ตัวขีดฆ่า = ราคาก่อนลด ไม่ใช่ราคาที่ใช้)
`;

/** กฎอ่านบิล + คำแปลศัพท์อะไหล่/สีที่ร้านเราใช้ — ใช้ร่วมทุก prompt ของบิลร้าน (แก้ที่นี่ที่เดียว) */
export const BILL_READ_RULES = `- ตัวเลขอ่านตามบิลจริง ห้ามเดา อ่านไม่ออก = null · 1,000 → 1000 · ลายมือ: ตรวจด้วย จำนวน × ราคา = ยอด
- แถวรวม (合计 / 总计 / 小计 / 大写) ไม่ใช่รายการ → ใส่ใน total_amount
- ส่วนลดรายบรรทัด (优惠 / 折扣 / 减 / 让利) ที่พิมพ์ไว้ → "discount" (ยอดเงิน ¥) หรือ "discount_pct" (เช่น 9折 = 10) · amount = จำนวน × ราคา ก่อนหักส่วนลด · ไม่มีส่วนลด = null
- ค่าส่ง ค่าขนส่ง ค่ากล่อง ค่าแพ็ก ภาษี (运费 / 快递费 / 物流费 / 包装费 / 纸箱费 / 税) → is_fee = true · แต่ถุง/กล่อง/บรรจุภัณฑ์ที่เป็น "สินค้าที่สั่ง" (มีจำนวนหลายชิ้น + ราคาต่อชิ้น เช่น pe袋 / 纸盒 / 包装袋) = สินค้า is_fee = false
- คำแปล (ใช้คำแบบนี้): 狗扣/钩子=คอหมา · D扣/D字扣=ตัวดี · 日字扣=ห่วงเลขแปด · 方扣=ห่วงสี่เหลี่ยม · 圆环/O环=ห่วงกลม · 拉头/拉片=หางซิป · 拉链=ซิป · 尼龙拉链=ซิปไนล่อน · 金属拉链=ซิปฟันเหล็ก · 树脂拉链=ซิปฟันกระดูก · 链条=โซ่ · 气眼/鸡眼=ตาไก่ · 铆钉=นมหนู · 磁扣=กระดุมแม่เหล็ก · 线=ด้าย · 布=ผ้า · 织带=สายผ้า · 绳=เชือก
- สี: 镍色/白镍=สีนิเกิ้ล · 银色=สีเงิน · 枪色/枪黑/黑镍=สีรมดำ · 金色=สีทอง · 浅金=สีทองอ่อน · 黑色=สีดำ · 白色=สีขาว · 米白/米色=สีครีม · 古铜=สีทองแดงรมดำ · 玫瑰金=สีโรสโกลด์
- คำแปลของจุกจิก/ของขายปลีก: 徽章/胸针/别针/勋章=เข็มกลัด · 钥匙扣/钥匙链/挂件=พวงกุญแจ · 贴纸=สติกเกอร์ · 发夹=กิ๊บติดผม — แปลตามความหมายจริงของสินค้า ห้ามแปลคำว่า 扣 ลอย ๆ เป็นคอหมา/ตัวดี ถ้าไม่ใช่อะไหล่กระเป๋า
- ★ หน้าคำสั่งซื้อในแอป/เว็บ Taobao / Tmall / 1688 / Pinduoduo (我的订单 / 已买到的宝贝 / 订单详情 / 交易快照 · หัว "淘宝 ชื่อร้าน" · แต่ละแถวมีรูปสินค้า ชื่อ รุ่น/สี ราคา ¥ และ x3 · ปุ่ม 退款 / 加入购物车 / 确认收货) = "บิลซื้อของ" ที่อ่านได้ ("is_bill": true) ไม่ใช่หน้าโฆษณาสินค้า
  · seller_name = ชื่อร้านที่หัวกล่อง (ข้างโลโก้ 淘宝/天猫/1688) · currency = "CNY" · ไม่มีเลขที่/วันที่ในภาพ = null (คนกรอกเอง)
  · 1 แถวสินค้า = 1 รายการ: name_cn = ชื่อสินค้า · spec_cn = บรรทัดรุ่น/สี/ตัวเลือกใต้ชื่อ (เช่น "XZ7242" / "山脉森林") · qty = ตัวเลขหลัง x / × (x3 = 3) · unit_price = ราคาตัวเด่นที่ไม่ขีดฆ่า (ราคาขีดฆ่า = ราคาก่อนลด ห้ามใช้) · amount = qty × unit_price
  · ข้อความ 极速退款 / 7天无理由退货 / 7天价保 / 退款 / 加入购物车 / 查看交易快照 ไม่ใช่รายการ
  · หลายภาพที่เลื่อนหน้าจอต่อกัน (ร้านเดียวกัน) = บิลเดียว · แถวที่ซ้ำเพราะภาพซ้อนทับกันที่ขอบ (ชื่อ+รุ่น+ราคา+จำนวนเหมือนกัน) ใส่ครั้งเดียว
- ยังคงตอบ "is_bill": false และ lines = [] ถ้าไม่ใช่การซื้อจริง เช่น หน้าสินค้า/โฆษณาที่ยังไม่ได้สั่ง (มีแต่ปุ่ม 立即购买 / 加入购物车 ไม่มีจำนวน xN ที่ซื้อแล้ว) รูปสินค้าเปล่า ๆ แชต หรือรูปอื่นที่ไม่ใช่บิล${BILL_ORDER_RULE}`;
const SYSTEM_FULL = SYSTEM + BILL_READ_RULES;

/** ไฟล์บิล (รูป/PDF หลายไฟล์) → ชิ้นส่วนที่ส่งให้ AI — ย้ายไปของกลาง lib/bill-file-parts (ใบส่งของขนส่งใช้ด้วย) · re-export ไว้ให้ที่เรียกเดิม */
export { billFileParts };

/** รายการ PO ที่ส่งให้ AI เลือก (รหัส P1…) + ตารางแปลงรหัสกลับเป็นกลุ่ม */
export function poCandidatePrompt(groups: PoGroup[]): { text: string; idOf: Map<string, string> } {
  const list = groups.slice(0, MAX_PROMPT_GROUPS);
  const idOf = new Map<string, string>();
  const rows = list.map((g, i) => {
    const pid = `P${i + 1}`; idOf.set(pid, g.key);
    return `${pid} | ${g.code || "-"} | ${g.item_name}${g.name_cn ? ` (จีน: ${g.name_cn})` : ""} | ${g.unit_price != null ? `¥${g.unit_price}` : "ไม่มีราคา"} | ค้าง ${g.remaining} ${g.uom ?? ""}`.trim();
  });
  return { text: `รายการในใบสั่งซื้อของเรากับร้านนี้ (${list.length} รายการ · รหัส | ชื่อไทย (ชื่อจีนที่เคยใช้ ถ้ามี) | ราคาต่อหน่วยใน PO | จำนวนที่ค้าง):\n${rows.join("\n") || "(ไม่มี)"}`, idOf };
}

const numOrNull = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[,，¥￥\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};
/** แถวจาก AI → SellerBillLine (ตัดแถวรวม/แถวว่าง · ค่าส่ง/ค่ากล่อง = is_fee) */
export function sanitizeAiBillLines(rawLines: unknown, idOf?: Map<string, string>): SellerBillLine[] {
  // ★ 2026-11-14 เรียงตามบิลจริง (หน้า + เลขบรรทัดที่ AI ส่ง) กัน AI สลับ — lib/bill-line-order
  const rows = orderByBillPosition(Array.isArray(rawLines) ? (rawLines as Row[]) : [], (r) => ({ page: r.page, line_no: r.line_no }));
  return rows.map((r) => {
    const key = idOf ? idOf.get(str(r.candidate).toUpperCase()) ?? null : null;
    // ★ 2026-11-15 เดิมเห็นคำว่า 包装/纸箱 ก็ตีเป็นค่าใช้จ่าย → ถุง/กล่องที่ร้านบรรจุภัณฑ์ขาย (pe袋塑料袋包装…) จับคู่ไม่ได้ · ใช้กฎกลาง isFeeName (เฉพาะ "ค่า…" จริง)
    const fee = r.is_fee === true || isFeeName(`${str(r.name_cn)}${str(r.spec_cn)}`);
    return normalizeBillLine({ ...r, is_fee: fee, ai_pick: fee ? null : key, ai_conf: r.confidence, decision: null, manual: false, voucher_line_ids: [], rid: null, no: null });
  }).filter((l) => l.name_cn || l.name_th || l.qty != null || l.amount != null)
    .filter((l) => !/^(合计|总计|小计|大写|total)/i.test(str(l.name_cn)))
    // เลขบรรทัดบนกระดาษ (#1..n ต่อเนื่องทุกหน้า) + รหัสแถวคงที่ — ลากย้าย/แบ่งรอบแล้วยังติดแถวเดิม
    .map((l, i) => ({ ...l, no: i + 1, rid: `b${i + 1}` }));
}
export const billTotalOf = (v: unknown) => numOrNull(v);

/** ส่งรูป/PDF + รายการ PO ของร้านนี้ให้ AI อ่าน → หัวบิล + แถว (มีคู่ที่ AI เลือก) */
export async function parseSellerBill(admin: Admin, ref: string | string[], groups: PoGroup[], who?: UseCtx): Promise<{
  header: { is_bill: boolean; seller_text: string | null; bill_no: string | null; bill_date: string | null; currency: string | null; total_amount: number | null;
    /** ★ 2026-11-15 สรุปยอดบิล (付款详情) — ยอดสินค้า/ส่วนลด/ค่าส่งในจีน/ค่าธรรมเนียม/ยอดจ่ายจริง · ไม่มีกล่องนี้ = null */
    summary: BillSummary | null };
  lines: SellerBillLine[]; raw: Row; model: string;
}> {
  const fileParts = await billFileParts(admin, Array.isArray(ref) ? ref : [ref]);   // หลายไฟล์ = หลายหน้าของบิลเดียวกัน
  const { text, idOf } = poCandidatePrompt(groups);
  const raw = await aiChat("ai.seller_bill", SYSTEM_FULL, [{ type: "text", text: `${text}\n\nอ่านบิลในไฟล์ แล้วตอบ JSON ตามโครงที่กำหนด` }, ...fileParts], 4000, SELLER_BILL_MODEL, who);
  const header = {
    is_bill: raw.is_bill !== false,
    seller_text: str(raw.seller_name) || null, bill_no: str(raw.bill_no) || null, bill_date: normDate(raw.bill_date),
    currency: str(raw.currency) || null, total_amount: numOrNull(raw.total_amount),
    summary: summaryFromAi(raw.payment),
  };
  // กันหักส่วนลดซ้ำ (ราคาในแถวหักมาแล้ว) / แบ่งส่วนลดท้ายบิลลงแถว · แถว 运费 ที่อยู่ในสรุปแล้ว = ข้าม (lib/seller-bill-summary)
  const rec = reconcileBillDiscount(sanitizeAiBillLines(raw.lines, idOf), header.summary);
  return { header: { ...header, summary: rec.summary }, lines: rec.lines, raw, model: SELLER_BILL_MODEL };
}

const SYSTEM_PICK = `คุณเป็นผู้ช่วยฝ่ายจัดซื้อ จับคู่ "รายการในบิลร้านจีน" (ข้อความที่อ่านแล้ว) กับ "รายการในใบสั่งซื้อของเรา" (รหัส P1, P2, …)
ตอบ JSON เท่านั้น: { "picks": [ { "i": เลขแถวในบิล, "candidate": "P12 หรือ null", "confidence": 0.0-1.0 } ] }
กฎ: เลือกได้เฉพาะรหัสในรายการที่ให้ · ไม่มีตัวที่เป็นของชิ้นเดียวกันจริง = null (ห้ามเลือกเพื่อให้ครบ)
ดูชนิดของ + ขนาด (มม./ซม./เบอร์) + สี + เบอร์สี/รหัส + ราคา ประกอบกัน · ชนิดเดียวกันแต่ขนาดหรือสีต่างกัน = ไม่ใช่
${BILL_READ_RULES}`;

/**
 * ให้ AI เลือกบรรทัด PO ให้แต่ละแถว "จากข้อความ" (ไม่ส่งรูปซ้ำ — ถูก ~0.01 บาท) — ใช้หลังรู้ร้านแล้ว (ป๊อปโยนรูปบิล)
 * ล้มเหลว = คืนแถวเดิม (ยังจับคู่ด้วยราคา/ชื่อแปล/จำคู่ได้) ไม่ทำให้การสร้างใบล้ม
 */
export async function aiPickCandidates(lines: SellerBillLine[], groups: PoGroup[], who?: UseCtx): Promise<SellerBillLine[]> {
  const items = lines.map((l, i) => ({ l, i })).filter(({ l }) => !l.is_fee);
  if (items.length === 0 || groups.length === 0) return lines;
  const { text, idOf } = poCandidatePrompt(groups);
  const billText = items.map(({ l, i }) => `${i} | ${str(l.name_cn)} ${str(l.spec_cn)} | ${str(l.name_th)} ${str(l.spec_th)} | ${l.qty ?? "?"} ${str(l.unit)} × ¥${l.unit_price ?? "?"}`).join("\n");
  try {
    const raw = await aiChat("ai.seller_bill", SYSTEM_PICK, [{ type: "text", text: `${text}\n\nรายการในบิล (เลขแถว | ชื่อจีน | คำแปล | จำนวน × ราคา):\n${billText}` }], 1500, SELLER_BILL_MODEL, who);
    const picks = Array.isArray(raw.picks) ? (raw.picks as Row[]) : [];
    const byI = new Map(picks.map((p) => [Number(p.i), p]));
    return lines.map((l, i) => {
      const p = byI.get(i); if (!p || l.is_fee) return l;
      const key = idOf.get(str(p.candidate).toUpperCase()) ?? null;
      return { ...l, ai_pick: key, ai_conf: numOrNull(p.confidence) };
    });
  } catch (e) {
    console.error("[seller-bill] aiPickCandidates", (e as Error).message);
    return lines;
  }
}

/** จับคู่ใหม่ทั้งบิล (แถวที่คนตัดสินแล้วไม่แตะ) */
export async function rematchLines(admin: Admin, v: VoucherLite, lines: SellerBillLine[]): Promise<{ lines: SellerBillLine[]; groups: PoGroup[] }> {
  const groups = await loadShopGroups(admin, v);
  const aliases = await loadAliases(admin, v.seller_partner_id);
  return { lines: matchAndSplit(lines, groups, aliases), groups };
}

export type ApplyResult = { inserted: number; updated: number; expenses: number; remembered: number; filledCn: number; backfilled: { po_id: string; po_no: string } | null; lines: SellerBillLine[] };

/**
 * ใส่แถวที่ยืนยันแล้วลงใบสำคัญ — ตรวจทุกแถวก่อนเขียน (กันเขียนครึ่ง ๆ กลาง ๆ)
 *   • บรรทัด PO ที่มาจากใบรับในใบนี้แล้ว → ใส่ราคาจากบิลอย่างเดียว (จำนวนยึดใบรับ)
 *   • บรรทัด PO ที่ยังไม่อยู่ในใบ → เพิ่มรายการผูก PO (แบ่งจำนวนลงใบสั่งผลิตเก่าก่อน)
 *   • นอกใบสั่งซื้อ (เลือกสินค้าเอง sku_pick) → backfillPo = เปิด PO ย้อนหลังให้ร้านนี้ (lib/po-manual) แล้วผูกเหมือนแถว PO
 *                                            → ไม่เปิด = รายการผูกรหัสสินค้าอย่างเดียว (ตอนยืนยันใบ ราคาไปที่ราคาต่อร้าน + สินค้า)
 *   • กดใส่ซ้ำ = รายการที่บิลนี้เคยเพิ่มไว้ถูกแทนด้วยชุดใหม่
 *   • ค่าใช้จ่าย (ค่าส่งในจีน ฯลฯ) ที่เลือก "เพิ่มเป็นค่าใช้จ่าย" → รายการเพิ่มเองไม่ผูก PO
 *   • แถว "ย้าย PO มาร้านนี้" (move_po) — หน้าเว็บย้ายผ่าน API กลาง po-edit ก่อนเรียกฟังก์ชันนี้ (ที่นี่ถือเป็นแถว PO ร้านนี้ธรรมดา)
 */
export async function applySellerBill(admin: Admin, v: VoucherLite, billLinesIn: SellerBillLine[], opts: { remember: boolean; actorName: string | null; previousIds: string[]; protectIds?: string[]; fillCnName?: boolean; actorId?: string | null; billId?: string | null; backfillPo?: boolean; billNo?: string | null; billDate?: string | null }): Promise<ApplyResult> {
  // ★ 2026-11-14 แถวเดียวลงหลาย PO (alloc) → แตกเป็นแถวย่อยชั่วคราว 1 แถว/PO แล้วรวมกลับตอนท้าย (collapseAllocRows)
  const protect = new Set(opts.protectIds ?? []);   // ★ 2026-11-15 ลงใบทีละแถว: รายการในใบของแถวอื่น ห้ามเขียนทับ
  const exp = expandAllocRows(billLinesIn);
  let billLines = exp.parts.map((l) => ({ ...l }));
  // 1) ตรวจทุกแถวก่อนเขียน — แถว PO ต้องเป็นบรรทัดใบสั่งซื้อของร้านนี้ · แถวนอก PO ต้องเป็นสินค้าที่มีจริง
  const check = new Map((await loadShopGroups(admin, v)).map((g) => [g.key, g]));
  const outside = billLines.filter((l) => l.decision === "confirmed" && !l.is_fee && !l.match_key && l.sku_pick);
  const skuRows = new Map<string, Row>();
  if (outside.length) {
    const { data } = await admin.from("skus_v2").select("id, code, name_th, is_active").in("id", [...new Set(outside.map((l) => l.sku_pick!.id))]);
    for (const r of (data ?? []) as Row[]) if (r.is_active !== false) skuRows.set(String(r.id), r);
  }
  billLines.forEach((l, i) => {
    if (l.decision !== "confirmed" || l.is_fee) return;
    const label = l.name_th || l.name_cn || "—";
    if (!l.match_key && l.sku_pick) {
      if (!skuRows.has(l.sku_pick.id)) throw new Error(`แถว #${l.no ?? i + 1} (${label}) — สินค้าที่เลือกไม่พบในคลังแล้ว ให้เลือกใหม่`);
      if (!(num(l.qty) > 0)) throw new Error(`แถว #${l.no ?? i + 1} ยังไม่มีจำนวน — ใส่จำนวนก่อน`);
      return;
    }
    if (!l.match_key || !check.has(l.match_key)) throw new Error(`แถว #${l.no ?? i + 1} (${label}) — บรรทัดใบสั่งซื้อที่เลือกไม่อยู่ในใบสั่งซื้อของร้านนี้แล้ว ให้เลือกจับคู่ใหม่`);
    const g = check.get(l.match_key)!;
    if (!g.lines.every((x) => x.from_gr) && !(num(l.qty) > 0)) throw new Error(`แถว #${l.no ?? i + 1} ยังไม่มีจำนวน — ใส่จำนวนก่อน`);
  });
  const skuLabel = (l: SellerBillLine) => { const r = skuRows.get(l.sku_pick!.id); const code = str(r?.code) || l.sku_pick!.code; const nm = str(r?.name_th) || l.sku_pick!.name; return code ? `[${code}] ${nm}` : nm; };

  // 1.5) นอกใบสั่งซื้อ + ติ๊ก "เปิด PO ย้อนหลัง" → เปิด PO ร้านนี้ผ่านของกลาง แล้วแปลงเป็นแถวผูก PO (กดใส่ซ้ำไม่เปิดใบใหม่อีก)
  let backfilled: ApplyResult["backfilled"] = null;
  if (opts.backfillPo && outside.length) {
    if (!v.seller_name) throw new Error("ใบนี้ยังไม่ระบุร้าน — เปิดใบสั่งซื้อย้อนหลังไม่ได้");
    const r = await createManualPo(admin, {
      seller_name: v.seller_name, seller_partner_id: v.seller_partner_id, currency: v.currency,
      order_date: opts.billDate || undefined,
      note: `เปิดย้อนหลังจากบิลร้าน${opts.billNo ? ` No. ${opts.billNo}` : ""} (ใบสำคัญรับ)`,
      lines: outside.map((l) => ({ item_sku_id: l.sku_pick!.id, item_name: skuLabel(l), qty: num(l.qty), uom: l.sku_pick!.uom, price: num(l.unit_price) })),
    }, { id: opts.actorId ?? "", name: opts.actorName ?? "system" }, { source: "seller_bill", voucher_id: v.id });
    if (!r.ok) throw new Error("เปิดใบสั่งซื้อย้อนหลังไม่สำเร็จ: " + r.error);
    backfilled = { po_id: r.id, po_no: r.po_no };
    billLines = billLines.map((l) => (outside.includes(l) ? { ...l, match_key: groupKey(r.id, l.sku_pick!.id, skuLabel(l)), sku_pick: null } : l));
  }

  // 2) ถอดรายการที่บิลนี้เคยเพิ่มไว้ (กดใส่ซ้ำ) — เฉพาะรายการที่ไม่ได้มาจากใบรับ แล้วโหลดใหม่
  if (opts.previousIds.length) {
    await admin.from("purchase_voucher_lines_v2").update({ is_active: false, updated_at: new Date().toISOString() })
      .in("id", opts.previousIds).eq("voucher_id", v.id).is("gr_line_id", null);
  }
  const groups = opts.previousIds.length || backfilled ? await loadShopGroups(admin, v) : [...check.values()];
  const gMap = new Map(groups.map((g) => [g.key, g]));
  if (billLines.some((l) => l.decision === "confirmed" && !l.is_fee && l.match_key && !gMap.has(l.match_key))) {
    // บรรทัด PO ปิดไปแล้ว (เช่น รับครบ) — คืนรายการเดิมแล้วให้ผู้ใช้เลือกใหม่
    if (opts.previousIds.length) await admin.from("purchase_voucher_lines_v2").update({ is_active: true }).in("id", opts.previousIds).eq("voucher_id", v.id);
    throw new Error("บางบรรทัดใบสั่งซื้อที่เลือกปิดไปแล้ว (รับครบ/ปิดยอด) — กด \"จับคู่ใหม่\" แล้วเลือกอีกครั้ง");
  }

  // 3) เขียน
  const skuIds = [...new Set([...groups.map((g) => g.item_sku_id ?? ""), ...billLines.map((l) => l.sku_pick?.id ?? "")].filter(Boolean))];
  const skuMap = await loadSkus(admin, skuIds);
  const { data: mx } = await admin.from("purchase_voucher_lines_v2").select("sort_order").eq("voucher_id", v.id).order("sort_order", { ascending: false }).limit(1);
  let sort = num(((mx ?? [])[0] as Row | undefined)?.sort_order) + 1;
  let inserted = 0, updated = 0, expenses = 0;
  const now = new Date().toISOString();
  const out: SellerBillLine[] = [];
  const { data: poLineRows } = groups.length
    ? await admin.from("purchase_order_lines_v2").select("id, item_name").in("id", groups.flatMap((g) => g.lines.map((x) => x.id)).slice(0, 2000))
    : { data: [] as Row[] };
  const fullName = new Map(((poLineRows ?? []) as Row[]).map((r) => [String(r.id), str(r.item_name)]));

  // ★ 2026-11-14 ส่วนลดของแถวบิล → ส่วนลดของรายการในใบ (แบบ % = % เดิม · แบบยอดเงิน = แบ่งตามจำนวน)
  const discFor = (l: SellerBillLine, partQty: number): { discount: number | null; discount_pct: number | null } => {
    const pct = num(l.discount_pct);
    if (pct > 0) return { discount: null, discount_pct: pct };
    const d = num(l.discount), q = num(l.qty);
    if (!(d > 0) || !(q > 0)) return { discount: null, discount_pct: null };
    return { discount: Math.round((d * partQty / q) * 100) / 100, discount_pct: null };
  };
  /** รายการจากใบรับ (จำนวนยึดใบรับ) → ใช้ส่วนลดเป็น % ให้สัดส่วนเท่าบิล */
  const discPctFor = (l: SellerBillLine): number | null => {
    const pct = num(l.discount_pct); if (pct > 0) return pct;
    const gross = num(l.qty) * num(l.unit_price);
    return num(l.discount) > 0 && gross > 0 ? Math.round((num(l.discount) / gross) * 100 * 1000) / 1000 : null;
  };

  for (const l of billLines) {
    const ids: string[] = [];
    const price = num(l.unit_price) > 0 ? num(l.unit_price) : null;
    if (l.decision === "expense" && l.is_fee) {
      const name = [l.name_th, l.name_cn ? `(${l.name_cn})` : null].filter(Boolean).join(" ") || "ค่าใช้จ่ายในบิลร้าน";
      const qty = num(l.qty) > 0 ? num(l.qty) : 1;
      const unit = price ?? (num(l.amount) > 0 ? num(l.amount) / qty : null);
      const { data: ins, error } = await admin.from("purchase_voucher_lines_v2").insert({ voucher_id: v.id, item_name: name, qty, unit_price: unit, price_source: unit != null ? "bill" : "none", sort_order: sort++ }).select("id").single();
      if (error || !ins) throw new Error("เพิ่มค่าใช้จ่ายไม่สำเร็จ: " + (error?.message ?? ""));
      ids.push(String((ins as Row).id)); expenses++;
    } else if (l.decision === "confirmed" && l.match_key) {
      const g = gMap.get(l.match_key)!;
      // ใส่ราคาให้บรรทัดที่มาจากใบรับ (จำนวนยึดใบรับ)
      for (const gl of g.lines.filter((x) => x.from_gr && x.voucher_line_id)) {
        if (price != null) {
          await admin.from("purchase_voucher_lines_v2").update({ unit_price: price, price_source: "bill", discount: null, discount_pct: discPctFor(l), updated_at: now }).eq("id", gl.voucher_line_id!).eq("voucher_id", v.id);
          updated++;
        }
        // ★ 2026-11-15 จดว่ารายการจากใบรับนี้มาจากแถวบิลไหน (เดิมไม่จด → แถวโชว์ "ยังไม่ลงใบ" ทั้งที่ลงแล้ว · หน้าใบแยกตามบิลไม่ได้)
        //   ปลอดภัย: ขั้น "ถอดรายการเดิม" ข้ามรายการจากใบรับเสมอ (gr_line_id ไม่ว่าง) → ไม่โดนปิด
        ids.push(gl.voucher_line_id!);
      }
      // บรรทัดที่ยังไม่ได้มาจากใบรับ → เพิ่ม/อัปเดตรายการผูก PO
      const open = g.lines.filter((x) => !x.from_gr);
      const hasGr = g.lines.some((x) => x.from_gr);
      if (open.length && !hasGr) {
        const sku = g.item_sku_id ? skuMap.get(g.item_sku_id) : undefined;
        const basis = parentBasis(sku);
        for (const a of distributeQty(num(l.qty), open)) {
          const gl = open.find((x) => x.id === a.id)!;
          if (gl.voucher_line_id && !protect.has(gl.voucher_line_id)) {
            await admin.from("purchase_voucher_lines_v2").update({ qty: a.qty, unit_price: price, price_source: price != null ? "bill" : "none", ...discFor(l, a.qty), updated_at: now }).eq("id", gl.voucher_line_id).eq("voucher_id", v.id);
            ids.push(gl.voucher_line_id); updated++;
            continue;
          }
          const { data: ins, error } = await admin.from("purchase_voucher_lines_v2").insert({
            voucher_id: v.id, po_id: g.po_id, po_line_id: gl.id, po_no: g.po_no, item_sku_id: g.item_sku_id,
            item_name: fullName.get(gl.id) || (g.code ? `[${g.code}] ${g.item_name}` : g.item_name), uom: g.uom, qty: a.qty,
            unit_price: price ?? g.unit_price, price_source: price != null ? "bill" : g.unit_price != null ? "po" : "none",
            cbm_per_unit: basis.cbm, kg_per_unit: basis.kg, sort_order: sort++, ...discFor(l, a.qty),
          }).select("id").single();
          if (error || !ins) throw new Error("เพิ่มรายการไม่สำเร็จ: " + (error?.message ?? ""));
          ids.push(String((ins as Row).id)); inserted++;
        }
      }
    } else if (l.decision === "confirmed" && !l.is_fee && l.sku_pick) {
      // นอกใบสั่งซื้อ (ไม่เปิด PO ย้อนหลัง) → รายการผูกรหัสสินค้าอย่างเดียว · ขนาด/น้ำหนักจากตัวแม่
      const basis = parentBasis(skuMap.get(l.sku_pick.id));
      const { data: ins, error } = await admin.from("purchase_voucher_lines_v2").insert({
        voucher_id: v.id, item_sku_id: l.sku_pick.id, item_name: skuLabel(l), uom: l.sku_pick.uom, qty: num(l.qty),
        unit_price: price, price_source: price != null ? "bill" : "none", cbm_per_unit: basis.cbm, kg_per_unit: basis.kg, sort_order: sort++, ...discFor(l, num(l.qty)),
      }).select("id").single();
      if (error || !ins) throw new Error("เพิ่มรายการไม่สำเร็จ: " + (error?.message ?? ""));
      ids.push(String((ins as Row).id)); inserted++;
    }
    out.push({ ...l, voucher_line_ids: ids, move_po: null });   // ย้าย PO ทำไปแล้ว (หน้าเว็บ) — ไม่ถามซ้ำตอนกดใส่ใหม่
  }

  // 4) จำคู่ (ชื่อจีน ↔ สินค้า ของร้านนี้)
  let remembered = 0;
  const partnerId = v.seller_partner_id;
  if (opts.remember && partnerId) {
    for (const l of billLines) {
      if (l.decision !== "confirmed" || l.is_fee || !l.name_cn) continue;
      const g = l.match_key ? gMap.get(l.match_key) : undefined;
      const target = g ? { item_sku_id: g.item_sku_id, item_name: g.item_sku_id ? null : g.item_name } : l.sku_pick ? { item_sku_id: l.sku_pick.id, item_name: null } : null;
      if (!target) continue;
      // ★ 2026-12-04 จำ 2 กุญแจ: ชื่อ+สเปก (เดิม) + รหัสรุ่นของร้าน (XZ7242) ถ้ามี — lib/seller-bill-match aliasKeysOf
      let saved = false;
      for (const key of aliasKeysOf(l)) {
        const { data: ex } = await admin.from("supplier_item_aliases").select("id, times_used").eq("supplier_partner_id", partnerId).eq("alias_key", key).maybeSingle();
        const patch = { name_cn: l.name_cn, spec_cn: l.spec_cn, name_th: [l.name_th, l.spec_th].filter(Boolean).join(" ") || null, ...target, last_unit_price: num(l.unit_price) > 0 ? num(l.unit_price) : null, currency: v.currency, last_used_at: now, updated_at: now, is_active: true };
        const { error } = ex
          ? await admin.from("supplier_item_aliases").update({ ...patch, times_used: num((ex as Row).times_used) + 1 }).eq("id", String((ex as Row).id))
          : await admin.from("supplier_item_aliases").insert({ ...patch, supplier_partner_id: partnerId, alias_key: key, created_by: opts.actorName, times_used: 1 });
        if (!error) saved = true;
      }
      if (saved) remembered++;
    }
  }
  // 5) เติมชื่อจีนให้สินค้าที่ยังไม่มี (ชื่อ + สเปกตามบิลร้าน) — ไม่ทับชื่อที่มีอยู่แล้ว
  let filledCn = 0;
  if (opts.fillCnName !== false) {
    const items = billLines.flatMap((l) => {
      if (l.decision !== "confirmed" || l.is_fee) return [];
      const skuId = l.match_key ? gMap.get(l.match_key)?.item_sku_id : l.sku_pick?.id;
      const name = cnNameForSku(l);
      return skuId && name ? [{ sku_id: skuId, name_cn: name }] : [];
    });
    filledCn = await fillSkuCnNames(admin, items, { id: opts.actorId ?? null, name: opts.actorName }, "seller_bill", opts.billId ?? null);
  }
  await recomputeVoucher(admin, v.id);
  return { inserted, updated, expenses, remembered, filledCn, backfilled, lines: collapseAllocRows(billLinesIn, out, exp.parent) };
}

/**
 * ★ 2026-11-15 ลบรายการในใบสำคัญ (ปุ่มลบท้ายแถว) ที่มาจากบิลร้าน → ถอดรหัสรายการนั้นออกจากแถวในบิล
 * เดิมบิลยังโชว์ "ยืนยันแล้ว / ใส่ลงใบแล้ว" ค้าง ทั้งที่รายการถูกลบไปแล้ว
 *   แถวที่ไม่เหลือรายการในใบ = กลับเป็น "ยังไม่ได้เช็ก" (decision = null) → ต้องกดยืนยัน/ข้ามใหม่ ไม่เด้งกลับเองตอนกดใส่ลงใบอีกครั้ง
 *   บิลที่ไม่เหลือแถวไหนใส่ลงใบแล้ว = สถานะกลับเป็น "ยังไม่ได้ใส่ลงใบ" (parsed)
 * คืนจำนวนแถวในบิลที่ถูกถอด
 */
export async function unlinkVoucherLineFromSellerBills(admin: Admin, voucherId: string, lineId: string): Promise<number> {
  const { data: bills } = await admin.from("purchase_delivery_bills").select("id, lines, status").eq("voucher_id", voucherId).eq("kind", "seller").not("is_active", "is", false);
  let touched = 0;
  for (const b of (bills ?? []) as Row[]) {
    const lines = Array.isArray(b.lines) ? (b.lines as Row[]) : [];
    let hit = false;
    const next = lines.map((l) => {
      const ids = Array.isArray(l.voucher_line_ids) ? (l.voucher_line_ids as unknown[]).map(String) : [];
      if (!ids.includes(lineId)) return l;
      hit = true; touched++;
      const rest = ids.filter((x) => x !== lineId);
      return rest.length ? { ...l, voucher_line_ids: rest } : { ...l, voucher_line_ids: [], decision: null };
    });
    if (!hit) continue;
    const anyApplied = next.some((l) => Array.isArray(l.voucher_line_ids) && (l.voucher_line_ids as unknown[]).length > 0);
    const patch: Row = { lines: next, updated_at: new Date().toISOString() };
    if (!anyApplied && b.status === "applied") { patch.status = "parsed"; patch.applied_at = null; }
    await admin.from("purchase_delivery_bills").update(patch).eq("id", String(b.id));
  }
  return touched;
}

/**
 * ★ 2026-11-15 สรุปยอดบิลร้าน (付款详情) → หัวใบสำคัญรับ (ตอนกดใส่ลงใบ / แก้สรุปของบิลที่ใส่แล้ว)
 *   ค่าส่งในจีน (+ ค่าธรรมเนียมที่เป็นหยวน) → seller_ship_foreign · ค่าธรรมเนียมบาท → pay_fee_thb · ยอดจ่ายจริงบาท (ทุกบิล) → paid_total_thb
 *   เรท: ทุกบิลมียอดจ่ายจริงเป็นบาท + ค่าสินค้าในบิลเท่ากับในใบ → ตั้งเรทให้ "ยอดจ่ายร้าน" ตรงยอดจ่ายจริงพอดี (fxForTargetThb แบบ shop)
 *   ไม่มีบิลไหนมีสรุป = ไม่แตะค่าที่คนใส่เองที่หัวใบ
 */
export async function syncSellerBillExtras(admin: Admin, voucherId: string): Promise<{ updated: boolean; fx: number | null }> {
  const { data: vr } = await admin.from("purchase_vouchers_v2").select("id, currency, fx_rate, ship_method, ship_rate, ship_rate_cube, ship_rate_kg, ship_manual_total").eq("id", voucherId).maybeSingle();
  if (!vr) return { updated: false, fx: null };
  const v = vr as Row;
  const { data: bs } = await admin.from("purchase_delivery_bills").select("id, lines, summary").eq("voucher_id", voucherId).eq("kind", "seller").not("is_active", "is", false);
  const bills = ((bs ?? []) as Row[]).map((b) => ({ lines: (Array.isArray(b.lines) ? (b.lines as Row[]) : []).map(normalizeBillLine), summary: normalizeBillSummary(b.summary) }));
  const withSum = bills.filter((b) => b.summary);
  if (withSum.length === 0) return { updated: false, fx: null };
  const foreign = isCNY(String(v.currency ?? ""));
  let ship = 0, feeThb = 0, paidThb = 0;
  let allPaidThb = bills.length > 0;
  for (const b of bills) {
    const s = b.summary;
    if (!s || s.paid_currency !== "THB" || !(Number(s.paid_total) > 0)) allPaidThb = false;
    if (!s) continue;
    ship += Number(s.ship) || 0;
    if (s.fee_currency === "THB") feeThb += Number(s.fee) || 0; else if (foreign) ship += Number(s.fee) || 0;
    if (s.paid_currency === "THB") paidThb += Number(s.paid_total) || 0;
  }
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const patch: Row = { seller_ship_foreign: ship > 0 ? r2(ship) : null, pay_fee_thb: feeThb > 0 ? r2(feeThb) : null, paid_total_thb: allPaidThb && paidThb > 0 ? r2(paidThb) : null, updated_at: new Date().toISOString() };
  let fx: number | null = null;
  if (foreign && allPaidThb && paidThb > 0) {
    const { data: ls } = await admin.from("purchase_voucher_lines_v2").select("qty, unit_price, cbm_per_unit, kg_per_unit, ship_method, discount, discount_pct").eq("voucher_id", voucherId).not("is_active", "is", false);
    const lines = ((ls ?? []) as Row[]).map((l) => ({ qty: num(l.qty), unit_price: l.unit_price == null ? null : num(l.unit_price), cbm_per_unit: l.cbm_per_unit == null ? null : num(l.cbm_per_unit), kg_per_unit: l.kg_per_unit == null ? null : num(l.kg_per_unit),
      ship_method: l.ship_method === "cube" || l.ship_method === "weight" ? l.ship_method as ShipMethod : null, discount: l.discount == null ? null : num(l.discount), discount_pct: l.discount_pct == null ? null : num(l.discount_pct) }));
    const header = { currency: String(v.currency ?? "RMB"), fx_rate: 1, ship_method: (v.ship_method as ShipMethod) ?? "none", ship_rate: v.ship_rate == null ? null : num(v.ship_rate),
      ship_rate_cube: v.ship_rate_cube == null ? null : num(v.ship_rate_cube), ship_rate_kg: v.ship_rate_kg == null ? null : num(v.ship_rate_kg), ship_manual_total: v.ship_manual_total == null ? null : num(v.ship_manual_total),
      seller_ship_foreign: patch.seller_ship_foreign as number | null, pay_fee_thb: patch.pay_fee_thb as number | null };
    const voucherGoods = lines.reduce((a, l) => a + num(l.qty) * num(l.unit_price) - (num(l.discount_pct) > 0 ? num(l.qty) * num(l.unit_price) * num(l.discount_pct) / 100 : num(l.discount)), 0);
    const billGoods = bills.reduce((a, b) => a + billNetGoods(b.lines) + b.lines.filter((l) => l.is_fee && l.decision === "expense").reduce((x, l) => x + (Number(l.amount) || 0), 0), 0);
    // ค่าสินค้าในแถวของทุกบิลต้องตรง "ยอดสินค้า − ส่วนลด" ในสรุป (ไม่งั้นเรทจะเพี้ยนเพื่อกลบส่วนลดซ้ำ/แถวตกหล่น)
    const billsOk = bills.every((b) => { const s = b.summary; if (!s || !(Number(s.goods_total) > 0)) return true; const exp = Number(s.goods_total) - (Number(s.discount_total) || 0); return Math.abs(billNetGoods(b.lines) - exp) <= Math.max(0.05, exp * 0.002); });
    // + ค่าสินค้าในบิลต้องเท่ากับในใบ (ใบไม่มีรายการอื่นที่บิลไม่ได้คิด) ถึงจะคิดเรทจากยอดจ่ายได้ถูก
    if (billsOk && voucherGoods > 0 && Math.abs(billGoods - voucherGoods) <= Math.max(0.05, voucherGoods * 0.005)) {
      fx = fxForTargetThb(header, lines, paidThb, "shop");
      if (fx) patch.fx_rate = fx;
    }
  }
  await admin.from("purchase_vouchers_v2").update(patch).eq("id", voucherId);
  await recomputeVoucher(admin, voucherId);
  return { updated: true, fx };
}

/** ไฟล์ของบิล (บิลหลายหน้า = raw.files · ไม่งั้น r2_key) — ใช้ให้ AI อ่านซ้ำ */
export function billFileRefs(bill: Row): string[] {
  const raw = (bill.raw ?? null) as Row | null;
  const files = Array.isArray(raw?.files) ? (raw!.files as unknown[]).map(String).filter(Boolean) : [];
  return files.length ? files : [String(bill.r2_key ?? "")].filter(Boolean);
}
