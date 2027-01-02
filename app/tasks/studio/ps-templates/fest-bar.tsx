"use client";

/** 🎉 แถบกรองเทศกาล + ป้ายเทศกาลบนการ์ด + ปุ่ม ⋯ — ใช้ทั้งเทมเพลตรูปและภาพขยับ (ข้อมูล: use-festivals.ts) */
import type { MouseEvent } from "react";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { Festivals } from "./use-festivals";

export function FestBar({ fest, codes, value, onChange }: { fest: Festivals; codes: string[]; value: string; onChange: (k: string) => void }) {
  if (!fest.list.length) return null;
  return <Choice use="one" collapseAt={9} value={value} onChange={onChange} options={fest.options(codes)} />;
}

export function FestTags({ fest, code }: { fest: Festivals; code: string }) {
  const of = fest.of(code);
  if (!of.length) return null;
  return <span className="mt-1 flex flex-wrap gap-1">{of.map((x) => (
    <span key={x.id} className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"><span aria-hidden className="h-2 w-2 rounded-full" style={{ background: x.colors.main }} />{fest.name(x)}</span>))}</span>;
}

export function MoreButton({ label, onOpen }: { label: string; onOpen: (e: MouseEvent) => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onOpen} title={t("ตัวเลือก", "Options")} aria-label={t(`ตัวเลือกของ ${label}`, `Options for ${label}`)}
      className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"><Icon value="i:dots-vertical" /></button>
  );
}
