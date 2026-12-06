/** Layout ของหน้าสถานะแผนก (/status/*) — เปลือก PlaygroundShell ครั้งเดียว (เมนูข้าง/แถบบน) */
import { PlaygroundShell } from "@/components/playground-shell";

export default function StatusLayout({ children }: { children: React.ReactNode }) {
  return <PlaygroundShell>{children}</PlaygroundShell>;
}
