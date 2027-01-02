"use client";

/**
 * ScrollTabs (ของกลาง) — แถบแท็บแนวนอนที่ยาวเกินพื้นที่
 *   - แท็บที่เลือกเปลี่ยน (กด/เปิดมา) → เลื่อนแถบให้แท็บนั้นอยู่กลาง → เห็นแท็บข้าง ๆ ทั้งซ้ายและขวา
 *     (เจ้าของขอ 2026-10-18: กดแท็บที่โดนขอบบัง "อันซ้ายกดต้องเลื่อนให้ด้วย")
 *   - มีแท็บซ่อนอยู่เลยขอบ → โชว์ปุ่ม ‹ / › + เงาจางที่ขอบนั้น (กด = เลื่อนเกือบหนึ่งหน้า)
 *   - เลื่อนเฉพาะแนวนอนของแถบเอง (ไม่ดึงหน้า/ลิ้นชักเลื่อนขึ้นลง)
 *
 * ใช้ได้ 2 แบบ
 *  1) ส่งรายการแท็บ (แบบใหม่ · แนะนำ · 2026-12-02) — ระบบวาดปุ่มเอง หน้าตาตั้งได้ที่หน้าออกแบบธีม (ชิ้นส่วน › แท็บ)
 *     <ScrollTabs items={[{ key: "info", label: "ชื่อ", icon: "id", step: 1 }, { key: "menus", label: "เมนู", count: 7, dirty: true }]}
 *                 activeKey={tab} onChange={setTab} />
 *     - หน้าตา 5 แบบ (เม็ดยา · ขีดเส้นใต้ · กล่องติดกัน · ขั้นตอน · แท็บแฟ้ม) + สี/ขนาด/มุมโค้ง/ระยะห่าง/ไอคอน/เลข/ป้ายตัวเลข (lib/tab-kit)
 *     - ค่า: ธีม (ติ๊ก "ตั้งหน้าตาแท็บเอง") > kit ที่หน้าส่งมา > ค่าเริ่ม (เม็ดยาม่วง)
 *     - มือถือ (< 768px) แบบ "รวมเป็นเมนู" = ปุ่มแท็บที่เลือก + กดแล้วกางรายการ
 *     - dirty = จุดส้ม "ยังไม่บันทึก" · จำแท็บล่าสุด + ลิงก์ ?tab= → ใช้คู่กับ useRememberedTab (lib/use-remembered-tab)
 *     - คีย์ ← → สลับแท็บ (ตอนโฟกัสอยู่ที่แท็บ)
 *     - variant="color" + color ต่อแท็บ = แท็บสีประจำตัว (เช่น หน้าคลัง: ภาพรวมเขียว ประวัติน้ำเงิน ยอดคงเหลือส้ม จุดสั่งซื้อแดง)
 *       ไม่ตามธีม · มือถือเลื่อนข้าง (ไม่ยุบเป็นเมนู) · ป้ายตัวเลข count ต่อท้ายชื่อในวงเล็บ
 *     - variant="tiles" (2026-12-20) = ไอคอนใหญ่ ชื่อใต้ไอคอน · icon "a:lt-<key>" (lib/lottie-oss) ชี้แล้วเล่นท่าของมัน แท็บที่เปิดเล่นวน
 *       color ต่อแท็บ = สีไอคอน + พื้นจางตอนเปิด · ไม่ตามธีม · มือถือเล็กลงนิด + เลื่อนข้าง (เริ่มที่หน้า SKU / Parent SKU)
 *  3) ScrollTabRow (2026-12-11) — แถวชิป/ปุ่มที่หน้าวาดเอง ไม่ใช่แถบแท็บ (เช่น ชิปหมวด · SectionJumpNav แบบชิป) ได้ปุ่ม ‹ › + ลูกกลิ้ง
 *     แต่ไม่โดนธีมแท็บเปลี่ยนหน้าตา — ปุ่มที่ต้องการให้เลื่อนมาอยู่ในจอเมื่อเลือก ใส่ data-tab-key
 *  ลูกกลิ้งเมาส์ (ทุกแบบ · 2026-12-11): หมุนขึ้น/ลงบนแถบที่ล้น = เลื่อนซ้าย/ขวา · แถบไม่ล้น/ชิดขอบแล้ว = ปล่อยให้หน้าเลื่อนตามปกติ
 *  2) ห่อปุ่มที่หน้าวาดเอง (แบบเดิม) — ปุ่มแท็บต้องมี data-tab-key = key เดียวกับ activeKey
 *     <ScrollTabs activeKey={active} className="border-b border-slate-200">{tabs.map((t) => <button key={t.key} data-tab-key={t.key} …>…</button>)}</ScrollTabs>
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { resolveTabKit, tabButtonStyle, tabCountStyle, tabListStyle, tabStepStyle, tint, type TabKit } from "@/lib/tab-kit";
import { useThemeTabKit } from "@/lib/tab-kit-store";
import { tr } from "@/lib/lang";

export type TabItem = {
  key: string;
  label: ReactNode;
  /** ชื่อไอคอนกลาง (เช่น "list") หรือค่าไอคอน "i:key#hex" */
  icon?: string | null;
  /** เลขขั้นตอนในวงกลม */
  step?: string | number | null;
  /** ป้ายตัวเลขท้ายชื่อ (null/undefined = ไม่โชว์) */
  count?: string | number | null;
  /** มีแก้ที่ยังไม่บันทึก → จุดส้ม */
  dirty?: boolean;
  title?: string;
  hidden?: boolean;
  disabled?: boolean;
  /** สีประจำแท็บ (hex) — ใช้กับ variant="color": แท็บที่เปิด = พื้นสีนี้ตัวหนังสือขาว · แท็บอื่น = ปุ่มขาว + สี่เหลี่ยมสีนี้เล็ก ๆ นำหน้า */
  color?: string;
};

