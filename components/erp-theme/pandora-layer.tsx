"use client";
/**
 * PandoraLayer — โหมดมืดแพนดอร่า (ทะเลมืด + แพลงก์ตอนเรืองแสง) เฉพาะหน้าที่ลงทะเบียนใน lib/dark-pages
 *   เจ้าของเลือก 2026-12-19 (แบบ B มืดทั้งหน้า · ทดลองที่หน้าโกดัง QC · ข้อเสนอ 1-7) — docs/dark-pages.md
 *
 *   - ปุ่มลอยมุมขวาล่าง (เฉพาะหน้าที่รองรับ): เปิด/ปิด + ปุ่มตั้งค่า (เปิดหน้าตาของฉัน แท็บ "แอปนี้")
 *   - เปิดอยู่: ตั้ง data-erp-dark="pandora" ที่ <html> → CSS กลาง (app/globals.css "โหมดมืดแพนดอร่า") เปลี่ยนสีทั้งหน้า + ป๊อปอัป
 *   - พื้นหลัง fixed หลังเนื้อหา: วิดีโอ (R2 ผ่าน erp-img) หรือภาพนิ่ง + ม่านความมืดตามที่ตั้ง · แสงเรืองตามเมาส์อยู่บนสุดทับทุกอย่าง (กดทะลุได้)
 *   - มือถือ / ปิดแอนิเมชัน / ประหยัดเน็ต → ภาพนิ่ง ไม่เล่นวิดีโอ · สลับไปแท็บอื่น = หยุดวิดีโอ
 *   ค่าของคน = หน้าตาของฉัน ส่วน "pandora" (ย้อนกลับได้จากแจ้งผลมุมจอ · คืนค่าได้ในแผง)
 *   หน้าที่ look = "graphite" (Creative Studio) ไม่ใช้ตัวนี้ → GraphiteLayer
 * วางที่: ThemeApplier (ทุกเชลล์) — หน้าไม่ต้องแก้อะไร
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useMyLook, useMyLookSection, openMyLook } from "@/components/my-look/store";
import { useLookSave } from "@/components/my-look/parts";
import { setSectionField } from "@/lib/my-look";
import { PANDORA_MEDIA, PANDORA_SECTION_ID, darkPageFor, pandoraState } from "@/lib/dark-pages";
import { r2ImageUrl, r2ReadableUrl } from "@/lib/r2-image";
import { useIsMobileScreen, useMotionPref } from "./motion-pref";
import { ThemeParticles } from "./particles";

type NetInfo = { saveData?: boolean };
const saveDataNow = () => !!(navigator as Navigator & { connection?: NetInfo }).connection?.saveData;
const useSaveData = () => useSyncExternalStore(() => () => {}, saveDataNow, () => false);

export function PandoraLayer() {
  const t = useT();
  const pathname = usePathname();
  const page = darkPageFor(pathname);
  const v = useMyLookSection(PANDORA_SECTION_ID);
  const { me } = useMyLook();
  const save = useLookSave();
  const mobile = useIsMobileScreen();
  const motion = useMotionPref();
  const saveData = useSaveData();
  const st = pandoraState(page, v, { mobile, motionOff: motion !== "on", saveData });

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.themePreview === "1") return;
    if (st.on) root.dataset.erpDark = "pandora";
    else delete root.dataset.erpDark;
    // กรอบเรืองตอนชี้ (CSS globals "กรอบเรือง") · still = ปิดแอนิเมชัน → เรืองนิ่ง
    if (st.hover) root.dataset.pdHover = motion === "on" ? "1" : "still";
    else delete root.dataset.pdHover;
    return () => { delete root.dataset.erpDark; delete root.dataset.pdHover; };
  }, [st.on, st.hover, motion]);

  if (page?.look !== "pandora") return null;
  const toggle = () => save(setSectionField(me, PANDORA_SECTION_ID, "on", !st.on),
    st.on ? t("ปิดโหมดแพนดอร่าแล้ว", "Pandora mode off") : t("เปิดโหมดแพนดอร่าแล้ว", "Pandora mode on"));

  return (
    <>
      {st.on && <PandoraBackdrop media={st.media} veil={st.veil} />}
      {st.fireflies && <ThemeParticles kind="fireflies" color="#fde68a" fixed />}
      {st.glow && <GlowTrail />}
      <div data-pandora-toggle="" className="fixed right-3 z-[35] bottom-[calc(72px+env(safe-area-inset-bottom))] xl:bottom-4 inline-flex items-center rounded-full border border-slate-200 bg-white shadow-md text-xs print:hidden">
        <button type="button" onClick={toggle} aria-pressed={st.on}
          title={t("ธีมทะเลมืดแพลงก์ตอนเรืองแสง (ของฉันคนเดียว)", "Dark ocean theme with glowing plankton (just for you)")}
          className="inline-flex h-9 items-center gap-1.5 rounded-l-full pl-3 pr-2 text-slate-700 hover:bg-slate-50">
          <Icon value={st.on ? "i:sun" : "i:moon"} />
          {st.on ? t("ปิดแพนดอร่า", "Pandora off") : t("โหมดแพนดอร่า", "Pandora mode")}
        </button>
        <button type="button" onClick={() => openMyLook("app")} aria-label={t("ตั้งค่าโหมดแพนดอร่า", "Pandora mode settings")}
          title={t("ปรับความมืด · แสงเรืองตามเมาส์", "Darkness · glow under the mouse")}
          className="inline-flex h-9 w-9 items-center justify-center rounded-r-full border-l border-slate-200 text-slate-500 hover:bg-slate-50">
          <Icon value="i:adjustments-horizontal" />
        </button>
      </div>
    </>
  );
}

function PandoraBackdrop({ media, veil }: { media: "video" | "poster" | "jungle"; veil: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const poster = r2ImageUrl(media === "jungle" ? PANDORA_MEDIA.jungle : PANDORA_MEDIA.poster) ?? "";
  // <video> ไม่ถูกส่งต่อไป erp-img อัตโนมัติ (ดู docs/image-worker.md) → ชี้ตรงเอง ไม่ให้วิ่งผ่าน Vercel
  const video = r2ReadableUrl(r2ImageUrl(PANDORA_MEDIA.video) ?? "");

  // สลับไปแท็บอื่น = หยุด · กลับมา = เล่นต่อ (ประหยัดแบต)
  useEffect(() => {
    if (media !== "video") return;
    const onVis = () => {
      const el = videoRef.current;
      if (!el) return;
      if (document.hidden) el.pause(); else void el.play().catch(() => { /* เบราว์เซอร์ไม่ให้เล่นเอง = ค้างภาพแรก */ });
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [media]);

  return (
    <div aria-hidden className="pandora-backdrop" style={{ position: "fixed", inset: 0, zIndex: -1, pointerEvents: "none", overflow: "hidden", background: "#030b14" }}>
      {media === "video"
        ? <video ref={videoRef} src={video} poster={poster} autoPlay muted loop playsInline preload="auto" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : <img src={poster} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: media === "jungle" ? "50% 60%" : undefined }} />}
      <div style={{ position: "absolute", inset: 0, background: `rgba(3, 11, 20, var(--pd-veil-live, ${veil}))` }} />
    </div>
  );
}

