"use client";

/**
 * สแกนอะไหล่ (/parts-scan) — หน้าเดี่ยวสำหรับมือถือหน้าโกดัง (เจ้าของสั่ง 2026-12-03 · ข้อเสนอ 4)
 *   ถ่ายรูปอะไหล่ในมือ → เห็นตัวที่หน้าตาใกล้ที่สุด + สต็อก + อยู่คลัง/ตำแหน่งไหน โดยไม่ต้องเปิด BOM
 *   ติดตั้งเป็นแอปเดี่ยวบนมือถือได้ที่ /solo/parts-scan
 * ของกลาง: ImageSearchPanel (components/image-search) โหมด scan
 */
import Link from "next/link";
import { ImageSearchPanel } from "@/components/image-search";

export default function PartsScanPage() {
  return (
    <div className="p-3 sm:p-5 max-w-4xl mx-auto space-y-3">
      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-semibold text-slate-800">สแกนอะไหล่</h1>
          <p className="text-sm text-slate-500">ถ่ายรูปอะไหล่ในมือ แล้วดูว่าเป็นรหัสอะไร มีของเท่าไร อยู่ตรงไหน</p>
        </div>
        <Link href="/master/parts-images" className="text-xs text-blue-600 hover:underline shrink-0">รูปที่ยังขาด</Link>
      </div>
      <ImageSearchPanel mode="scan" />
    </div>
  );
}
