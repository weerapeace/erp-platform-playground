"use client";

/** 🎉 เทมเพลตอยู่ในเทศกาลไหน (เจ้าของเลือกแบบ A + ข้อ 1, 2, 3, 5, 6 · 2027-01-02) — รายชื่อเทศกาลจากหน้าธีม · ใช้ทั้งเทมเพลตรูปและภาพขยับ */
import { useMemo, useRef, useState } from "react";
import type { ChoiceOption } from "@/components/choice";
import type { ContextMenuItem } from "@/components/context-menu";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { bkkToday, sortFestivals, themeWhen, withTemplate, type StudioTheme } from "@/lib/studio-themes";
import { studioWrite } from "../use-studio";

export const FEST_ALL = "all", FEST_NONE = "none";
export type Festivals = ReturnType<typeof useFestivals>;
export function useFestivals(themes: StudioTheme[], canEdit: boolean) {
  const t = useT(), toast = useToast(), [now, setNow] = useState<Record<string, string[]>>({});
  const list = useMemo(() => sortFestivals(themes.filter((x) => x.kind === "festival"), bkkToday()).map((x) => ({ ...x, template_codes: now[x.id] ?? x.template_codes })), [themes, now]);
  const live = useRef(list); live.current = list;
  const name = (x: StudioTheme) => t(x.name, x.name_en || x.name);
  const of = (code: string) => list.filter((x) => x.template_codes.includes(code));
  const put = async (id: string, code: string, on: boolean) => {
    const r = await studioWrite<{ data: StudioTheme }>(`/api/studio/themes/${id}/templates`, "PATCH", { code, on });
    setNow((m) => ({ ...m, [id]: r.data.template_codes }));
  };
  const toggle = async (x: StudioTheme, code: string, onFail: () => void) => {
    const was = live.current.find((y) => y.id === x.id)?.template_codes ?? [], on = !was.includes(code);
    setNow((m) => ({ ...m, [x.id]: withTemplate(was, code, on) }));
    try { await put(x.id, code, on); toast.undo(on ? t(`ใส่ใน "${name(x)}" แล้ว`, `Added to "${name(x)}"`) : t(`เอาออกจาก "${name(x)}" แล้ว`, `Removed from "${name(x)}"`), () => put(x.id, code, !on)); }
    catch (e) { setNow((m) => ({ ...m, [x.id]: was })); onFail(); toast.error((e as Error).message); }
  };
  /** รายการติ๊กในเมนูคลิกขวา · บันทึกไม่ผ่าน = ปิดเมนู (เครื่องหมายในเมนูจะไม่ค้างผิด) */
  const menu = (code: string, onFail: () => void): ContextMenuItem[] => !canEdit || !list.length ? [] : [
    { type: "section", key: "fest", label: t("ใส่ในเทศกาล", "Festivals") },
    ...list.map((x): ContextMenuItem => ({ type: "check", key: x.id, label: name(x), checked: x.template_codes.includes(code), onSelect: () => void toggle(x, code, onFail) })),
  ];
  const fits = (code: string, pick: string) => pick === FEST_ALL || (pick === FEST_NONE ? !of(code).length : !!list.find((x) => x.id === pick)?.template_codes.includes(code));
  /** ปุ่มกรอง: เทศกาลที่ใกล้ถึงอยู่ก่อน */
  const options = (codes: string[]): ChoiceOption[] => [
    { key: FEST_ALL, label: "ทุกเทศกาล", label_en: "All festivals" },
    ...list.map((x) => { const w = themeWhen(x, bkkToday()), th = w.when === "now" ? " · ช่วงนี้" : w.when === "soon" ? ` · อีก ${w.left} วัน` : "", en = w.when === "now" ? " · now" : w.when === "soon" ? ` · in ${w.left} days` : ""; return { key: x.id, label: x.name + th, label_en: (x.name_en || x.name) + en, count: codes.filter((c) => x.template_codes.includes(c)).length }; }),
    { key: FEST_NONE, label: "ยังไม่ใส่เทศกาล", label_en: "No festival", count: codes.filter((c) => !of(c).length).length },
  ];
  return { list, of, name, menu, fits, options };
}
