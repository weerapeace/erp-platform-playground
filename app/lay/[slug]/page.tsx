/** ✂️ /lay/<slug> — โหมดลูกค้าวางผ้า (หน้าเดี่ยว ไม่มีเมนู ERP · เข้าด้วยรหัสจากพนักงาน) · ตัวหน้า components/fabric-lay/customer-view */
import type { Metadata } from "next";
import { CustomerLayPage } from "@/components/fabric-lay/customer-view";

export const metadata: Metadata = { title: "วางแบบกระเป๋าบนผ้า · Fabric layout", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <CustomerLayPage slug={slug} />;
}
