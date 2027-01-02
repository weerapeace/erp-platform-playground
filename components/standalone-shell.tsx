"use client";

// ============================================================
// StandaloneShell — เปลือกหน้า "แอปแยกโฟกัสเต็ม" (ของกลาง)
// ใช้กับโมดูลหลักที่อยากเปิดเป็นแท็บแยก standalone (เช่น Task Manager)
// - ไม่มี sidebar ERP รก ๆ — มี topbar ของตัวเอง
// - ยังเป็นแอป/worker เดียวกัน + ใช้ของกลาง + Supabase เดียวกัน
//   (แชร์ SKU/Parent SKU ผ่าน API กลางเหมือนเดิม ไม่ต้อง sync)
// วิธีใช้: หน้า module ครอบด้วย <StandaloneShell title=... icon=...>{children}</StandaloneShell>
// แทนการครอบด้วย <PlaygroundShell>
// - collapsible: หัวบาร์พับเก็บ (เหลือแถบบางๆ) เลื่อนเมาส์ไปขอบบนค่อยโชว์ → กระดานเต็มจอ
// ============================================================

import { useEffect, useState } from "react";
import { Logo, BRAND } from "@/components/brand";
import { NotificationBell } from "@/components/notification-bell";
import { GlobalSearch } from "@/components/global-search";
import { LangToggle, useT } from "@/components/i18n";
import { AccountMenu } from "@/components/account-menu";
import { Icon } from "@/components/icon";
import dynamic from "next/dynamic";

// ผู้ช่วยเสียง (ปุ่มไมค์มุมจอ) — โหลดแยกทีหลัง · โชว์เฉพาะคนที่ศูนย์ AI ให้ใช้
const VoiceAssistant = dynamic(() => import("@/components/voice-assistant").then((m) => m.VoiceAssistant), { ssr: false });

export function StandaloneShell({
  title, icon, accent = "violet", children,
}: {
  title: string;
  icon?: string;
  accent?: "violet" | "blue" | "emerald" | "slate";
  collapsible?: boolean;   // (เลิกใช้) เดิมหัวบาร์พับซ่อน — ทำให้ทับแถบเครื่องมือกระดาน จึงใช้หัวบาร์ปกติเสมอ
  children: React.ReactNode;
}) {
  const t = useT();
  const [searchOpen, setSearchOpen] = useState(false);
  const dot = { violet: "bg-violet-500", blue: "bg-blue-500", emerald: "bg-emerald-500", slate: "bg-slate-500" }[accent];

  // embed mode — เมื่อหน้านี้ถูกฝังในกรอบแอปเดี่ยว (/app/<key> ส่ง ?embed=1) ให้ซ่อนหัวบาร์ของตัวเอง
  // กันหัวบาร์ซ้อนกัน 2 อัน (เชลล์แอปเดี่ยวมีหัวบาร์ + แท็บของแอปอยู่แล้ว) — ทำแบบเดียวกับ PlaygroundShell
  // "ติดหนึบ": จำโหมด embed ต่อแท็บ (sessionStorage) → กดลิงก์ไปหน้าอื่นในกรอบแล้ว embed ไม่หลุด
  const [embed, setEmbed] = useState(false);
  useEffect(() => {
    try {
      const inFrame = window.self !== window.top;
      const urlEmbed = new URLSearchParams(window.location.search).get("embed") === "1";
      if (inFrame && urlEmbed) sessionStorage.setItem("erp_shell_embed", "1");
      const sticky = inFrame && sessionStorage.getItem("erp_shell_embed") === "1";
      setEmbed(urlEmbed || sticky);
    } catch { /* ignore */ }
  }, []);

  const headerInner = (
    <>
      <div className="h-1 accent-bg" />   {/* แถบสีธีมส่วนตัว (accent) */}
      <div className="h-14 px-4 flex items-center gap-3">
        {/* แบรนด์ + ชื่อโมดูล */}
        <div className="flex items-center gap-2.5 min-w-0">
          <a href="/apps" title={t("ไปที่รวมแอป (App launcher)", "Go to App launcher")} className="flex-shrink-0 rounded-lg hover:opacity-80 transition-opacity" aria-label="App launcher">
            <Logo size={26} className="flex-shrink-0" />
          </a>
          <span className={`h-1.5 w-1.5 rounded-full ${dot} hidden sm:block`} />
          <div className="leading-tight min-w-0">
            <div className="text-sm font-bold text-slate-900 flex min-w-0 items-center gap-1.5">
              {/* จอมือถือที่แคบ: ไม่มีไอคอน + ตัดส่วนในวงเล็บท้ายชื่อ ให้เห็นชื่อเต็มคำ */}
              {icon && <span className="hidden shrink-0 sm:inline"><Icon value={icon} /></span>}
              <span className="truncate sm:hidden" title={title}>{title.replace(/\s*\([^()]*\)\s*$/, "") || title}</span>
              <span className="hidden truncate sm:inline" title={title}>{title}</span>
            </div>
            <div className="truncate text-[10px] text-slate-400">{BRAND.name} · {t("โหมดแอปแยก", "Standalone app")}</div>
          </div>
        </div>

        {/* ค้นหา (ของกลาง) */}
        <button onClick={() => setSearchOpen(true)}
          className="ml-2 hidden md:flex items-center gap-2 h-9 px-3 text-xs text-slate-500 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors min-w-[180px]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
          </svg>
          <span className="flex-1 text-left">{t("ค้นหา...", "Search...")}</span>
          <kbd className="text-[9px] font-mono bg-white border border-slate-200 px-1 rounded text-slate-400">⌘K</kbd>
        </button>

        <div className="ml-auto flex items-center gap-2">
          <LangToggle />
          <NotificationBell />
          <AccountMenu />
        </div>
      </div>
    </>
  );

  // embed mode: ฝังอยู่ในเชลล์แอปเดี่ยวแล้ว → โชว์แค่เนื้อหา ไม่มีหัวบาร์ (หัวบาร์ + แท็บมาจากเชลล์แอปเดี่ยว)
  if (embed) {
    return <div className="min-h-screen flex flex-col bg-slate-50"><main className="flex-1 flex flex-col">{children}</main></div>;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* หัวบาร์ปกติ (sticky) — ดันเนื้อหาลง ไม่ลอยทับแถบเครื่องมือกระดาน */}
      <header data-shell-topbar className="sticky top-0 z-30 bg-white border-b border-slate-200">{headerInner}</header>

      {/* Content */}
      <main className="flex-1 flex flex-col">{children}</main>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <VoiceAssistant />
    </div>
  );
}
