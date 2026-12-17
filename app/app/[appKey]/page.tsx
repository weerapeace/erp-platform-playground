"use client";

/**
 * เชลล์เดี่ยวกลาง (standalone) /app/<appKey>
 * เปิด "โมดูลใหญ่ (App)" ใด ๆ เป็นแอปเดี่ยวบนมือถือ — เห็นแค่เมนูของ App นั้น
 * reuse หน้า master กลาง (MasterPage) ผ่าน ShellPresentContext (ไม่ซ้อน sidebar)
 * หมายเหตุ: /app/china-pay มีหน้า custom เฉพาะ (route นั้นชนะ dynamic นี้)
 */
import { LoadingState } from "@/components/state-views";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { ShellPresentContext } from "@/components/playground-shell";
import { PwaInstallButton } from "@/components/pwa-install-button";
import { InstallHereBanner } from "@/components/install-app";
import { appIconSrc } from "@/components/device-view";
import { NotificationBell } from "@/components/notification-bell";
import { LangToggle, useLang } from "@/components/i18n";
import { StaffAppHome, useStaffAppPrefs } from "@/components/staff-app-home";
import { AppAnnouncements } from "@/components/staff-app-home/announcements";
import { AppAnnouncementPopups } from "@/components/staff-app-home/announcement-popups";
import { appLabelFor, appMenuLabel, appMenuLook, appMenuSection } from "@/lib/staff-apps";
import { Icon } from "@/components/icon";
import { AccountMenu } from "@/components/account-menu";
import { appHeaderStyle } from "@/lib/app-header-theme";
import { ThemeApplier } from "@/components/erp-theme/theme-applier";
import { useActiveThemes } from "@/components/erp-theme/active-themes";
import { hasOwnHeader, themeForApp, themeTopbarStyle } from "@/lib/erp-theme-assign";
import { GlobalSearch } from "@/components/global-search";
import { getSearchScope } from "@/lib/search-scopes";
import { useSearchHotkey } from "@/lib/search-hotkey";
import { useViewportLayout, useDeviceMode, DevicePreviewFrame, type DeviceLayout } from "@/components/device-view";
import { menuVisibleTo } from "@/lib/menu-audience";
import { menuPlace, moreLabelOf, appMenuRows } from "@/lib/app-menu-layout";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { useAppGo } from "@/lib/app-go";
import { useEmbeddedFullFrame, useEmbeddedPageBar } from "@/lib/app-shell-bar";

// ⚙️ ตั้งค่าแอป (แอดมิน) — ใครเห็นเมนูไหน + หน้าตั้งค่าเฉพาะแอป · โหลดเมื่อกดครั้งแรก
const AppSettingsPanel = dynamic(() => import("@/components/app-settings-panel").then((m) => m.AppSettingsPanel), { ssr: false });
// 🔔 ป๊อป+เสียงเตือนงานส่งด่วน — เด้งเฉพาะแอปที่ตั้งไว้ (ค่าเริ่ม = แพ็คกิ้ง · lib/packing-urgent) · คนที่ไม่มีสิทธิ์แพ็คไม่โหลด
const UrgentOrderAlarm = dynamic(() => import("@/components/packing-station/urgent-alarm").then((m) => m.UrgentOrderAlarm), { ssr: false });
const MasterPage = dynamic(() => import("@/components/master-page").then((m) => m.MasterPage), {
  ssr: false, loading: () => <LoadingState />,
});

type MenuItem = { id: string; label: string; href: string; icon: string | null; icon_url?: string | null; app_keys: string[]; is_active: boolean; show_in_sidebar: boolean; sort_order: number; permission_key: string | null; parent_id?: string | null; section?: string; audience?: unknown; app_overrides?: unknown };
// ไอคอนเมนู: รูปอัปโหลด (icon_url) > อิโมจิ
function MItemIcon({ it, cls }: { it: MenuItem; cls: string }) {
  if (it.icon_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/r2-image?key=${encodeURIComponent(it.icon_url)}&w=64`} alt="" className={`${cls} object-contain shrink-0`} />;
  }
  return <span className={`text-xl flex-shrink-0`}>{it.icon ? <Icon value={it.icon} /> : "•"}</span>;
}
type AppGroup = { id?: string; kind?: string | null; label_en?: string | null; menu_more_label?: string | null; key: string; label: string; icon: string | null; icon_url?: string | null; permission_key: string | null; default_href: string | null; theme_color?: string | null; theme_color2?: string | null; header_image?: string | null; header_style?: string | null; company_code?: string | null };
// ไอคอนแอป: รูปอัปโหลด (icon_url) > emoji
function AppIcon({ app, size = 22 }: { app: AppGroup | null; size?: number }) {
  if (app?.icon_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/r2-image?key=${encodeURIComponent(app.icon_url)}&w=64`} alt="" className="rounded object-contain shrink-0" style={{ width: size, height: size }} />;
  }
  return <span className="shrink-0 leading-none" style={{ fontSize: size }}><Icon value={app?.icon ?? "🧩"} /></span>;
}

// ?go=<หน้า> ใน URL — อ่านแบบปลอดภัย (ต้องเป็น path ในเว็บเรา ไม่ใช่ //เว็บอื่น)
function readGoParam(): string | null {
  try { const g = new URLSearchParams(window.location.search).get("go"); return g && g.startsWith("/") && !g.startsWith("//") ? g : null; } catch { return null; }
}
// เขียนหน้าปัจจุบันลง URL: /app/<key>?go=/misc/books (คง / ให้อ่านง่าย · เข้ารหัสแค่ตัวที่ทำให้ลิงก์พัง) · คงพารามิเตอร์อื่น (เช่น ?device=)
function writeAppUrl(appKey: string, path: string | null, push: boolean) {
  try {
    const sp = new URLSearchParams(window.location.search);
    sp.delete("go"); sp.delete("install");
    const rest = sp.toString();
    const goPart = path ? `go=${path.replace(/[%&#+ ]/g, (ch) => encodeURIComponent(ch))}` : "";
    const q = [goPart, rest].filter(Boolean).join("&");
    const url = `/app/${appKey}${q ? `?${q}` : ""}`;
    if (url === window.location.pathname + window.location.search) return;
    if (push) window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
  } catch { /* noop */ }
}

