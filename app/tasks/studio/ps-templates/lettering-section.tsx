"use client";

/** 🔤 ใส่ตัวหนังสือแต่งแทนหัวเรื่องของแบบ: เลือกจากคลัง → ปรับขนาด/ตำแหน่ง → ส่งไป Photoshop (หัวเรื่องเดิมถูกซ่อน ไม่ลบ) */
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { RangeInput } from "@/components/range-input";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import { r2ImageUrl } from "@/lib/r2-image";
import { NO_ADJUST, isReady, type Edge } from "@/lib/studio-lettering";
import { elementUrl } from "@/lib/studio-tpl-elements";
import { LetteringCard } from "../lettering/lettering-card";
import { useLetterings } from "../lettering/use-letterings";
import type { Legibility } from "@/lib/studio-legibility";
import { Choice } from "@/components/choice";
import { BTN, adjustFor, draftLettering, type DraftLettering } from "./detail-parts";
import { LegibleHint } from "./legible-hint";

export function LetteringSection({ value, size, usable, look = null, album = false, onChange, onWords }: { /** ไปแก้คำและสไตล์ที่แท็บ Typography (มีแล้วไม่ต้องเปิดป๊อปเลือก) */ onWords?: () => void; /** ขนาดที่กำลังปรับ (ตำแหน่งแยกแต่ละขนาด) */ size: string; look?: Legibility | null; /** อัลบั้ม: ใส่แผ่นปก อยู่ชั้นตัวหนังสือเสมอ */ album?: boolean; value: DraftLettering | null; /** ขนาดนี้มีหัวเรื่องให้แทนไหม */ usable: boolean; onChange: (v: DraftLettering | null) => void }) {
  const t = useT(), toast = useToast();
  const [open, setOpen] = useState(false);
  const adj = value ? adjustFor(value, size) : NO_ADJUST, moved = JSON.stringify(adj) !== JSON.stringify(NO_ADJUST);
  const put = (p: Partial<typeof adj>) => value && onChange({ ...value, by: { ...value.by, [size]: { ...adj, ...p } } });
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium text-slate-700">{album ? t("ตัวหนังสือแต่งแทนหัวเรื่องหน้าปก", "Lettering instead of the cover headline") : t("ตัวหนังสือแต่งแทนหัวเรื่อง", "Lettering instead of the headline")}</span>
        {value && <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={(value.key.startsWith("type:") ? elementUrl(value.key, 200) : r2ImageUrl(value.key, 200)) || undefined} alt="" className="h-9 max-w-28 rounded bg-slate-700 object-contain p-1" />
          <span className="min-w-0 truncate text-[13px] text-slate-700">{value.label}</span>
        </>}
        <span className="ml-auto flex gap-2">
          <button type="button" className={BTN} disabled={!usable} onClick={() => (onWords ? onWords() : setOpen(true))}><Icon name="typography" /> {value ? onWords ? t("แก้คำและสไตล์", "Edit words and style") : t("เปลี่ยน", "Change") : t("เลือกตัวหนังสือ", "Pick lettering")}</button>
          {value && <button type="button" className={BTN} onClick={() => { onChange(null); toast.undo(t("กลับไปใช้หัวเรื่องของแบบแล้ว", "Back to the design's own headline"), () => onChange(value)); }}>{t("เอาออก", "Remove")}</button>}
        </span>
      </div>
      {value && !usable && <p className="text-[12px] text-amber-700">{t("ขนาดนี้ไม่มีหัวเรื่องให้แทน ตัวหนังสือแต่งจะไม่ถูกใส่", "This size has no headline to replace, so the lettering won't be used")}</p>}
      {value && usable && <LegibleHint look={look} value={value} size={size} onChange={onChange} />}
      {value && usable && <>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-4 gap-y-2">
          <RangeInput label={t("ขนาด", "Size")} unit="%" min={30} max={400} defaultValue={100} value={adj.size} onChange={(size) => put({ size })} />
          <RangeInput label={t("ซ้าย – ขวา", "Left – right")} unit="%" min={-60} max={60} hardMin={-100} hardMax={100} defaultValue={0} value={adj.x} onChange={(x) => put({ x })} />
          <RangeInput label={t("ขึ้น – ลง", "Up – down")} unit="%" min={-60} max={60} hardMin={-100} hardMax={100} defaultValue={0} value={adj.y} onChange={(y) => put({ y })} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-600">
          <span className="inline-flex items-center gap-2">{t("ขอบ", "Outline")}<Choice use="one" value={adj.edge ?? "none"} onChange={(k) => put({ edge: k === "none" ? null : (k as Edge) })} options={[{ key: "none", label: "ไม่มี", label_en: "None" }, { key: "light", label: "อ่อน", label_en: "Light" }, { key: "dark", label: "เข้ม", label_en: "Dark" }]} /></span>
          {!album && <ToggleSwitch on={adj.front} onChange={(front) => put({ front })} label={t("อยู่หน้ารูป", "In front of the photo")} />}
          {moved && <button type="button" className="text-[12px] text-slate-500 hover:text-violet-700" onClick={() => put(NO_ADJUST)}>{t("กลับตำแหน่งเดิม", "Reset position")}</button>}
          <span className="text-[12px] text-slate-500">{onWords ? t("ใน Photoshop ขยับและย่อได้", "In Photoshop you can move and resize it") : t("แก้คำที่หน้าตัวหนังสือแต่ง ใน Photoshop ขยับและย่อได้", "Change the words on the Lettering page. In Photoshop you can move and resize it")}</span>
        </div>
      </>}
      {open && <LetteringPicker active={value?.id ?? null} onClose={() => setOpen(false)} onPick={(x) => { onChange({ ...x, by: value?.by ?? {} }); setOpen(false); }} />}
    </div>
  );
}

export function LetteringPicker({ active, onClose, onPick }: { active: string | null; onClose: () => void; onPick: (x: DraftLettering) => void }) {
  const t = useT(), api = useLetterings(), rows = api.rows.filter(isReady);
  return (
    <ERPModal open onClose={onClose} size="lg" storageKey="studio-lettering-pick" title={t("เลือกตัวหนังสือแต่ง", "Pick lettering")}
      footer={<Link href="/tasks/studio/lettering" className={BTN}><Icon name="plus" /> {t("ทำตัวหนังสือใหม่", "Make new lettering")}</Link>}>
      {api.loading ? <LoadingState variant="cards" rows={4} /> : api.error ? <ErrorState title={t("โหลดตัวหนังสือไม่สำเร็จ", "Couldn't load the lettering")} hint={api.error} onRetry={() => void api.reload()} />
        : !rows.length ? <EmptyState icon={<Icon name="typography" />} title={t("ยังไม่มีตัวหนังสือที่พร้อมใช้", "No lettering is ready yet")} hint={t("กด \"ทำตัวหนังสือใหม่\" แล้วเก็บไว้ จะขึ้นที่นี่", "Press \"Make new lettering\" and save it. It will show up here")} />
        : <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">{rows.map((x) => <LetteringCard key={x.id} x={x} active={x.id === active} onPick={() => onPick(draftLettering(x))} badge={x.kind === "ai" ? t("คำเด่น AI", "AI hero words") : t("พิมพ์เอง", "Typed")} />)}</ul>}
    </ERPModal>
  );
}
