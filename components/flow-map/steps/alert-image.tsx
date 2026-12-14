"use client";
/**
 * รูปจากเอกสารในแจ้งเตือน (รอบ 3 · เจ้าของเลือก 2026-12-14: แบบ C รูปเล็กข้าง เป็นค่าเริ่มต้น · A/B เลือกต่อกฎ)
 *   ตั้งค่า = EvImgSpec (lib/doc-events) · หารูป/ส่ง = docImageKeys + deliver (lib/doc-events-server)
 *   ใช้ในป๊อปตั้งค่าแจ้งเตือน (alert-popup) เท่านั้น
 */
import { Choice, type ChoiceOption } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { EV_CHANNELS, EV_IMG_MODES, EV_IMG_SRCS, IMG_CHANNELS, defaultImg, imgSrcsOf, type EvChannel, type EvDoc, type EvImgMode, type EvImgSpec, type EvImgSrc } from "@/lib/doc-events";

/** value null = ยังไม่ตั้ง (แบบเดิม: รูปเล็กใน Discord ตามการ์ด) */
export function AlertImageSettings({ doc, value, onChange, channels }: { doc: EvDoc; value: EvImgSpec | null; onChange: (v: EvImgSpec | null) => void; channels: EvChannel[] }) {
  const t = useT();
  const v = value ?? defaultImg(doc);
  const set = (p: Partial<EvImgSpec>) => onChange({ ...v, ...p });
  const modeOpts: ChoiceOption<EvImgMode>[] = (Object.keys(EV_IMG_MODES) as EvImgMode[]).map((k) => ({ key: k, label: EV_IMG_MODES[k].th, label_en: EV_IMG_MODES[k].en, icon: EV_IMG_MODES[k].icon }));
  const srcOpts: ChoiceOption<EvImgSrc>[] = imgSrcsOf(doc).map((k) => ({ key: k, label: EV_IMG_SRCS[k].th, label_en: EV_IMG_SRCS[k].en }));
  const chOpts: ChoiceOption<EvChannel>[] = IMG_CHANNELS.filter((c) => channels.includes(c)).map((c) => ({ key: c, label: EV_CHANNELS[c].th, label_en: EV_CHANNELS[c].en, icon: EV_CHANNELS[c].icon }));
  const mode = value ? v.mode : "thumb";
  return (
    <div className="space-y-2">
      <Choice use="one" label={t("รูปจากเอกสาร", "Image from the document")} options={modeOpts} value={mode}
        onChange={(m) => set({ mode: m, max: m === "gallery" ? Math.max(2, v.max > 1 ? v.max : 4) : 1 })} />
      {!value && <div className="text-[11px] text-slate-400">{t("ยังไม่ได้ตั้ง = แบบเดิม (รูปเล็กใน Discord ตามการ์ด) · เลือกแบบด้านบนเพื่อแนบรูปทุกช่องทาง", "Not set = as before (small image in Discord per card) · pick a style above to attach images on every channel")}</div>}
      {value && v.mode !== "off" && (
        <>
          <Choice use="few" label={t("หารูปจาก (เรียงตามที่ติ๊ก)", "Find images from (in tick order)")} options={srcOpts} values={v.src} onChange={(s) => s.length && set({ src: s })} />
          {v.mode === "gallery" && (
            <Choice use="one" label={t("กี่รูป", "How many")} options={[2, 3, 4].map((n) => ({ key: String(n), label: String(n) }))} value={String(v.max)} onChange={(n) => set({ max: Number(n) })} />
          )}
          {chOpts.length > 0 && <Choice use="few" label={t("แนบในช่องทาง", "Attach on")} note={t("ในระบบ: ขึ้นรูปเมื่อกระดิ่งแบบใหม่เปิดใช้", "In-app: shows once the new bell is on")} options={chOpts} values={v.chs.filter((c) => channels.includes(c))} onChange={(c) => set({ chs: c })} />}
          <ToggleSwitch size="sm" on={v.round} onChange={(r) => set({ round: r })} label={t("มุมมน (อีเมล · ทีวี)", "Rounded corners (email · TV)")} />
        </>
      )}
      {value && <button type="button" onClick={() => onChange(null)} className="text-[11.5px] text-slate-500 hover:underline">{t("กลับไปแบบเดิม", "Back to the old style")}</button>}
    </div>
  );
}

/** แถบรูปตัวอย่าง (จากใบล่าสุด) ตามแบบที่ตั้ง */
export function AlertImageStrip({ keys, spec }: { keys?: string[]; spec: EvImgSpec | null }) {
  const t = useT();
  if (!spec || spec.mode === "off") return null;
  if (!keys?.length) return <div className="text-[11.5px] text-slate-400">{t("ใบตัวอย่างนี้ไม่มีรูป — ส่งจริงจะไม่มีรูป (ไม่ขึ้นช่องว่าง)", "This sample has no image — sending skips the image (no empty box)")}</div>;
  const size = spec.mode === "thumb" ? 64 : spec.mode === "gallery" ? 96 : 220;
  return (
    <div className="flex flex-wrap gap-1.5">
      {keys.map((k) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={k} src={r2ImageUrl(k, size * 2) ?? ""} alt="" width={size} height={size} className={`object-cover border border-slate-200 ${spec.round ? "rounded-lg" : ""}`} style={{ width: size, height: size }} />
      ))}
    </div>
  );
}