type BaseProps = { activeKey?: string | null; className?: string };
type ChildrenProps = BaseProps & { children: ReactNode; items?: undefined };
type ItemsProps = BaseProps & {
  items: TabItem[];
  onChange: (key: string) => void;
  /** ค่าเริ่มของหน้านี้ (ธีมที่ตั้งหน้าตาแท็บเองจะชนะ) */
  kit?: Partial<TabKit>;
  /** บังคับหน้าตา (พรีวิวในตัวออกแบบธีม) — ข้ามธีม */
  forceKit?: TabKit;
  /** บังคับโหมดมือถือ (พรีวิว) */
  forceMobile?: boolean;
  ariaLabel?: string;
  /** "color" = แท็บสีประจำตัว (ใส่ color ทุกแท็บ · ไม่ตามธีม · มือถือเลื่อนข้างแทนการยุบเป็นเมนู) — เริ่มที่หน้าคลังสินค้า 2026-12-08 */
  /** "tiles" = ไอคอนใหญ่ ชื่อใต้ไอคอน · Lottie "a:lt-*" เล่นตอนชี้ / แท็บที่เปิดเล่นวน · color = สีไอคอน+พื้นตอนเปิด (หน้า SKU 2026-12-20) */
  variant?: "theme" | "color" | "tiles";
  /** แท็บแบ่งความกว้างเท่ากันเต็มแถว · ไอคอนอยู่บนชื่อ · ไม่เลื่อน ไม่ยุบเป็นเมนูบนมือถือ — ใช้เมื่อแท็บน้อย (≤ 5) เช่น ลิ้นชักแบรนด์ (2026-12-10) */
  fill?: boolean;   // ตัวเลข count = ป้ายเล็กมุมบนขวา (ไม่ดันแท็บสูง) · 0 = ไม่โชว์
  children?: undefined;
};

export function ScrollTabs(props: ChildrenProps | ItemsProps) {
  if (props.items) return <TabStrip {...props} />;
  return <ScrollRow activeKey={props.activeKey} className={props.className} tm>{props.children}</ScrollRow>;
}

/** แถวชิป/ปุ่มเลื่อนแนวนอน + ปุ่ม ‹ › + ลูกกลิ้ง — ไม่ใช่แถบแท็บ (ไม่โดนธีมแท็บ) */
export function ScrollTabRow({ activeKey, className, role, ariaLabel, children }: { activeKey?: string | null; className?: string; role?: string; ariaLabel?: string; children: ReactNode }) {
  return <ScrollRow activeKey={activeKey} className={className} role={role} ariaLabel={ariaLabel}>{children}</ScrollRow>;
}

