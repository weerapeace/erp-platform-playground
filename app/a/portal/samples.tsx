"use client";
// พอร์ทัลลูกค้า — หน้าส่วน "งานตัวอย่าง" · หลังบ้าน lib/customer-portal/samples-server.ts · กติกาสถานะ lib/customer-portal/samples-shared.ts
// เจ้าของเลือก 2026-12-03: การ์ดงาน (รูปปก · สถานะภาษาลูกค้า · วันนัดส่ง) + ข้อ 1 แตะดูรูปทั้งหมด + ข้อ 3 แถบขั้นตอน 4 ช่อง · อ่านอย่างเดียว
// มือถือ = รายการแนวนอน (รูปเล็กซ้าย) · PC (md+) = การ์ด 3 คอลัมน์รูปบน · รูปเต็มจอ = ImageLightbox (ของกลาง)
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ImageLightbox } from "@/components/image-lightbox";
import { withImageWidth } from "@/lib/r2-image";
import { SAMPLE_STEPS, type PortalSample, type PortalSampleDetail } from "@/lib/customer-portal/samples-shared";
import type { PortalSectionProps } from "./types";

type ListData = { ready: true; no_brand: boolean; items: PortalSample[] };

const fmtDate = (iso: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
};

function Steps({ step }: { step: number }) {
  return (
    <div className="mt-2" aria-label={`ขั้นที่ ${step} จาก ${SAMPLE_STEPS.length}: ${SAMPLE_STEPS[step - 1] ?? ""}`}>
      <div className="flex gap-1">
        {SAMPLE_STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-sky-500" : "bg-slate-200"}`} />)}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        {SAMPLE_STEPS.map((s, i) => <span key={s} className={i === step - 1 ? "text-sky-700 font-medium" : ""}>{s}</span>)}
      </div>
    </div>
  );
}

function Cover({ url, className }: { url: string | null; className: string }) {
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={withImageWidth(url, 480) ?? url} alt="" loading="lazy" className={`${className} object-cover bg-slate-100`} />
    : <div className={`${className} bg-slate-100 flex items-center justify-center text-slate-300`}><Icon name="photo" size={24} /></div>;
}

function DateLine({ s }: { s: PortalSample }) {
  const d = fmtDate(s.appointment_date);
  return (
    <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
      <Icon name="calendar" size={13} /> {d ? `นัดส่ง ${d}` : "ยังไม่ได้นัดวัน"}
    </div>
  );
}

function SampleCard({ s, multiBrand, onOpen }: { s: PortalSample; multiBrand: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="w-full text-left rounded-2xl border border-slate-200 bg-white overflow-hidden hover:border-sky-300 active:scale-[0.99] transition">
      <Cover url={s.cover_url} className="hidden md:block w-full h-40" />
      <div className="p-3 flex gap-3">
        <Cover url={s.cover_url} className="md:hidden h-16 w-16 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-800 truncate">{s.name || s.code}</div>
          <div className="text-[11px] text-slate-400 truncate">{s.code}{multiBrand && s.brand_name ? ` · ${s.brand_name}` : ""}</div>
          <div className="mt-1"><ToneChip tone={s.tone} size="xs">{s.stage_label}</ToneChip></div>
          <DateLine s={s} />
          <Steps step={s.step} />
        </div>
      </div>
    </button>
  );
}

function SampleDetail({ id, call, onBack, multiBrand }: { id: string; call: PortalSectionProps["call"]; onBack: () => void; multiBrand: boolean }) {
  const [state, setState] = useState<{ item?: PortalSampleDetail; error?: string; loading: boolean }>({ loading: true });
  const [lb, setLb] = useState(-1);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    call("get", { id })
      .then((r) => { if (alive) setState({ loading: false, item: (r as { item: PortalSampleDetail }).item }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ" }); });
    return () => { alive = false; };
  }, [id, retry, call]);
  const s = state.item;
  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-slate-600 rounded-lg px-2 py-1 -ml-2 hover:bg-slate-100">
        <Icon name="chevron-left" size={16} /> กลับไปรายการ
      </button>
      {state.loading && <LoadingState label="กำลังโหลดรูป…" />}
      {state.error && <ErrorState title="เปิดงานนี้ไม่ได้" hint={state.error} onRetry={() => setRetry((n) => n + 1)} />}
      {s && (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="font-semibold text-slate-800">{s.name || s.code}</div>
            <div className="text-[11px] text-slate-400">{s.code}{multiBrand && s.brand_name ? ` · ${s.brand_name}` : ""}</div>
            <div className="mt-1"><ToneChip tone={s.tone} size="xs">{s.stage_label}</ToneChip></div>
            <DateLine s={s} />
            <Steps step={s.step} />
          </div>
          {s.images.length === 0
            ? <EmptyState icon={<Icon name="photo" size={28} />} title="ยังไม่มีรูปในงานนี้" hint="เมื่อทีมแนบรูปงานออกแบบแล้ว จะขึ้นที่นี่" />
            : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {s.images.map((u, i) => (
                  <button key={u + i} type="button" onClick={() => setLb(i)} className="aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={withImageWidth(u, 400) ?? u} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          <ImageLightbox images={s.images.map((u) => ({ url: u, thumbUrl: withImageWidth(u, 160) }))} index={lb} onClose={() => setLb(-1)} onIndex={setLb} thumbnails={s.images.length > 1} />
        </>
      )}
    </div>
  );
}

export function SamplesSection({ data, head, call }: PortalSectionProps) {
  const d = data as ListData | null;
  const [openId, setOpenId] = useState<string | null>(null);
  const items = d?.items ?? [];
  const multiBrand = head.brands.length > 1;

  if (openId) return <SampleDetail id={openId} call={call} onBack={() => setOpenId(null)} multiBrand={multiBrand} />;

  if (d?.no_brand) {
    return <EmptyState icon={<Icon name="palette" size={28} />} title="ยังไม่ได้ผูกแบรนด์กับร้านนี้" hint="ทักแชตบอกทีมงาน เพื่อเปิดให้เห็นงานตัวอย่างของแบรนด์คุณ" />;
  }
  if (items.length === 0) {
    return <EmptyState icon={<Icon name="palette" size={28} />} title="ตอนนี้ไม่มีงานตัวอย่างที่ค้างอยู่" hint="เมื่อเริ่มออกแบบงานใหม่ให้คุณ จะขึ้นที่นี่พร้อมสถานะ" />;
  }

  const waiting = items.filter((s) => s.waiting_you).length;
  return (
    <div className="space-y-3">
      <div className="text-sm text-slate-500">
        ยังเปิดอยู่ <b className="text-slate-700">{items.length}</b> งาน{waiting ? <> · รอคุณตอบ <b className="text-amber-600">{waiting}</b></> : null}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {items.map((s) => <SampleCard key={s.id} s={s} multiBrand={multiBrand} onOpen={() => setOpenId(s.id)} />)}
      </div>
      <p className="text-[11px] text-slate-400 text-center">แตะการ์ดเพื่อดูรูปทั้งหมดของงาน</p>
    </div>
  );
}
