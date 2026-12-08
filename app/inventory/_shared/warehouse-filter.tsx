"use client";

/**
 * ตัวเลือกคลัง (เฉพาะหน้าคลังสินค้า) — ตัวหนังสือล้วน ไม่มีกรอบ ไอคอนเส้นนำหน้า ขีดเส้นใต้ตัวที่เลือก
 * ใช้ของกลาง UnderlineChoices · ไอคอนตามสเปกหน้า 2 (Warehouse-page-spec):
 *   ทั้งหมด=ตาราง · วัตถุดิบ=ลูกบาศก์ · ระหว่างผลิต=เฟือง · สินค้าสำเร็จ=กล่องติ๊กถูก · ของเสีย/ซ่อม=ลูกศรวน
 *   โกดังออนไลน์=ลูกโลก · สาขา=ร้านค้า · อื่น ๆ=โกดัง
 */
import { UnderlineChoices } from "@/components/underline-choices";
import type { WhTab } from "./common";

/** ไอคอนของคลัง — ดูชนิด (kind) ก่อน แล้วค่อยดูชื่อ (ออนไลน์/สาขา) */
export function warehouseIcon(w: Pick<WhTab, "kind" | "name" | "code">): string {
  const n = `${w.name} ${w.code}`.toLowerCase();
  if (w.kind === "raw") return "i:cube";
  if (w.kind === "wip") return "i:settings";
  if (w.kind === "fg") return "i:square-check";
  if (w.kind === "scrap") return "i:refresh";
  if (n.includes("ออนไลน์") || n.includes("online")) return "i:world";
  if (n.includes("สาขา") || n.includes("branch")) return "i:building-store";
  return "i:building-warehouse";
}

export function WarehouseFilter({ whTabs, value, onChange, className = "" }: {
  whTabs: WhTab[];
  /** warehouse id ที่เลือก (null = ทั้งหมด) */
  value: string | null;
  onChange: (id: string | null) => void;
  className?: string;
}) {
  const ALL = "__all__";
  return (
    <UnderlineChoices label="คลัง" className={className}
      options={[{ key: ALL, label: "ทั้งหมด", icon: "i:table" }, ...whTabs.map((w) => ({ key: w.id, label: w.name, icon: warehouseIcon(w), title: w.code }))]}
      value={value ?? ALL} onChange={(k) => onChange(k === ALL ? null : k)} />
  );
}

/** ชื่อคลังที่เลือก (ไว้ใส่บรรทัดสรุปตัวกรอง) */
export const warehouseLabel = (whTabs: WhTab[], id: string | null) => (id ? whTabs.find((w) => w.id === id)?.name ?? "—" : "ทั้งหมด");
