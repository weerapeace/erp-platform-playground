"use client";

// 📱 ปุ่ม "เปิดบนมือถือ" บนกระดานแคมเปญ → ป๊อป QR พาไปหน้าอ้างอิงถ่ายงาน (/solo/tasks/shoot?c=<id>)
//   สแกนแล้วเปิดเป็นแอปหน้าเดียว (ติดตั้งลงหน้าจอโฮมได้) · ใช้ของกลาง ERPModal + QrCode
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { QrCode } from "@/components/qr-code";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { soloUrl } from "@/lib/solo-page";

export function shootPageUrl(campaignId: string, opts: { solo?: boolean } = {}): string {
  const search = `?c=${encodeURIComponent(campaignId)}`;
  return opts.solo ? soloUrl("/tasks/shoot", { search, install: true }) : `/tasks/shoot${search}`;
}

export function OpenOnPhoneButton({ campaignId, campaignName }: { campaignId: string; campaignName: string }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const full = typeof window !== "undefined" ? `${window.location.origin}${shootPageUrl(campaignId, { solo: true })}` : "";
  const copy = async () => {
    try { await navigator.clipboard.writeText(full); toast.success("คัดลอกลิงก์แล้ว"); } catch { toast.error("คัดลอกไม่ได้ ลองกดค้างที่ลิงก์แล้วคัดลอกเอง"); }
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="เปิดคลิป/รูปบนกระดานนี้เป็นอัลบัมบนมือถือ (ไว้ดูตอนออกไปถ่าย)"
        className="h-9 px-2.5 inline-flex items-center gap-1 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
        <Icon value="i:device-mobile" /> <span className="hidden sm:inline">เปิดบนมือถือ</span>
      </button>
      <ERPModal open={open} onClose={() => setOpen(false)} title="เปิดบนมือถือ — อ้างอิงถ่ายงาน" description={campaignName} size="sm">
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <QrCode text={full} size={200} className="border border-slate-100 rounded-lg" alt="QR เปิดอ้างอิงถ่ายงานบนมือถือ" />
          <p className="text-sm text-slate-600">สแกนด้วยกล้องมือถือ → คลิปและรูปบนกระดานจะเรียงเป็นอัลบัมตามกรอบ<br />กด &ldquo;ติดตั้ง&rdquo; ไว้บนหน้าจอโฮมได้ (ติดตั้งครั้งเดียว ใช้ได้ทุกแคมเปญ)</p>
          <div className="flex w-full gap-2">
            <button type="button" onClick={copy} className="h-10 flex-1 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50">คัดลอกลิงก์</button>
            <a href={shootPageUrl(campaignId)} target="_blank" rel="noreferrer" className="h-10 flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700">เปิดหน้านี้ <Icon value="i:external-link" /></a>
          </div>
        </div>
      </ERPModal>
    </>
  );
}
