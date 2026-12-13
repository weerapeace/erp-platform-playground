"use client";
/**
 * ชิ้นส่วนหน้าจอ "เบิกชุดงาน" ของจุดจ่ายงาน (/station) — เจ้าของเลือก 2026-12-13 แบบ A + ข้อเสนอ 6
 *   BundleCard     = การ์ดชุดที่สแกนแล้ว (รูป · รหัสชุด · งาน · จำนวนตัวใหญ่)
 *   TeamChooser    = หัวหน้าแตะบัตรแล้ว → แตะ "รับเอง" หรือหน้าลูกทีม (ข้อเสนอ 6)
 *   BundleListPick = ป้ายขาด/เลอะ → เลือกชุดที่รอเบิกจากรายการ
 * ตรรกะ/ยิง API อยู่ที่ page.tsx — ไฟล์นี้แสดงผลอย่างเดียว
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { PersonAvatar } from "@/components/seat-map";
import type { StationBundle, StationOpenBundle, StationPerson } from "@/app/api/station/route";

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });

export function BundleCard({ b, onRemove }: { b: StationBundle; onRemove?: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left shadow">
      {b.image_url ? <img src={b.image_url} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-violet-50"><Icon value="i:package" size={32} /></div>}
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-bold text-slate-800">{b.product_name || b.mo_no}</div>
        <div className="truncate text-sm font-semibold text-violet-700">{b.jobs_label}</div>
        <div className="truncate text-xs text-slate-500"><span className="font-mono">{b.code}</span> · {t(`ชุด ${b.seq}/${b.total}`, `bundle ${b.seq}/${b.total}`)} · {b.mo_no}</div>
      </div>
      <div className="shrink-0 text-right"><div className="text-3xl font-extrabold tabular-nums text-slate-900">{fmt(b.qty)}</div><div className="text-xs text-slate-500">{t("ชิ้น", "pcs")}</div></div>
      {onRemove && <button type="button" onClick={onRemove} aria-label={t("เอาชุดนี้ออก", "Remove this bundle")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100"><Icon value="i:x" size={20} /></button>}
    </div>
  );
}

/** หัวหน้าแจกชุดให้ลูกทีม — แตะหน้า หรือให้ลูกทีมแตะบัตรเองก็ได้ */
export function TeamChooser({ lead, people, onPick }: { lead: StationPerson; people: StationPerson[]; onPick: (p: StationPerson) => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const team = useMemo(() => {
    const ids = new Set(lead.team ?? []);
    const s = q.trim().toLowerCase();
    return people.filter((p) => ids.has(p.id) && (!s || [p.name, p.nickname, p.code].some((x) => (x ?? "").toLowerCase().includes(s))));
  }, [lead, people, q]);
  return (
    <div className="space-y-2">
      {(lead.team?.length ?? 0) > 12 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อลูกทีม", "Search team")} className="h-12 w-full rounded-xl px-4 text-lg" />}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
        <button type="button" onClick={() => onPick(lead)} className="flex flex-col items-center gap-1.5 rounded-2xl bg-amber-300 p-3 shadow active:scale-95">
          <PersonAvatar p={lead} size={56} /><span className="w-full truncate text-center text-base font-bold text-slate-900">{t("รับเอง", "Take it myself")}</span>
        </button>
        {team.map((p) => (
          <button key={p.id} type="button" onClick={() => onPick(p)} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 shadow active:scale-95">
            <PersonAvatar p={p} size={56} /><span className="w-full truncate text-center text-base font-semibold text-slate-800">{p.nickname || p.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** เลือกชุดที่รอเบิกจากรายการ (ป้ายขาด/สแกนไม่ติด) */
export function BundleListPick({ list, onPick, onBack }: { list: StationOpenBundle[]; onPick: (code: string) => void; onBack: () => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return list.filter((b) => !s || [b.code, b.mo_no, b.product_name, b.jobs_label].some((x) => String(x ?? "").toLowerCase().includes(s))).slice(0, 120);
  }, [list, q]);
  return (
    <div className="px-4 pt-4 pb-8">
      <div className="flex items-center gap-2"><div className="flex-1 text-2xl font-bold text-white">{t("เลือกชุดงาน", "Pick a bundle")}</div><button type="button" onClick={onBack} className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium text-white">{t("กลับ", "Back")}</button></div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้น รหัสชุด / ใบสั่งผลิต / สินค้า / งาน", "Search bundle / order / product / job")} className="mt-2 h-12 w-full rounded-xl px-4 text-lg" />
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((b) => (
          <button key={b.code} type="button" onClick={() => onPick(b.code)} className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left shadow active:scale-95">
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-bold text-slate-800">{b.product_name || b.mo_no}</div>
              <div className="truncate text-sm text-violet-700">{b.jobs_label}</div>
              <div className="truncate text-xs text-slate-500"><span className="font-mono">{b.code}</span> · {t(`ชุด ${b.seq}/${b.total}`, `bundle ${b.seq}/${b.total}`)}</div>
            </div>
            <div className="text-2xl font-extrabold tabular-nums text-slate-900">{fmt(b.qty)}</div>
          </button>
        ))}
        {!shown.length && <div className="col-span-full py-8 text-center text-violet-100">{t("ไม่มีชุดที่รอเบิก", "No bundles waiting")}</div>}
      </div>
    </div>
  );
}
