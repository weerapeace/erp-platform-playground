// 🎨 Creative Studio รอบ 8/13 — ด่าน Freepik API ฝั่งเซิร์ฟเวอร์ (ใช้ร่วม: ค้น · ส่ง PS · แผงขอลิงก์ดาวน์โหลด)
//   ยังไม่ใส่ FREEPIK_API_KEY / ปิดบริการ "freepik.search" ที่ศูนย์ AI / ผู้ใช้ไม่มีสิทธิ์ = คืนเหตุผล (ภาษาคน)
import { serviceAccess, serviceOn } from "@/lib/paid-services-server";

export const freepikApiKey = () => process.env.FREEPIK_API_KEY?.trim() || "";
/** ค่าโดยประมาณต่อการดาวน์โหลด 1 ไฟล์ (บาท) — ปรับตามแพ็กเกจที่สมัครจริง */
export const FREEPIK_THB_PER_DOWNLOAD = 1;

export async function freepikGate(request: Request): Promise<string | null> {
  if (!freepikApiKey()) return "ยังไม่ได้เชื่อม Freepik (ต้องสมัคร Freepik API แล้วให้ผู้ดูแลใส่ FREEPIK_API_KEY) — ใช้ปุ่ม \"หาใน Freepik\" แล้วลากไฟล์กลับแทนได้";
  if (!(await serviceOn("freepik.search"))) return "ผู้ดูแลปิด Freepik ไว้ — ใช้ปุ่ม \"หาใน Freepik\" แล้วลากไฟล์กลับแทนได้";
  if (!(await serviceAccess("freepik.search", { request }))) return "คุณยังไม่ได้รับสิทธิ์ใช้ Freepik — ขอผู้ดูแลที่ศูนย์ AI";
  return null;
}
