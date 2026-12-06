"use client";

/**
 * แถวการ์ดบนสุดของมุมมองหน้าร้าน — ใช้การ์ดกลาง StatFilterCards (ไม่ทำการ์ดเอง)
 * กติกาว่ารายการไหนอยู่แท็บ/กองไหน = lib/platform-listing-health (inShopTab · inShopQueue)
 *
 * เจ้าของ 2026-11-23: ใบแรก "งานที่ต้องทำ" (ยอดรวมปัญหาที่ไม่ได้กรองอะไร) ชวนงง → เปลี่ยนเป็น
 *   "สินค้าที่ขายอยู่" (เปิดหน้ามาเจอ · ไม่โชว์ตัวที่ปิดขาย) + "สินค้าทั้งหมด" (รวมตัวที่ปิดขาย) แล้วตามด้วยกองปัญหา
 *   กองปัญหา (ไม่มีรูป/ซ้ำ/ยังไม่จับคู่/ของขวัญ) นับเฉพาะตัวที่ขายอยู่ (ข้อ 1)
 * โชว์เฉพาะกองที่มีของ (กองว่าง = ไม่ต้องทำ ไม่ต้องรก) · กดกองที่เลือกอยู่ซ้ำ = กลับไป "สินค้าที่ขายอยู่"
 */
import { StatFilterCards, StatFilterDropdown, type StatFilterCard } from "@/components/stat-filter-cards";
import { SHOP_QUEUES, SHOP_TABS, inShopQueue, inShopTab, type ShopItem, type ShopParent, type ShopQueue, type ShopTab } from "@/lib/platform-listing-health";

/** กองของรายการบนร้าน + กอง "ไม่มีรูปในระบบ" (เป็นสินค้าของเรา) · none = ไม่กรองกอง (ใช้แท็บ) */
export type QueueKey = ShopQueue | "noimg_erp" | "none";

/** การ์ดที่เป็นแท็บ (ไม่ใช่กอง) */
const TAB_CARDS: { tab: ShopTab; label: string; hint: string }[] = [
  { tab: "selling", label: "สินค้าที่ขายอยู่", hint: "เปิดขายอยู่บนร้าน (รวมตัวที่ของหมดแต่ยังเปิดขาย) · ไม่โชว์ตัวที่ปิดขาย / รอตรวจ" },
  { tab: "all", label: "สินค้าทั้งหมด", hint: "ทุกรายการบนร้าน รวมตัวที่ปิดขาย" },
];
const tabKey = (t: ShopTab) => `tab:${t}`;

export function ShopQueues({ items, noImage, value, tab, onChange, onPickTab, compact = false, dropdown = false }: {
  items: ShopItem[];
  /** สินค้าแบรนด์นี้ที่ไม่มีรูปปก (null = ยังไม่ได้เลือกแบรนด์) */
  noImage: ShopParent[] | null;
  value: QueueKey;
  /** แท็บที่เลือกอยู่ (การ์ด "ขายอยู่ / ทั้งหมด" ติดสีตามนี้ตอนไม่ได้เลือกกอง) */
  tab: ShopTab;
  onChange: (k: QueueKey) => void;
  onPickTab: (t: ShopTab) => void;
  /** ยุบเป็นปุ่ม dropdown ตัวเดียว (StatFilterDropdown · สเปก 6 ธ.ค. ส่วน 2 ข้อ 3) — กองสีแดงมีของ = จุดแดงบนปุ่ม */
  dropdown?: boolean;
  /** การ์ดแถวเดียวแบบเตี้ย (StatFilterCards compact) */
  compact?: boolean;
}) {
  const counts = SHOP_QUEUES.map((q) => ({ ...q, n: items.filter((it) => inShopQueue(it, q.key)).length }));
  const noneImg = noImage?.filter((p) => p.image_state === "none").length ?? 0;
  const skuOnly = noImage?.filter((p) => p.image_state === "sku_only").length ?? 0;

  // แบบ dropdown = ไม่มีแถบแท็บแยกแล้ว → ใส่ทุกสถานะ (หมด/ปิดขาย/รอตรวจ…) ในรายการเดียว · กองที่ชื่อซ้ำสถานะ (ยังไม่จับคู่) ใช้กองแทน
  const tabCards = dropdown
    ? SHOP_TABS.filter((t) => t.key !== "notlisted" && !SHOP_QUEUES.some((q) => q.key === t.key)).map((t) => ({ tab: t.key, label: TAB_CARDS.find((c) => c.tab === t.key)?.label ?? t.label, hint: TAB_CARDS.find((c) => c.tab === t.key)?.hint }))
    : TAB_CARDS;
  const cards: StatFilterCard[] = [
    ...tabCards.map((c) => { const n = items.filter((it) => inShopTab(it, c.tab)).length; return { key: tabKey(c.tab), label: c.label, value: n, hint: c.hint, keep: c.tab === "selling" || c.tab === "all" }; }),
    ...counts.filter((q) => q.n > 0).map((q) => ({
      key: q.key, label: q.label, value: q.n, tone: q.tone === "neutral" ? "neutral" as const : q.tone, hint: q.why, alert: q.tone === "danger",
    })),
  ];
  if (noneImg + skuOnly > 0) {
    cards.push({ key: "noimg_erp", label: "ไม่มีรูปในระบบ", value: noneImg, tone: "warning", hint: skuOnly ? `อีก ${skuOnly.toLocaleString()} มีรูป SKU แต่ยังไม่ตั้งปก` : "ลงร้านใหม่ไม่ได้ถ้าไม่มีรูป" });
  }
  // ไม่ได้เลือกกอง → ติดสีการ์ดแท็บ (ถ้าแท็บที่เลือกในแถบซ้ายไม่ใช่ ขายอยู่/ทั้งหมด = ไม่มีใบไหนติดสี)
  const selected = value !== "none" ? value : tabKey(tab);
  // แบบ dropdown: แท็บที่เลือกจากแถบซ้าย (เช่น หมด/รอตรวจ) ไม่มีในรายการ → เติมให้ ปุ่มจะได้บอกตรงกับที่แสดงอยู่
  if (dropdown && value === "none" && !cards.some((c) => c.key === selected) && tab !== "notlisted") {
    cards.splice(2, 0, { key: selected, label: SHOP_TABS.find((t) => t.key === tab)?.label ?? tab, value: items.filter((it) => inShopTab(it, tab)).length, keep: true });
  }
  const pick = (k: string) => (k.startsWith("tab:") ? onPickTab(k.slice(4) as ShopTab) : onChange(k as QueueKey));
  if (dropdown) return <StatFilterDropdown label="แสดง" cards={cards} value={selected} onChange={pick} />;
  return <StatFilterCards cards={cards} value={selected} compact={compact} onChange={pick} />;
}

/** คำอธิบายของกอง (โชว์เหนือตารางตอนเลือกกอง) */
export function queueWhy(k: QueueKey): string {
  if (k === "noimg_erp") return "สินค้าในระบบที่ไม่มีรูปปก — สร้างงานถ่ายรูป/ทำรูป · ตัวที่มีรูป SKU อยู่แล้ว ตั้งรูปปกได้เลย";
  return SHOP_QUEUES.find((q) => q.key === k)?.why ?? "";
}

export function queueLabel(k: QueueKey): string {
  if (k === "noimg_erp") return "ไม่มีรูปในระบบ";
  return SHOP_QUEUES.find((q) => q.key === k)?.label ?? "";
}
