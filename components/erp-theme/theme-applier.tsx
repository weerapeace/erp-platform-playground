"use client";
/**
 * ThemeApplier (ธีมกลาง ERP เฟส 3–4) — ทาธีมของแอปที่เปิดอยู่ลงทั้งหน้า
 *   ลำดับ: ธีมที่เลือกเองใน "หน้าตาของฉัน" (เฟส 5 · lib/my-look) → ธีมของแอป → ธีมบริษัท → ไม่มี (ล้างทุกอย่าง = หน้าตาเดิม)
 *   + ขนาดตัวอักษร/ปุ่มของคน (font-size ที่ <html>) + แอนิเมชันตามคน (ซิงก์กับ motion-pref ในเครื่อง)
 *   - ตัวแปร --tm-* ที่ <html> (สี ฟอนต์ ไล่สี แถบบน) → ป๊อปอัป/ลิ้นชักที่ลอยออกนอกกล่องได้สีเดียวกัน
 *   - attr data-tm-* ที่ <html> → CSS ใน app/globals.css "ธีมกลาง เฟส 4" (ปุ่มหลักไล่สี/แสงวิ่ง · แถบบน · เมนูข้าง · แถวตาราง · เข้าหน้า)
 *   - วาดชั้นพื้นหลังทั้งหน้า (fixed หลังเนื้อหา) + มาสคอตมุมขวาล่าง (กดทะลุได้)
 *   มือถือ = โหมดเบา · ปิดแอนิเมชัน (เมนูบัญชี / เครื่องตั้งลดการเคลื่อนไหว) = ไม่เล่นอะไรเลย
 *   ไม่ทำอะไรถ้าหน้านี้อยู่ในพรีวิวของตัวแก้ธีม (ThemePreviewBridge ตั้ง data-theme-preview)
 * วางที่: components/playground-shell (ปกติ + embed) · app/app/[appKey] · แบนเนอร์ = ThemeBanner (ใน <main>)
 */
import { useEffect, useMemo } from "react";
import { usePathname } from "next/navigation";
import { primaryScale, scaleOf, themeCssVars, type ErpThemeConfig } from "@/lib/erp-theme-config";
import { themeTabKit } from "@/lib/tab-kit";
import { setThemeTabKit } from "@/lib/tab-kit-store";
import { themeForApp } from "@/lib/erp-theme-assign";
import { CARD_SELECTOR, EFFECT_ATTRS, themeEffects, type ThemeEffects, type ThemeLayer } from "@/lib/erp-theme-effects";
import { ensureThemeFonts, useActiveThemes } from "./active-themes";
import { ThemeParticles } from "./particles";
import { getUserMotionOff, setUserMotionOff, useIsMobileScreen, useMotionPref } from "./motion-pref";
import { useMyLook } from "@/components/my-look/store";
import { MyLookHost } from "@/components/my-look/host";
import { PandoraLayer } from "./pandora-layer";
import { configForPick, setGlobal, themePickFor } from "@/lib/my-look";

let appliedVars: string[] = [];

/** ธีม + เอฟเฟกต์ของแอปนี้ (ใช้ร่วมกันระหว่างตัวทาธีมกับแบนเนอร์) */
export function useThemeEffects(appKey: string | null | undefined): { cfg: ErpThemeConfig | null; fx: ThemeEffects; scope: string | null } {
  const active = useActiveThemes();
  const mobile = useIsMobileScreen();
  const motion = useMotionPref();
  const { me, team } = useMyLook();
  // หน้าตาของฉัน: ธีมที่คนนี้เลือกเอง (เฉพาะแอปนี้ → ทุกแอป · ล็อกโดยทีม = ค่าทีม) ชนะธีมของแอป/บริษัท
  const personal = configForPick(themePickFor(me, team, appKey ?? null), active?.library);
  const cfg = personal ?? themeForApp(active, appKey ?? null);
  const sig = cfg ? JSON.stringify(cfg) : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fx = useMemo(() => themeEffects(cfg, { mobile, motionOff: motion !== "on" }), [sig, mobile, motion]);
  const scope = !cfg ? null : personal ? "me" : appKey && active?.apps[appKey] ? `app:${appKey}` : "company";
  return { cfg, fx, scope };
}

