"use client";
/**
 * ชิ้นตั้งต้น (วาดไว้ในโค้ดตั้งแต่แรก · public/avatar) ในคลังชิ้นส่วน — ของกลาง avatar-maker
 *   builtinCards()  = รายการการ์ดชิ้นตั้งต้นตามหมวด/เพศ (ไม่รวมช่อง "ไม่ใส่")
 *   BuiltinDetail   = ป๊อปดูอย่างเดียว: ชื่อ · หมวด · เพศ · จำนวนคนที่ใส่อยู่ (แอดมิน)
 *                     แอดมิน: ซ่อน / แสดง (china_app_settings avatar.hidden_builtin · ลงประวัติ · ย้อนได้)
 *                             คัดลอกไปแก้ (สร้างแถวในคลังจากรูปชิ้นนี้ → เปิดป๊อปแก้ต่อ) · ไม่มีลบ
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import {
  AVATAR_GENDERED, avatarBuiltins, avatarOptionSrc, builtinKey, setAvatarHiddenBuiltins,
  type AvatarCategory, type AvatarGender, type AvatarPartRow,
} from "@/lib/avatar-parts";
import { AvatarPartThumb } from "./index";
import { CATS, callParts, cfgWith, useCatLabel } from "./parts-common";

export type BuiltinCard = { cat: AvatarCategory; id: string; g: AvatarGender | null; th: string; en: string; hidden: boolean };

/** การ์ดชิ้นตั้งต้น · หมวดเฉพาะเพศ = แยกการ์ดต่อเพศ · gf = กรองเพศ (null = ทุกเพศ) */
export function builtinCards(cats: AvatarCategory[], gf: AvatarGender | null, hidden: readonly string[]): BuiltinCard[] {
  const hid = new Set(hidden); const out: BuiltinCard[] = [];
  for (const cat of cats) {
    if (!AVATAR_GENDERED[cat]) {
      for (const o of avatarBuiltins(cat, "f")) out.push({ cat, id: o.id, g: null, th: o.th, en: o.en, hidden: hid.has(builtinKey(cat, o.id)) });
      continue;
    }
    for (const g of gf ? [gf] : (["f", "m"] as const)) {
      for (const o of avatarBuiltins(cat, g)) {
        if (out.some((x) => x.cat === cat && x.id === o.id)) continue;   // id เดียวกันทั้งสองเพศ = การ์ดเดียว
        out.push({ cat, id: o.id, g, th: o.th, en: o.en, hidden: hid.has(builtinKey(cat, o.id)) });
      }
    }
  }
  return out;
}

