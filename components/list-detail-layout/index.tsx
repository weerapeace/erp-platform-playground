"use client";

/**
 * ↔ ListDetailLayout (ของกลาง) — หน้าสองคอลัมน์ "รายการซ้าย + รายละเอียดขวา" แบบล็อกติดจอ
 * เจ้าของเลือก 2026-12-06 (สเปก 6 ธ.ค. ส่วน 4 ข้อ 1 + ข้อเสนอ 5) · เริ่มที่หน้ารีวิวสินค้า /order-ops/reviews · คู่มือ docs/list-detail-layout.md
 *
 * PC (≥1024px):
 *   - ทั้งกล่องสูงเท่าจอที่เหลือ (วัดจากตำแหน่งกล่องเอง) → หน้าไม่เลื่อนหนี · ตัวกรอง (toolbar) ล็อกบนเสมอ
 *   - ซ้าย/ขวามี scrollbar ของตัวเอง · ขวาอยู่กับที่ตอนเลื่อนรายการซ้าย
 *   - ขวา = <ListDetailBody> (เลื่อนเอง · เปลี่ยนรายการแล้วกลับบนสุด) + <ListDetailFooter> (ติดล่าง เช่น ช่องตอบ + ปุ่มส่ง)
 *   - ลูกศร ↑↓ = รายการก่อนหน้า/ถัดไป (กติกาเดียวกับ useDrawerNav: กำลังพิมพ์ / มีป๊อปเปิดอยู่ = ไม่เลื่อน) + เลื่อนรายการซ้ายให้เห็นตัวที่เลือก
 *   - เส้นแบ่งลากปรับความกว้างแผงขวา (SplitHandle · จำต่อคน) ถ้าส่ง storageKey
 * มือถือ/จอแคบ: รายการเต็มหน้า · เลือกแล้ว (activeId ไม่ว่าง) = รายละเอียดเต็มจอ มีปุ่ม "กลับ" (= onActivate(null))
 *
 * ใช้:
 *   <ListDetailLayout ids={ids} activeId={id} onActivate={setId} storageKey="reviews" toolbar={<ตัวกรอง/>}
 *     list={rows.map((r) => <Card key={r.id} {...ldItem(r.id)} />)}
 *     detail={id ? <><ListDetailBody>…</ListDetailBody><ListDetailFooter>ช่องตอบ</ListDetailFooter></> : null} />
 *   - ทุกแถวในรายการต้องมี {...ldItem(id)} (ใช้เลื่อนรายการให้เห็นตัวที่เลือก)
 *   - เก็บร่างต่อรายการ = งานของหน้าที่ใช้ (เช่น หน้ารีวิวเก็บ map id → ร่าง)
 * ห้ามใช้: ในลิ้นชัก/ป๊อป (ใช้ Drawer + nav) · ตารางหลายคอลัมน์ (ใช้ DataTable) · กล่องข้อมูล 2 ก้อนในฟอร์ม (ใช้ SplitPanes)
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { DrawerNavButtons } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { useMediaQuery } from "@/lib/use-media-query";
import { canListArrowNav, listSibling } from "@/lib/list-detail-nav";

export { canListArrowNav, listSibling };

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** ใส่ที่แถวในรายการ: {...ldItem(id)} */
export function ldItem(id: string): { "data-ld-id": string } {
  return { "data-ld-id": id };
}

const Ctx = createContext<{ activeId: string | null }>({ activeId: null });

