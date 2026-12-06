/** /tv — จอทีวีโรงงาน (ไม่มีเมนู/แถบบน · ไม่ให้เครื่องมือค้นหาเก็บ) */
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "TV", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#000000" };

export default function TvLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