/** แถวเลื่อนแนวนอน + ปุ่ม ‹ › (ใช้ทั้ง 2 แบบ) */
function ScrollRow({ activeKey, className = "", style, tm, role, ariaLabel, children }: {
  activeKey?: string | null; className?: string; style?: CSSProperties; tm?: boolean; role?: string; ariaLabel?: string; children: ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const first = useRef(true);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge((p) => (p.left === left && p.right === right ? p : { left, right }));
  }, []);

  // ขนาดแถบ/จำนวนแท็บเปลี่ยน → คำนวณขอบใหม่ (setEdge คืนค่าเดิมถ้าไม่เปลี่ยน จึงไม่วนเรนเดอร์)
  useEffect(() => { update(); });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [update]);

  // ลูกกลิ้งแนวตั้งบนแถบที่ล้น → เลื่อนแนวนอน (ชิดขอบ/ไม่ล้น = ไม่กิน ให้หน้า/แผงเลื่อนต่อ) · Ctrl = ซูมของเบราว์เซอร์
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 2) return;
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1);
      if ((d < 0 && el.scrollLeft <= 0) || (d > 0 && el.scrollLeft >= max - 1)) return;
      e.preventDefault();
      el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + d));
      update();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [update]);

  // แท็บที่เลือก → เลื่อนมาไว้กลางแถบ
  useEffect(() => {
    const el = ref.current;
    if (!el || !activeKey) return;
    const btn = Array.from(el.querySelectorAll<HTMLElement>("[data-tab-key]")).find((b) => b.dataset.tabKey === activeKey);
    if (!btn) return;
    const c = el.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    const target = el.scrollLeft + (b.left - c.left) - (c.width - b.width) / 2;
    el.scrollTo({ left: Math.max(0, target), behavior: first.current ? "auto" : "smooth" });
    first.current = false;
  }, [activeKey]);

  const nudge = (dir: -1 | 1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: "smooth" });
  };

  const arrow = "absolute top-0 bottom-px z-10 flex w-9 items-center text-lg leading-none text-slate-400 hover:text-slate-800";
  // กรอบนอก min-w-0: อยู่ในแถว flex (เช่นแถบแท็บของลิ้นชัก) แล้วหดตามจอได้ — เดิมกว้างเท่าแท็บทั้งหมด ดันทั้งลิ้นชักล้นจอมือถือ (เจอ 2026-11-12)
  return (
    <div className="relative min-w-0">
      <div ref={ref} onScroll={update} {...(tm ? { "data-tm-tablist": "" } : {})} role={role} aria-label={ariaLabel}
        className={`flex items-center gap-1 overflow-x-auto scrollbar-hide ${className}`} style={style}>
        {children}
      </div>
      {edge.left && (
        <button type="button" onClick={() => nudge(-1)} aria-label={t("เลื่อนแท็บไปทางซ้าย", "Scroll tabs left")} title={t("มีแท็บอีกทางซ้าย", "More tabs to the left")}
          className={`${arrow} left-0 justify-start bg-gradient-to-r from-white via-white/90 to-transparent pl-1`}>‹</button>
      )}
      {edge.right && (
        <button type="button" onClick={() => nudge(1)} aria-label={t("เลื่อนแท็บไปทางขวา", "Scroll tabs right")} title={t("มีแท็บอีกทางขวา", "More tabs to the right")}
          className={`${arrow} right-0 justify-end bg-gradient-to-l from-white via-white/90 to-transparent pr-1`}>›</button>
      )}
    </div>
  );
}

const MOBILE_Q = "(max-width: 767px)";
function subscribeMobile(fn: () => void) {
  const mq = window.matchMedia?.(MOBILE_Q);
  mq?.addEventListener?.("change", fn);
  return () => mq?.removeEventListener?.("change", fn);
}
const useMobile = () => useSyncExternalStore(subscribeMobile, () => !!window.matchMedia?.(MOBILE_Q).matches, () => false);

