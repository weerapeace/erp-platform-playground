"use client";
/**
 * ✂️ วางแบบบนผ้าลาย — หน้ารวม (/master/fabric-lay) 3 แท็บ: แผนวาง · อัลบั้มผ้า · แบบตัด (ต่อสินค้า)
 *   แท็บจำใน URL (?tab=) · แต่ละแท็บเป็นลิงก์จริง (เปิดแท็บใหม่/ส่งลิงก์ได้ เช่น ?tab=patterns = หน้าแบบตัด)
 *   แถบแท็บแถวเดียว (ScrollTabs กลาง เลื่อนข้างเมื่อจอแคบ) · แต่ละแท็บมีถังขยะของตัวเอง (กู้คืน / ลบถาวรพิมพ์รหัสยืนยัน)
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { FabricAlbum } from "./fabric-album";
import { PatternList } from "./pattern-list";
import { PlanList } from "./plan-list";

const TABS = [
  { key: "plans", label: "แผนวางบนผ้า", icon: "i:layout-board" },
  { key: "fabrics", label: "อัลบั้มผ้า", icon: "i:photo" },
  { key: "patterns", label: "แบบตัด (ต่อสินค้า)", icon: "i:scissors" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export function FabricLayHome() {
  const sp = useSearchParams();
  const tab: Tab = (TABS.find((t) => t.key === sp.get("tab"))?.key ?? "plans");

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><Icon value="i:scissors" /> วางแบบบนผ้าลาย</h1>
        <p className="mt-1 text-sm text-slate-500">ใส่รูปผ้าลายผืนจริง + ขนาดจริง → วางชิ้นแบบตัดกระเป๋าลงบนผ้า (หลายใบต่อผืนได้) → โหลด JPEG สรุปพร้อมคำอธิบาย ไปให้ ChatGPT สร้างรูปกระเป๋า</p>
      </div>
      <ScrollTabs activeKey={tab} className="border-b border-slate-200">
        {TABS.map((t) => (
          <Link key={t.key} data-tab-key={t.key} href={`?tab=${t.key}`} replace scroll={false} aria-current={tab === t.key ? "page" : undefined}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === t.key ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>
            <Icon value={t.icon} /> {t.label}
          </Link>
        ))}
      </ScrollTabs>
      {tab === "plans" && <PlanList />}
      {tab === "fabrics" && <FabricAlbum />}
      {tab === "patterns" && <PatternList />}
    </div>
  );
}
