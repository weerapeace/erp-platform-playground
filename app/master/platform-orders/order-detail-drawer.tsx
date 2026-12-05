"use client";

// 🧾 drawer ออเดอร์ตัวกลาง (ของกลาง · ลงทะเบียน key "order-detail-drawer")
//   เจ้าของเลือก widget 2026-12-05 (สเปกช่องทางขาย ข้อ 1.2 + 3.4 · ข้อเสนอ 1-4): ใช้ตัวเดียวทั้งศูนย์ออเดอร์ · แดชบอร์ดช่องทางขาย · หน้ากำไร
//   = Drawer กลาง + OrderDetailView (ข้อมูล/สินค้า/กำไร/การชำระเงิน/ประวัติ/จัดการออเดอร์)
//   ปุ่มก่อนหน้า/ถัดไป + ลูกศร ↑↓ · ขยายเต็ม · ปิด X/กดนอก/Esc = ของ Drawer กลาง (prop nav) · มือถือเต็มจอ · โหลดข้อมูลตอนเปิดเท่านั้น
// ใช้: <OrderDetailDrawer id={openId} ids={rows.map(r => r.id)} onNavigate={setOpenId} onClose={() => setOpenId(null)} />

import { Drawer } from "@/components/modal";
import { Icon } from "@/components/icon";
import { OrderDetailView } from "./order-detail-view";

export function OrderDetailDrawer({ id, ids, title, onNavigate, onClose, onChanged }: {
  id: string;
  /** ลำดับออเดอร์ในรายการที่เปิดมา (ไว้เลื่อนก่อนหน้า/ถัดไป) — ไม่ส่ง = ไม่มีปุ่มเลื่อน */
  ids?: readonly string[];
  title?: string | null;
  onNavigate?: (id: string) => void;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const fullUrl = `/master/platform-orders/${encodeURIComponent(id)}`;
  return (
    <Drawer open onClose={onClose} size="xl" storageKey="platform-order-detail" title={title || "รายละเอียดออเดอร์"}
      nav={ids && onNavigate ? { ids, id, onNavigate } : undefined}
      headerActions={() => (
        <a href={fullUrl} target="_blank" rel="noopener noreferrer" title="เปิดเต็มหน้าในแท็บใหม่ (ลิงก์ส่งต่อได้)"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">
          <Icon value="i:external-link" /><span className="hidden sm:inline">เต็มหน้า</span>
        </a>
      )}>
      <OrderDetailView key={id} id={id} layout="drawer" onChanged={onChanged} />
    </Drawer>
  );
}
