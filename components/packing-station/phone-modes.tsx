"use client";

/**
 * 📱 แบบการใช้มือถือ 3 แบบ + ชิ้นส่วนประกอบ (เจ้าของเลือก 2026-12-16 · lib/packing-remote)
 *   PhoneModeSheet = ถามครั้งแรกที่เปิดหน้าแพ็คบนมือถือ (ข้อ 4) · เปลี่ยนได้จากชิป "แบบ: …"
 *   PairPcModal    = คอม: QR ให้มือถือสแกนจับคู่ + สถานะมือถือ + ยกเลิก (ข้อ 3)
 *   GunBadge       = แบบ C: "เครื่องยิงพร้อม · ยิงล่าสุด x วิ" (ข้อ 5) · เว็บรู้ไม่ได้ว่าบลูทูธต่ออยู่ จึงดูจากการยิงล่าสุด
 *   GunTestCard    = แบบ C: ยิงอะไรก็ได้ 1 ครั้งก่อนเริ่มงานของวัน (ข้อ 7)
 */
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { ERPModal } from "@/components/modal";
import { QrCode } from "@/components/qr-code";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { gunBadge, pairUrl, isStale, PHONE_STALE_MS, type PhoneMode } from "@/lib/packing-remote";

export const modeLabel = (m: PhoneMode, t: (th: string, en: string) => string) =>
  m === "gun" ? t("มือถือ + เครื่องยิง", "Phone + scanner") : m === "pair" ? t("ยิงให้คอม", "Scanner for computer") : m === "camera" ? t("กล้องมือถือ (ไม่มีคลิป)", "Phone camera (no clip)") : t("ยังไม่เลือก", "Not chosen");

