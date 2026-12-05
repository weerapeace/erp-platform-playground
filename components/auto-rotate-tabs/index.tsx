"use client";

/**
 * ของกลาง — แท็บสลับเอง (AutoRotateTabs) · คู่มือ docs/auto-rotate-tabs.md
 *   สร้าง 2026-12-05 สำหรับแดชบอร์ดช่องทางขาย (สเปก ข้อ 1.3 · เจ้าของเลือกข้อเสนอ 4 ขยายจอทีวี + 5 เลือกความเร็ว)
 *
 *   <AutoRotateTabs items={[{ key: "month", label: "รายวันเทียบเดือนก่อน" }, …]} storageKey="dash-charts" title="กราฟยอดขาย" icon="i:chart-line">
 *     {(key, { expanded }) => key === "month" ? <LineCompareChart height={expanded ? 420 : 220} … /> : …}
 *   </AutoRotateTabs>
 *
 * พฤติกรรม (ตามสเปก):
 *   - สลับแท็บถัดไปเองทุก 5 / 10 / 15 วินาที (เลือกได้ · จำในเครื่อง) วนกลับแท็บแรก · แถบนับถอยหลังใต้แท็บ + ปุ่มหยุด/เล่น
 *   - ชี้เมาส์บนกราฟ = พักชั่วคราว (เอาเมาส์ออก = เดินต่อ) · กด/แตะกราฟ หรือ กดเลือกแท็บเอง = หยุดจนกด "เล่นต่อ" หรือเปิดหน้าใหม่
 *   - ไม่สลับเองเมื่อ: เครื่องตั้ง "ลดการเคลื่อนไหว" (เริ่มแบบหยุด · กดเล่นเองได้) · แท็บเบราว์เซอร์ถูกซ่อน
 *   - ปุ่มขยาย = เต็มจอ (ฉายทีวีโรงงาน) · Esc / ปุ่มย่อ = กลับ · ลูก (children) รู้ว่ากำลังขยายอยู่ → ขยายความสูงกราฟเอง
 * แท็บใช้ ScrollTabs (ของกลาง หน้าตาตามธีม) · แถบนับถอยหลังวาดเองด้วย ref (ไม่ทำให้กราฟวาดใหม่ทุกวินาที)
 * ⚠️ ไม่ใช่ Carousel (components/carousel = เลือกรายการทีละตัว) · ห้ามใช้กับแท็บที่มีฟอร์มกรอกข้อมูล (สลับเองแล้วงานหาย)
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollTabs, type TabItem } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";

export const ROTATE_SPEEDS = [5, 10, 15] as const;
export type RotateSpeed = (typeof ROTATE_SPEEDS)[number];

const readSpeed = (k: string, d: RotateSpeed): RotateSpeed => {
  try { const v = Number(localStorage.getItem(k)); return (ROTATE_SPEEDS as readonly number[]).includes(v) ? (v as RotateSpeed) : d; } catch { return d; }
};

/** เครื่องตั้ง "ลดการเคลื่อนไหว" */
function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(mq.matches);
    const on = () => setR(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return r;
}

