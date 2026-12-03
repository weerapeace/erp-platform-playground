"use client";

/**
 * กรอบหน้าเข้าสู่ระบบ (แบบ C "รูปเต็มจอ") — ของกลาง
 *   พื้นหลัง (รูปที่แอดมินตั้ง หรือสีตามธีมบริษัท) + ชื่อ/คำโปรย + ช่องวางการ์ดฟอร์ม
 *   ใช้ที่: app/login/page.tsx (ของจริง) · app/admin/login-page/page.tsx (ตัวอย่างสด preview)
 *   ค่า = lib/login-page-config · docs/login-page.md
 */
import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { textOn, type LoginPageConfig, type LoginTheme } from "@/lib/login-page-config";

export function LoginFrame({ config, theme, children, preview = false }: {
  config: LoginPageConfig;
  theme: LoginTheme;
  children: ReactNode;
  /** true = วาดในกรอบตัวอย่าง (ไม่เต็มจอ · จัดแบบจอคอมเสมอ) */
  preview?: boolean;
}) {
  const bg = r2ImageUrl(config.bgImage, 1920);
  const vars = { "--lp": theme.primary, "--lp-on": textOn(theme.primary), fontFamily: theme.fontFamily } as CSSProperties;
  // ตัวอย่างในหน้าแอดมิน = จัดแบบจอคอมเสมอ (เขียนชื่อคลาสเต็มทุกตัว — Tailwind หาคลาสจากข้อความในไฟล์)
  const cls = preview
    ? { brand: "max-w-md", logo: "w-14 h-14", h1: "text-4xl", sub: "text-base", card: "w-[400px]" }
    : { brand: "pt-2 lg:pt-0 lg:max-w-md", logo: "w-12 h-12 lg:w-14 lg:h-14", h1: "text-2xl lg:text-4xl", sub: "text-sm lg:text-base", card: "w-full lg:w-[400px]" };
  return (
    <div style={vars} className={`relative overflow-hidden bg-slate-800 text-white ${preview ? "h-full" : "min-h-[100dvh]"}`}>
      {/* พื้นหลัง: รูปที่ตั้งไว้ + ม่านเข้มให้อ่านตัวหนังสือออก · ไม่มีรูป = วงสีตามธีม */}
      {bg ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bg} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0 bg-slate-900/45" />
        </>
      ) : (
        <div aria-hidden className="absolute inset-0">
          <div className="absolute -top-24 -left-24 w-[22rem] h-[22rem] rounded-full opacity-90" style={{ background: theme.primary }} />
          <div className="absolute -bottom-32 -right-20 w-[28rem] h-[28rem] rounded-full opacity-70" style={{ background: theme.accent }} />
          <div className="absolute inset-0 bg-slate-900/25" />
        </div>
      )}

      <div className={`relative z-[1] mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 ${preview ? "h-full flex-row items-center justify-between px-10" : "min-h-[100dvh] sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-12"}`}>
        <div className={cls.brand}>
          <div className={`inline-flex items-center justify-center ${cls.logo} rounded-2xl bg-[var(--lp)] text-[color:var(--lp-on)] shadow-lg`}>
            <Icon name="building-warehouse" size={26} />
          </div>
          <h1 className={`mt-4 ${cls.h1} font-bold leading-tight drop-shadow-sm`}>{config.title}</h1>
          {config.subtitle && <p className={`mt-1.5 ${cls.sub} text-white/85`}>{config.subtitle}</p>}
        </div>
        <div className={`${cls.card} shrink-0`}>{children}</div>
      </div>
    </div>
  );
}
