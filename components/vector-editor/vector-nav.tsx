"use client";
/**
 * VectorNav — เมนูซ้ายกลางของทุกหน้า Vector Editor (ของกลาง · แบบ RedesignLibrary 2026-12-09)
 *   คลังไฟล์ · ล่าสุดของฉัน · ปักหมุด · แปลงรูปเป็นเส้น · ถังขยะ (หน้าฟอนต์ย้ายไปเมนูแอป "ฟอนต์" · FontPageLayout · 2026-12-10)
 *   PC (≥768px) = แถบไอคอนแคบ 48px (ชี้ = ชื่อเมนู) กางเป็นแผงเต็มได้ จำต่อคน (vector_nav_expanded · เจ้าของสั่ง 2026-12-10) · มือถือ = แถบล่างแบบ mock (คลังไฟล์ · ล่าสุด · ปักหมุด · ถังขยะ · เพิ่มเติม)
 *   มือถือซ่อนเมนูล่างของแอปเฉพาะหน้า Vector (usePhoneBottomBarOverride ของเปลือก) · ทางกลับเมนูแอป = เพิ่มเติม → เมนูแอป
 *   (เจ้าของเลือก 2026-12-10 — เดิมเป็นแท็บเลื่อนข้างด้านบน)
 *
 * ใช้:
 *   <VectorPageLayout active="library">…เนื้อหาหน้า…</VectorPageLayout>        ← ง่ายสุด (เมนู + พื้นที่เนื้อหา)
 *   <VectorNav active="library" counts={{ library: 128, trash: 2 }} extra={<รายการแบรนด์ />} onSelect={...} />
 *     - onSelect(key) คืน true = หน้าจัดการเอง (เช่น คลังไฟล์สลับมุมมอง ล่าสุด/ปักหมุด โดยไม่โหลดหน้าใหม่)
 *     - extra = ของเพิ่มใต้เมนู (PC ตอนกางเท่านั้น — ตอนเป็นแถบไอคอนไม่โชว์ ตัวกรองหลักควรอยู่แถวชิปของหน้า)
 * ห้ามใช้: หน้าที่ไม่ใช่ Vector Editor · ตัวแก้ไขไฟล์ (/design/vector/[id]) ใช้แถบเครื่องมือของตัวเอง
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useT } from "@/components/i18n";
import { usePhoneBottomBarOverride } from "@/components/playground-shell";
import { useUserPref } from "@/lib/use-user-pref";

export type VectorNavKey = "library" | "recent" | "pinned" | "fonts" | "font-creator" | "trace" | "trash";

export const VECTOR_NAV_ITEMS: { key: VectorNavKey; label: string; short: string; label_en: string; short_en: string; href: string; icon: string }[] = [
  { key: "library", label: "คลังไฟล์", short: "คลังไฟล์", label_en: "File library", short_en: "Library", href: "/design/vector", icon: "i:layout-grid" },
  { key: "recent", label: "ล่าสุดของฉัน", short: "ล่าสุด", label_en: "My recent files", short_en: "Recent", href: "/design/vector?view=recent", icon: "i:clock" },
  { key: "pinned", label: "ปักหมุด", short: "ปักหมุด", label_en: "Pinned", short_en: "Pinned", href: "/design/vector?view=pinned", icon: "i:pin" },
  { key: "trace", label: "แปลงรูปเป็นเส้น", short: "แปลงรูป", label_en: "Image to vector", short_en: "Trace", href: "/design/vector/trace", icon: "i:scan" },
  { key: "trash", label: "ถังขยะ", short: "ถังขยะ", label_en: "Trash", short_en: "Trash", href: "/design/vector/trash", icon: "i:trash" },
];

/** แถบล่างมือถือ: ช่องหลักแบบ mock + เพิ่มเติม (ที่เหลือ + เมนูแอป) · เป็น string ไม่ผูกชนิด — เมนูไหนถูกเอาออกก็แค่ไม่โชว์ */
const PHONE_MAIN: string[] = ["library", "recent", "pinned", "trash"];
const parseBool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);

