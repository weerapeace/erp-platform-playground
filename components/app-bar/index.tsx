"use client";

/**
 * แถบเลือกแอปด้านบนของเชลล์หลัก + ปุ่มตารางแอป — กฎ lib/app-bar · คู่มือ docs/app-bar.md
 *
 * เจ้าของเลือก 2026-12-10 (แบบ B+D + ข้อเสนอ 1-4):
 *   - <AppBar> แถบโชว์แอปที่ "ปักหมุด" (ต่อคน · ยังไม่ตั้ง = ทุกแอป) · ล้นจอ = เลื่อนได้แต่ไม่มีแถบเลื่อนเทา
 *     ขอบจางลง + ลูกศรกลมเล็ก (โผล่เฉพาะฝั่งที่ยังมีแอป) · ลูกกลิ้งเมาส์เลื่อนซ้าย-ขวาได้
 *   - ปุ่มตารางแอปซ้ายสุด (Alt+A) → ค้นหาแอป · ปัก/เอาออก · ลากเรียง · คืนค่าเริ่มต้น (มีปุ่มย้อนกลับ)
 *   - แอปที่เปิดอยู่แต่ไม่ได้ปัก → โผล่ท้ายแถบชั่วคราว
 *   - <AppGridButton> ตัวเดียวกันใช้ในเมนูซ้ายของมือถือ
 * ค่าที่จำต่อคน = user_ui_prefs "app_bar" (useUserPref)
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useDragReorder } from "@/components/sortable-list";
import { useToast } from "@/components/toast";
import { useLang, useT } from "@/components/i18n";
import { useUserPref } from "@/lib/use-user-pref";
import { shortcutKey } from "@/lib/shortcut-key";
import {
  APP_BAR_PREF_KEY, DEFAULT_APP_BAR_PREFS, appBarIcon, appBarLabel, barApps, cleanAppBarPrefs,
  effectivePins, filterApps, isPinned, movePin, togglePin, type AppBarPrefs,
} from "@/lib/app-bar";

export type AppBarApp = { key: string; label: string; label_en?: string | null; icon?: string | null };

type Common = {
  /** แอปที่ผู้ใช้เข้าได้ (กรองสิทธิ์แล้ว) ตามลำดับที่แอดมินตั้ง */
  apps: AppBarApp[];
  activeKey: string | null;
  /** หน้าแรกของแอป (null = ยังไม่รู้) */
  hrefOf: (key: string) => string | null;
  onAppClick: (e: React.MouseEvent, key: string, href: string | null) => void;
  /** เลือกแอปจากคีย์บอร์ด (Enter ในช่องค้นหา) — จำว่าเลือกแอปนี้ก่อนพาไปหน้าแรก */
  onAppPick: (key: string, href: string) => void;
};

export function useAppBarPrefs(): [AppBarPrefs, (v: AppBarPrefs) => void] {
  return useUserPref<AppBarPrefs>(APP_BAR_PREF_KEY, DEFAULT_APP_BAR_PREFS, cleanAppBarPrefs);
}

function AppLink({ app, href, onClick, className, children, title }: {
  app: AppBarApp; href: string | null; onClick: (e: React.MouseEvent) => void; className: string; children: React.ReactNode; title?: string;
}) {
  return href
    ? <Link href={href} onClick={onClick} className={className} title={title} data-app-key={app.key} draggable={false}>{children}</Link>
    : <button type="button" onClick={onClick} className={className} title={title} data-app-key={app.key}>{children}</button>;
}