export default function StandaloneApp() {
  const appKey = String(useParams().appKey ?? "");
  // 🔍 ค้นหา — ถ้าแอปนี้ประกาศ scope ไว้ (lib/search-scopes) จะค้นเฉพาะของแอป ไม่งั้นค้นรวม · "/" หรือ Ctrl+K
  const [searchOpen, setSearchOpen] = useState(false);
  useSearchHotkey(useCallback((open?: boolean) => setSearchOpen((v) => (open === undefined ? !v : open)), []));
  const searchScope = getSearchScope(appKey)?.key;
  const { user, ready, can, permsReady } = useAuth();
  const [app, setApp] = useState<AppGroup | null>(null);
  // ธีมกลาง (เฟส 3): แถบบนตามธีมของแอป — เว้นแอปที่ตั้งสี/รูปแถบบนไว้เอง (คงสีเดิม)
  const appTheme = themeForApp(useActiveThemes(), appKey);
  const [rawItems, setItems] = useState<MenuItem[]>([]);
  // 🌐 ชื่อเมนู/หัวข้อตามภาษา — EN ที่ตั้งไว้ในแอปนี้ (แอปพนักงาน · lib/staff-apps) · ไม่ได้ตั้ง = ชื่อไทย
  const { lang } = useLang();
  const items = useMemo(() => (lang === "en"
    ? rawItems.map((m) => ({ ...m, label: appMenuLabel(m, appKey, "en"), section: appMenuSection(m, appKey, "en") }))
    : rawItems), [rawItems, lang, appKey]);
  const [active, setActive] = useState(0);
  // 📱 แอปพนักงาน: หน้าแรกเป็นปุ่มเมนูใหญ่ (components/staff-app-home) — กดเมนูแล้วเปิดหน้า · ปุ่ม 🏠 กลับหน้าแรก
  const [home, setHome] = useState(true);
  const staffPrefs = useStaffAppPrefs(appKey);
  // ตัวเลขงานค้างบนปุ่ม (แอปพนักงาน · /api/staff-apps/counters ใช้ตัวนับของแผนผังการทำงาน) — โหลดตอนอยู่หน้าแรก ทุกครั้งที่กลับมาหน้าแรก
  const [badges, setBadges] = useState<Record<string, number>>({});
  // คงหน้าที่เปิดอยู่ไว้ตาม id ตอนรายการเมนูคำนวณใหม่ (สิทธิ์จริงมาทีหลัง / บันทึกตั้งค่า)
  const itemsRef = useRef<MenuItem[]>([]);
  itemsRef.current = items;
  const activeRef = useRef(0);
  activeRef.current = active;
  // 🔐 รอสิทธิ์จริงจาก DB ก่อนคัดเมนู — เดิมคัดตอน "พร้อม" ซึ่งมาก่อนสิทธิ์ → พนักงานได้สิทธิ์สำรองของตำแหน่ง
  //    (ไม่มีสิทธิ์ที่ให้รายคน/ตำแหน่งตั้งเพิ่ม เช่น เว็บไซต์) เมนูหายจนรีเฟรชถูกจังหวะ (เจอกับ Thandar 2026-11-04)
  //    รอนานเกิน 4 วิ (โหลดสิทธิ์พลาด) = ใช้สิทธิ์สำรองไปก่อน แล้วคำนวณใหม่เมื่อสิทธิ์จริงมา
  const [permsWaitOver, setPermsWaitOver] = useState(false);
  useEffect(() => {
    if (!ready || permsReady) return;
    const t = setTimeout(() => setPermsWaitOver(true), 4000);
    return () => clearTimeout(t);
  }, [ready, permsReady]);
  const permsKnown = !user || user.role === "admin" || permsReady || permsWaitOver;
  const [allItems, setAllItems] = useState<MenuItem[]>([]);   // เมนูทั้งหมดของแอป (ไม่กรองตามคนดู) — ใช้ในหน้าตั้งค่า
  const [settingsOn, setSettingsOn] = useState(false);          // ⚙️ เปิดหน้าตั้งค่าอยู่
  const [menuRev, setMenuRev] = useState(0);                    // บันทึกตั้งค่าแล้ว → โหลดเมนูใหม่ (ข้ามแคช)
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState(false);   // โหลดเมนูไม่สำเร็จ (ลองเองครบแล้ว) → ปุ่ม "ลองใหม่" แทนข้อความ "ยังไม่มีรายการ"
  const [moreOpen, setMoreOpen] = useState(false);   // เปิด drawer เมนูของแอป (☰ iPad / "เพิ่มเติม" มือถือ)
  const [openMenu, setOpenMenu] = useState<string | null>(null);   // เมนูแม่ที่กำลังกาง dropdown (แถบบน จอกว้าง)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);          // ปุ่มรวมเมนู "เพิ่มเติม ▾" (แถบบน จอกว้าง)
  const moreBtnRef = useRef<HTMLSpanElement>(null);
  const closeMoreMenu = useCallback(() => setMoreMenuOpen(false), []);
  const initedRef = useRef(false);   // ตั้งหน้าเริ่มต้น (default landing) แค่ครั้งแรก
  const [deepSrc, setDeepSrc] = useState<string | null>(null);   // หน้าลึกที่จำไว้ (กัน refresh เด้งหน้าแรก)
  const [goNonce, setGoNonce] = useState(0);   // เปิดลิงก์จากของลอย → โหลดกรอบใหม่เสมอ (แม้ลิงก์เดิมซ้ำ)
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // เปิดมาจากปุ่ม "ติดตั้งบนเครื่องนี้" (?install=1) → การ์ดติดตั้งเด้ง · อ่านตอนเปิดครั้งแรก (?go จะล้าง URL ทีหลัง)
  const [installAsk] = useState(() => { try { return new URLSearchParams(window.location.search).get("install") === "1"; } catch { return false; } });
  const lastSavedRef = useRef<string>("");
  const pushUrlRef = useRef(false);   // การเปลี่ยนหน้าครั้งถัดไปให้ "เพิ่มประวัติ" (กดเมนู) แทน "แทนที่"
  // ตัดพารามิเตอร์ที่กรอบใส่เอง (embed=1 · app_company=…) ออกก่อนจำ/แชร์ลิงก์ — ไม่งั้นต่อซ้ำทุกรอบ
  const stripEmbed = (p: string) => {
    const i = p.indexOf("?");
    if (i < 0) return p;
    const q = p.slice(i + 1).split("&").filter((kv) => kv && kv !== "embed=1" && !kv.startsWith("app_company="));
    return p.slice(0, i) + (q.length ? `?${q.join("&")}` : "");
  };
  // มุมมองอุปกรณ์ (เมนูผู้ใช้ → 📟): เลือกแท็บเล็ต/มือถือบนจอคอม = ครอบเนื้อหาด้วยกรอบจำลอง (ของกลาง device-view, ผูก ?device=)
  // หน้าในอยู่ใน iframe กว้าง 834/400px → media query ของหน้านั้นทำงานเหมือนเครื่องจริง
  const viewport = useViewportLayout();
  const { mode: devMode, setMode: setDevMode, layout: devLayout } = useDeviceMode(viewport);
  const devRank: Record<DeviceLayout, number> = { phone: 0, tablet: 1, desktop: 2 };
  const devPreview = devRank[devLayout] < devRank[viewport];

  useEffect(() => {
    // ยังไม่ login = ไม่ถามเมนู — ถามตอนนี้ได้รายการว่าง (RLS) แล้วเคยค้างต่อหลัง login จนจอว่าง (Nee บน iPad 2026-11-06)
    //   login แล้ว user?.id เปลี่ยน → ถามใหม่เอง
    if (!ready || !permsKnown || !user) return;
    let alive = true, timer: number | null = null;
    const getJson = async (url: string) => {
      const r = await apiFetch(url);
      const j = await r.json();
      if (!r.ok || j?.error) throw new Error(j?.error || `HTTP ${r.status}`);
      return j;
    };
    // โหลดไม่สำเร็จ (เน็ตสะดุด / โทเคนยังไม่ติด) = ลองใหม่เอง 2 รอบ (ข้ามแคชด้วย ?_=) แล้วค่อยขึ้นปุ่ม "ลองใหม่"
    const run = (attempt: number) => {
      const q = menuRev || attempt ? `?_=${menuRev}.${attempt}` : "";
      Promise.all([getJson(`/api/menu/apps${q}`), getJson(`/api/menu${q}`)]).then(([aj, mj]) => {
      if (!alive) return;
      // login อยู่แต่ได้รายการแอปว่าง = คำขอไปแบบไม่มีสิทธิ์ (โทเคนหมด/ยังไม่ติด) → ถือว่าโหลดไม่สำเร็จ ไม่ใช่ "แอปไม่มีเมนู"
      if (!(aj.data ?? []).length) throw new Error("empty");
      setLoadErr(false);
      const ag = (aj.data ?? []).find((x: AppGroup) => x.key === appKey) ?? null;
      setApp(ag);
      // เมนูของแอปนี้ เรียง/ตั้งชื่อตามที่แอปนี้ตั้งไว้ (↕️ จัดเรียง/ซ่อนเมนู — lib/app-menu-layout)
      const appRows = appMenuRows((mj.data ?? []) as MenuItem[], appKey);
      setAllItems(appRows);
      // ซ่อนในแอปนี้ → ตัดออก (เมนูย่อยของเมนูที่ซ่อนหายตาม)
      const hiddenIds = new Set(appRows.filter((m) => menuPlace(m, appKey) === "hidden").map((m) => m.id));
      const its = appRows
        .filter((m) => !hiddenIds.has(m.id) && !(m.parent_id && hiddenIds.has(m.parent_id))
          && (!m.permission_key || can(m.permission_key as Parameters<typeof can>[0]))
          && menuVisibleTo(m.audience, user));   // 👁 ใครเห็นเมนูไหน (ตั้งที่ ⚙️ ตั้งค่า)
      if (initedRef.current) {
        const prevId = itemsRef.current[activeRef.current]?.id;
        const ni = prevId ? its.findIndex((m) => m.id === prevId) : -1;
        if (ni >= 0 && ni !== activeRef.current) setActive(ni);
      }
      setItems(its);
      // ครั้งแรกครั้งเดียว: คืนหน้าลึกที่จำไว้ (กัน refresh เด้งหน้าแรก) ไม่งั้นใช้ default landing
      if (!initedRef.current) {
        const saved = (() => { try { return sessionStorage.getItem(`appdeep:${appKey}`); } catch { return null; } })();
        const base = (h: string) => h.split("?")[0];
        const deepIdx = saved ? its.findIndex((m) => base(saved).startsWith(base(m.href))) : -1;
        // ลิงก์ลึกจาก URL `/app/<key>?go=/path` (เช่น QR "ติดตั้งเป็นแอป" ของ device-view) → เปิดเมนูที่ตรงกับ path นั้น (ตัวที่ href ยาวสุด = ตรงที่สุด)
        // มาก่อนหน้าที่จำไว้ · ล้าง ?go ออกจาก URL หลังใช้ (refresh แล้วไม่เด้งซ้ำ)
        const go = (() => { try { const g = new URLSearchParams(window.location.search).get("go"); return g && g.startsWith("/") && !g.startsWith("//") ? g : null; } catch { return null; } })();
        let goIdx = -1;
        if (go) its.forEach((m, i) => { const b = base(m.href); if (b !== "/" && base(go).startsWith(b) && (goIdx < 0 || b.length > base(its[goIdx].href).length)) goIdx = i; });
        if (go && goIdx >= 0) {
          setActive(goIdx); setDeepSrc(go); lastSavedRef.current = go; setHome(false);
          try { sessionStorage.setItem(`appdeep:${appKey}`, go); } catch { /* noop */ }
          // ?go คงไว้ใน URL — ตัวซิงก์ลิงก์ด้านล่างจะเขียนหน้าปัจจุบันลง URL ให้เอง (คัดลอกส่งต่อ/ย้อนกลับได้)
        }
        else if (saved && deepIdx >= 0) { setActive(deepIdx); setDeepSrc(saved); lastSavedRef.current = saved; setHome(false); }
        else if (ag?.default_href) { const i = its.findIndex((m) => m.href === ag.default_href); if (i >= 0) setActive(i); }
      }
      initedRef.current = true;
      setLoaded(true);
      }).catch(() => {
        if (!alive) return;
        if (attempt < 2) { timer = window.setTimeout(() => run(attempt + 1), 1500 * (attempt + 1)); return; }
        setLoadErr(true); setLoaded(true);
      });
    };
    run(0);
    return () => { alive = false; if (timer != null) window.clearTimeout(timer); };
    // ใช้ ready / permsKnown / permsReady (boolean ที่ flip ครั้งเดียว) ไม่ใช่ can (อาจเปลี่ยน reference) เพื่อกัน fetch วนไม่จบ · user?.id = login/สลับบัญชีแล้วถามใหม่
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [appKey, ready, permsKnown, permsReady, menuRev, user?.id]);

  useEffect(() => {
    if (app?.kind !== "staff" || !home) return;
    let alive = true;
    apiFetch(`/api/staff-apps/counters?app=${encodeURIComponent(appKey)}`).then((r) => r.json()).then((j) => { if (alive && j?.counts) setBadges(j.counts as Record<string, number>); }).catch(() => { /* ไม่มีตัวเลข = ไม่โชว์ป้าย */ });
    return () => { alive = false; };
  }, [app?.kind, appKey, home]);

  // จำหน้าลึกในกรอบ (iframe) ทุก 1.5วิ → refresh แล้วกลับมาหน้าเดิม (ฝั่ง browser ล้วน ไม่กิน CPU worker)
  useEffect(() => {
    const c = items[active];
    if (!c || c.href.startsWith("/m/")) return; // เฉพาะหน้า custom (ใช้ iframe)
    const id = setInterval(() => {
      try {
        const w = iframeRef.current?.contentWindow;
        if (!w) return;
        const path = stripEmbed(w.location.pathname + w.location.search);
        if (path && path !== lastSavedRef.current) { lastSavedRef.current = path; sessionStorage.setItem(`appdeep:${appKey}`, path); writeAppUrl(appKey, path, false); }
      } catch { /* ยังไม่พร้อม/อ่านไม่ได้ */ }
    }, 1500);
    return () => clearInterval(id);
  }, [appKey, active, items]);

  // 🔗 ลิงก์ตามหน้าที่เปิด — เดิม URL ค้าง /app/<key> ทุกหน้า (เจ้าของงง · คัดลอกส่งต่อไม่ได้ · ปุ่มย้อนกลับหลุดออกจากแอป)
  //    ตอนนี้: /app/<key>?go=<หน้า> · กดเมนู/เปิดลิงก์ = เพิ่มประวัติ · อย่างอื่น (หน้าเริ่ม/หน้าลึกในกรอบ) = แทนที่
  useEffect(() => {
    if (!loaded || !initedRef.current) return;
    const c = items[active];
    const atHome = (app?.kind === "staff" && home) || settingsOn;
    const path = atHome || !c ? null
      : (deepSrc && deepSrc.split("?")[0].startsWith(c.href.split("?")[0]) ? deepSrc : c.href);
    writeAppUrl(appKey, path, pushUrlRef.current);
    pushUrlRef.current = false;
  }, [loaded, items, active, deepSrc, home, settingsOn, app?.kind, appKey, goNonce]);

  // ปุ่มย้อนกลับ/ไปข้างหน้าของเบราว์เซอร์ → เปิดหน้าตาม ?go ใน URL (ไม่เพิ่มประวัติซ้ำ)
  useEffect(() => {
    const onPop = () => {
      const go = readGoParam();
      const its = itemsRef.current;
      const base = (h: string) => h.split("?")[0];
      let idx = -1;
      if (go) its.forEach((m, i) => { const b = base(m.href); if (b !== "/" && base(go).startsWith(b) && (idx < 0 || b.length > base(its[idx].href).length)) idx = i; });
      setSettingsOn(false); setMoreOpen(false);
      if (go && idx >= 0) {
        setHome(false); setActive(idx); setDeepSrc(go); setGoNonce((n) => n + 1);
        lastSavedRef.current = go;
        try { sessionStorage.setItem(`appdeep:${appKey}`, go); } catch { /* noop */ }
      } else {
        setDeepSrc(null); lastSavedRef.current = "";
        try { sessionStorage.removeItem(`appdeep:${appKey}`); } catch { /* noop */ }
        if (app?.kind === "staff") setHome(true);
        else { const i = app?.default_href ? its.findIndex((m) => m.href === app.default_href) : -1; setActive(i >= 0 ? i : 0); setGoNonce((n) => n + 1); }
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [appKey, app?.kind, app?.default_href]);

  // ปิด dropdown เมนูแม่เมื่อคลิกนอกแถบเมนู (เว้นในแถบ/ใน dropdown เอง)
  useEffect(() => {
    if (!openMenu) return;
    const h = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-appmenu]")) setOpenMenu(null); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [openMenu]);

  // ของลอย (ป๊อปเตือนงาน ฯลฯ) ขอเปิดหน้า → เปิดในแท็บเมนูของแอปนี้ (ไม่หลุดไป ERP เต็ม) · ไม่มีเมนูตรง = ไม่รับ
  useAppGo((path) => {
    const base = (h: string) => h.split("?")[0];
    let idx = -1;
    items.forEach((m, i) => { const b = base(m.href); if (b !== "/" && base(path).startsWith(b) && (idx < 0 || b.length > base(items[idx].href).length)) idx = i; });
    if (idx < 0) return false;
    pushUrlRef.current = true;   // เปิดหน้าใหม่ → เพิ่มประวัติ (ปุ่มย้อนกลับพากลับหน้าเดิม)
    setSettingsOn(false); setMoreOpen(false); setHome(false); setActive(idx); setDeepSrc(path); setGoNonce((n) => n + 1);
    lastSavedRef.current = path;
    try { sessionStorage.setItem(`appdeep:${appKey}`, path); } catch { /* noop */ }
    return true;
  });

  // หน้าในกรอบมีแถบล่างของตัวเอง (เช่น Design Dashboard มือถือ) → ซ่อนแถบเมนูแอปด้านล่าง กันซ้อน 2 แถบ · เมนูแอปยังอยู่ที่ ☰ (lib/app-shell-bar)
  const pageOwnsBar = useEmbeddedPageBar(iframeRef, `${items[active]?.href ?? ""}#${goNonce}`);
  // หน้าในกรอบเต็มจอ (เช่น กระดานแผนงาน — ของกลาง FullscreenStage) → ซ่อนหัวแอป + แถบเมนูแอป ให้หน้าใช้ทั้งจอ (lib/app-shell-bar)
  const pageFull = useEmbeddedFullFrame(iframeRef, `${items[active]?.href ?? ""}#${goNonce}`);

  if (!ready) return <AppLoading />;
  if (!user) return (
    <Center>
      <div className="text-slate-500 mb-3">กรุณาเข้าสู่ระบบก่อนใช้งาน</div>
      <Link href={`/login?next=/app/${appKey}`} className="h-10 px-5 leading-10 bg-blue-600 text-white rounded-lg font-medium">เข้าสู่ระบบ</Link>
    </Center>
  );

  // ยังโหลดเมนู/สิทธิ์ไม่เสร็จ → โชว์หน้าโหลด (กัน empty state "ยังไม่มีรายการ" เด้งแว้บตอนยังโหลดไม่จบ)
  if (!loaded) return <AppLoading label={app?.label} icon={app?.icon} />;

  // กั้นเข้าแอปตามสิทธิ์ — แอปตั้ง permission_key แล้ว user ไม่มีสิทธิ์ → เข้าไม่ได้ (กันพิมพ์ URL ตรง)
  if (app?.permission_key && !can(app.permission_key as Parameters<typeof can>[0])) return (
    <Center>
      <div className="text-4xl mb-2">🔒</div>
      <div className="text-slate-700 font-medium mb-1">คุณไม่มีสิทธิ์เข้าแอปนี้</div>
      <div className="text-slate-400 text-sm mb-3">{app.label} · ต้องมีสิทธิ์ <code className="bg-slate-100 px-1 rounded">{app.permission_key}</code></div>
      <Link href="/apps" className="h-10 px-5 leading-10 bg-slate-100 text-slate-700 rounded-lg font-medium">← กลับหน้ารวมแอป</Link>
    </Center>
  );

  // แอปพนักงานที่ไม่อยู่ในรายชื่อของคนนี้ / ยังเป็นร่าง / อยู่ถังขยะ → รายชื่อแอปไม่ส่งมา (lib/staff-apps appVisibleTo) = เข้าไม่ได้
  //   (แอปหลักเดิมอยู่ในรายชื่อเสมอ — ไม่กระทบ)
  if (!app && !loadErr) return (
    <Center>
      <div className="mb-2 text-4xl text-slate-400"><Icon name="lock" /></div>
      <div className="text-slate-700 font-medium mb-1">{lang === "en" ? "This app isn't available to you" : "คุณยังเข้าแอปนี้ไม่ได้"}</div>
      <div className="text-slate-400 text-sm mb-3 max-w-xs">{lang === "en" ? "It may not be published yet, or you're not on its list. Ask your admin." : "แอปอาจยังไม่เผยแพร่ หรือคุณไม่ได้อยู่ในรายชื่อผู้ใช้แอปนี้ — ติดต่อแอดมิน"}</div>
      <Link href="/apps" className="h-10 px-5 leading-10 bg-slate-100 text-slate-700 rounded-lg font-medium">{lang === "en" ? "← All apps" : "← กลับหน้ารวมแอป"}</Link>
    </Center>
  );

  const isStaff = app?.kind === "staff";
  const appTitle = app ? appLabelFor(app, lang) : appKey;
  const cur = items[active];
  const canAdmin = can("admin.users");
  const showSettings = settingsOn && canAdmin;
  const showHome = isStaff && home && !showSettings;
  const activeId = showSettings || showHome ? undefined : cur?.id;
  // ---- เมนูซ้อนชั้น (nested / dropdown) ----
  // เมนูหลัก = ไม่มีแม่ หรือแม่ไม่อยู่ในลิสต์ (เช่นแม่ถูกซ่อน) · ลูก = จัดตาม parent_id
  const idInList = new Set(items.map((it) => it.id));
  const topLevel = items.filter((it) => !it.parent_id || !idInList.has(it.parent_id));
  const kidsOf = (pid: string) => items.filter((it) => it.parent_id === pid);
  const gotoItem = (it: MenuItem) => goto(items.indexOf(it));
  // เมนูแม่กำลัง active ไหม (หน้าที่เปิดอยู่เป็นลูกของมัน)
  const isParentActive = (it: MenuItem) => activeId === it.id || kidsOf(it.id).some((k) => k.id === activeId);
  // จัดลูกเป็นกลุ่มตามหมวด (หัวข้อใน dropdown) — คงลำดับตาม sort_order
  const groupKids = (pid: string) => {
    const m = new Map<string, MenuItem[]>();
    for (const k of kidsOf(pid)) { const key = k.section || "อื่น ๆ"; const a = m.get(key) ?? []; a.push(k); m.set(key, a); }
    return [...m.entries()];
  };
  // เมนูที่เป็นตารางข้อมูล (/m/<entity>) → MasterPage · เมนูหน้า custom อื่น → โหลดหน้าจริงผ่าน iframe
  const isMasterItem = !!cur && cur.href.startsWith("/m/");
  const moduleKey = isMasterItem ? cur!.href.replace(/^\/m\//, "").split("?")[0] : null;

  // ↕️ เมนูบนแถบ vs รวมในปุ่ม "เพิ่มเติม ▾" (ตั้งที่ ⚙️ → จัดเรียง/ซ่อนเมนู — lib/app-menu-layout)
  const barTop = topLevel.filter((it) => menuPlace(it, appKey) !== "more");
  const moreTop = topLevel.filter((it) => menuPlace(it, appKey) === "more");
  const moreLabel = moreLabelOf(app);
  const inMoreActive = moreTop.some((it) => isParentActive(it));   // หน้าที่เปิดอยู่เป็นเมนูในปุ่มรวม → ไฮไลต์ปุ่ม + บอกชื่อหน้า
  // แถบล่าง (มือถือ): เมนูบนแถบก่อน · เกิน 5 หรือมีเมนูที่รวมไว้ → 4 ตัวแรก + ปุ่ม "เพิ่มเติม" เปิด drawer เลือกที่เหลือ
  const hasMore = barTop.length > 5 || moreTop.length > 0;
  const barItems = hasMore ? barTop.slice(0, 4) : barTop.slice(0, 5);
  const barCols = barItems.length + (hasMore ? 1 : 0);
  // เมนูที่กำลังเปิดอยู่ในแถบล่างไหม (นับลูกของเมนูแม่ด้วย) — ไม่งั้น highlight ปุ่มเพิ่มเติม
  const onBar = barItems.some((it) => it.id === activeId || kidsOf(it.id).some((k) => k.id === activeId));

  // กดเมนู → ไปหน้าหลักของเมนูนั้น (ล้างหน้าลึกที่จำไว้)
  const goto = (i: number) => { if (i !== active || home || settingsOn) pushUrlRef.current = true; setSettingsOn(false); setHome(false); setActive(i); setDeepSrc(null); lastSavedRef.current = ""; try { sessionStorage.removeItem(`appdeep:${appKey}`); } catch { /* noop */ } setMoreOpen(false); };
  // หน้า custom โหลดผ่าน iframe → ส่ง embed=1 ให้ shell ในหน้านั้นซ่อน sidebar/แถบ App ของตัวเอง (กันเมนูซ้อน)
  // ถ้ามีหน้าลึกที่จำไว้และเป็นของเมนูนี้ → เปิดหน้าลึกนั้น (กัน refresh เด้งหน้าแรก)
  const baseHref = cur ? cur.href.split("?")[0] : "";
  const startHref = (deepSrc && cur && deepSrc.split("?")[0].startsWith(baseHref)) ? deepSrc : (cur?.href ?? "");
  // บริษัทตั้งต้นของแอป (erp_app_groups.company_code) → ส่งให้หน้าในกรอบรู้ เช่น ใบขายตั้งบริษัท/กรองให้
  const appCompany = app?.company_code ? `&app_company=${encodeURIComponent(app.company_code)}` : "";
  const embedSrc = cur ? `${startHref}${startHref.includes("?") ? "&" : "?"}embed=1${appCompany}` : "";

  const closeDrawer = () => setMoreOpen(false);

  return (
    // h-dvh + flex column: header บน · เนื้อหาเต็มกว้าง · เมนูแบบพับ-ขยาย (iPad: ☰ drawer ซ้าย · มือถือ: แถบล่าง)
    <div className="h-[100dvh] flex flex-col bg-slate-100 overflow-hidden">
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} scope={searchScope} />
      <InstallHereBanner appLabel={app?.label ?? appKey} iconSrc={appIconSrc(app?.icon_url)} autoShow={installAsk} />
      {isStaff && <AppAnnouncementPopups appKey={appKey} />}
      <ThemeApplier appKey={appKey} decor={false} />
      {user && permsKnown && can("packing.pack") && <UrgentOrderAlarm appKey={appKey} />}
      <header className={`relative flex-shrink-0 z-20 text-white px-3 sm:px-4 ${pageFull ? "hidden" : ""}`}
        style={{ ...(appTheme && !hasOwnHeader(app) ? themeTopbarStyle(appTheme) : appHeaderStyle(app ?? {})), paddingTop: "env(safe-area-inset-top)" }}>
        <div className="py-2.5 flex items-center gap-2 w-full min-w-0">
          {/* ปุ่มเมนู (จอกว้าง) — ใช้ตอนเมนูเยอะ/มือถือใช้แถบล่าง */}
          {items.length > 0 && (
            <button onClick={() => setMoreOpen(true)} aria-label="เปิดเมนู"
              className="md:hidden flex items-center justify-center h-9 w-9 -ml-1 rounded-lg hover:bg-white/15 text-xl flex-shrink-0">☰</button>
          )}
          {/* แอปพนักงาน: แตะไอคอน/ชื่อแอป = กลับหน้าแรก (ปุ่มเมนูใหญ่) */}
          {isStaff ? (
            <button type="button" onClick={() => { setSettingsOn(false); setHome(true); setMoreOpen(false); }} title={lang === "en" ? "Home" : "หน้าแรกของแอป"}
              className={`flex min-w-0 items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-white/15 ${showHome ? "" : "pr-2"}`}>
              {!showHome && <Icon name="home" size={18} />}
              <AppIcon app={app} size={24} />
              <span className="font-semibold text-lg truncate max-w-[40vw] md:max-w-none">{appTitle}</span>
            </button>
          ) : (<>
            <AppIcon app={app} size={24} />
            <div className="font-semibold text-lg truncate flex-shrink-0 max-w-[40vw] md:max-w-none">{appTitle}</div>
          </>)}

          {/* เมนูเป็นแท็บบนแถบ (จอกว้าง) — เลื่อนได้ถ้าเยอะ · เมนูแม่กดเปิด dropdown */}
          {topLevel.length > 0 && (
            <nav data-appmenu className="hidden md:flex items-center gap-0.5 ml-2 overflow-x-auto scrollbar-hide flex-1 min-w-0">
              {barTop.map((it) => {
                const kids = kidsOf(it.id);
                if (kids.length === 0) {
                  return (
                    <button key={it.id} onClick={() => { setOpenMenu(null); gotoItem(it); }} title={it.label}
                      className={`shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-sm whitespace-nowrap transition-colors ${activeId === it.id ? "bg-white/25 font-semibold" : "text-white/85 hover:bg-white/12"}`}>
                      <MItemIcon it={it} cls="w-4 h-4" /> {it.label}
                    </button>
                  );
                }
                const on = openMenu === it.id;
                return (
                  <button key={it.id} onClick={() => setOpenMenu(on ? null : it.id)} title={it.label}
                    className={`shrink-0 inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-sm whitespace-nowrap transition-colors ${on || isParentActive(it) ? "bg-white/25 font-semibold" : "text-white/85 hover:bg-white/12"}`}>
                    <MItemIcon it={it} cls="w-4 h-4" /> {it.label}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`transition-transform ${on ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                );
              })}
              {/* ⋯ ปุ่มรวมเมนูที่ไม่ค่อยใช้ — กดแล้วเป็นรายการ (dropdown กลาง ลอยพ้นแถบที่เลื่อนได้) */}
              {moreTop.length > 0 && (
                <span ref={moreBtnRef} className="shrink-0 inline-flex">
                  <button onClick={() => { setOpenMenu(null); setMoreMenuOpen((v) => !v); }} title={`เมนูที่รวมไว้ใน “${moreLabel}”`}
                    className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-sm whitespace-nowrap transition-colors ${moreMenuOpen || inMoreActive ? "bg-white/25 font-semibold" : "text-white/85 hover:bg-white/12"}`}>
                    <span className="text-base leading-none">⋯</span> {moreLabel}
                    {inMoreActive && cur && <span className="font-normal text-white/80 max-w-[160px] truncate">· {cur.label}</span>}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`transition-transform ${moreMenuOpen ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                </span>
              )}
              {/* ⚙️ ตั้งค่าแอปนี้ (แอดมิน) — ใครเห็นเมนูไหน + หน้าตั้งค่าเฉพาะแอป */}
              {canAdmin && (
                <button onClick={() => { setOpenMenu(null); setSettingsOn(true); }} title="ตั้งค่าแอปนี้ — ใครเห็นเมนูไหน"
                  className={`shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-sm whitespace-nowrap transition-colors ${showSettings ? "bg-white/25 font-semibold" : "text-white/85 hover:bg-white/12"}`}>
                  ⚙️ ตั้งค่า
                </button>
              )}
            </nav>
          )}

          <div className="flex items-center gap-1 flex-shrink-0 ml-auto">
            <button type="button" onClick={() => setSearchOpen(true)} aria-label="ค้นหา" title={searchScope ? "ค้นหาในแอปนี้ — กด / หรือ Ctrl+K" : "ค้นหา — กด / หรือ Ctrl+K"}
              className="h-9 px-2 flex items-center gap-1 rounded-lg hover:bg-white/15 text-white/90">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>
              <kbd className="hidden md:inline text-[10px] font-mono border border-white/40 px-1 rounded">/</kbd>
            </button>
            <PwaInstallButton />
            <div className="text-white"><LangToggle /></div>
            <div className="text-white"><NotificationBell /></div>
            <AccountMenu onDark device={{
              mode: devMode, viewport, onChange: setDevMode,
              // QR: เปิดแอปนี้บนเครื่องจริง + พาไปหน้าที่กำลังดูอยู่ (?go=) · ติดตั้งเป็นแอป = แอปนี้เอง
              qr: typeof window === "undefined" ? undefined : (() => {
                const goPath = items[active] ? stripEmbed(deepSrc ?? items[active].href) : "";
                return { appKey, appLabel: app?.label ?? appKey, installGo: goPath || undefined, openUrl: `${window.location.origin}/app/${encodeURIComponent(appKey)}${goPath ? `?go=${encodeURIComponent(goPath)}` : ""}` };
              })(),
            }} />
          </div>
        </div>

        {/* dropdown เมนูแม่ (จอกว้าง) — โผล่ใต้แถบบน จัดลูกตามหัวข้อ (หมวด) */}
        {openMenu && (() => {
          const parent = items.find((it) => it.id === openMenu);
          if (!parent) return null;
          const groups = groupKids(openMenu);
          if (groups.length === 0) return null;
          return (
            <div data-appmenu className="hidden md:block absolute left-2 top-full mt-1 z-40 max-w-[92vw] bg-white rounded-xl shadow-xl border border-slate-200 p-2 text-slate-700">
              <div className="px-2 py-1 mb-0.5 text-xs font-semibold text-slate-400 flex items-center gap-1.5"><MItemIcon it={parent} cls="w-3.5 h-3.5" /> {parent.label}</div>
              <div className="flex gap-3 flex-wrap">
                {groups.map(([sec, ks]) => (
                  <div key={sec} className="min-w-[170px]">
                    {groups.length > 1 && <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-2 pt-1 pb-0.5">{sec}</div>}
                    {ks.map((k) => (
                      <button key={k.id} onClick={() => { setOpenMenu(null); gotoItem(k); }}
                        className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-sm text-left transition-colors ${activeId === k.id ? "bg-blue-50 text-blue-700 font-medium" : "hover:bg-slate-50"}`}>
                        <MItemIcon it={k} cls="w-4 h-4" /> <span className="truncate">{k.label}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* รายการในปุ่มรวมเมนู "เพิ่มเติม ▾" — เมนูแม่โชว์เป็นหัวข้อ + ลูกเรียงใต้ */}
        <FloatingDropdown anchorRef={moreBtnRef} open={moreMenuOpen && moreTop.length > 0} onClose={closeMoreMenu} minWidth={220} maxWidth={360}>
          <div data-appmenu className="max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 shadow-xl">
            {moreTop.map((it) => {
              const kids = kidsOf(it.id);
              const entry = (m: MenuItem, sub = false) => (
                <button key={m.id} onClick={() => { setMoreMenuOpen(false); gotoItem(m); }}
                  className={`w-full flex items-center gap-2.5 ${sub ? "pl-6" : "px-2"} pr-2 py-1.5 rounded-lg text-sm text-left transition-colors ${activeId === m.id ? "bg-blue-50 text-blue-700 font-medium" : "hover:bg-slate-50"}`}>
                  <MItemIcon it={m} cls="w-4 h-4" /> <span className="truncate">{m.label}</span>
                </button>
              );
              if (!kids.length) return entry(it);
              return (
                <div key={it.id} className="pt-1">
                  <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 flex items-center gap-1.5"><MItemIcon it={it} cls="w-3.5 h-3.5" /> {it.label}</div>
                  {kids.map((k) => entry(k, true))}
                </div>
              );
            })}
          </div>
        </FloatingDropdown>
      </header>

      {/* เนื้อหาเต็มกว้าง */}
      <main className="flex-1 min-w-0 flex flex-col min-h-0">
        {showSettings ? (
          <AppSettingsPanel appKey={appKey} appLabel={app?.label ?? appKey} items={allItems}
            appId={app?.id} appIcon={app?.icon} moreLabel={app?.menu_more_label} defaultHref={app?.default_href}
            onSaved={() => setMenuRev((n) => n + 1)} />
        ) : (() => {
          const content = (<>
        {showHome ? (
          <StaffAppHome
            items={items.map((it) => { const look = appMenuLook(it, appKey); return { id: it.id, label: it.label, section: it.section ?? "", icon: look.icon ?? it.icon, icon_url: look.icon ? null : it.icon_url, badge: badges[it.id] ?? null, color: look.color ?? null, hover: look.hover ?? null }; })}
            notice={<AppAnnouncements appKey={appKey} />}
            onOpen={(id) => { const i = items.findIndex((m) => m.id === id); if (i >= 0) goto(i); }}
            favs={staffPrefs.favs} onToggleFav={staffPrefs.toggleFav} appKey={appKey} />
        ) : moduleKey ? (
          <div className="flex-1 overflow-y-auto">
            <ShellPresentContext.Provider value={true}>
              <MasterPage key={moduleKey} apiPath={moduleKey} moduleKey={moduleKey} title={cur!.label} icon={cur!.icon ?? "🧩"} />
            </ShellPresentContext.Provider>
          </div>
        ) : cur ? (
          // หน้า custom → แสดงหน้าจริงแบบ embed (ไม่มี sidebar ของ shell) เต็มพื้นที่ที่เหลือ
          <iframe ref={iframeRef} key={`${cur.href}#${goNonce}`} src={embedSrc} title={cur.label} className="flex-1 w-full border-0" />
        ) : loadErr || !app ? (
          // โหลดเมนูไม่สำเร็จ / หาแอปไม่เจอ — ไม่ใช่ "แอปไม่มีเมนู" (เดิมขึ้นข้อความนั้นจนคนเข้าใจผิดว่าไม่มีสิทธิ์)
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-2">
            <div className="text-slate-600 font-medium">โหลดเมนูของแอปนี้ไม่สำเร็จ</div>
            <div className="text-slate-400 text-sm max-w-xs">เน็ตอาจสะดุด หรือเพิ่งเข้าสู่ระบบ — กดลองใหม่ได้เลย</div>
            <button type="button" onClick={() => { setLoadErr(false); setLoaded(false); setMenuRev((v) => v + 1); }}
              className="mt-2 h-10 px-5 bg-blue-600 text-white rounded-lg text-sm font-medium">ลองใหม่</button>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-2">
            <div className="text-4xl mb-1">🗂️</div>
            <div className="text-slate-600 font-medium">ยังไม่มีรายการใน {app?.label ?? "App"} นี้</div>
            <div className="text-slate-400 text-sm max-w-xs">เพิ่มเมนู/หน้าเข้ามาได้ที่ <span className="font-medium text-slate-500">ตั้งค่า → จัดการเมนู</span> แล้วเลือก App นี้</div>
            {can("admin.users") && (
              <Link href="/admin/menu" className="mt-2 h-9 px-4 leading-9 bg-blue-600 text-white rounded-lg text-sm font-medium">ไปจัดการเมนู</Link>
            )}
          </div>
        )}
          </>);
          if (!devPreview) return content;
          // โหมดแท็บเล็ต/มือถือบนจอคอม → กรอบจำลอง + QR ข้างกรอบ (ของกลาง) · กำหนดสูงให้ iframe/ตารางมีพื้นที่
          return (
            <div className="flex-1 min-h-0 overflow-y-auto bg-slate-100">
              <DevicePreviewFrame layout={devLayout} viewport={viewport} onExitPreview={() => setDevMode("auto")}
                qr={{ appKey, appLabel: app?.label ?? appKey, installGo: items[active] ? stripEmbed(deepSrc ?? items[active].href) : undefined }}>
                <div className="flex flex-col bg-white" style={{ height: "80vh" }}>{content}</div>
              </DevicePreviewFrame>
            </div>
          );
        })()}
      </main>

      {/* มือถือ: แถบเมนูล่าง (iPad ซ่อน เพราะใช้ ☰ drawer แทน) · เมนูแม่แตะ = เปิด drawer เลือกลูก
          หน้าที่มีแถบล่างของตัวเอง (pageOwnsBar) = ไม่โชว์แถบนี้ → เมนูแอปเปิดจาก ☰ บนหัว (เจ้าของสั่ง 2026-11-11) */}
      {/* แอปพนักงานไม่มีแถบล่าง — หน้าแรกคือที่เลือกเมนู (แตะชื่อแอป = กลับหน้าแรก · ☰ = รายการเมนู) */}
      {topLevel.length > 0 && !pageOwnsBar && !pageFull && !isStaff && (
        <nav className="md:hidden flex-shrink-0 bg-white border-t border-slate-200 grid z-20"
          style={{ gridTemplateColumns: `repeat(${barCols}, minmax(0,1fr))`, paddingBottom: "env(safe-area-inset-bottom)" }}>
          {barItems.map((it) => {
            const hasKids = kidsOf(it.id).length > 0;
            const act = it.id === activeId || (hasKids && kidsOf(it.id).some((k) => k.id === activeId));
            return (
              <button key={it.id} onClick={() => hasKids ? setMoreOpen(true) : gotoItem(it)}
                className={`py-2.5 flex flex-col items-center gap-0.5 text-xs ${act ? "text-blue-700 font-semibold" : "text-slate-400"}`}>
                <MItemIcon it={it} cls="w-6 h-6" />
                <span className="truncate max-w-[72px] flex items-center gap-0.5">{it.label}{hasKids && <span aria-hidden>▾</span>}</span>
              </button>
            );
          })}
          {hasMore && (
            <button onClick={() => setMoreOpen(true)}
              className={`py-2.5 flex flex-col items-center gap-0.5 text-xs ${!onBar ? "text-blue-700 font-semibold" : "text-slate-400"}`}>
              <span className="text-xl">☰</span>
              <span className="truncate max-w-[72px]">{moreLabel}</span>
            </button>
          )}
        </nav>
      )}

      {/* เมนูพับ-ขยาย (drawer) — มือถือ: sheet ขึ้นจากล่าง · iPad/จอกว้าง: แผงเลื่อนจากซ้าย */}
      {moreOpen && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end md:flex-row md:justify-start" onClick={closeDrawer}>
          <div className="absolute inset-0 bg-black/40" />
          <div onClick={(e) => e.stopPropagation()}
            className="relative bg-white flex flex-col rounded-t-2xl max-h-[80vh] md:rounded-none md:max-h-none md:h-full md:w-72 md:shadow-xl"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
            {/* หัว — ชื่อแอป + ปิด (แอปเดี่ยว: โชว์เฉพาะเมนูของแอปนี้ ไม่มีทางออกไปแอปอื่น) */}
            <div className="flex-shrink-0 bg-white px-3 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-800 truncate px-1"><Icon value={app?.icon ?? "🧩"} /> {app ? appTitle : "เมนูทั้งหมด"}</div>
              <button onClick={closeDrawer} aria-label="ปิด" className="text-slate-400 text-xl leading-none px-2">✕</button>
            </div>

            {/* เนื้อหา — รายการเมนูของแอปนี้ (เมนูแม่โชว์เป็นหัวข้อ + ลูกย่อหน้าเข้า) · เมนูที่รวมไว้อยู่ใต้หัวข้อ "เพิ่มเติม" */}
            <div className="flex-1 overflow-y-auto p-2">
              {isStaff && (
                <button onClick={() => { setSettingsOn(false); setHome(true); closeDrawer(); }}
                  className={`w-full px-3 py-3 rounded-lg text-left text-sm flex items-center gap-3 ${showHome ? "bg-blue-50 text-blue-700 font-semibold" : "text-slate-700 hover:bg-slate-50"}`}>
                  <span className="w-6 text-center text-lg"><Icon name="home" /></span><span className="truncate">{lang === "en" ? "Home" : "หน้าแรก"}</span>
                </button>
              )}
              {[...barTop, ...(moreTop.length ? [null] : []), ...moreTop].map((it) => {
                if (!it) return (
                  <div key="__more" className="mt-2 border-t border-slate-100 px-3 pt-3 pb-1 text-xs font-semibold text-slate-400">⋯ {moreLabel}</div>
                );
                const kids = kidsOf(it.id);
                if (kids.length === 0) return (
                  <button key={it.id} onClick={() => gotoItem(it)}
                    className={`w-full px-3 py-3 rounded-lg text-left text-sm flex items-center gap-3 ${activeId === it.id ? "bg-blue-50 text-blue-700 font-semibold" : "text-slate-700 hover:bg-slate-50"}`}>
                    <MItemIcon it={it} cls="w-6 h-6" />
                    <span className="truncate">{it.label}</span>
                  </button>
                );
                return (
                  <div key={it.id} className="mt-1">
                    <div className="px-3 pt-2 pb-1 text-xs font-semibold text-slate-400 flex items-center gap-2"><MItemIcon it={it} cls="w-4 h-4" /><span className="truncate">{it.label}</span></div>
                    {kids.map((k) => (
                      <button key={k.id} onClick={() => gotoItem(k)}
                        className={`w-full pl-8 pr-3 py-2.5 rounded-lg text-left text-sm flex items-center gap-3 ${activeId === k.id ? "bg-blue-50 text-blue-700 font-semibold" : "text-slate-700 hover:bg-slate-50"}`}>
                        <MItemIcon it={k} cls="w-5 h-5" />
                        <span className="truncate">{k.label}</span>
                      </button>
                    ))}
                  </div>
                );
              })}
              {canAdmin && (
                <button onClick={() => { setSettingsOn(true); closeDrawer(); }}
                  className={`mt-1 w-full px-3 py-3 rounded-lg text-left text-sm flex items-center gap-3 border-t border-slate-100 ${showSettings ? "bg-blue-50 text-blue-700 font-semibold" : "text-slate-700 hover:bg-slate-50"}`}>
                  <span className="w-6 text-center text-lg">⚙️</span><span className="truncate">ตั้งค่า (ใครเห็นเมนูไหน)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen flex flex-col items-center justify-center text-center p-6">{children}</div>;
}

// หน้าโหลดของแอปเดี่ยว — ใช้ธีมเดียวกับ shell (header gradient) + ไอคอนแอปเด้งเบา ๆ + วงแหวนหมุน
// โชว์ระหว่างโหลด auth/เมนู/สิทธิ์ เพื่อไม่ให้ empty state เด้งแว้บ
function AppLoading({ label, icon }: { label?: string | null; icon?: string | null }) {
  return (
    <div className="h-[100dvh] flex flex-col bg-slate-50 overflow-hidden">
      {/* แถบหัวธีมเดียวกับแอปจริง → พอโหลดเสร็จเปลี่ยนแค่เนื้อหา (ลื่น ไม่กระพริบ) */}
      <header className="flex-shrink-0 bg-gradient-to-r from-blue-700 to-indigo-600 px-4" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="py-3 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-white/15 flex items-center justify-center text-lg text-white"><Icon value={icon ?? "🧩"} /></div>
          {label
            ? <div className="font-semibold text-lg text-white truncate">{label}</div>
            : <div className="h-5 w-36 rounded-md bg-white/20 animate-pulse" />}
        </div>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center gap-5 px-6">
        <div className="relative h-16 w-16">
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-blue-100 to-indigo-100 animate-ping opacity-60" />
          <div className="absolute inset-0 rounded-2xl bg-white shadow-sm border border-slate-100 flex items-center justify-center text-3xl"><Icon value={icon ?? "🧩"} /></div>
        </div>
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <span className="inline-block h-4 w-4 rounded-full border-2 border-slate-200 border-t-indigo-500 animate-spin" />
          กำลังเปิด{label ? ` ${label}` : "แอป"}…
        </div>
      </div>
    </div>
  );
}
