"use client";
/**
 * SectionJumpNav + SectionBlock + useSectionSpy — ของกลาง: "เมนูกระโดดไปหัวข้อ" ในหน้า/ป๊อปที่ยาว
 *
 * ใช้ทำอะไร: ฟอร์มยาวที่มีหลายหัวข้อเรียงลงมา (เช่น ป๊อปแก้ใบสั่งผลิต) → ทุกส่วนยังอยู่หน้าเดียวเลื่อนยาว
 *            แต่มีเมนูซ้าย (PC) / แถบชิปด้านบน (มือถือ) กดแล้วเลื่อนไปหัวข้อนั้น + ไฮไลต์หัวข้อที่กำลังดูอยู่
 *            + ป้ายเตือนต่อหัวข้อ (เช่น "วัตถุดิบ 1" สีแดง) · SectionBlock = กล่องหัวข้อมีแถบสีคั่น ให้รู้ว่าเริ่มหัวข้อใหม่
 * ใช้เมื่อไหร่: ป๊อป/ลิ้นชัก/หน้า ที่มี ~5 หัวข้อขึ้นไปและอยากให้เห็นต่อกันได้ (ไม่ซ่อนเป็นแท็บ)
 * ห้ามใช้เมื่อ: หน้าตั้งค่าที่กดแล้ว "เปลี่ยนเนื้อหา" ทั้งก้อน → SettingsNavLayout · แท็บธรรมดา → ScrollTabs
 *
 * ไม่ยิง API · หาตัวเลื่อน (scroll container) เองจากกล่องหัวข้อแรก
 * เพิ่ม 2026-12-04 (หน้าแก้สูตร BOM แบบ C): ป้ายจำนวนสีเทา (count) · จุดเหลือง (dot) · จำหัวข้อล่าสุดในเครื่อง (useSectionSpy opts.rememberKey)
 *   แถบชิปติดบนตอนเลื่อน → ห่อ <div className="sticky top-0 z-20 bg-white"> เอง + หัวข้อใส่ scroll-mt ให้พ้นแถบ
 * เพิ่ม 2026-12-20 (หน้าโกดัง QC · เจ้าของเลือก): variant "tiles" = ปุ่มไอคอนใหญ่ + ชื่อใต้ไอคอน · จัดกลางแถบ · ตัวเลขลอยมุมบนขวา
 *   ไอคอน Lottie ("a:lt-…" ชุดลิขสิทธิ์เปิด) = เล่นวนตอนเป็นหัวข้อที่ดูอยู่ · เล่นตอนชี้ · ไอคอนเส้นธรรมดา = ดุ๊กดิ๊กแทน
 *   (ปิดเองเมื่อเครื่องตั้ง "ลดการเคลื่อนไหว") · ใช้ JumpSection.icon (ค่าแบบ i:key) · ห่อ sticky เองเหมือน chips
 * เพิ่ม 2026-12-06 (หน้าตั้งค่าคำสั่งพิเศษ สเปก 1.10): useSectionSpy opts.hash = ผูกหัวข้อกับลิงก์ (#templates)
 *   กดเมนู/เลื่อนแล้วลิงก์เปลี่ยนตาม (ไม่เพิ่มประวัติย้อนกลับ) · เปิดลิงก์ที่มี #หัวข้อ / รีเฟรช → เลื่อนไปหัวข้อนั้น (ชนะ rememberKey)
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabRow } from "@/components/scroll-tabs";

export type SectionTone = "slate" | "blue" | "violet" | "teal" | "amber" | "emerald" | "indigo" | "rose";
export type JumpSection = {
  id: string;
  label: string;
  icon?: string;
  tone: SectionTone;
  /** ป้ายต่อหัวข้อ เช่น จำนวนที่ต้องแก้ · danger = แดง · warning = เหลือง */
  badge?: { text: string; tone: "danger" | "warning" } | null;
  /** ป้ายจำนวนสีเทา (เช่น 12 บรรทัด) — null/0 = ไม่โชว์ */
  count?: number | null;
  /** จุดเหลืองเล็ก ๆ = มีเรื่องควรดู (เช่น ค่าไม่ตรง SKU) */
  dot?: boolean;
  /** ข้อความเมื่อชี้ */
  title?: string;
  /** เลขปุ่มลัด (เช่น "1" = Alt+1) — แบบ chips โชว์เลขในวงแทนจุดสี (ตัวแก้สลักชื่อ 2026-12-13) */
  kbd?: string;
};

