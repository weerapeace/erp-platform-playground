/** /station — จุดจ่ายงาน (เครื่องกลาง · ไม่มีเมนู · ไม่ให้เครื่องมือค้นหาเก็บ) */
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = { title: "จุดจ่ายงาน", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#5b21b6" };
export default function StationLayout({ children }: { children: React.ReactNode }) { return <>{children}</>; }