export function ListDetailLayout({
  ids, activeId, onActivate, toolbar, list, detail, emptyDetail, storageKey, keyboard = true, minHeight = 420, bottomGap = 12,
  mobileTitle, detailWidth = "minmax(380px,46%)", fixedHeight,
}: {
  /** ลำดับรายการที่เห็นอยู่ (ใช้ ↑↓ และเลข n/N) */
  ids: readonly string[];
  activeId: string | null;
  /** null = ปิดรายละเอียด (ปุ่มกลับบนมือถือ) */
  onActivate: (id: string | null) => void;
  /** ตัวกรอง/ค้นหา — ล็อกบนเสมอ */
  toolbar?: ReactNode;
  list: ReactNode;
  /** รายละเอียด — ใช้ ListDetailBody + ListDetailFooter */
  detail: ReactNode;
  /** ข้อความตอนยังไม่เลือก (PC) */
  emptyDetail?: ReactNode;
  /** ส่ง = มีเส้นแบ่งลากปรับความกว้าง จำต่อคน (คีย์ไม่ซ้ำต่อหน้า) */
  storageKey?: string;
  keyboard?: boolean;
  minHeight?: number;
  /** ระยะเว้นใต้กล่องถึงขอบจอ (px) */
  bottomGap?: number;
  /** หัวแผงรายละเอียดบนมือถือ */
  mobileTitle?: ReactNode;
  /** ความสูงตายตัว (px) แทนการวัดจากจอ — เช่น ตัวอย่างในหน้า /admin/plugins */
  fixedHeight?: number;
  /** ความกว้างเริ่มของแผงขวา (CSS grid) */
  detailWidth?: string;
}) {
  const t = useT();
  const wide = useMediaQuery("(min-width: 1024px)");
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const split = useSplitWidth(`ld:${storageKey ?? "default"}`, { min: 320, reserve: 340, cssVar: "--ld-w" });

  // ความสูง = จอที่เหลือใต้ตำแหน่งกล่อง (วัดซ้ำเมื่อจอ/เนื้อหาด้านบนเปลี่ยน)
  useIsoLayoutEffect(() => {
    if (!wide || fixedHeight) { setHeight(fixedHeight ?? null); return; }
    const measure = () => {
      const el = rootRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(minHeight, Math.round(window.innerHeight - top - bottomGap)));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && rootRef.current?.parentElement) ro.observe(rootRef.current.parentElement);
    return () => { window.removeEventListener("resize", measure); ro?.disconnect(); };
  }, [wide, minHeight, bottomGap, fixedHeight]);

  // เลื่อนรายการซ้ายให้เห็นตัวที่เลือก
  useEffect(() => {
    if (!activeId || !wide) return;
    const box = listRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-ld-id="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(activeId) : activeId}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeId, wide]);

  // ↑↓ = รายการก่อนหน้า/ถัดไป
  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      if (!wide && !activeId) return;   // มือถือหน้ารายการ = ให้เลื่อนหน้าปกติ
      if (!canListArrowNav(e, !!document.querySelector("[data-erp-modal], [aria-modal='true']"))) return;
      const to = listSibling(ids, activeId, e.key === "ArrowDown" ? 1 : -1);
      if (!to) return;
      e.preventDefault();
      onActivate(to);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, wide, ids, activeId, onActivate]);

  const nav = activeId ? { ids, id: activeId, onNavigate: (id: string) => onActivate(id) } : null;

  if (!wide) {
    return (
      <Ctx.Provider value={{ activeId }}>
        <div className="space-y-2">
          {toolbar}
          <div>{list}</div>
        </div>
        {activeId && detail && (
          <div className="fixed inset-0 z-[45] flex flex-col bg-white">
            <div className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 px-2">
              <button type="button" onClick={() => onActivate(null)} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-blue-600 hover:bg-blue-50">
                <Icon name="back" /> {t("กลับ", "Back")}
              </button>
              <div className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{mobileTitle}</div>
              {nav && <DrawerNavButtons nav={nav} />}
            </div>
            <div className="flex min-h-0 flex-1 flex-col">{detail}</div>
          </div>
        )}
      </Ctx.Provider>
    );
  }

  return (
    <Ctx.Provider value={{ activeId }}>
      <div ref={rootRef} className="flex min-h-0 flex-col gap-2" style={height ? { height } : undefined}>
        {toolbar && <div className="shrink-0">{toolbar}</div>}
        <div ref={split.containerRef} style={split.style(detailWidth)}
          className={`grid min-h-0 flex-1 ${storageKey ? "grid-cols-[minmax(0,1fr)_14px_var(--ld-w)]" : "grid-cols-[minmax(0,1fr)_var(--ld-w)] gap-3"}`}>
          <div ref={listRef} className="min-h-0 overflow-y-auto overscroll-contain pr-1">{list}</div>
          {storageKey && <SplitHandle split={split} label={t("ปรับความกว้างแผงรายละเอียด", "Resize the detail panel")} />}
          <div data-page-guide-avoid className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
            {activeId && detail ? (
              <>
                {nav && (
                  <div className="flex h-9 shrink-0 items-center gap-2 border-b border-slate-100 px-3 text-[11px] text-slate-400">
                    <span>{t("↑ ↓ เลื่อนรายการ", "↑ ↓ move through the list")}</span>
                    <span className="ml-auto"><DrawerNavButtons nav={nav} /></span>
                  </div>
                )}
                {detail}
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-400">{emptyDetail ?? t("เลือกรายการทางซ้ายเพื่อดูรายละเอียด", "Pick an item on the left to see its details")}</div>
            )}
          </div>
        </div>
      </div>
    </Ctx.Provider>
  );
}

/** เนื้อหารายละเอียด — เลื่อนเองในแผงขวา · เปลี่ยนรายการแล้วกลับบนสุด */
export function ListDetailBody({ children, className = "p-3" }: { children: ReactNode; className?: string }) {
  const { activeId } = useContext(Ctx);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; }, [activeId]);
  return <div ref={ref} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${className}`}>{children}</div>;
}

/** แถบติดล่างของแผงรายละเอียด (ช่องตอบ + ปุ่มส่ง) — ไม่ต้องเลื่อนหา */
export function ListDetailFooter({ children, className = "p-3" }: { children: ReactNode; className?: string }) {
  return <div className={`shrink-0 border-t border-slate-200 bg-slate-50/60 ${className}`}>{children}</div>;
}
