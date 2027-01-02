"use client";

/** 📐 ขอขนาดเพิ่ม: กรอบเส้นประของขนาดที่ยังไม่มี (ข้างขนาดที่พร้อมใช้) + ป๊อปรายการที่ขอไว้ทุกเทมเพลต */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { EmptyState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { askCommand, askLabel, missingSizes, type AskRow } from "@/lib/studio-size-requests";
import type { PsdTemplate } from "@/lib/studio-psd-templates";
import type { SizeRequests } from "./use-size-requests";

const H = 84;
export function SizeAskFrames({ tpl, asks, small = false }: { tpl: PsdTemplate; asks: SizeRequests; /** ปุ่มเล็กแถวเดียว (อัลบั้ม) */ small?: boolean }) {
  const t = useT();
  if (!asks.canEdit) return null;
  return <>{missingSizes(tpl).map((s) => {
    const list = asks.of(tpl.code, s.key), wait = list.length > 0, mine = list.some((r) => r.mine);
    const tip = mine ? t(`ขอขนาด ${s.label} ไว้แล้ว กดเพื่อยกเลิก`, `${s.label} is requested. Press to cancel`) : wait ? t(`มีคนขอขนาด ${s.label} แล้ว กดเพื่อรับแจ้งด้วย`, `Someone requested ${s.label}. Press to be told too`) : t(`ขอให้ทำขนาด ${s.label}`, `Request size ${s.label}`);
    const act = { type: "button" as const, "aria-pressed": mine, "aria-label": tip, title: tip, disabled: asks.busy === `${tpl.code}|${s.key}`, onClick: () => asks.toggle(tpl.code, s.key) };
    if (small) return <button key={s.key} {...act} className={`inline-flex items-center gap-1 rounded-lg border border-dashed px-2 py-1 text-[12px] disabled:opacity-50 ${wait ? "border-amber-400 bg-amber-50 text-amber-800" : "border-slate-400 text-slate-600 hover:border-violet-400 hover:text-violet-700"}`}><Icon value={wait ? "i:clock" : "i:plus"} /> {wait ? t("รอทำ", "Waiting") : t("ขอ", "Request")} {s.label}</button>;
    return (
      <button key={s.key} {...act}
        className={`shrink-0 text-center text-[12px] disabled:opacity-50 ${wait ? "text-amber-800" : "text-slate-500 hover:text-violet-700"}`}>
        <span className={`mx-auto flex items-center justify-center rounded border border-dashed text-base ${wait ? "border-amber-400 bg-amber-50" : "border-slate-400 bg-white hover:border-violet-400"}`} style={{ height: H, width: Math.max(44, (H * s.w) / s.h) }}><Icon value={wait ? "i:clock" : "i:plus"} /></span>
        <span className="mt-1 block">{wait ? t("รอทำ", "Waiting") : t("ขอ", "Request")} {s.label}</span>
      </button>
    );
  })}</>;
}

export function SizeAskModal({ rows, asks, onOpen, onClose }: { rows: AskRow[]; asks: SizeRequests; onOpen: (code: string) => void; onClose: () => void }) {
  const t = useT(), toast = useToast(), cmd = askCommand(rows);
  const copy = async () => {
    try { await navigator.clipboard.writeText(cmd); toast.success(t("คัดลอกแล้ว เอาไปวางให้ Claude ได้เลย", "Copied. Paste it to Claude")); }
    catch { toast.error(t("คัดลอกไม่ได้ ลากเลือกข้อความในกรอบแล้วคัดลอกเอง", "Couldn't copy. Select the text in the box and copy it")); }
  };
  return (
    <ERPModal open onClose={onClose} size="md" defaultExpanded={false} storageKey="studio-size-requests" title={t("ขนาดที่ขอไว้", "Requested sizes")}>
      <div className="space-y-3">
        {asks.local && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800">{t("รายการนี้เก็บอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น คนอื่นยังไม่เห็น และยังไม่มีการแจ้งเตือน", "This list is kept in this browser only. Others can't see it and there are no notifications yet")}</p>}
        {!rows.length ? <EmptyState icon={<Icon name="image" />} title={t("ยังไม่มีขนาดที่ขอไว้", "No sizes requested")} hint={t("กดกรอบเส้นประใต้ภาพในเทมเพลต หรือคลิกขวาที่การ์ด", "Press a dashed frame under a template, or right-click a card")} /> : <>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{rows.map((r) => {
            const can = asks.canManage ? r.requests : r.requests.filter((x) => x.mine), who = [...new Set(r.requests.map((x) => x.by_name).filter(Boolean))].join(", ");
            return (
              <li key={r.key} className="flex items-center gap-2 px-3 py-2 text-sm">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(r.code)}>
                  <span className="block truncate text-slate-800 hover:text-violet-700">{t(r.name, r.name_en || r.name)}</span>
                  {who && <span className="block truncate text-[12px] text-slate-500">{t(`ขอโดย ${who}`, `Requested by ${who}`)}</span>}
                </button>
                <span className="shrink-0 font-medium text-slate-700">{askLabel(r.size_key)}</span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${r.state === "open" ? "bg-amber-100 text-amber-800" : "bg-violet-100 text-violet-800"}`}>{r.state === "open" ? t("รอทำ", "Waiting") : t("ทำแล้ว รออนุมัติ", "Made, needs approval")}</span>
                {asks.canEdit && !!can.length && <button type="button" disabled={!!asks.busy} aria-label={t("ยกเลิกคำขอ", "Cancel request")} title={t("ยกเลิกคำขอ", "Cancel request")} onClick={() => void asks.cancel(can)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-rose-600"><Icon name="trash" /></button>}
              </li>
            );
          })}</ul>
          {cmd && <div className="space-y-2">
            <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-[13px] text-slate-700">{cmd}</pre>
            <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700"><Icon value="i:copy" /> {t("คัดลอกคำสั่งให้ Claude", "Copy the instruction for Claude")}</button>
          </div>}
        </>}
      </div>
    </ERPModal>
  );
}
