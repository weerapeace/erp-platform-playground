/**
 * ✂️ วางแบบบนผ้าลาย — ข้อความผิดพลาดจากเซิร์ฟเวอร์เป็นอังกฤษ (หน้าลูกค้าใช้ 2 ภาษา · เซิร์ฟเวอร์ตอบไทย)
 *   layErrorText(msg, "en") — ไม่รู้จักข้อความ = คืนของเดิม · เพิ่มข้อความใหม่ใน /api/lay → เพิ่มที่นี่ด้วย
 */
import type { Lang } from "@/lib/lang";

const EN: Record<string, string> = {
  "หมดเวลาใช้งาน — ใส่รหัสใหม่": "Your session has ended — enter a new code",
  "รหัสไม่ถูกต้อง หรือถูกใช้ไปแล้ว — ขอรหัสใหม่จากพนักงาน": "Wrong code, or it was already used — ask our staff for a new one",
  "ลิงก์นี้ถูกปิดแล้ว ติดต่อพนักงานเพื่อขอลิงก์ใหม่": "This link has been closed — ask our staff for a new one",
  "รหัสหมดอายุแล้ว — กดขอรหัสใหม่": "Your code has expired — ask for a new one",
  "ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่": "Too many wrong tries — wait a moment and try again",
  "ใส่รหัสผิด 5 ครั้ง ล็อก 15 นาที": "5 wrong tries — locked for 15 minutes",
  "เข้าใช้งานไม่สำเร็จ กรุณาลองใหม่": "Sign-in failed, please try again",
  "ไม่พบลิงก์นี้": "Link not found",
  "ไม่พบลิงก์นี้ — ตรวจลิงก์ที่ได้รับอีกครั้ง": "Link not found — check the link you received",
  "ข้อมูลที่ส่งมาไม่ถูกต้อง": "Something in the request isn't valid",
  "บันทึกไม่สำเร็จ กรุณาลองใหม่": "Couldn't save, please try again",
  "ตอนนี้ปิดการสร้างรูปในเว็บอยู่ — ใช้ ChatGPT ตามเช็กลิสต์แทน": "Image creation is off right now — use ChatGPT with the checklist instead",
  "ตอนนี้สร้างรูปในเว็บไม่ได้ — ใช้ ChatGPT ตามเช็กลิสต์แทน": "Images can't be created here right now — use ChatGPT with the checklist instead",
  "วันนี้ใช้ AI ครบเพดานของร้านแล้ว — ลองพรุ่งนี้ หรือใช้ ChatGPT ตามเช็กลิสต์": "Today's AI limit is used up — try tomorrow, or use ChatGPT with the checklist",
  "ใช้รูป AI ครบโควตาของลิงก์นี้แล้ว — ทักพนักงานเพื่อขอเพิ่ม หรือใช้ ChatGPT ตามเช็กลิสต์": "Your AI images are used up — ask our staff for more, or use ChatGPT with the checklist",
  "ใช้รูป AI ครบโควตาของลิงก์นี้แล้ว": "Your AI images are used up",
  "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่": "Couldn't send the request, please try again",
  "ยังไม่ได้ตั้งค่ากุญแจระบบ": "The system isn't ready yet — contact our staff",
  "ไม่พบแผนนี้": "Plan not found",
  "ไม่พบผ้านี้": "Fabric not found",
  "แผนนี้ตัดผ้าแล้ว แก้ไม่ได้ — ติดต่อพนักงาน": "This plan has been cut and can't be edited — contact our staff",
  "มีแบบกระเป๋าที่ไม่ได้เปิดให้เลือก": "One of these bags isn't available to you",
  "เลือกผ้าจากอัลบั้มของคุณก่อน": "Pick a fabric from your album first",
  "ผ้านี้ยังไม่มีรูป/ขนาด — แก้ผ้าก่อน": "This fabric has no photo or size yet — edit it first",
  "แผนเต็มแล้ว — แจ้งพนักงานให้ช่วยล้างแผนเก่า": "Your plan list is full — ask our staff to clear old plans",
  "อัลบั้มผ้าเต็มแล้ว — แจ้งพนักงานให้ช่วยล้างผ้าเก่า": "Your fabric album is full — ask our staff to clear old fabrics",
  "โหลดผ้าไม่สำเร็จ กรุณาลองใหม่": "Couldn't load the fabrics, please try again",
  "โหลดแผนไม่สำเร็จ กรุณาลองใหม่": "Couldn't load the plans, please try again",
  "โหลดแบบกระเป๋าไม่สำเร็จ กรุณาลองใหม่": "Couldn't load the bags, please try again",
  "ลบไม่สำเร็จ กรุณาลองใหม่": "Couldn't delete, please try again",
  "ต้องแนบรูป": "Attach a photo",
  "รองรับเฉพาะรูป JPG / PNG / WEBP": "Only JPG, PNG or WEBP photos",
  "ไฟล์นี้ไม่ใช่รูปภาพ": "This file isn't a photo",
  "รูปใหญ่เกิน 15MB": "The photo is over 15 MB",
  "รูปใหญ่เกินไป": "The photo is too large",
  "รูปไม่ถูกต้อง": "The photo isn't valid",
  "อัปโหลดรูปไม่สำเร็จ": "Couldn't upload the photo",
  "อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่": "Couldn't upload the photo, please try again",
  "ต้องใส่ชื่อผ้า": "Enter a fabric name",
  "ต้องใส่ชื่อแผน": "Enter a plan name",
  "ต้องเลือกผ้า": "Pick a fabric",
  "ขนาดผ้าต้องอยู่ระหว่าง 1–2000 ซม.": "Fabric size must be 1–2000 cm",
  "ขนาดรูปไม่ถูกต้อง": "The photo size isn't valid",
  "มุมผ้าไม่ถูกต้อง": "The fabric corners aren't valid",
  "ไม่มีช่องที่ต้องแก้": "Nothing to change",
  "เกิดข้อผิดพลาด กรุณาลองใหม่": "Something went wrong, please try again",
  "คุณไม่มีสิทธิ์ทำรายการนี้": "You don't have permission to do this",
};

export function layErrorText(msg: string, lang: Lang): string {
  if (lang !== "en") return msg;
  const lock = /^ใส่รหัสผิดหลายครั้ง ลองใหม่หลัง ([\d:.]+)/.exec(msg);
  return lock ? `Too many wrong tries — try again after ${lock[1]} (Bangkok time)` : EN[msg] ?? msg;
}
