"use client";

/**
 * /design/vector/fonts — คลังฟอนต์ของ Vector Editor (24.3)
 *   ใช้คลังฟอนต์กลางตัวเดียวกับ Creative Studio (gift_card_fonts · ไฟล์ใน R2) — เจ้าของเลือกแบบ A 2026-12-07
 *   เพิ่มหมวด สลัก / ปัก / พิมพ์ (กรอง + ติดหมวดตอนแก้) · ป้าย "ฟอนต์ไทยเก่า วรรณยุกต์อาจลอย" (ตรวจตอนอัป)
 *   สิทธิ์ vector.view (ดู/ดาวน์โหลด) · vector.edit (อัป/แก้/ลบลงถังขยะ) — หรือสิทธิ์ studio.* เดิม
 */
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useMediaQuery } from "@/lib/use-media-query";
import { FontInstallGuide, FontRegistry, GoogleFontPicker } from "@/app/tasks/studio/font-library";
import { useBrandFonts } from "@/app/tasks/studio/use-type";

function VectorFontsView() {
  const { can, permsReady } = useAuth();
  const phone = useMediaQuery("(max-width: 767px)");
  const api = useBrandFonts();
  const sec = "rounded-xl border border-slate-200 bg-white p-3 md:p-4";
  if (!permsReady) return <LoadingState />;
  if (!can("vector.view") && !can("studio.view")) return <ErrorState title="คุณไม่มีสิทธิ์ดูคลังฟอนต์" hint="ขอสิทธิ์ vector.view จากผู้ดูแลระบบ" />;
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/design/vector" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><Icon name="arrow-left" /> คลังไฟล์ Vector</Link>
        <h1 className="w-full text-lg font-semibold text-slate-800">คลังฟอนต์ (สลัก · ปัก · พิมพ์)</h1>
        <p className="w-full text-sm text-slate-500">คลังเดียวกับ Creative Studio — ฟอนต์ที่อัปที่นี่ใช้ได้ทั้งงาน Vector การ์ดของขวัญ และ Photoshop · ติดหมวดเพื่อกรองตอนเลือกฟอนต์</p>
      </div>
      <section className={sec}>
        <h2 className="mb-2 text-[15px] font-medium text-slate-800">ฟอนต์ในระบบ <span className="text-[12px] font-normal text-slate-500">({api.fonts.length})</span></h2>
        <FontRegistry api={api} phone={phone} full />
      </section>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className={sec}>
          <h2 className="mb-2 text-[15px] font-medium text-slate-800">เพิ่มฟอนต์ฟรีจาก Google Fonts (ภาษาไทย)</h2>
          <GoogleFontPicker api={api} />
        </section>
        <section className={`${sec} h-fit`}>
          <h2 className="mb-2 text-[15px] font-medium text-slate-800">ติดตั้งลงคอม (Windows)</h2>
          <FontInstallGuide />
        </section>
      </div>
    </div>
  );
}

export default function VectorFontsPage() {
  return (
    <PlaygroundShell>
      <VectorFontsView />
    </PlaygroundShell>
  );
}