/** แผงตารางแอป: ค้นหา · ปัก/เอาออก · ลากเรียงแอปที่ปัก · คืนค่าเริ่มต้น */
function AppGridPanel({ apps, activeKey, hrefOf, onAppClick, onAppPick, close }: Common & { close: () => void }) {
  const t = useT();
  const router = useRouter();
  const { lang } = useLang();
  const toast = useToast();
  const [prefs, setPrefs] = useAppBarPrefs();
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const byKey = new Map(apps.map((a) => [a.key, a]));
  const pinnedApps = effectivePins(apps, prefs).map((k) => byKey.get(k)!).filter(Boolean);
  const others = apps.filter((a) => !isPinned(apps, prefs, a.key));
  const results = filterApps(apps, q);
  const searching = q.trim().length > 0;
  const name = (a: AppBarApp) => appBarLabel(a, lang);

  const { rowProps, holdProps, rowCls } = useDragReorder((from, to) => setPrefs(movePin(apps, prefs, from, to)), { group: "app-bar-pins" });

  const go = (e: React.MouseEvent, a: AppBarApp) => { onAppClick(e, a.key, hrefOf(a.key)); close(); };
  const pin = (a: AppBarApp) => {
    const before = prefs;
    const wasPinned = isPinned(apps, prefs, a.key);
    setPrefs(togglePin(apps, prefs, a.key));
    if (wasPinned) toast.undo(t(`เอา "${name(a)}" ออกจากแถบแล้ว`, `Removed "${name(a)}" from the bar`), () => setPrefs(before));
  };
  const reset = () => {
    const before = prefs;
    setPrefs({ pins: null });
    toast.undo(t("คืนแถบแอปเป็นค่าเริ่มต้นแล้ว", "App bar reset to default"), () => setPrefs(before));
  };

  const tile = (a: AppBarApp, extra: Record<string, unknown> = {}, cls = "") => {
    const pinned = isPinned(apps, prefs, a.key);
    return (
      <div key={a.key} {...extra} className={`group relative rounded-lg ${a.key === activeKey ? "bg-slate-100" : "hover:bg-slate-50"} ${cls}`}>
        <AppLink app={a} href={hrefOf(a.key)} onClick={(e) => go(e, a)}
          className="w-full flex flex-col items-center gap-1.5 px-1 pt-3 pb-2 text-[12px] text-slate-700 text-center leading-tight">
          <span className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center">
            <Icon value={appBarIcon(a)} mode="color" size={20} />
          </span>
          <span className="line-clamp-2">{name(a)}</span>
        </AppLink>
        <button type="button" onClick={() => pin(a)} data-no-hold-drag=""
          title={pinned ? t("เอาออกจากแถบ", "Unpin from bar") : t("ปักไว้บนแถบ", "Pin to bar")}
          aria-label={pinned ? t("เอาออกจากแถบ", "Unpin from bar") : t("ปักไว้บนแถบ", "Pin to bar")}
          className={`absolute top-1 right-1 w-6 h-6 rounded-md flex items-center justify-center hover:bg-white ${pinned ? "text-violet-600" : "text-slate-300 opacity-0 group-hover:opacity-100 focus:opacity-100"}`}>
          <Icon name="pin" size={14} />
        </button>
      </div>
    );
  };

  return (
    <div className="w-[min(30rem,calc(100vw-1rem))]">
      <div className="p-3 pb-2">
        <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) {
              const a = results[0]; const href = hrefOf(a.key);
              if (href) { onAppPick(a.key, href); router.push(href); }
              close();
            }
          }}
          placeholder={t("ค้นหาแอป…", "Search apps…")}
          className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-200" />
      </div>
      <div className="px-2 pb-2 max-h-[60vh] overflow-y-auto">
        {searching ? (
          results.length
            ? <div className="grid grid-cols-4 gap-0.5">{results.map((a) => tile(a))}</div>
            : <div className="py-8 text-center text-sm text-slate-400">{t("ไม่พบแอปที่ค้นหา", "No apps match your search")}</div>
        ) : (<>
          <div className="px-2 pt-1 pb-1 text-[11px] text-slate-400">{t("ปักไว้บนแถบ · กดค้างแล้วลากเพื่อเรียง", "Pinned to bar · hold and drag to reorder")}</div>
          {pinnedApps.length
            ? <div className="grid grid-cols-4 gap-0.5">{pinnedApps.map((a, i) => tile(a, { ...rowProps(i), ...holdProps(i) }, rowCls(i)))}</div>
            : <div className="px-2 py-3 text-xs text-slate-400">{t("ยังไม่ได้ปักแอปไหน — กดหมุดที่แอปด้านล่าง", "No pinned apps yet — tap the pin on an app below")}</div>}
          {others.length > 0 && <>
            <div className="px-2 pt-3 pb-1 text-[11px] text-slate-400">{t("แอปอื่น", "Other apps")}</div>
            <div className="grid grid-cols-4 gap-0.5">{others.map((a) => tile(a))}</div>
          </>}
        </>)}
      </div>
      <div className="flex items-center gap-2 px-3 py-2 border-t border-slate-100 text-xs">
        {prefs.pins !== null && <button type="button" onClick={reset} className="text-slate-500 hover:text-slate-800">{t("คืนค่าเริ่มต้น", "Reset to default")}</button>}
        <a href="/apps" className="text-slate-500 hover:text-slate-800">{t("หน้ารวมแอป", "All apps page")}</a>
        <span className="ml-auto text-slate-400"><kbd className="font-mono bg-slate-100 border border-slate-200 px-1 rounded">Alt</kbd>+<kbd className="font-mono bg-slate-100 border border-slate-200 px-1 rounded">A</kbd></span>
      </div>
    </div>
  );
}