export function BuiltinDetail({ card, canManage, onClose, onChanged, onDuplicated }: {
  card: BuiltinCard | null; canManage: boolean; onClose: () => void;
  /** ซ่อน/แสดงแล้ว (โหลดคลังใหม่) */ onChanged: () => void;
  /** คัดลอกเสร็จ → เปิดป๊อปแก้แถวใหม่ */ onDuplicated: (row: AvatarPartRow) => void;
}) {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel();
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const key = card ? builtinKey(card.cat, card.id) : "";
  useEffect(() => {
    setCount(null);
    if (!card || !canManage) return;
    let live = true;
    apiFetch(`/api/avatar-parts?usage=${encodeURIComponent(key)}`).then((r) => r.json()).then((j) => { if (live && typeof j?.data?.count === "number") setCount(j.data.count); }).catch(() => {});
    return () => { live = false; };
  }, [card, canManage, key]);
  if (!card) return null;
  const g: AvatarGender = card.g ?? "f";
  const name = t(card.th, card.en || card.th);

  const setHidden = async (hide: boolean, quiet = false) => {
    const r = (await callParts("PATCH", { action: "builtin_hide", key, hidden: hide })) as unknown as { hidden?: string[] } | null;
    if (Array.isArray(r?.hidden)) setAvatarHiddenBuiltins(r.hidden);
    onChanged();
    if (!quiet) toast.undo(hide ? t("ซ่อนแล้ว · ตัวแต่งไม่โชว์ชิ้นนี้ (คนที่ใส่อยู่ยังใส่ได้)", "Hidden. The avatar maker no longer offers it (people wearing it keep it).") : t("แสดงแล้ว · ตัวแต่งโชว์ชิ้นนี้อีกครั้ง", "Shown. The avatar maker offers it again."),
      async () => { await setHidden(!hide, true); });
  };
  const toggle = async () => {
    setBusy(true);
    try { await setHidden(!card.hidden); onClose(); }
    catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const duplicate = async () => {
    const src = avatarOptionSrc(card.cat, g, card.id);
    if (!src) return;
    setBusy(true);
    try {
      const blob = await fetch(src).then((r) => { if (!r.ok) throw new Error(t("โหลดรูปชิ้นนี้ไม่สำเร็จ", "Couldn't load this part's image")); return r.blob(); });
      const file = new File([blob], `${card.id}.png`, { type: "image/png" });
      const fd = new FormData();
      fd.append("category", card.cat); fd.append("gender_set", "1"); fd.append("gender", card.g ?? "both");
      fd.append("name_th", `${card.th} (สำเนา)`); fd.append("name_en", `${card.en || card.th} (copy)`);
      fd.append("file", file); fd.append("source", file);
      const row = await callParts("POST", fd) as AvatarPartRow;
      toast.success(t("คัดลอกแล้ว · แก้ต่อแล้วกดอนุมัติ ถึงจะใช้ได้", "Copied. Edit it, then approve it to make it available."));
      onClose(); onDuplicated(row);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-3 border-b border-slate-100 py-1.5 text-sm last:border-0"><span className="text-slate-500">{k}</span><span className="text-right font-medium text-slate-800">{v}</span></div>;
  return (
    <ERPModal open onClose={onClose} title={name} size="md"
      footer={canManage ? (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => void duplicate()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-4 text-sm hover:bg-slate-50 disabled:opacity-50"><Icon name="copy" /> {t("คัดลอกไปแก้", "Duplicate to edit")}</button>
          <button type="button" disabled={busy} onClick={() => void toggle()} className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50 ${card.hidden ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-700 hover:bg-slate-800"}`}>
            <Icon name={card.hidden ? "eye" : "eye-off"} /> {card.hidden ? t("แสดง", "Show") : t("ซ่อน", "Hide")}
          </button>
        </div>
      ) : undefined}>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <AvatarPartThumb config={cfgWith(card.cat, g, card.id, [])} cat={card.cat} size={180} />
        <div className="w-full min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap gap-1">
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{t("ตั้งต้น", "Built-in")}</span>
            {card.hidden && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{t("ซ่อนอยู่", "Hidden")}</span>}
          </div>
          {row(t("ชื่อไทย", "Thai name"), card.th)}
          {row(t("ชื่ออังกฤษ", "English name"), card.en || "-")}
          {row(t("หมวด", "Category"), catLabel(card.cat))}
          {row(t("เพศ", "Gender"), card.g === "f" ? t("ผู้หญิง", "Female") : card.g === "m" ? t("ผู้ชาย", "Male") : t("ทั้งสองเพศ", "Both"))}
          {canManage && row(t("คนที่ใส่อยู่", "People wearing it"), count == null ? "…" : t(`${count} คน`, `${count}`))}
          <p className="mt-2 text-[11px] text-slate-500">{canManage
            ? t("ชิ้นตั้งต้นลบไม่ได้ · ซ่อน = ตัวแต่งไม่โชว์ให้เลือก แต่คนที่ใส่อยู่ยังใส่ต่อได้ · อยากเปลี่ยนสี/โซน/ตำแหน่ง ให้คัดลอกไปแก้", "Built-in parts can't be deleted. Hide removes it from the avatar maker, but people wearing it keep it. To recolour, zone or re-place it, duplicate it.")
            : t("ชิ้นตั้งต้นของระบบ · ทุกคนเลือกใช้ได้", "A built-in part everyone can use.")}</p>
        </div>
      </div>
    </ERPModal>
  );
}
