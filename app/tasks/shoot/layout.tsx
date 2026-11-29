/**
 * อ้างอิงถ่ายงาน — ผูกชื่อ/ไอคอน/manifest ของแอปหน้าเดียวให้หน้านี้เองด้วย
 * เหตุ (เจ้าของเจอ 2026-11-29): เปิด /tasks/shoot ตรง ๆ แล้วกด "ติดตั้ง/เพิ่มไปหน้าจอโฮม" ของเบราว์เซอร์
 *   → ได้ manifest รวมของเว็บ (= แอปโอนเงินจีน) · ผูก manifest ของ /solo/tasks/shoot แทน → ติดตั้งได้แอป "อ้างอิงถ่ายงาน" เสมอ
 */
import type { Metadata } from "next";

const ICON = "/api/page-icon/tasks/shoot";

export const metadata: Metadata = {
  title: "อ้างอิงถ่ายงาน",
  manifest: "/api/page-manifest/tasks/shoot",
  icons: { icon: `${ICON}?s=192`, shortcut: `${ICON}?s=192`, apple: `${ICON}?s=512` },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "อ้างอิงถ่ายงาน" },
};

export default function ShootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
