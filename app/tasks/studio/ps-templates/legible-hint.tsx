"use client";

/** 👁 เตือนเมื่อตัวหนังสือแต่งจมกับพื้นหลัง + ปุ่มแก้ให้กดครั้งเดียว (ใส่ขอบ · ทำสีใหม่ให้อ่านออก) */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { letteringWords, type Lettering } from "@/lib/studio-lettering";
import { colorFor, edgeFor, type Legibility } from "@/lib/studio-legibility";
import { studioWrite } from "../use-studio";
import { sendLettering, useSafeUndo } from "../lettering/use-letterings";
import { typeKey, typeOf } from "@/lib/studio-type-art";
import { drawType } from "./type-art";
import { BTN, adjustFor, draftLettering, type DraftLettering } from "./detail-parts";

export function LegibleHint({ look, value, size, onChange }: { look: Legibility | null; value: DraftLettering; size: string; onChange: (v: DraftLettering) => void }) {
  const t = useT(), toast = useToast(), undo = useSafeUndo(), [busy, setBusy] = useState(false);
  if (!look?.hard) return null;
  const color = colorFor(look);
  const edge = () => { onChange({ ...value, by: { ...value.by, [size]: { ...adjustFor(value, size), edge: edgeFor(look) } } }); toast.undo(t("ใส่ขอบให้แล้ว", "Outline added"), () => onChange(value)); };
  /** ตัวหนังสือเป็นรูป จึงวาดชุดใหม่ด้วยสีใหม่แล้วเก็บเข้าชุดที่เก็บไว้ (มีชุดนี้อยู่แล้ว = ใช้ชุดเดิม) ชุดเก่าไม่เปลี่ยน */
  const recolor = async () => {
    setBusy(true);
    try {
      // ยังเป็นคำในร่าง = วาดสีใหม่ในเครื่องได้เลย ไม่ต้องเก็บชุดใหม่
      const live = typeOf(value.key);
      if (live) { const key = typeKey({ ...live, color: color.value }), z = await drawType(key); onChange({ ...value, key, ...z }); toast.undo(t(`เปลี่ยนเป็นสี${color.th}แล้ว`, `Now ${color.en.toLowerCase()}`), () => onChange(value)); return; }
      const j = await (await apiFetch("/api/studio/letterings")).json() as { data?: Lettering[]; error?: string | null }, x = j.data?.find((y) => y.id === value.id);
      if (!x) throw new Error(t("ไม่พบตัวหนังสือชุดนี้แล้ว ลองใส่ขอบแทน", "This lettering is no longer there. Try the outline instead"));
      const had = j.data?.find((y) => y.kind === "typed" && y.line1 === x.line1 && y.line2 === x.line2 && y.style_key === x.style_key && y.decor === x.decor && y.color === color.value);
      let to = had;
      if (!to) {
        const { drawLettering, fitWidth, loadLetteringFonts, pngBlob } = await import("../lettering/lettering-render"), d = { line1: x.line1, line2: x.line2, style_key: x.style_key ?? "brush", color: color.value, decor: x.decor };
        const c = (await loadLetteringFonts(d)) ? drawLettering(d) : null;
        if (!c) throw new Error(t("โหลดฟอนต์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the fonts. Try again"));
        to = (await sendLettering<Lettering[]>("/api/studio/letterings", "POST", await pngBlob(fitWidth(c)), { kind: "typed", ...d, decor: d.decor ?? "" }))[0];
      }
      const made = had ? null : to;
      onChange({ ...draftLettering(to), by: value.by });
      undo(t(`เปลี่ยน "${letteringWords(x)}" เป็นสี${color.th}แล้ว`, `"${letteringWords(x)}" is now ${color.en.toLowerCase()}`), async () => { onChange(value); if (made) await studioWrite(`/api/studio/letterings/${made.id}`, "DELETE"); });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[13px] text-amber-900">
      <span className="min-w-0 flex-1 basis-48"><Icon name="warning" /> {t("ตัวหนังสือจมกับพื้นตรงนี้ อ่านยากบนมือถือ", "The lettering blends into the background here and is hard to read on a phone")}</span>
      <button type="button" className={BTN} disabled={busy} onClick={edge}>{t("ใส่ขอบให้ชัด", "Add an outline")}</button>
      {value.typed && <button type="button" className={BTN} disabled={busy} onClick={() => void recolor()}><span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: color.hex }} />{busy ? t("กำลังเปลี่ยนสี…", "Recolouring…") : t(`เปลี่ยนเป็นสี${color.th}`, `Make it ${color.en.toLowerCase()}`)}</button>}
    </div>
  );
}