const DOT: CSSProperties = { width: 7, height: 7, borderRadius: 999, background: "#f59e0b", flexShrink: 0 };

// ป้ายตัวเลขมุมบนขวา (แท็บแบบ fill · เจ้าของสั่ง 2026-12-15: ไม่ให้ตัวเลขดันแท็บสูง)
const CORNER_COUNT: CSSProperties = { position: "absolute", top: -6, right: -4, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 999, background: "#334155", color: "#fff", fontSize: 10, fontWeight: 600, lineHeight: "16px", textAlign: "center", fontVariantNumeric: "tabular-nums" };

function TabInner({ t, k, active, forceIcon, cornerCount }: { t: TabItem; k: TabKit; active: boolean; forceIcon?: boolean; cornerCount?: boolean }) {
  return (
    <>
      {k.numbers && t.step != null && t.step !== "" && <span style={tabStepStyle(k, active)}>{t.step}</span>}
      {(k.icons || forceIcon) && t.icon && <Icon {...(t.icon.includes(":") ? { value: t.icon } : { name: t.icon })} />}
      <span>{t.label}</span>
      {k.counts && t.count != null && t.count !== "" && (cornerCount
        ? (Number(t.count) !== 0 ? <span style={CORNER_COUNT}>{t.count}</span> : null)
        : <span style={tabCountStyle(k)}>{t.count}</span>)}
      {t.dirty && <span title={tr("ยังไม่ได้บันทึก", "Not saved")} aria-label={tr("ยังไม่ได้บันทึก", "Not saved")} style={DOT} />}
    </>
  );
}