export function PhoneModeSheet({ open, value, onPick, onClose }: { open: boolean; value: PhoneMode; onPick: (m: PhoneMode) => void; onClose: () => void }) {
  const t = useT();
  const opts: { m: Exclude<PhoneMode, "">; icon: string; title: string; sub: string }[] = [
    { m: "gun", icon: "phone", title: t("มีเครื่องยิงต่อมือถือ", "Scanner connected to this phone"), sub: t("มือถืออัดคลิปเอง · ไม่ต้องใช้คอม", "The phone records the clip · no computer needed") },
    { m: "pair", icon: "link", title: t("ยิงให้คอม", "Be the computer's scanner"), sub: t("สแกน QR ที่จอคอม · คอมอัดคลิป", "Scan the QR on the computer · the computer records") },
    { m: "camera", icon: "mobile", title: t("ใช้กล้องมือถือยิง", "Scan with the phone camera"), sub: t("ไม่มีคลิปหลักฐาน", "No proof clip") },
  ];
  return (
    <BottomSheet open={open} onClose={onClose} title={t("มือถือเครื่องนี้จะใช้แบบไหน?", "How will this phone be used?")} subtitle={t("จำไว้ในเครื่องนี้ · เปลี่ยนได้ทุกเมื่อ", "Remembered on this device · change any time")} backKey="pack-mode">
      <div className="flex flex-col gap-2 p-1">
        {opts.map((o) => (
          <button key={o.m} type="button" onClick={() => onPick(o.m)}
            className={`flex min-h-[64px] items-start gap-3 rounded-xl border-2 p-3 text-left ${value === o.m ? "border-sky-500 bg-sky-50" : "border-slate-200 bg-white"}`}>
            <Icon name={o.icon} className="mt-0.5 text-2xl text-slate-700" />
            <span><span className="block font-semibold text-slate-900">{o.title}</span><span className="block text-sm text-slate-500">{o.sub}</span></span>
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}

export function ModeChip({ mode, onChange }: { mode: PhoneMode; onChange: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onChange} className="inline-flex items-center gap-1.5 self-start rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700">
      <Icon name="mobile" /> {t("แบบ:", "Mode:")} <b>{modeLabel(mode, t)}</b> <span className="text-sky-700 underline">{t("เปลี่ยน", "Change")}</span>
    </button>
  );
}

export function PairPcModal({ open, onClose, origin, ch, station, phone, onUnpair, onNewCode }: {
  open: boolean; onClose: () => void; origin: string; ch: string; station: string;
  phone: { name: string; at: number } | null; onUnpair: () => void; onNewCode: () => void;
}) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!open) return; const i = window.setInterval(() => setNow(Date.now()), 2000); return () => window.clearInterval(i); }, [open]);
  const linked = phone && !isStale(phone.at, now, PHONE_STALE_MS);
  return (
    <ERPModal open={open} onClose={onClose} size="sm" title={t("จับคู่มือถือกับโต๊ะนี้", "Pair a phone with this station")}
      footer={<div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onNewCode} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("สร้าง QR ใหม่ (ตัดมือถือเดิม)", "New QR (disconnect old phone)")}</button>
        <button type="button" onClick={onUnpair} className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700">{t("ยกเลิกการจับคู่", "Unpair")}</button>
        <button type="button" onClick={onClose} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">{t("ปิด", "Close")}</button>
      </div>}>
      <div className="flex flex-col items-center gap-3 text-center">
        <QrCode text={pairUrl(origin, ch)} size={220} alt={t("QR จับคู่มือถือ", "Phone pairing QR")} />
        <p className="text-sm text-slate-600">{t("ที่มือถือ: เปิดหน้าแพ็ค → เลือก \"ยิงให้คอม\" → สแกน QR นี้ (หรือเปิดกล้องมือถือสแกนก็ได้)", "On the phone: open Packing → choose \"Be the computer's scanner\" → scan this QR (or use the camera app)")}</p>
        <p className={`rounded-full px-3 py-1 text-sm font-medium ${linked ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
          {linked ? t(`มือถือ${phone?.name ? ` "${phone.name}"` : ""} เชื่อมอยู่`, `Phone${phone?.name ? ` "${phone.name}"` : ""} connected`) : t("ยังไม่มีมือถือเชื่อม", "No phone connected")}
        </p>
        <p className="text-xs text-slate-500">{t(`จำการจับคู่ถึงสิ้นวัน${station ? ` · ${station}` : ""} · คอมเป็นคนอัดคลิปและบันทึก มือถือส่งแค่รหัสที่ยิง`, `Pairing lasts until end of day${station ? ` · ${station}` : ""} · the computer records and saves; the phone only sends scans`)}</p>
      </div>
    </ERPModal>
  );
}

/** ป้ายบนแถบคอม: มือถือเชื่อมอยู่ไหม */
export function PcPairBadge({ phone, onOpen }: { phone: { name: string; at: number } | null; onOpen: () => void }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(i); }, []);
  const linked = phone && !isStale(phone.at, now, PHONE_STALE_MS);
  return (
    <button type="button" onClick={onOpen} className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${linked ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
      <Icon name="link" /> {linked ? t(`มือถือเชื่อมอยู่${phone?.name ? ` · ${phone.name}` : ""}`, `Phone linked${phone?.name ? ` · ${phone.name}` : ""}`) : t("จับคู่มือถือ", "Pair phone")}
    </button>
  );
}

export function GunBadge({ lastScanAt }: { lastScanAt: number | null }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = window.setInterval(() => setNow(Date.now()), 3000); return () => window.clearInterval(i); }, []);
  const b = gunBadge(lastScanAt, now);
  const ago = b.sec == null ? "" : b.sec < 60 ? t(`${b.sec} วิที่แล้ว`, `${b.sec}s ago`) : t(`${Math.round(b.sec / 60)} นาทีที่แล้ว`, `${Math.round(b.sec / 60)} min ago`);
  return (
    <p className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${b.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
      <Icon name="phone" />
      {b.tone === "ok" ? t(`เครื่องยิงพร้อม · ยิงล่าสุด ${ago}`, `Scanner ready · last scan ${ago}`)
        : b.sec == null ? t("ยังไม่ได้ยิง — ลองยิงเพื่อเช็กว่าเครื่องยิงต่ออยู่", "No scan yet — scan once to check the scanner is connected")
        : t(`ยิงล่าสุด ${ago} — ถ้ายิงไม่ติด เช็กบลูทูธ`, `Last scan ${ago} — if scans don't arrive, check Bluetooth`)}
    </p>
  );
}

export function GunTestCard({ onSkip }: { onSkip: () => void }) {
  const t = useT();
  return (
    <div className="rounded-xl border-2 border-sky-300 bg-sky-50 p-4 text-center">
      <p className="text-lg font-bold text-sky-900">{t("ทดสอบเครื่องยิงก่อนเริ่มงาน", "Test the scanner before you start")}</p>
      <p className="mt-1 text-sm text-sky-800">{t("ยิงบาร์โค้ดอะไรก็ได้ 1 ครั้ง (ไม่นับเป็นออเดอร์) · วันละครั้ง", "Scan any barcode once (not counted as an order) · once a day")}</p>
      <button type="button" onClick={onSkip} className="mt-3 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-sm text-sky-800">{t("ข้ามวันนี้", "Skip today")}</button>
    </div>
  );
}