/** ปุ่มเปิดตารางแอป (ใช้ทั้งในแถบบน และเมนูซ้ายของมือถือ) · hotkey = ฟัง Alt+A (ใส่ตัวเดียวต่อหน้า) */
export function AppGridButton(props: Common & { hotkey?: boolean; variant?: "icon" | "row"; align?: "left" | "right" }) {
  const t = useT();
  const { lang } = useLang();
  const toggleRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!props.hotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && shortcutKey(e) === "a") { e.preventDefault(); toggleRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.hotkey]);
  const cur = props.apps.find((a) => a.key === props.activeKey);
  return (
    <Popover align={props.align ?? "left"} panelClassName="bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
      trigger={(toggle, open) => {
        toggleRef.current = toggle;
        return props.variant === "row" ? (
          <button type="button" onClick={toggle} aria-expanded={open}
            className="w-full flex items-center gap-2 h-9 px-2.5 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">
            {cur ? <Icon value={appBarIcon(cur)} mode="color" size={17} /> : <Icon name="layout-grid" size={17} />}
            <span className="flex-1 text-left truncate">{cur ? appBarLabel(cur, lang) : t("เลือกแอป", "Choose app")}</span>
            <Icon name="layout-grid" size={15} className="text-slate-400" />
          </button>
        ) : (
          <button type="button" onClick={toggle} aria-expanded={open}
            title={t("ทุกแอป (Alt+A)", "All apps (Alt+A)")} aria-label={t("ทุกแอป", "All apps")}
            className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 ${open ? "bg-slate-100 text-slate-800" : ""}`}>
            <Icon name="layout-grid" size={19} />
          </button>
        );
      }}>
      {(close) => <AppGridPanel {...props} close={close} />}
    </Popover>
  );
}

/** แถบแอปด้านบน (จอคอม) — ปุ่มตารางแอป + แท็บแอปที่ปัก (เลื่อนได้ ไม่มีแถบเลื่อน) */
export function AppBar(props: Common) {
  const t = useT();
  const { lang } = useLang();
  const [prefs, setPrefs] = useAppBarPrefs();
  const { pinned, temp } = barApps(props.apps, prefs, props.activeKey);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ l: false, r: false });

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const l = el.scrollLeft > 2;
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge((p) => (p.l === l && p.r === r ? p : { l, r }));
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // ลูกกลิ้งเมาส์ (ขึ้น-ลง) = เลื่อนแถบซ้าย-ขวา เมื่อแถบล้น
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    // ปุ่มกลางเมาส์ (เจ้าของขอ 2026-12-10):
    //   กดค้างแล้วลากซ้าย-ขวา = เลื่อนแถบตามมือ
    //   คลิกปุ่มกลางเฉย ๆ บนที่ว่าง = โหมดเลื่อนอัตโนมัติ (ขยับเมาส์ห่างจุดที่คลิก = เลื่อนไปทางนั้น เร็วตามระยะ) · คลิก/กดปุ่มใด ๆ = หยุด
    //   คลิกปุ่มกลางบนแท็บโดยไม่ลาก = เปิดแอปในแท็บใหม่เหมือนเดิม
    let auto: { x: number; mouseX: number; raf: number } | null = null;
    const setCursor = (c: string) => { document.body.style.cursor = c; };
    const onAutoMove = (e: MouseEvent) => { if (auto) auto.mouseX = e.clientX; };
    const stopAuto = () => {
      if (!auto) return;
      cancelAnimationFrame(auto.raf);
      auto = null;
      setCursor("");
      window.removeEventListener("mousemove", onAutoMove);
      window.removeEventListener("mousedown", onAutoStop, true);
      window.removeEventListener("keydown", onAutoStop, true);
      window.removeEventListener("blur", stopAuto);
    };
    function onAutoStop(e: Event) { e.preventDefault(); e.stopPropagation(); stopAuto(); }
    const tick = () => {
      if (!auto) return;
      const d = auto.mouseX - auto.x;
      if (Math.abs(d) > 8) el.scrollLeft += (d - Math.sign(d) * 8) / 6;
      measure();
      auto.raf = requestAnimationFrame(tick);
    };
    const startAuto = (x: number) => {
      auto = { x, mouseX: x, raf: requestAnimationFrame(tick) };
      setCursor("ew-resize");
      window.addEventListener("mousemove", onAutoMove);
      // ฟังจากรอบถัดไป (ไม่งั้นจับคลิกรอบนี้เอง)
      setTimeout(() => {
        if (!auto) return;
        window.addEventListener("mousedown", onAutoStop, true);
        window.addEventListener("keydown", onAutoStop, true);
        window.addEventListener("blur", stopAuto);
      }, 0);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 1 || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();   // กันโหมดเลื่อนของเบราว์เซอร์เอง (ใช้กับแถบที่ซ่อนแถบเลื่อนไม่ได้)
      const startX = e.clientX, startScroll = el.scrollLeft;
      const onLink = !!(e.target as HTMLElement | null)?.closest?.("a[href]");
      let moved = false;
      const onMove = (m: MouseEvent) => {
        const dx = m.clientX - startX;
        if (!moved && Math.abs(dx) > 4) { moved = true; setCursor("grabbing"); }
        if (moved) { el.scrollLeft = startScroll - dx; measure(); }
      };
      const onUp = (u: MouseEvent) => {
        if (u.button !== 1) return;
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        if (moved) {
          setCursor("");
          // ลากแล้ว → ไม่ให้ปุ่มกลางเปิดแท็บใหม่ตามมา
          const block = (a: MouseEvent) => { if (a.button === 1) { a.preventDefault(); a.stopPropagation(); } };
          window.addEventListener("auxclick", block, { capture: true, once: true });
          setTimeout(() => window.removeEventListener("auxclick", block, { capture: true }), 300);
        } else if (!onLink) startAuto(startX);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    };
    el.addEventListener("mousedown", onMouseDown);
    return () => { ro.disconnect(); el.removeEventListener("wheel", onWheel); el.removeEventListener("mousedown", onMouseDown); stopAuto(); };
  }, [measure]);

  // แอปที่เปิดอยู่ต้องมองเห็นเสมอ
  useEffect(() => {
    const el = scrollRef.current;
    const tab = props.activeKey ? el?.querySelector<HTMLElement>(`[data-app-key="${CSS.escape(props.activeKey)}"]`) : null;
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
  }, [props.activeKey, pinned.length, measure]);

  const nudge = (dir: -1 | 1) => scrollRef.current?.scrollBy({ left: dir * Math.max(200, (scrollRef.current?.clientWidth ?? 600) * 0.6), behavior: "smooth" });

  const tabCls = (on: boolean) => `flex items-center gap-1.5 px-3 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors ${
    on ? "border-violet-600 text-slate-900 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`;
  const tab = (a: AppBarApp) => (
    <AppLink key={a.key} app={a} href={props.hrefOf(a.key)} onClick={(e) => props.onAppClick(e, a.key, props.hrefOf(a.key))} className={tabCls(a.key === props.activeKey)}>
      <Icon value={appBarIcon(a)} mode="color" size={17} /><span>{appBarLabel(a, lang)}</span>
    </AppLink>
  );

  const arrow = (side: "l" | "r") => (
    <div className={`pointer-events-none absolute inset-y-0 ${side === "l" ? "left-0 bg-gradient-to-r" : "right-0 bg-gradient-to-l justify-end"} from-white from-40% to-transparent w-12 flex items-center px-1 transition-opacity ${edge[side] ? "opacity-100" : "opacity-0"}`}>
      <button type="button" tabIndex={-1} onClick={() => nudge(side === "l" ? -1 : 1)} disabled={!edge[side]}
        aria-label={side === "l" ? t("เลื่อนซ้าย", "Scroll left") : t("เลื่อนขวา", "Scroll right")}
        className="pointer-events-auto w-6 h-6 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-800 hover:border-slate-300 flex items-center justify-center">
        <Icon name="chevron-right" size={14} className={side === "l" ? "rotate-180" : ""} />
      </button>
    </div>
  );

  return (
    <div className="flex items-center gap-1 w-full min-w-0">
      <AppGridButton {...props} hotkey />
      <div className="relative flex-1 min-w-0">
        <div ref={scrollRef} onScroll={measure} className="flex items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {pinned.map(tab)}
          {temp && <>
            <span className="mx-1 h-4 border-l border-slate-200 shrink-0" aria-hidden />
            {tab(temp)}
            <button type="button" onClick={() => setPrefs(togglePin(props.apps, prefs, temp.key))}
              title={t("ปักแอปนี้ไว้บนแถบ", "Pin this app to the bar")} aria-label={t("ปักแอปนี้ไว้บนแถบ", "Pin this app to the bar")}
              className="shrink-0 w-6 h-6 rounded-md flex items-center justify-center text-slate-300 hover:text-violet-600 hover:bg-slate-100">
              <Icon name="pin" size={14} />
            </button>
          </>}
        </div>
        {arrow("l")}
        {arrow("r")}
      </div>
    </div>
  );
}
