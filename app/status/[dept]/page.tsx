import { DeptStatusPage } from "@/components/dept-status";

// หน้าสถานะแผนก (ของกลาง · ทุกแผนกใช้หน้าเดียวกัน) — lib/dept-status · เปิดจาก Claude ด้วย open_dashboard
export default async function Page({ params }: { params: Promise<{ dept: string }> }) {
  const { dept } = await params;
  return <DeptStatusPage dept={dept} />;
}