// โทนสีต่อหัวข้อ — แถบหัว (head) · จุดในเมนู (dot) · ตอนเลือก (active)
const TONE: Record<SectionTone, { head: string; border: string; dot: string; active: string }> = {
  slate:   { head: "bg-slate-50 text-slate-700",     border: "border-slate-200",   dot: "bg-slate-400",   active: "bg-slate-100 text-slate-800" },
  blue:    { head: "bg-blue-50 text-blue-800",       border: "border-blue-200",    dot: "bg-blue-500",    active: "bg-blue-50 text-blue-800" },
  violet:  { head: "bg-violet-50 text-violet-800",   border: "border-violet-200",  dot: "bg-violet-500",  active: "bg-violet-50 text-violet-800" },
  teal:    { head: "bg-teal-50 text-teal-800",       border: "border-teal-200",    dot: "bg-teal-500",    active: "bg-teal-50 text-teal-800" },
  amber:   { head: "bg-amber-50 text-amber-800",     border: "border-amber-200",   dot: "bg-amber-500",   active: "bg-amber-50 text-amber-800" },
  emerald: { head: "bg-emerald-50 text-emerald-800", border: "border-emerald-200", dot: "bg-emerald-500", active: "bg-emerald-50 text-emerald-800" },
  indigo:  { head: "bg-indigo-50 text-indigo-800",   border: "border-indigo-200",  dot: "bg-indigo-500",  active: "bg-indigo-50 text-indigo-800" },
  rose:    { head: "bg-rose-50 text-rose-800",       border: "border-rose-200",    dot: "bg-rose-500",    active: "bg-rose-50 text-rose-800" },
};
const BADGE = { danger: "bg-rose-100 text-rose-700", warning: "bg-amber-100 text-amber-800" };

