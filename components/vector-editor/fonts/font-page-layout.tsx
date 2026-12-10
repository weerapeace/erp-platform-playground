"use client";
/**
 * FontPageLayout — เปลือกกลางของหน้า "ฟอนต์" (เมนูแอปของตัวเอง · เจ้าของเลือกแบบ A 2026-12-10)
 *   หัว "ฟอนต์" + ปุ่มด้านขวา (หน้าส่งมา) · แท็บบน: คลังฟอนต์ (จำนวน) · สร้างฟอนต์เอง · ถังขยะ (จำนวน) — ScrollTabs กลาง
 *   มือถือ: แท็บย้ายไปแถบล่าง (แทนเมนูล่างของแอปเฉพาะหน้านี้ · "เมนูแอป" กลับไปเมนู ERP) · ไม่มีเมนูซ้ายของ Vector
 *
 * ใช้:
 *   <FontPageLayout tab="library" counts={{ library: 12, trash: 2 }} actions={<ปุ่ม…/>}>…</FontPageLayout>
 *   tab="creator" = หน้าสร้างฟอนต์เอง (เนื้อหาเป็นของหน้า font-creator)
 *   onTab(key) คืน true = หน้าจัดการเอง (เช่น คลัง ⇄ ถังขยะ สลับในหน้าเดียวโดยไม่โหลดใหม่)
 * ที่อยู่: คลัง /design/vector/fonts · ถังขยะ /design/vector/fonts?tab=trash · สร้างฟอนต์ /design/vector/font-creator
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { usePhoneBottomBarOverride } from "@/components/playground-shell";
import { useMediaQuery } from "@/lib/use-media-query";

export type FontTab = "library" | "creator" | "trash";
export const FONT_TABS: { key: FontTab; label: string; href: string; icon: string }[] = [
  { key: "library", label: "คลังฟอนต์", href: "/design/vector/fonts", icon: "i:typography" },
  { key: "creator", label: "สร้างฟอนต์เอง", href: "/design/vector/font-creator", icon: "i:pencil" },
  { key: "trash", label: "ถังขยะ", href: "/design/vector/fonts?tab=trash", icon: "i:trash" },
];

export function FontPageLayout({ tab, counts, actions, onTab, children }: {
  tab: FontTab;
  counts?: Partial<Record<FontTab, number | null>>;
  actions?: ReactNode;
  onTab?: (key: FontTab) => boolean | void;
  children: ReactNode;
}) {
  const router = useRouter();
  const phone = useMediaQuery("(max-width: 767px)");
  const { openAppMenu } = usePhoneBottomBarOverride();   // มือถือ: ซ่อนเมนูล่างของแอป แล้วใช้แถบแท็บนี้แทน
  const go = (key: string) => {
    const t = FONT_TABS.find((x) => x.key === key);
    if (!t || (key === tab && !onTab)) return;
    if (onTab?.(t.key) === true) return;
    router.push(t.href);
  };
  return (
    <div className={`flex flex-col bg-[#F4F4F2] text-[#1C1C1B] ${phone ? `min-h-[calc(100dvh-3.5rem)] ${openAppMenu ? "" : "pb-16"}` : "h-[calc(100dvh-3.5rem)] min-h-[600px]"}`}>
      <header className={`flex flex-none flex-col gap-2.5 ${phone ? "px-3 pt-3" : "px-7 pt-5"}`}>
        <div className="flex items-center gap-2.5">
          <h1 className={`m-0 min-w-0 flex-1 font-semibold ${phone ? "text-xl" : "text-2xl"}`}>ฟอนต์</h1>
          {actions}
        </div>
        {!phone && (
          <ScrollTabs ariaLabel="หน้าฟอนต์" activeKey={tab} onChange={go}
            items={FONT_TABS.map((t) => ({ key: t.key, label: t.label, icon: t.icon, count: counts?.[t.key] ?? null }))} />
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      {phone && (
        <nav aria-label="หน้าฟอนต์" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          {FONT_TABS.map((t) => {
            const on = t.key === tab, n = counts?.[t.key];
            return (
              <Link key={t.key} href={t.href} aria-current={on ? "page" : undefined}
                onClick={(e) => { if (onTab?.(t.key) === true) e.preventDefault(); }}
                className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 ${on ? "text-blue-700" : "text-slate-500"}`}>
                <Icon value={t.icon} size={20} />
                <span className={`max-w-full truncate px-1 text-[10px] ${on ? "font-semibold" : ""}`}>{t.label}{n ? ` ${n}` : ""}</span>
              </Link>
            );
          })}
          {openAppMenu && (
            <button type="button" onClick={openAppMenu} className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-slate-500">
              <Icon value="i:apps" size={20} />
              <span className="max-w-full truncate px-1 text-[10px]">เมนูแอป</span>
            </button>
          )}
        </nav>
      )}
    </div>
  );
}
