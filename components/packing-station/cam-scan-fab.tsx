"use client";

/**
 * 📷 ปุ่มลอย "ยิงด้วยกล้อง" (มือถือ · เจ้าของเลือก 2026-12-16 ข้อเสนอ 1)
 *   กด = เปิด/ปิดการอ่านบาร์โค้ดจากกล้องตัวที่อัดคลิปอยู่ (ค่า camScan เดิมในตั้งค่าสถานี — ไม่เปิดกล้องตัวที่ 2 ไม่แย่งกับการอัด)
 *   กล้องปิดอยู่ = เปิดกล้องให้ด้วย · iPhone อ่านบาร์โค้ดจากกล้องไม่ได้ = แจ้งให้ใช้เครื่องยิงหรือพิมพ์เลข
 *   ลอยเหนือแถบปุ่มล่างจอ (กำลังแพ็ค) หรือเหนือแถบเมนูแอป (ยังไม่เปิดออเดอร์)
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";

export function CamScanFab({ on, starting, canDetect, raised, onToggle, onUnsupported }: {
  /** กำลังอ่านบาร์โค้ดจากกล้องอยู่ */
  on: boolean;
  /** กล้องกำลังเปิด */
  starting: boolean;
  canDetect: boolean;
  /** true = มีแถบปุ่ม "แพ็คเสร็จ" อยู่ล่างจอ → ยกปุ่มขึ้นสูงกว่า */
  raised: boolean;
  onToggle: () => void;
  onUnsupported: () => void;
}) {
  const t = useT();
  const label = on ? t("หยุดอ่านบาร์โค้ดจากกล้อง", "Stop camera scanning") : t("ยิงบาร์โค้ดด้วยกล้อง", "Scan with camera");
  return (
    <div className="pointer-events-none fixed right-4 z-[36] flex flex-col items-end gap-1.5 lg:hidden"
      style={{ bottom: `calc(env(safe-area-inset-bottom) + ${raised ? "6.5rem" : "5.5rem"})` }}>
      {on && <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow">{starting ? t("กำลังเปิดกล้อง…", "Starting camera…") : t("ส่องบาร์โค้ดที่กล้อง", "Point the camera at a barcode")}</span>}
      <button type="button" aria-label={label} title={label} aria-pressed={on}
        onClick={(e) => { e.currentTarget.blur(); if (!canDetect) onUnsupported(); else onToggle(); }}
        className={`pointer-events-auto grid h-14 w-14 place-items-center rounded-full text-2xl text-white shadow-lg ${on ? "bg-emerald-600 ring-4 ring-emerald-200" : canDetect ? "bg-slate-900" : "bg-slate-400"}`}>
        <Icon name={on ? "cancel" : "camera"} />
      </button>
    </div>
  );
}
