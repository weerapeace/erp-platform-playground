"use client";

/**
 * 🎨 ป๊อป "ภาพพื้นหลัง" (แอดมิน) — AI วาดหมู่บ้าน 3 แบบให้เลือก → เลือกแบบที่ใช้จริง → วาดช่วงแดดเย็น/กลางคืนของแบบนั้น
 *   สร้างทีละภาพผ่าน /api/flow-map/village/art (ศูนย์ AI คุมเปิด/ปิด/งบ) · ค่าใช้จ่ายโชว์ก่อนกด · ซ่อนภาพ = ลบแบบเก็บไว้ก่อน (กู้คืนได้)
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { ART_STYLES, VILLAGE_TIMES, VILLAGE_TIME_META, artFor, type ArtStyle, type VillageTime } from "@/lib/flow-village";
import { ART_STYLE_META, VILLAGE_ART_THB } from "@/lib/flow-village-art";
import type { VillageApi } from "./use-village";

export function VillageArtPanel({ open, onClose, api }: { open: boolean; onClose: () => void; api: VillageApi }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const { scene, artUrl } = api;
  const chosen = scene.art.chosen;
  const urlOf = (key: string) => artUrl[key] ?? `/api/r2-image?key=${encodeURIComponent(key)}`;

  const gen = async (style: ArtStyle, time: VillageTime) => {
    const k = `${style}-${time}`;
    setBusy((b) => ({ ...b, [k]: true }));
    try {
      const r = await apiFetch("/api/flow-map/village/art", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ style, time }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.error) throw new Error(j?.error || t("AI วาดภาพไม่สำเร็จ", "AI drawing failed"));
      toast.success(t(`วาด “${ART_STYLE_META[style].th} · ${VILLAGE_TIME_META[time].th}” เสร็จแล้ว`, "Done"));
      await api.reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("AI วาดภาพไม่สำเร็จ", "AI drawing failed")); }
    finally { setBusy((b) => ({ ...b, [k]: false })); }
  };
  const genAll = () => { for (const s of ART_STYLES) if (!artFor(scene, s, "day")) void gen(s, "day"); };
  const choose = (style: ArtStyle | undefined) => api.save({ ...scene, art: { ...scene.art, chosen: style } }, style ? t(`ใช้ภาพ “${ART_STYLE_META[style].th}” แล้ว`, "Background set") : t("กลับไปใช้ฉากวาดสำรอง", "Using the drawn backdrop"));
  const hide = (id: string, hidden: boolean) => api.save({ ...scene, art: { ...scene.art, items: scene.art.items.map((a) => (a.id === id ? { ...a, hidden: hidden || undefined } : a)) } }, hidden ? t("ซ่อนภาพแล้ว", "Image hidden") : t("กู้คืนภาพแล้ว", "Image restored"));
  const missingDays = ART_STYLES.filter((s) => !artFor(scene, s, "day")).length;
  const hidden = scene.art.items.filter((a) => a.hidden);

  return (
    <ERPModal open={open} onClose={onClose} title={t("ภาพพื้นหลังหมู่บ้าน", "Village background")} size="xl" defaultExpanded={false} storageKey="flow-village-art"
      description={t(`AI วาดฉาก (ไม่มีตัวละคร) แล้ววางบ้าน/นก/แมวทับ · ประมาณ ${VILLAGE_ART_THB} บาท/ภาพ ผ่านศูนย์ AI`, `AI paints the scenery (no characters); houses/birds sit on top · ~${VILLAGE_ART_THB} THB/image`)}>
      <div className="space-y-3 text-[13px]">
        {missingDays > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/50 px-3 py-2">
            <span className="flex-1 min-w-[200px] text-violet-800">{t(`ยังไม่มีภาพตัวเลือก ${missingDays} แบบ — วาดกลางวันก่อนให้เลือก แล้วค่อยวาดแดดเย็น/กลางคืนของแบบที่เลือก`, `${missingDays} options missing — paint daytime first, then dusk/night for the one you pick`)}</span>
            <button type="button" onClick={genAll} disabled={Object.values(busy).some(Boolean)} className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">
              <Icon value="i:sparkles" size={15} />{t(`วาดตัวเลือกที่ขาด (~${(missingDays * VILLAGE_ART_THB).toFixed(1)} บาท)`, `Paint missing (~${(missingDays * VILLAGE_ART_THB).toFixed(1)} THB)`)}
            </button>
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-3">
          {ART_STYLES.map((s) => {
            const day = artFor(scene, s, "day"), isChosen = chosen === s;
            return (
              <div key={s} className={`rounded-xl border p-2 ${isChosen ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200"}`}>
                <div className="aspect-[3/2] rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center">
                  {day ? <img src={urlOf(day.key)} alt={ART_STYLE_META[s].th} className="w-full h-full object-cover" loading="lazy" />
                    : busy[`${s}-day`] ? <span className="text-slate-500 text-[12px] animate-pulse">{t("AI กำลังวาด… (~30–60 วิ)", "Painting… (~30–60s)")}</span>
                    : <span className="text-slate-400 text-[12px]">{t("ยังไม่มีภาพ", "No image yet")}</span>}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="font-medium text-slate-800">{t(ART_STYLE_META[s].th, ART_STYLE_META[s].en)}</span>
                  {isChosen && <span className="text-[11px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">{t("ใช้อยู่", "In use")}</span>}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" disabled={!!busy[`${s}-day`]} onClick={() => void gen(s, "day")} className="h-8 px-2.5 text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50">
                    {day ? t(`วาดใหม่ (~${VILLAGE_ART_THB} บ.)`, `Repaint (~${VILLAGE_ART_THB})`) : t(`วาด (~${VILLAGE_ART_THB} บ.)`, `Paint (~${VILLAGE_ART_THB})`)}
                  </button>
                  {day && !isChosen && <button type="button" onClick={() => void choose(s)} className="h-8 px-2.5 text-[12px] rounded-lg bg-violet-600 text-white hover:bg-violet-700">{t("ใช้แบบนี้", "Use this")}</button>}
                  {day && <button type="button" onClick={() => void hide(day.id, true)} aria-label={t("ซ่อนภาพ", "Hide image")} title={t("ซ่อนภาพ (กู้คืนได้)", "Hide (restorable)")} className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-600"><Icon value="i:trash" size={13} /></button>}
                </div>
                {isChosen && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {VILLAGE_TIMES.filter((x) => x !== "day").map((tm) => {
                      const a = artFor(scene, s, tm), k = `${s}-${tm}`;
                      return (
                        <div key={tm} className="rounded-lg border border-slate-200 p-1">
                          <div className="aspect-[3/2] rounded overflow-hidden bg-slate-100 flex items-center justify-center text-[11px] text-slate-400">
                            {a ? <img src={urlOf(a.key)} alt={VILLAGE_TIME_META[tm].th} className="w-full h-full object-cover" loading="lazy" /> : busy[k] ? <span className="animate-pulse">{t("กำลังวาด…", "Painting…")}</span> : t("ใช้โทนทับแทน", "Tinted day image")}
                          </div>
                          <button type="button" disabled={!!busy[k]} onClick={() => void gen(s, tm)} className="mt-1 w-full h-7 text-[11.5px] rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-50">
                            {t(VILLAGE_TIME_META[tm].th, VILLAGE_TIME_META[tm].en)} · {a ? t("วาดใหม่", "Repaint") : t("วาด", "Paint")} (~{VILLAGE_ART_THB})
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-500">
          {chosen && <button type="button" onClick={() => void choose(undefined)} className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50">{t("เลิกใช้ภาพ AI (กลับไปฉากวาดสำรอง)", "Stop using AI art")}</button>}
          {hidden.length > 0 && (
            <details className="ml-auto">
              <summary className="cursor-pointer">{t(`ภาพที่ซ่อนไว้ ${hidden.length}`, `${hidden.length} hidden`)}</summary>
              <div className="mt-1 flex flex-wrap gap-2">
                {hidden.map((a) => (
                  <div key={a.id} className="w-32">
                    <img src={urlOf(a.key)} alt="" className="w-full aspect-[3/2] object-cover rounded" loading="lazy" />
                    <button type="button" onClick={() => void hide(a.id, false)} className="mt-0.5 w-full h-7 text-[11.5px] rounded border border-slate-200 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </ERPModal>
  );
}