/** สีแสงเรือง 3 สี (เจ้าของเลือก รอบ 3): ฟ้าเยอะ · ม่วงชมพูรอง · เหลืองแวบนาน ๆ ที — [แกน, กลาง, ขอบ] เป็น "r, g, b" */
const TINTS: readonly (readonly [string, string, string])[] = [
  ["160, 250, 255", "60, 220, 255", "0, 120, 200"],
  ["240, 190, 255", "200, 110, 255", "120, 40, 200"],
  ["255, 245, 190", "253, 220, 110", "200, 150, 20"],
];
const pickTint = () => { const r = Math.random(); return r < 0.62 ? 0 : r < 0.93 ? 1 : 2; };

/** แสงเรืองตามเมาส์ (เหมือนแตะน้ำแล้วแพลงก์ตอนเรือง) — วาดเฉพาะตอนมีจุดเรือง ไม่มี = หยุดวาด
 *  อยู่บนสุดทับทุกอย่าง (เจ้าของขอ 2026-12-19) · กดทะลุได้ · ผสมแสงแบบ screen = ตัวหนังสือยังอ่านออก */
function GlowTrail() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    type P = { x: number; y: number; vx: number; vy: number; r: number; life: number; c: number };
    const pts: P[] = [];
    let raf = 0;
    let last = 0;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    size();
    const spawn = (x: number, y: number, n: number, spread: number) => {
      for (let i = 0; i < n && pts.length < 160; i++) {
        const a = Math.random() * Math.PI * 2, s = Math.random() * spread;
        pts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 1 + Math.random() * 2.2, life: 1, c: pickTint() });
      }
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const draw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = "lighter";
      for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life -= 0.018;
        if (p.life <= 0) { pts.splice(i, 1); continue; }
        const x = p.x * dpr, y = p.y * dpr, r = p.r * dpr;
        const [c0, c1, c2] = TINTS[p.c];
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 6);
        g.addColorStop(0, `rgba(${c0}, ${0.9 * p.life})`);
        g.addColorStop(0.3, `rgba(${c1}, ${0.45 * p.life})`);
        g.addColorStop(1, `rgba(${c2}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r * 6, 0, Math.PI * 2); ctx.fill();
      }
      raf = pts.length ? requestAnimationFrame(draw) : 0;
      if (!raf) ctx.clearRect(0, 0, cv.width, cv.height);
    };
    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - last < 30) return;
      last = now;
      spawn(e.clientX, e.clientY, 2, 0.6);
    };
    const onDown = (e: PointerEvent) => spawn(e.clientX, e.clientY, 18, 2.4);
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onDown, { passive: true });
    addEventListener("resize", size);
    return () => {
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onDown);
      removeEventListener("resize", size);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return <canvas ref={ref} aria-hidden className="pandora-glow" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: 2147483000, pointerEvents: "none", mixBlendMode: "screen" }} />;
}
