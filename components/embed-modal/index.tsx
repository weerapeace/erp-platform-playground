"use client";

/**
 * EmbedModal (ของกลาง) — เปิดหน้าภายในเป็น popup ปรับขนาดได้ (ฝัง iframe ?embed=1)
 * "เอาลิ้งมาโผล่" ในหน้าต่าง ไม่หลุดออกจากหน้าเดิม · ใช้หน้าจริง ไม่เขียนใหม่
 * ใช้กับ: ปฏิทินหน้าผู้บริหาร, กดแจ้งเตือน ฯลฯ
 *
 * EmbedFrame (ของกลาง) — ฝังหน้าภายใน "ในเนื้อหน้า" (ไม่ใช่ popup) เช่น แดชบอร์ดแผนกใต้แท็บแผนก
 * มีข้อความ "กำลังโหลด" ระหว่างรอ · เปลี่ยน url = โหลดหน้าใหม่
 */
import { useEffect, useState } from "react";
import { ResizableModal } from "@/components/resizable-modal";
import { embedUrl } from "@/lib/embed-url";
import { tr } from "@/lib/lang";

/** เติม embed=1 ให้ลิงก์ภายใน — ตัวจริงอยู่ lib/embed-url (ของกลางเบา ๆ อย่าง split-screen ใช้ได้โดยไม่ลากป๊อปมาด้วย) */
export { embedUrl };

export function EmbedFrame({ url, title, height = "80vh", minHeight = 560, className = "" }: {
  /** height = null → ให้ className เป็นคนกำหนดความสูง (เช่น h-[calc(100dvh-88px)]) */
  url: string; title: string; height?: number | string | null; minHeight?: number; className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setLoaded(false); }, [url]);
  return (
    <div className={`relative bg-slate-50 ${className}`} style={{ height: height ?? undefined, minHeight }}>
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-slate-400 pointer-events-none">
          <span className="animate-spin">⏳</span> กำลังโหลด {title}…
        </div>
      )}
      <iframe key={url} src={embedUrl(url)} title={title} onLoad={() => setLoaded(true)}
        className={`block w-full h-full border-0 transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}

export function EmbedModal({ url, title, onClose, storageKey = "erp_embed_popup_size", zClass, portal }: {
  url: string; title: string; onClose: () => void; storageKey?: string;
  /** เปิดทับลิ้นชัก (z-[200]) → zClass "z-[260]" + portal (ส่งต่อให้ ResizableModal) */
  zClass?: string; portal?: boolean;
}) {
  // แอปที่ติดตั้ง (PWA) — ลิงก์แท็บใหม่จะเด้งออกไปเบราว์เซอร์ Chrome (เจ้าของแจ้ง 2026-12-17) → ซ่อนปุ่ม "เปิดเต็มจอ" ในแอป · เบราว์เซอร์ปกติเหมือนเดิม
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia?.("(display-mode: standalone)").matches || (window.navigator as unknown as { standalone?: boolean }).standalone === true);
  }, []);
  return (
    <ResizableModal onClose={onClose} storageKey={storageKey} zClass={zClass} portal={portal}
      title={<span className="text-base font-semibold text-slate-800 truncate">{title}</span>}
      headerActions={installed ? undefined : <a href={url} target="_blank" rel="noopener" className="text-xs text-blue-600 hover:underline mr-1 shrink-0">{tr("เปิดเต็มจอ ↗", "Open full page ↗")}</a>}>
      <iframe src={embedUrl(url)} title={title} className="w-full h-full border-0 bg-slate-50" />
    </ResizableModal>
  );
}