/** แบบส่งรายการ: วาดปุ่มเองตาม TabKit */
/** แบบสีประจำแท็บ: เปิด = พื้นสีเต็ม ตัวขาว · อื่น = ขาว + สี่เหลี่ยมสีเล็ก (ไม่มีเงา เส้นขอบบางเส้นเดียว) */
function ColorTabStrip({ items, activeKey, onChange, ariaLabel, className = "" }: ItemsProps) {
  const shown = items.filter((t) => !t.hidden);
  const active = shown.find((t) => t.key === activeKey) ?? shown[0];
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const list = shown.filter((t) => !t.disabled);
    const cur = list.findIndex((t) => t.key === key);
    const next = list[(cur + (e.key === "ArrowRight" ? 1 : -1) + list.length) % list.length];
    if (!next) return;
    e.preventDefault();
    if (next.key !== activeKey) onChange(next.key);
    const row = e.currentTarget.closest("[role=tablist]");
    requestAnimationFrame(() => (row?.querySelector(`[data-tab-key="${CSS.escape(next.key)}"]`) as HTMLElement | null)?.focus());
  };
  return (
    <ScrollRow activeKey={active?.key} className={`gap-2 ${className}`} role="tablist" ariaLabel={ariaLabel}>
      {shown.map((t) => {
        const on = t.key === active?.key;
        const c = t.color ?? "#475569";
        return (
          <button key={t.key} type="button" role="tab" aria-selected={on} data-tab-key={t.key} tabIndex={on ? 0 : -1} disabled={t.disabled} title={t.title}
            onClick={() => { if (t.key !== activeKey) onChange(t.key); }} onKeyDown={(e) => onKey(e, t.key)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-4 text-sm transition-colors disabled:opacity-40 ${on ? "font-semibold text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}
            style={on ? { background: c, borderColor: c } : undefined}>
            {!on && <span aria-hidden style={{ width: 8, height: 8, borderRadius: 2, background: c, flexShrink: 0 }} />}
            {t.icon && <Icon {...(t.icon.includes(":") ? { value: t.icon } : { name: t.icon })} />}
            <span>{t.label}{t.count != null && t.count !== "" && <> ({t.count})</>}</span>
            {t.dirty && <span title={tr("ยังไม่ได้บันทึก", "Not saved")} aria-label={tr("ยังไม่ได้บันทึก", "Not saved")} style={DOT} />}
          </button>
        );
      })}
    </ScrollRow>
  );
}

/**
 * แบบไอคอนใหญ่ (variant="tiles" · หน้า SKU เจ้าของเลือก 2026-12-20) — ไอคอนบน ชื่อใต้ไอคอน · ไอคอน Lottie "a:lt-*" ชี้แล้วเล่นท่าของมัน · แท็บที่เปิด = เล่นวน
 *   color ต่อแท็บ = สีไอคอน + พื้นจาง ๆ ตอนเปิด · count = ป้ายมุมบนขวา · มือถือเล็กลงนิด + เลื่อนข้าง · ไม่ตามธีม (หน้าตาเดียวกับ SectionJumpNav tiles)
 */
function TileTabStrip({ items, activeKey, onChange, ariaLabel, className = "" }: ItemsProps) {
  const shown = items.filter((t) => !t.hidden);
  const active = shown.find((t) => t.key === activeKey) ?? shown[0];
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const list = shown.filter((t) => !t.disabled);
    const cur = list.findIndex((t) => t.key === key);
    const next = list[(cur + (e.key === "ArrowRight" ? 1 : -1) + list.length) % list.length];
    if (!next) return;
    e.preventDefault();
    if (next.key !== activeKey) onChange(next.key);
    const row = e.currentTarget.closest("[role=tablist]");
    requestAnimationFrame(() => (row?.querySelector(`[data-tab-key="${CSS.escape(next.key)}"]`) as HTMLElement | null)?.focus());
  };
  return (
    <ScrollRow activeKey={active?.key} className={`gap-0.5 pt-1.5 ${className}`} role="tablist" ariaLabel={ariaLabel}>
      {shown.map((t) => {
        const on = t.key === active?.key;
        const c = t.color ?? "#4f46e5";
        const lottie = !!t.icon?.startsWith("a:");
        return (
          <button key={t.key} type="button" role="tab" aria-selected={on} data-tab-key={t.key} tabIndex={on ? 0 : -1} disabled={t.disabled}
            title={t.title ?? (typeof t.label === "string" ? t.label : undefined)}
            onClick={() => { if (t.key !== activeKey) onChange(t.key); }} onKeyDown={(e) => onKey(e, t.key)}
            className={`relative flex min-w-14 sm:min-w-[60px] max-w-[108px] shrink-0 flex-col items-center gap-0.5 rounded-[10px] px-2 py-1.5 text-[11px] sm:text-[11.5px] leading-tight transition-colors disabled:opacity-40 ${on ? "font-semibold" : "text-slate-600 hover:bg-slate-100"}`}
            style={on ? { background: tint(c, 0.12), color: c } : undefined}>
            {t.icon && (
              <span className="text-[22px] sm:text-[24px] leading-none" style={{ color: c }}>
                <Icon {...(t.icon.includes(":") ? { value: t.icon } : { name: t.icon })} size="1em" animate={lottie ? (on ? "loop" : "hover") : undefined} />
              </span>
            )}
            <span className="w-full truncate text-center">{t.label}</span>
            {t.count != null && t.count !== "" && Number(t.count) !== 0 && <span style={CORNER_COUNT}>{t.count}</span>}
            {t.dirty && <span title={tr("ยังไม่ได้บันทึก", "Not saved")} aria-label={tr("ยังไม่ได้บันทึก", "Not saved")} style={{ ...DOT, position: "absolute", top: 3, right: 3 }} />}
          </button>
        );
      })}
    </ScrollRow>
  );
}

function TabStrip(props: ItemsProps) {
  if (props.variant === "color") return <ColorTabStrip {...props} />;
  if (props.variant === "tiles") return <TileTabStrip {...props} />;
  return <ThemeTabStrip {...props} />;
}

