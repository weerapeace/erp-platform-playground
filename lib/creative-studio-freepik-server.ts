// 🎨 Creative Studio รอบ 8/13 — ด่าน Freepik API ฝั่งเซิร์ฟเวอร์ (ใช้ร่วม: ค้น · ส่ง PS · แผงขอลิงก์ดาวน์โหลด)
//   ยังไม่ใส่ FREEPIK_API_KEY / ปิดบริการ "freepik.search" ที่ศูนย์ AI / ผู้ใช้ไม่มีสิทธิ์ = คืนเหตุผล (ภาษาคน)
import { serviceAccess, serviceOn } from "@/lib/paid-services-server";
import { reqT } from "@/lib/lang-server";

export const freepikApiKey = () => process.env.FREEPIK_API_KEY?.trim() || "";
/** ค่าโดยประมาณต่อการดาวน์โหลด 1 ไฟล์ (บาท) — ปรับตามแพ็กเกจที่สมัครจริง */
export const FREEPIK_THB_PER_DOWNLOAD = 1;

export async function freepikGate(request: Request): Promise<string | null> {
  const t = reqT(request);
  if (!freepikApiKey()) return t("ยังไม่ได้เชื่อม Freepik (ต้องสมัคร Freepik API แล้วให้ผู้ดูแลใส่ FREEPIK_API_KEY) — ใช้ปุ่ม \"หาใน Freepik\" แล้วลากไฟล์กลับแทนได้", "Freepik is not connected yet (sign up for the Freepik API, then ask an admin to add FREEPIK_API_KEY) — you can use the \"Find in Freepik\" button and drop the file back here");
  if (!(await serviceOn("freepik.search"))) return t("ผู้ดูแลปิด Freepik ไว้ — ใช้ปุ่ม \"หาใน Freepik\" แล้วลากไฟล์กลับแทนได้", "An admin has turned Freepik off — use the \"Find in Freepik\" button and drop the file back here instead");
  if (!(await serviceAccess("freepik.search", { request }))) return t("คุณยังไม่ได้รับสิทธิ์ใช้ Freepik — ขอผู้ดูแลที่ศูนย์ AI", "You do not have access to Freepik yet — ask an admin at the AI centre");
  return null;
}
