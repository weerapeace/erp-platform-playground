/**
 * ลบบิล/ใบเสร็จแบบ "ย้อนกลับได้" — ใช้ร่วมกันทั้งแผงบิลในฟอร์ม (sub-bills-panel) และแท็บใบเสร็จรวม (all-invoices-view)
 *
 * วิธีทำงาน: ซ่อนแถวทันที แล้วรอจนปุ่ม "ย้อนกลับ" ในแจ้งเตือนหมดเวลา ค่อยส่งคำสั่งลบจริง
 * - ตัวจับเวลาอยู่ระดับโมดูล → ปิดฟอร์ม/สลับแท็บแล้วยังลบตามเวลา และทั้ง 2 หน้ารู้ว่าใบไหนกำลังรอลบ (ไม่โผล่กลับตอนโหลดใหม่)
 * - ปิดเบราว์เซอร์ก่อนหมดเวลา = ยังไม่ลบ (ปลอดภัยฝั่งไม่หาย)
 * ไม่ใช้ soft delete เพราะตาราง subscription_invoices ถูกอ่านหลายที่ + แอปเก่า (ดู memory app_subscription_module)
 */
import { UNDO_MS } from "@/components/toast";
import { apiFetch } from "@/lib/api";

const pendingDeletes = new Map<string, ReturnType<typeof setTimeout>>();

/** ใบนี้กดลบไปแล้ว รอหมดเวลาย้อนกลับอยู่ → ตอนโหลดรายการใหม่ให้กรองทิ้ง */
export const isBillDeletePending = (invId: string) => pendingDeletes.has(invId);

/**
 * ตั้งเวลาลบบิล · คืนฟังก์ชัน cancel() สำหรับปุ่มย้อนกลับ (true = ยกเลิกทัน · false = ลบไปแล้ว)
 * onDone เรียกเมื่อลบสำเร็จ · onError เรียกเมื่อลบไม่สำเร็จ (ให้หน้าที่เรียกโหลดรายการใหม่)
 */
export function scheduleBillDelete(
  subId: string,
  invId: string,
  { onDone, onError }: { onDone?: () => void; onError?: (e: unknown) => void } = {},
): () => boolean {
  const prev = pendingDeletes.get(invId);
  if (prev) clearTimeout(prev);
  const timer = setTimeout(async () => {
    pendingDeletes.delete(invId);
    try {
      const res = await apiFetch(`/api/subscriptions/${subId}/invoices/${invId}`, { method: "DELETE" });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      onDone?.();
    } catch (e) {
      onError?.(e);
    }
  }, UNDO_MS + 400);
  pendingDeletes.set(invId, timer);
  return () => {
    const t = pendingDeletes.get(invId);
    if (!t) return false;
    clearTimeout(t);
    pendingDeletes.delete(invId);
    return true;
  };
}