export function VectorNav({ active, counts, extra, onSelect }: {
  active: VectorNavKey;
  counts?: Partial<Record<VectorNavKey, number | null>>;
  extra?: ReactNode;
  onSelect?: (key: VectorNavKey) => boolean | void;
}) {
  const router = useRouter();
  const t = useT();
  const [expandedPref, setExpanded] = useUserPref<boolean>("vector_nav_expanded", false, parseBool);
  // หน้าที่ยังส่งตัวกรองมาใน extra (คลังฟอนต์ — กำลังย้ายออกไปแอปฟอนต์) = กางค้าง ไม่งั้นตัวกรองหาย
  const pinnedOpen = extra != null;
  const expanded = expandedPref || pinnedOpen;
  const { openAppMenu } = usePhoneBottomBarOverride();   // ซ่อนเมนูล่างของแอปบนมือถือขณะอยู่หน้านี้
  const moreItems = VECTOR_NAV_ITEMS.filter((x) => !PHONE_MAIN.includes(x.key));
  const go = (key: string) => {
    const it = VECTOR_NAV_ITEMS.find((x) => x.key === key);
    if (!it) return;
    if (onSelect?.(it.key) === true) return;
    router.push(it.href);
  };
  return (
    <>
      {/* PC — ค่าเริ่มต้นเป็นแถบไอคอนแคบ 48px (เมนูแอปอยู่ข้าง ๆ แล้ว ไม่ให้รก) · ปุ่มลูกศรใต้โลโก้กาง/ย่อ · จำต่อคน */}
      <nav aria-label={t("เมนู Vector Editor", "Vector Editor menu")}
        className={`hidden shrink-0 flex-col gap-0.5 border-r border-slate-200 bg-white text-sm md:flex ${expanded ? "w-56 px-3 py-5" : "w-12 items-center px-1.5 py-3"}`}>
        <div className={`flex items-center gap-2.5 ${expanded ? "px-2.5 pb-4" : "pb-3"}`} title={expanded ? undefined : "Vector Editor"}>
          <div className={`flex items-center justify-center rounded-lg bg-slate-900 text-white h-8 w-8`}><Icon value="i:vector-bezier" size={18} /></div>
          {expanded && (
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-slate-900">Vector Editor</div>
              <div className="text-xs text-slate-500">{t("ไฟล์งานลูกค้า", "Customer artwork")}</div>
            </div>
          )}
        </div>
        {!pinnedOpen && <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}
          title={expanded ? t("ย่อเมนูเป็นไอคอน", "Collapse to icons") : t("กางเมนู", "Expand menu")} aria-label={expanded ? t("ย่อเมนูเป็นไอคอน", "Collapse to icons") : t("กางเมนู", "Expand menu")}
          className={`mb-2 flex items-center rounded-lg text-slate-500 hover:bg-slate-50 hover:text-slate-800 ${expanded ? "gap-2.5 px-2.5 py-2" : "h-9 w-9 justify-center"}`}>
          <span className={expanded ? "rotate-180" : ""}><Icon value="i:chevron-right" size={18} /></span>
          {expanded && <span className="text-xs">{t("ย่อเป็นไอคอน", "Collapse")}</span>}
        </button>}
        {VECTOR_NAV_ITEMS.map((it) => {
          const on = it.key === active;
          const n = counts?.[it.key];
          const label = t(it.label, it.label_en);
          const tip = n != null && n > 0 ? `${label} (${n.toLocaleString()})` : label;
          return (
            <Link key={it.key} href={it.href} aria-current={on ? "page" : undefined}
              title={expanded ? undefined : tip} aria-label={expanded ? undefined : tip}
              onClick={(e) => { if (onSelect?.(it.key) === true) e.preventDefault(); }}
              className={`flex items-center rounded-lg ${expanded ? "gap-2.5 px-2.5 py-2" : "h-9 w-9 justify-center"} ${on ? "bg-blue-50 font-medium text-blue-800" : "text-slate-700 hover:bg-slate-50"}`}>
              <Icon value={it.icon} size={18} />
              {expanded && <span className="min-w-0 flex-1 truncate">{t(it.label, it.label_en)}</span>}
              {expanded && n != null && n > 0 && <span className={`text-xs tabular-nums ${on ? "" : "text-slate-500"}`}>{n.toLocaleString()}</span>}
            </Link>
          );
        })}
        {extra}
      </nav>
      {/* มือถือ — แถบล่าง (ที่เดียวกับเมนูล่างของแอป ซึ่งถูกซ่อนเฉพาะหน้านี้) */}
      <nav aria-label={t("เมนู Vector Editor", "Vector Editor menu")} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {VECTOR_NAV_ITEMS.filter((x) => PHONE_MAIN.includes(x.key)).map((it) => {
          const on = it.key === active;
          return (
            <Link key={it.key} href={it.href} aria-current={on ? "page" : undefined}
              onClick={(e) => { if (onSelect?.(it.key) === true) e.preventDefault(); }}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 ${on ? "text-blue-700" : "text-slate-500"}`}>
              <Icon value={it.icon} size={20} />
              <span className={`max-w-full truncate px-1 text-[10px] ${on ? "font-semibold" : ""}`}>{t(it.short, it.short_en)}</span>
            </Link>
          );
        })}
        <div className="flex min-w-0 flex-1 [&>div]:flex-1">
          <Popover align="right" panelClassName="w-56 py-1"
            trigger={(toggle, open) => {
              const cur = moreItems.find((x) => x.key === active);
              return (
                <button type="button" onClick={toggle} aria-expanded={open} aria-label={t("เมนูเพิ่มเติม", "More menu")}
                  className={`flex h-full w-full min-w-0 flex-col items-center justify-center gap-0.5 py-1.5 ${cur ? "text-blue-700" : "text-slate-500"}`}>
                  <Icon value={cur ? cur.icon : "i:dots-vertical"} size={20} />
                  <span className={`max-w-full truncate px-1 text-[10px] ${cur ? "font-semibold" : ""}`}>{cur ? t(cur.short, cur.short_en) : t("เพิ่มเติม", "More")}</span>
                </button>
              );
            }}>
            {(close) => (
              <>
                {moreItems.map((it) => {
                  const n = counts?.[it.key];
                  return (
                    <button key={it.key} type="button" onClick={() => { close(); go(it.key); }}
                      className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm ${it.key === active ? "bg-blue-50 font-medium text-blue-800" : "text-slate-800 hover:bg-slate-50"}`}>
                      <Icon value={it.icon} size={18} />
                      <span className="min-w-0 flex-1 truncate">{t(it.label, it.label_en)}</span>
                      {n != null && n > 0 && <span className="text-xs tabular-nums text-slate-500">{n.toLocaleString()}</span>}
                    </button>
                  );
                })}
                {openAppMenu && (
                  <button type="button" onClick={() => { close(); openAppMenu(); }}
                    className="mt-1 flex w-full items-center gap-2.5 border-t border-slate-100 px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50">
                    <Icon value="i:apps" size={18} />
                    <span className="min-w-0 flex-1 truncate">{t("เมนูแอป ERP", "ERP app menu")}</span>
                  </button>
                )}
              </>
            )}
          </Popover>
        </div>
      </nav>
    </>
  );
}

/** เมนู + พื้นที่เนื้อหา (ใช้ในเปลือก PlaygroundShell) — PC เมนูซ้าย · มือถือแถบล่าง */
export function VectorPageLayout({ active, counts, extra, onSelect, children, className = "" }: {
  active: VectorNavKey;
  counts?: Partial<Record<VectorNavKey, number | null>>;
  extra?: ReactNode;
  onSelect?: (key: VectorNavKey) => boolean | void;
  children: ReactNode;
  className?: string;
}) {
  // ในเปลือกปกติ เนื้อหาเว้นที่แถบล่างไว้แล้ว (pb-16) · นอกเปลือก/โหมดฝัง ต้องเว้นเอง
  const { openAppMenu } = usePhoneBottomBarOverride();
  return (
    <div className={`flex min-h-[calc(100vh-3.5rem)] flex-col bg-[#F4F4F2] md:flex-row ${openAppMenu ? "" : "pb-16 md:pb-0"}`}>
      <VectorNav active={active} counts={counts} extra={extra} onSelect={onSelect} />
      <main className={`min-w-0 flex-1 ${className}`}>{children}</main>
    </div>
  );
}
