/**
 * /design/fonts — ทางเข้าเมนูแอป "ฟอนต์" (เมนูแม่) → คลังฟอนต์ /design/vector/fonts
 *   ที่อยู่หน้าฟอนต์เดิมยังใช้ได้ทั้งหมด (คลัง · ?tab=trash · /design/vector/font-creator)
 */
import { redirect } from "next/navigation";

export default function FontsEntryPage() {
  redirect("/design/vector/fonts");
}