/** เปลี่ยน #หัวข้อ ในลิงก์โดยไม่เพิ่มประวัติ · หัวข้อแรก (first) = ลบ # ออก ให้ลิงก์สะอาด */
function setHash(id: string, first: string | null) {
  try {
    const want = id === first ? "" : `#${encodeURIComponent(id)}`;
    if (window.location.hash === want) return;
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${want}`);
  } catch { /* เบราว์เซอร์ไม่ให้แก้ลิงก์ = ข้าม */ }
}

function findScroller(el: HTMLElement | null): HTMLElement | Window {
  let p = el?.parentElement ?? null;
  while (p) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
    p = p.parentElement;
  }
  return window;
}

/** จำว่ากำลังดูหัวข้อไหน (ตามตำแหน่งเลื่อน) + ฟังก์ชันกระโดดไปหัวข้อ */
export function useSectionSpy(ids: string[], offset = 120, opts?: {
  /** จำหัวข้อล่าสุดในเครื่อง (localStorage) แล้วเลื่อนกลับให้ตอนเปิดใหม่ — ชื่อไม่ซ้ำหน้าอื่น */ rememberKey?: string;
  /** เนื้อหาพร้อม (โหลดเสร็จ) → ค่อยเลื่อนกลับหัวข้อที่จำไว้ */ ready?: boolean;
  /** ผูกหัวข้อกับลิงก์ #id — แชร์ลิงก์/รีเฟรชแล้วกลับมาหัวข้อเดิม · ปุ่มที่อื่นลิงก์มา #id ได้ */ hash?: boolean;
}) {
  const [activeId, setActiveId] = useState<string>(ids[0] ?? "");
  const lock = useRef(0);   // กดเมนูแล้วระหว่างเลื่อนนุ่ม ๆ อย่าให้ไฮไลต์กระโดดไปมา
  const hashArmed = useRef(false);   // opts.hash: อ่าน #หัวข้อ ตอนเปิดหน้าเสร็จก่อน ค่อยให้การเลื่อนเขียนลิงก์ (กันลบ # ทิ้งก่อนเลื่อนไป)
  const key = ids.join("|");
  const ready = opts?.ready !== false;
  useEffect(() => {
    if (ids.length === 0 || !ready) return;   // ยังโหลดอยู่ = หัวข้อยังไม่วาด → หาตัวเลื่อนผิดตัว
    let scroller: HTMLElement | Window | null = null;
    const calc = () => {
      if (Date.now() < lock.current) return;
      const topEdge = scroller && scroller !== window ? (scroller as HTMLElement).getBoundingClientRect().top : 0;
      let cur = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - topEdge <= offset) cur = id;
      }
      // เลื่อนจนสุดแล้ว = หัวข้อสุดท้าย
      if (scroller && scroller !== window) { const s = scroller as HTMLElement; if (s.scrollTop + s.clientHeight >= s.scrollHeight - 4) cur = ids[ids.length - 1]; }
      setActiveId(cur);
      if (opts?.hash && hashArmed.current) setHash(cur, ids[0]);
      if (opts?.rememberKey) { try { localStorage.setItem(`erp-section:${opts.rememberKey}`, cur); } catch { /* ปิด storage = ข้าม */ } }
    };
    // รอให้เนื้อหาวาดเสร็จก่อนหาตัวเลื่อน
    const t = setTimeout(() => {
      scroller = findScroller(document.getElementById(ids[0]));
      scroller.addEventListener("scroll", calc, { passive: true });
      calc();
    }, 50);
    return () => { clearTimeout(t); scroller?.removeEventListener("scroll", calc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, offset, ready]);
  const jump = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    lock.current = Date.now() + 700;
    setActiveId(id);
    if (hashRef.current) setHash(id, null);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const hashRef = useRef(!!opts?.hash); hashRef.current = !!opts?.hash;
  // เปิดลิงก์ที่มี #หัวข้อ (ครั้งแรก + เปลี่ยน # ภายหลัง) → เลื่อนไปหัวข้อนั้น
  const hashDone = useRef(false);
  useEffect(() => {
    if (!opts?.hash || !ready || ids.length === 0) return;
    const go = (smooth: boolean) => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id || !ids.includes(id)) { hashArmed.current = true; return false; }
      const t = setTimeout(() => { hashArmed.current = true; const el = document.getElementById(id); if (!el) return; lock.current = Date.now() + (smooth ? 700 : 300); setActiveId(id); setHash(id, null); el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" }); }, 80);
      return () => clearTimeout(t);
    };
    if (!hashDone.current) { hashDone.current = true; go(false); }
    const onHash = () => { go(true); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts?.hash, ready, key]);
  // เปิดหน้าอีกครั้ง → กลับไปหัวข้อที่ดูล่าสุด (ครั้งเดียว หลังเนื้อหาพร้อม · ไม่เลื่อนนุ่ม)
  const restored = useRef(false);
  useEffect(() => {
    if (!opts?.rememberKey || !ready || restored.current || ids.length === 0) return;
    restored.current = true;
    if (opts?.hash && ids.includes(decodeURIComponent(window.location.hash.slice(1)))) return;   // ลิงก์ #หัวข้อ ชนะหัวข้อที่จำไว้
    let k: string | null = null;
    try { k = localStorage.getItem(`erp-section:${opts.rememberKey}`); } catch { /* ข้าม */ }
    if (!k || k === ids[0] || !ids.includes(k)) return;
    const id = k;
    const t = setTimeout(() => { const el = document.getElementById(id); if (!el) return; lock.current = Date.now() + 300; setActiveId(id); el.scrollIntoView({ block: "start" }); }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts?.rememberKey, ready, key]);
  return { activeId, jump };
}

/** เมนูหัวข้อ — variant side = เมนูซ้าย (PC) · chips = แถบชิปเลื่อนแนวนอน (มือถือ) */
export function SectionJumpNav({ sections, activeId, onJump, variant = "side", className = "" }: {
  sections: JumpSection[];
  activeId: string;
  onJump: (id: string) => void;
  variant?: "side" | "chips" | "tiles";
  className?: string;
}) {
  if (variant === "tiles") {
    return (
      <ScrollTabRow activeKey={activeId} className={`gap-2 pt-2 pb-0.5 ${className}`}>
        <span aria-hidden className="min-w-0 flex-1" />
        {sections.map((s) => {
          const on = s.id === activeId; const t = TONE[s.tone]; const lottie = !!s.icon?.startsWith("a:");
          return (
            <button key={s.id} type="button" data-tab-key={s.id} data-sjn-tile={lottie ? "" : on ? "on" : "off"} onClick={() => onJump(s.id)} title={s.title ?? s.label} aria-current={on ? "true" : undefined}
              className={`group relative shrink-0 flex w-16 sm:w-[78px] flex-col items-center gap-1 rounded-xl border px-1 py-1.5 sm:py-2 text-[11px] leading-tight ${on ? `${t.active} ${t.border} font-medium` : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
              <span className="sjn-ico text-[22px] sm:text-[28px] leading-none">{s.icon ? <Icon value={s.icon} size="1em" animate={lottie ? (on ? "loop" : "hover") : undefined} /> : <span className={`inline-block w-2 h-2 rounded-full ${t.dot}`} />}</span>
              <span className="w-full truncate text-center">{s.label}</span>
              {(s.badge || s.count) ? (
                <span className={`absolute -top-1.5 -right-1 min-w-[1.1rem] rounded-full px-1 text-[10px] font-semibold tabular-nums shadow-sm ${s.badge ? BADGE[s.badge.tone] : "bg-slate-700 text-white"}`}>{s.badge ? s.badge.text : s.count}</span>
              ) : s.dot ? <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-400" /> : null}
            </button>
          );
        })}
        <span aria-hidden className="min-w-0 flex-1" />
        <style>{"@keyframes sjnWiggle{0%,100%{transform:translateY(0) rotate(0)}30%{transform:translateY(-3px) rotate(-7deg)}60%{transform:translateY(0) rotate(5deg)}}[data-sjn-tile=off]:hover .sjn-ico,[data-sjn-tile=on] .sjn-ico{display:inline-block;animation:sjnWiggle 1.1s ease-in-out infinite}@media (prefers-reduced-motion:reduce){[data-sjn-tile] .sjn-ico{animation:none!important}}"}</style>
      </ScrollTabRow>
    );
  }
  if (variant === "chips") {
    return (
      <ScrollTabRow activeKey={activeId} className={`gap-1.5 ${className}`}>
        {sections.map((s) => {
          const on = s.id === activeId; const t = TONE[s.tone];
          return (
            <button key={s.id} type="button" data-tab-key={s.id} onClick={() => onJump(s.id)} title={s.title}
              className={`shrink-0 inline-flex items-center gap-1 h-7 px-2.5 rounded-full border text-xs whitespace-nowrap ${on ? `${t.active} ${t.border} font-medium` : "bg-white border-slate-200 text-slate-600"}`}>
              {s.kbd
                ? <span className={`flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white ${t.dot}`}>{s.kbd}</span>
                : <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />}
              {s.label}
              {s.count ? <span className="ml-0.5 px-1.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600 tabular-nums">{s.count}</span> : null}
              {s.dot && <span className="ml-0.5 w-1.5 h-1.5 rounded-full bg-amber-400" />}
              {s.badge && <span className={`ml-0.5 px-1.5 rounded-full text-[10px] font-semibold ${BADGE[s.badge.tone]}`}>{s.badge.text}</span>}
            </button>
          );
        })}
      </ScrollTabRow>
    );
  }
  return (
    <nav className={`flex flex-col gap-0.5 ${className}`}>
      {sections.map((s) => {
        const on = s.id === activeId; const t = TONE[s.tone];
        return (
          <button key={s.id} type="button" onClick={() => onJump(s.id)} title={s.title}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[13px] ${on ? `${t.active} font-medium` : "text-slate-600 hover:bg-slate-50"}`}>
            <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${t.dot}`} />
            <span className="flex-1 min-w-0 truncate">{s.label}</span>
            {s.count ? <span className="px-1.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600 tabular-nums">{s.count}</span> : null}
            {s.dot && <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-amber-400" />}
            {s.badge && <span className={`px-1.5 rounded-full text-[10px] font-semibold ${BADGE[s.badge.tone]}`}>{s.badge.text}</span>}
          </button>
        );
      })}
    </nav>
  );
}

/** กล่องหัวข้อ — แถบหัวสีตามโทน (คั่นให้เห็นว่าเริ่มหัวข้อใหม่) · right = ปุ่มด้านขวาของหัว */
export function SectionBlock({ id, tone, icon, title, right, children, className = "", bodyClassName = "px-3 py-2.5" }: {
  id: string;
  tone: SectionTone;
  icon?: string;
  title: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const t = TONE[tone];
  return (
    <section id={id} className={`scroll-mt-28 md:scroll-mt-20 rounded-xl border ${t.border} bg-white overflow-hidden ${className}`}>
      <div className={`flex flex-wrap items-center gap-2 px-3 py-2 border-b ${t.border} ${t.head}`}>
        <span className={`w-1 self-stretch rounded-full ${t.dot}`} />
        <h3 className="text-sm font-semibold flex-1 min-w-0 flex items-center gap-1.5">{icon && <Icon value={icon} className="shrink-0" />}{title}</h3>
        {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
      </div>
      {children !== undefined && children !== null && <div className={bodyClassName}>{children}</div>}
    </section>
  );
}
