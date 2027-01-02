"use client";

/**
 * 🎨 Creative Studio รอบ 8 — คลังฟอนต์ /tasks/studio/fonts
 *   ทะเบียนฟอนต์แบรนด์ (อัปโหลดทีละเยอะ · แก้ชื่อ/สิทธิ์/ชื่อ Photoshop · ถังขยะ) + ดาวน์โหลดลงคอม (ทีละตัว / .zip)
 *   + คลัง Google Fonts ไทยฟรี (ติ๊กเพิ่มทีเดียว) + วิธีติดตั้ง · สิทธิ์ studio.view (ดู/ดาวน์โหลด) · studio.edit (เพิ่ม/แก้)
 */
import Link from "next/link";
import { StandaloneShell } from "@/components/standalone-shell";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useMediaQuery } from "@/lib/use-media-query";
import { FontInstallGuide, FontRegistry, GoogleFontPicker } from "../font-library";
import { useBrandFonts } from "../use-type";

function FontLibraryPage() {
  const t = useT();
  const phone = useMediaQuery("(max-width: 767px)");
  const api = useBrandFonts();
  const sec = "rounded-xl border border-slate-200 bg-white p-3 md:p-4";
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/tasks/studio" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><Icon name="arrow-left" /> Creative Studio</Link>
        <h1 className="w-full text-lg font-semibold text-slate-800">{t("คลังฟอนต์", "Font library")}</h1>
        <p className="w-full text-sm text-slate-500">{t("ฟอนต์ทุกตัวในนี้ใช้ได้บนแบบร่าง การ์ดของขวัญ และ Photoshop · ดาวน์โหลดไปติดตั้งในคอมได้", "Every font here works in drafts, gift cards and Photoshop · download to install on your computer")}</p>
      </div>
      <section className={sec}>
        <h2 className="mb-2 text-[15px] font-medium text-slate-800">{t("ฟอนต์ในระบบ", "Fonts in the system")} <span className="text-[12px] font-normal text-slate-500">({api.fonts.length})</span></h2>
        <FontRegistry api={api} phone={phone} full />
      </section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className={sec}>
          <h2 className="mb-2 text-[15px] font-medium text-slate-800">{t("เพิ่มฟอนต์ฟรีจาก Google Fonts (ภาษาไทย)", "Add free Google Fonts (Thai)")}</h2>
          <GoogleFontPicker api={api} />
        </section>
        <section className={`${sec} h-fit`}>
          <h2 className="mb-2 text-[15px] font-medium text-slate-800">{t("ติดตั้งลงคอม (Windows)", "Install on your computer (Windows)")}</h2>
          <FontInstallGuide />
        </section>
      </div>
    </div>
  );
}

export default function StudioFontsPage() {
  return (
    <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet">
      <FontLibraryPage />
    </StandaloneShell>
  );
}