function ThemeTabStrip({ items, activeKey, onChange, kit, forceKit, forceMobile, ariaLabel, className = "", fill = false }: ItemsProps) {
  const themeKit = useThemeTabKit();
  const k = forceKit ?? resolveTabKit(themeKit, kit);
  const screenMobile = useMobile();
  const mobile = forceMobile ?? screenMobile;
  const [open, setOpen] = useState(false);
  const shown = items.filter((t) => !t.hidden);
  const active = shown.find((t) => t.key === activeKey) ?? shown[0];
  const pick = (key: string) => { setOpen(false); if (key !== activeKey) onChange(key); };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const list = shown.filter((t) => !t.disabled);
    const cur = list.findIndex((t) => t.key === key);
    const next = list[(cur + (e.key === "ArrowRight" ? 1 : -1) + list.length) % list.length];
    if (!next) return;
    e.preventDefault();
    pick(next.key);
    const row = e.currentTarget.closest("[role=tablist]");
    requestAnimationFrame(() => (row?.querySelector(`[data-tab-key="${CSS.escape(next.key)}"]`) as HTMLElement | null)?.focus());
  };

  if (fill) {
    // แบ่งเท่ากัน ไม่มีแถบเลื่อน · ชื่อยาวตัดด้วย … (ชี้ดูชื่อเต็มได้จาก title)
    return (
      <div role="tablist" aria-label={ariaLabel} className={`flex min-w-0 items-stretch gap-1 ${className}`} style={tabListStyle(k)}>
        {shown.map((t) => {
          const on = t.key === active?.key;
          return (
            <button key={t.key} type="button" role="tab" aria-selected={on} data-tab-key={t.key} tabIndex={on ? 0 : -1} disabled={t.disabled}
              title={t.title ?? (typeof t.label === "string" ? t.label : undefined)}
              onClick={() => pick(t.key)} onKeyDown={(e) => onKey(e, t.key)}
              className="relative min-w-0 transition-colors hover:brightness-95 disabled:opacity-40 [&>span]:max-w-full [&>span]:truncate"
              style={{ ...tabButtonStyle(k, on), flex: "1 1 0", minWidth: 0, flexDirection: "column", justifyContent: "center", gap: 2, paddingLeft: 4, paddingRight: 4, whiteSpace: "nowrap" }}>
              <TabInner t={t} k={k} active={on} forceIcon cornerCount />
            </button>
          );
        })}
      </div>
    );
  }

  if (mobile && k.mobile === "menu" && active) {
    const otherDirty = shown.some((t) => t.dirty && t.key !== active.key);
    return (
      <div className={`relative min-w-0 ${className}`}>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="listbox"
          style={{ ...tabButtonStyle({ ...k, style: "pill" }, true), width: "100%", justifyContent: "space-between" }}>
          <span className="flex min-w-0 items-center gap-1.5"><TabInner t={active} k={k} active /></span>
          <span className="flex items-center gap-1.5">
            {otherDirty && <span title={tr("มีแท็บอื่นที่ยังไม่บันทึก", "Another tab has unsaved work")} style={DOT} />}
            <Icon name={open ? "chevron-up" : "chevron-down"} />
          </span>
        </button>
        {open && (
          <div role="listbox" aria-label={ariaLabel} className="mt-1 rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            {shown.map((t) => {
              const on = t.key === active.key;
              return (
                <button key={t.key} type="button" role="option" aria-selected={on} disabled={t.disabled} onClick={() => pick(t.key)} title={t.title}
                  className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-40"
                  style={on ? { background: tint(k.color, 0.12), color: k.color, fontWeight: 600 } : { color: "#334155" }}>
                  <TabInner t={t} k={k} active={on} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <ScrollRow activeKey={active?.key} className={className} style={tabListStyle(k)} role="tablist" ariaLabel={ariaLabel}>
      {shown.map((t, i) => {
        const on = t.key === active?.key;
        return (
          <span key={t.key} className="contents">
            <button type="button" role="tab" aria-selected={on} data-tab-key={t.key} tabIndex={on ? 0 : -1} disabled={t.disabled} title={t.title}
              onClick={() => pick(t.key)} onKeyDown={(e) => onKey(e, t.key)}
              className="transition-colors hover:brightness-95 disabled:opacity-40" style={tabButtonStyle(k, on)}>
              <TabInner t={t} k={k} active={on} />
            </button>
            {k.style === "steps" && i < shown.length - 1 && <span aria-hidden style={{ flex: "0 0 12px", height: 1, background: "#cbd5e1" }} />}
          </span>
        );
      })}
    </ScrollRow>
  );
}
