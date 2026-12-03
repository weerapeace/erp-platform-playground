import type { Metadata } from "next";

// ชื่อแท็บเบราว์เซอร์ของหน้าเข้าสู่ระบบ (หน้าเป็น client component จึงตั้งที่ layout)
export const metadata: Metadata = { title: { absolute: "เข้าสู่ระบบ · ISG Trading" } };

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