/** แท็บเบราว์เซอร์ถูกซ่อน */
function usePageHidden(): boolean {
  const [h, setH] = useState(false);
  useEffect(() => {
    const on = () => setH(document.hidden);
    on();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return h;
}

/** แถบนับถอยหลัง — นับเองด้วย requestAnimationFrame · วาดผ่าน ref (หน้าแม่ไม่ re-render) · ครบเวลา = onDone */
function Countdown({ running, periodMs, resetKey, onDone }: { running: boolean; periodMs: number; resetKey: string; onDone: () => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => { elapsed.current = 0; if (bar.current) bar.current.style.width = "0%"; }, [resetKey, periodMs]);
  useEffect(() => {
    if (!running) return;
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      elapsed.current += now - last; last = now;
      const p = Math.min(1, elapsed.current / periodMs);
      if (bar.current) bar.current.style.width = `${p * 100}%`;
      if (p >= 1) { elapsed.current = 0; done.current(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, periodMs, resetKey]);
  return (
    <div className="h-0.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden>
      <div ref={bar} className={`h-full rounded-full ${running ? "bg-violet-500" : "bg-slate-300"}`} style={{ width: "0%" }} />
    </div>
  );
}

export function AutoRotateTabs({ items, storageKey, title, icon, right, defaultSpeed = 5, initialKey, children, className = "" }: {
  items: TabItem[];
  /** คีย์จำความเร็วในเครื่อง (ต่อหน้า) */
  storageKey: string;
  title?: ReactNode;
  icon?: string;
  /** ปุ่ม/ข้อความเพิ่มท้ายหัวการ์ด (ก่อนปุ่มความเร็ว) */
  right?: ReactNode;
  defaultSpeed?: RotateSpeed;
  initialKey?: string;
  /** เนื้อหาของแท็บที่เลือก · expanded = กำลังขยายเต็มจอ */
  children: (key: string, ctx: { expanded: boolean }) => ReactNode;
  className?: string;
}) {
  const visible = items.filter((t) => !t.hidden && !t.disabled);
  const [active, setActive] = useState(initialKey ?? visible[0]?.key ?? "");
  const [speed, setSpeed] = useState<RotateSpeed>(defaultSpeed);
  const reduced = useReducedMotion();
  const hidden = usePageHidden();
  const [playing, setPlaying] = useState(true);
  const [hover, setHover] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const speedKey = `auto-rotate-speed:${storageKey}`;

  useEffect(() => { setSpeed(readSpeed(speedKey, defaultSpeed)); }, [speedKey, defaultSpeed]);
  // ลดการเคลื่อนไหว = เริ่มแบบหยุด (กดเล่นเองได้)
  useEffect(() => { if (reduced) setPlaying(false); }, [reduced]);
  // แท็บที่เลือกหายไป (ข้อมูลเปลี่ยน) → กลับแท็บแรก
  useEffect(() => { if (visible.length && !visible.some((t) => t.key === active)) setActive(visible[0].key); }, [visible, active]);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const next = useCallback(() => {
    setActive((cur) => {
      const i = visible.findIndex((t) => t.key === cur);
      return visible[(i + 1) % visible.length]?.key ?? cur;
    });
  }, [visible]);
  const pick = (k: string) => { setActive(k); setPlaying(false); };
  const changeSpeed = (s: RotateSpeed) => { setSpeed(s); try { localStorage.setItem(speedKey, String(s)); } catch { /* ไม่มีที่เก็บ = ใช้ค่านี้รอบเดียว */ } };

  const running = playing && !hover && !hidden && visible.length > 1;
  const status = !playing ? "หยุดอยู่" : hidden ? "พัก (ซ่อนแท็บ)" : hover ? "พัก (ชี้อยู่)" : `สลับทุก ${speed} วิ`;

  return (
    <section className={expanded ? "fixed inset-0 z-[60] overflow-auto bg-white p-4 sm:p-8" : `rounded-xl border border-slate-200 bg-white p-4 ${className}`}
      aria-roledescription="แท็บสลับเอง">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {title && <h2 className={`flex items-center gap-1.5 font-medium text-slate-800 ${expanded ? "text-lg" : "text-sm"}`}>{icon && <Icon value={icon} />}{title}</h2>}
        <span className="ml-auto" />
        {right}
        <span className="inline-flex overflow-hidden rounded-md border border-slate-200 text-[11px]" role="group" aria-label="ความเร็วสลับแท็บ">
          {ROTATE_SPEEDS.map((s) => (
            <button key={s} type="button" onClick={() => changeSpeed(s)} aria-pressed={speed === s}
              className={`px-1.5 py-0.5 tabular-nums ${speed === s ? "bg-slate-700 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{s}วิ</button>
          ))}
        </span>
        <button type="button" onClick={() => setPlaying((p) => !p)} title={playing ? "หยุดสลับ" : "เล่นต่อ"}
          className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50">
          <Icon value={playing ? "i:player-pause" : "i:player-play"} />{playing ? "หยุด" : "เล่นต่อ"}
        </button>
        <button type="button" onClick={() => setExpanded((x) => !x)} title={expanded ? "ย่อกลับ (Esc)" : "ขยายเต็มจอ (ฉายทีวี)"}
          className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50">
          <Icon value={expanded ? "i:minimize" : "i:maximize"} /><span className="hidden sm:inline">{expanded ? "ย่อ" : "ขยาย"}</span>
        </button>
      </div>
      <ScrollTabs items={items} activeKey={active} onChange={pick} ariaLabel="เลือกกราฟ" />
      <div className="mt-1.5 flex items-center gap-2">
        <div className="flex-1"><Countdown running={running} periodMs={speed * 1000} resetKey={active} onDone={next} /></div>
        <span className="shrink-0 text-[10px] text-slate-400" aria-live="polite">{status}</span>
      </div>
      <div className="mt-3" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onPointerDown={() => setPlaying(false)}>
        {active && children(active, { expanded })}
      </div>
    </section>
  );
}
