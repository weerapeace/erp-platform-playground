"use client";

/**
 * ป๊อปอัปใบเสร็จของ subscription 1 รายการ (ปุ่ม 🧾 ในตาราง)
 * เนื้อในคือแผงบิลกลาง SubBillsPanel ตัวเดียวกับคอลัมน์ขวาในฟอร์มแก้ไข — แก้ที่แผงเดียว ทั้งสองที่เปลี่ยนตาม
 * (แนบ/ลากวาง/ดึงจากเมล · เดือนที่ขาด · เตือนซ้ำ/ยอดไม่ตรง · แก้ · ลบแบบย้อนกลับได้)
 */
import { ERPModal } from "@/components/modal";
import type { Subscription, SubSettings } from "@/lib/subscriptions";
import { SubBillsPanel } from "./sub-bills-panel";

export function InvoicesModal({ sub, canEdit, settings, onClose }: {
  sub: Subscription | null;
  canEdit: boolean;
  settings?: SubSettings | null;
  onClose: () => void;
}) {
  return (
    <ERPModal open={!!sub} onClose={onClose} size="md" storageKey="subs-invoices"
      title={sub ? `🧾 ใบเสร็จ · ${sub.name}` : "ใบเสร็จ"}
      description="บิลรายเดือน — PDF (อ่านยอด/วันที่ให้อัตโนมัติ) หรือรูปบิล · ลากไฟล์มาวางได้"
      footer={<button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">ปิด</button>}>
      {sub && <SubBillsPanel sub={sub} canEdit={canEdit} settings={settings} className="border-0 p-0" />}
    </ERPModal>
  );
}
