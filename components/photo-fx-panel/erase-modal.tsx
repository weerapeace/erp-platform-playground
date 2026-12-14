"use client";
/**
 * 🧽 ยางลบของแผงแต่งรูป — ลบบางส่วนของรูป (หรือคืนส่วนที่ลบ) แบบไม่ทำลายต้นฉบับ
 *   ใช้ตัวแก้หน้ากากกลาง MaskEditor (แปรง · สี่เหลี่ยม · บ่วงบาศ · ปากกา · ไม้กายสิทธิ์ · คีย์ลัดแบบ Photoshop) — เจ้าของเลือกข้อเสนอ 5 (2026-12-14)
 *   ผู้เรียกเก็บ: รูปต้นฉบับ (คืนได้ทุกเมื่อ) + หน้ากาก (ขาว = เก็บ · ใส = ลบ) ไว้เปิดแก้ต่อ + รูปผลลัพธ์ (ใช้วาด/พิมพ์)
 * ใช้คู่ PhotoFxPanel (prop erase) · ตัวอย่าง: components/card-designer
 */
import { MaskEditor } from "./mask-editor";

export function EraseModal({ imageUrl, maskUrl, onSave, onClose }: {
  /** รูปต้นฉบับ (ลิงก์ที่โหลดได้) */
  imageUrl: string;
  /** หน้ากากเดิม (เปิดแก้ต่อ) */
  maskUrl?: string | null;
  onSave: (r: { image: Blob; mask: Blob }) => Promise<void> | void;
  onClose: () => void;
}) {
  return <MaskEditor mode="erase" imageUrl={imageUrl} maskUrl={maskUrl} onSave={onSave} onClose={onClose} />;
}
