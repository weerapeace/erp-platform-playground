"use client";
/**
 * 📺 /tv พังระหว่างเปิดค้าง (โค้ดหน้าทีวี error) → ขึ้นข้อความแทนจอขาว แล้วโหลดหน้าใหม่เองใน 60 วิ
 *   ใช้สไตล์เขียนตรง (ไม่พึ่งคลาส inset) ให้กล่อง Mi Box / WebView เก่าก็เห็น · ไม่โชว์รายละเอียดภายในเกินข้อความ error สั้น ๆ
 */
import { useEffect } from "react";

export default function TvError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    const t = setTimeout(() => window.location.reload(), 60_000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "#0f172a", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "4vw", fontFamily: "sans-serif" }}>
      <div style={{ fontSize: "4.4vw", fontWeight: 600 }}>จอทีวีขัดข้อง</div>
      <div style={{ fontSize: "2.3vw", marginTop: "2vw", color: "#cbd5e1" }}>กำลังโหลดใหม่อัตโนมัติใน 1 นาที</div>
      <div style={{ fontSize: "1.3vw", marginTop: "2vw", color: "#64748b", maxWidth: "90vw", wordBreak: "break-all" }}>{(error.message || "").slice(0, 200)}{error.digest ? ` · ${error.digest}` : ""}</div>
    </div>
  );
}
