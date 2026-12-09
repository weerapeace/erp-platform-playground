"use client";
/**
 * VectorNav — เมนูซ้ายกลางของทุกหน้า Vector Editor (ของกลาง · แบบ RedesignLibrary 2026-12-09)
 *   คลังไฟล์ · ล่าสุดของฉัน · ปักหมุด · คลังฟอนต์ · สร้างฟอนต์เอง · แปลงรูปเป็นเส้น · ถังขยะ
 *   PC (≥768px) = แผงซ้ายสีขาว · มือถือ = แถบแท็บเลื่อนข้างด้านบน (ScrollTabs กลาง —
 *   ไม่ทำแถบล่างแบบ mock เพราะเปลือกระบบมีเมนูล่างของแอปอยู่แล้ว ชนกัน)
 *
 * ใช้:
 *   <VectorPageLayout active="fonts">…เนื้อหาหน้า…</VectorPageLayout>        ← ง่ายสุด (เมนู + พื้นที่เนื้อหา)
 *   <VectorNav active="library" counts={{ library: 128, trash: 2 }} extra={<รายการแบรนด์ />} onSelect={...} />
 *     - onSelect(key) คืน true = หน้าจัดการเอง (เช่น คลังไฟล์สลับมุมมอง ล่าสุด/ปักหมุด โดยไม่โหลดหน้าใหม่)
 *     - extra = ของเพิ่มใต้เมนู (PC เท่านั้น) เช่น รายการแบรนด์ของหน้าคลังไฟล์
 * ห้ามใช้: หน้าที่ไม่ใช่ Vector Editor · ตัวแก้ไขไฟล์ (/design/vector/[id]) ใช้แถบเครื่องมือของตัวเอง
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";

export type VectorNavKey = "library" | "recent" | "pinned" | "fonts" | "font-creator" | "trace" | "trash";

export const VECTOR_NAV_ITEMS: { key: VectorNavKey; label: string; short: string; href: string; icon: string }[] = [
  { key: "library", label: "คลังไฟล์", short: "คลังไฟล์", href: "/design/vector", icon: "i:layout-grid" },
  { key: "recent", label: "ล่าสุดของฉัน", short: "ล่าสุด", href: "/design/vector?view=recent", icon: "i:clock" },
  { key: "pinned", label: "ปักหมุด", short: "ปักหมุด", href: "/design/vector?view=pinned", icon: "i:pin" },
  { key: "fonts", label: "คลังฟอนต์", short: "ฟอนต์", href: "/design/vector/fonts", icon: "i:typography" },
  { key: "font-creator", label: "สร้างฟอนต์เอง", short: "สร้างฟอนต์", href: "/design/vector/font-creator", icon: "i:pencil" },
  { key: "trace", label: "แปลงรูปเป็นเส้น", short: "แปลงรูป", href: "/design/vector/trace", icon: "i:scan" },
  { key: "trash", label: "ถังขยะ", short: "ถังขยะ", href: "/design/vector/trash", icon: "i:trash" },
];

export function VectorNav({ active, counts, extra, onSelect }: {
  active: VectorNavKey;
  counts?: Partial<Record<VectorNavKey, number | null>>;
  extra?: ReactNode;
  onSelect?: (key: VectorNavKey) => boolean | void;
}) {
  const router = useRouter();
  const go = (key: string) => {
    const it = VECTOR_NAV_ITEMS.find((x) => x.key === key);
    if (!it) return;
    if (onSelect?.(it.key) === true) return;
    router.push(it.href);
  };
  return (
    <>
      {/* PC */}
      <nav aria-label="เมนู Vector Editor"
        className="hidden w-56 shrink-0 flex-col gap-0.5 border-r border-slate-200 bg-white px-3 py-5 text-sm md:flex">
        <div className="flex items-center gap-2.5 px-2.5 pb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white"><Icon value="i:vector-bezier" size={18} /></div>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-slate-900">Vector Editor</div>
            <div className="text-xs text-slate-500">ไฟล์งานลูกค้า</div>
          </div>
        </div>
        {VECTOR_NAV_ITEMS.map((it) => {
          const on = it.key === active;
          const n = counts?.[it.key];
          return (
            <Link key={it.key} href={it.href} aria-current={on ? "page" : undefined}
              onClick={(e) => { if (onSelect?.(it.key) === true) e.preventDefault(); }}
              className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${on ? "bg-blue-50 font-medium text-blue-800" : "text-slate-700 hover:bg-slate-50"}`}>
              <Icon value={it.icon} size={18} />
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {n != null && n > 0 && <span className={`text-xs tabular-nums ${on ? "" : "text-slate-500"}`}>{n.toLocaleString()}</span>}
            </Link>
          );
        })}
        {extra}
      </nav>
      {/* มือถือ */}
      <div className="border-b border-slate-200 bg-white px-2 py-1.5 md:hidden">
        <ScrollTabs ariaLabel="เมนู Vector Editor" activeKey={active} onChange={go} variant="color"
          items={VECTOR_NAV_ITEMS.map((it) => ({ key: it.key, label: it.short, icon: it.icon, count: counts?.[it.key] || null, color: "#1D3E9A" }))} />
      </div>
    </>
  );
}

/** เมนู + พื้นที่เนื้อหา (ใช้ในเปลือก PlaygroundShell) — PC เมนูซ้าย · มือถือแท็บด้านบน */
export function VectorPageLayout({ active, counts, extra, onSelect, children, className = "" }: {
  active: VectorNavKey;
  counts?: Partial<Record<VectorNavKey, number | null>>;
  extra?: ReactNode;
  onSelect?: (key: VectorNavKey) => boolean | void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col bg-[#F4F4F2] md:flex-row">
      <VectorNav active={active} counts={counts} extra={extra} onSelect={onSelect} />
      <main className={`min-w-0 flex-1 ${className}`}>{children}</main>
    </div>
  );
}