export function layerStyle(l: ThemeLayer): React.CSSProperties {
  return {
    backgroundImage: [l.image ? `url("${l.image}")` : null, l.gradient].filter(Boolean).join(", ") || undefined,
    backgroundSize: "cover", backgroundPosition: "center",
    opacity: l.opacity, filter: l.blur ? `blur(${l.blur}px)` : undefined,
  };
}

export function ThemeApplier({ appKey, decor = true }: { appKey: string | null | undefined; decor?: boolean }) {
  const { cfg, fx, scope } = useThemeEffects(appKey);
  const pathname = usePathname();
  const { me, team, setMe, global } = useMyLook();

  // หน้าตาของฉัน: ขนาดตัวอักษร/ปุ่ม (ทั้งหน้าขยายตาม rem)
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.themePreview === "1") return;
    root.style.fontSize = global.size === 100 ? "" : `${global.size}%`;
  }, [global.size]);

  // แอนิเมชันตามคน (ข้อ 3): ค่าในบัญชี (หรือค่าทีม/ค่าเริ่ม) ชนะ → ซิงก์ลงเครื่อง (motion-pref เดิมทุกจุดใช้ต่อได้)
  //   ย้ายครั้งเดียว: เครื่องเคยปิดไว้แต่บัญชียังไม่ตั้ง → รอโหลดค่าบัญชี 3 วิ แล้วย้ายค่าเครื่องขึ้นบัญชี (จำว่าย้ายแล้ว — กดคืนค่าภายหลังไม่ย้ายซ้ำ)
  useEffect(() => {
    const MIGRATED = "erp-my-look-motion-migrated";
    const migrated = () => { try { return localStorage.getItem(MIGRATED) === "1"; } catch { return true; } };
    const markMigrated = () => { try { localStorage.setItem(MIGRATED, "1"); } catch { /* ข้าม */ } };
    const sync = (m: "on" | "off") => { if ((m === "off") !== getUserMotionOff()) setUserMotionOff(m === "off"); };
    const mine = team.locks.includes("global.motion") ? global.motion : me.global.motion;
    if (mine) { sync(mine); markMigrated(); return; }
    if (migrated() || !getUserMotionOff()) { markMigrated(); sync(global.motion); return; }
    const t = setTimeout(() => { if (!me.global.motion && getUserMotionOff()) setMe(setGlobal(me, "motion", "off")); markMigrated(); }, 3000);
    return () => clearTimeout(t);
  }, [me, team, global.motion, setMe]);
  const sig = cfg ? JSON.stringify(cfg) + JSON.stringify(fx.attrs) : "";

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.themePreview === "1") return;
    // หน้าตาแท็บกลาง (ScrollTabs แบบ items) — ธีมไม่ได้ตั้ง = null (หน้าใช้ค่าของตัวเอง)
    setThemeTabKit(cfg ? themeTabKit(cfg.chrome.tabs, primaryScale(cfg)[600], scaleOf(cfg.colors.accent)[600]) : null);
    appliedVars.forEach((k) => root.style.removeProperty(k));
    appliedVars = [];
    for (const a of EFFECT_ATTRS) root.removeAttribute(`data-${a}`);
    if (!cfg) { delete root.dataset.erpTheme; return; }
    ensureThemeFonts(cfg.typography);
    for (const [k, v] of Object.entries({ ...themeCssVars(cfg), ...fx.vars })) { root.style.setProperty(k, v); appliedVars.push(k); }
    for (const [k, v] of Object.entries(fx.attrs)) root.setAttribute(`data-${k}`, v);
    root.dataset.erpTheme = scope ?? "company";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, scope]);

  // แอนิเมชันเข้าหน้า: เปลี่ยนหน้าแล้วเนื้อหาค่อย ๆ โผล่ (จางเข้าอย่างเดียว ไม่ขยับตำแหน่ง — กันป๊อปลอยเพี้ยน)
  useEffect(() => {
    if (!fx.attrs["tm-enter"]) return;
    const el = document.querySelector<HTMLElement>("[data-tm-page]");
    if (!el) return;
    el.classList.remove("tm-enter");
    void el.offsetWidth;
    el.classList.add("tm-enter");
    const t = setTimeout(() => el.classList.remove("tm-enter"), 900);
    return () => clearTimeout(t);
  }, [pathname, fx.attrs]);

  // การ์ดโผล่ทีละใบ (รอบ 3) — หลังเปลี่ยนหน้า ไล่ใส่ .tm-stagger-in ให้การ์ดที่เห็นบนจอ (ข้อมูลมาช้าก็ตามเก็บอีก 2 รอบ)
  const staggerOn = !!fx.attrs["tm-stagger"];
  useEffect(() => {
    if (!staggerOn || !decor) return;
    let n = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      let cards: HTMLElement[] = [];
      try { cards = Array.from(document.querySelectorAll<HTMLElement>(CARD_SELECTOR)); } catch { return; }
      for (const el of cards) {
        if (el.dataset.tmSt === pathname || n >= 30) continue;
        const r = el.getBoundingClientRect();
        if (r.top > window.innerHeight || r.bottom < 0) continue;
        el.dataset.tmSt = pathname;
        el.style.animationDelay = `${n * 60}ms`;
        el.classList.add("tm-stagger-in");
        n++;
        timers.push(setTimeout(() => { el.classList.remove("tm-stagger-in"); el.style.animationDelay = ""; }, 1500 + n * 60));
      }
    };
    for (const ms of [40, 400, 1000]) timers.push(setTimeout(run, ms));
    return () => timers.forEach(clearTimeout);
  }, [pathname, staggerOn, decor]);

  // คลื่นน้ำตอนกดปุ่มหลัก (เอฟเฟกต์ "ripple") — จุดขาวขยายจากจุดที่กด แล้วหายเอง
  const rippleOn = !!fx.attrs["tm-ripple"];
  useEffect(() => {
    if (!rippleOn || !decor) return;
    const onDown = (e: PointerEvent) => {
      const b = (e.target as Element | null)?.closest<HTMLElement>("button.bg-blue-600, a.bg-blue-600");
      if (!b || (b as HTMLButtonElement).disabled) return;
      const r = b.getBoundingClientRect();
      const size = Math.max(r.width, r.height) / 2;
      const dot = document.createElement("span");
      dot.className = "tm-ripple-dot";
      Object.assign(dot.style, { left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px`, width: `${size}px`, height: `${size}px` });
      b.appendChild(dot);
      setTimeout(() => dot.remove(), 650);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onDown);
  }, [rippleOn, decor]);

  // ตัวเปิดแผงหน้าตาของฉัน (ทุกหน้าที่มีตัวทาธีม · ไม่มีธีมก็เปิดได้)
  const host = <><MyLookHost appKey={appKey ?? null} /><PandoraLayer /></>;
  if (!decor || !cfg) return host;
  return (
    <>
      {host}
      {fx.page && <div aria-hidden className="tm-page-layer" style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none", ...layerStyle(fx.page) }} />}
      {fx.particles && <ThemeParticles kind={fx.particles.kind} color={fx.particles.color} speed={fx.particles.speed} fixed />}
      {fx.mascot && (
        <div aria-hidden className="tm-mascot" style={{ position: "fixed", right: 16, bottom: 16, zIndex: 40, width: 64, height: 64, pointerEvents: "none" }}>
          {fx.mascot.image
            ? <img src={fx.mascot.image} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            : <div style={{ width: "100%", height: "100%", borderRadius: "50%", background: fx.mascot.color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28 }}>☺</div>}
        </div>
      )}
    </>
  );
}

/** แถบตกแต่งบนสุดของทุกหน้า (วางเป็นลูกแรกของ <main> ที่เป็น relative) — เนื้อหาลอยทับ */
export function ThemeBanner({ appKey }: { appKey: string | null | undefined }) {
  const { fx } = useThemeEffects(appKey);
  if (!fx.banner) return null;
  const b = fx.banner;
  return (
    <div aria-hidden className={`tm-banner ${b.animate ? "tm-ganim" : ""}`} style={{
      position: "absolute", left: 0, right: 0, top: 0, height: 220, pointerEvents: "none", overflow: "hidden",
      WebkitMaskImage: "linear-gradient(to bottom, #000 35%, transparent)", maskImage: "linear-gradient(to bottom, #000 35%, transparent)",
      ...layerStyle(b),
    }} />
  );
}
