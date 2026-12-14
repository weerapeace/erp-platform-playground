"use client";
/**
 * หน้าตาแจ้งเตือนในระบบ (รอบ 4) — ตั้งต่อกฎ: แอนิเมชันเข้า · สี · ไอคอน (รวมไอคอนขยับ) · เด้งมุมจอ · เสียง · ปุ่ม
 *   ค่า = EvAppSpec (lib/notif-style) · ตัวอย่าง = การ์ดจริงของกระดิ่ง (components/notification-bell/styled)
 *   ใช้ในป๊อปตั้งค่าแจ้งเตือน (alert-popup) เท่านั้น
 */
import { useState } from "react";
import { Choice, type ChoiceOption } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { IconField } from "@/components/icon/icon-field";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { StyledNotifCard, notifBeep } from "@/components/notification-bell/styled";
import { r2ImageUrl } from "@/lib/r2-image";
import { CHANNEL_CAPS } from "@/lib/msg-format";
import { IconText } from "@/components/discord-card-editor/icon-text-view";
import { DEFAULT_APP, NOTIF_ANIMS, NOTIF_BUTTONS, NOTIF_TONES, type EvAppSpec, type NotifAnim, type NotifButton, type NotifStyle, type NotifTone } from "@/lib/notif-style";
import type { Notification } from "@/app/api/notifications/route";

export function AlertAppLook({ value, onChange, showTv }: { value: EvAppSpec | null; onChange: (v: EvAppSpec | null) => void; showTv?: boolean }) {
  const t = useT();
  const v = value ?? DEFAULT_APP;
  const set = (p: Partial<EvAppSpec>) => onChange({ ...v, ...p });
  const animOpts: ChoiceOption<NotifAnim>[] = (Object.keys(NOTIF_ANIMS) as NotifAnim[]).map((k) => ({ key: k, label: NOTIF_ANIMS[k].th, label_en: NOTIF_ANIMS[k].en, icon: NOTIF_ANIMS[k].icon }));
  const toneOpts: ChoiceOption<NotifTone>[] = (Object.keys(NOTIF_TONES) as NotifTone[]).map((k) => ({ key: k, label: NOTIF_TONES[k].th, label_en: NOTIF_TONES[k].en, color: NOTIF_TONES[k].color }));
  const btnOpts: ChoiceOption<NotifButton>[] = (Object.keys(NOTIF_BUTTONS) as NotifButton[]).map((k) => ({ key: k, label: NOTIF_BUTTONS[k].th, label_en: NOTIF_BUTTONS[k].en, icon: NOTIF_BUTTONS[k].icon }));
  return (
    <div className="space-y-2">
      <div className="text-[12.5px] font-medium text-slate-700">{t("หน้าตาในระบบ (กระดิ่ง)", "In-app look (bell)")}{showTv ? t(" · แอนิเมชันใช้กับทีวีด้วย", " · animation also on TV") : ""}</div>
      {!value && <div className="text-[11px] text-slate-400">{t("ยังไม่ได้ตั้ง = สีตามทีวี · นิ่ง · ปุ่ม เปิด/รับทราบ/คัดลอก", "Not set = TV colour · still · open/got it/copy buttons")}</div>}
      <Choice use="one" label={t("แอนิเมชันตอนเข้า", "Entrance animation")} options={animOpts} value={v.anim} onChange={(a) => set({ anim: a })} />
      <Choice use="one" label={t("สีการ์ด", "Card colour")} options={toneOpts} value={v.tone} onChange={(x) => set({ tone: x })} />
      <div className="flex items-center gap-2 text-[12.5px]"><span className="text-slate-500">{t("ไอคอน (เลือกไอคอนขยับได้)", "Icon (animated ok)")}</span>
        <IconField value={v.icon ?? ""} onChange={(ic) => set({ icon: ic || undefined })} size="sm" undo={false} title={t("เลือกไอคอน", "Pick icon")} /></div>
      <Choice use="few" label={t("ปุ่มบนการ์ด", "Card buttons")} options={btnOpts} values={v.buttons} onChange={(b) => set({ buttons: b })} />
      <div className="flex flex-wrap gap-3">
        <ToggleSwitch size="sm" on={v.popup} onChange={(p) => set({ popup: p })} label={t("เด้งมุมจอ (ตอนเปิด ERP อยู่)", "Pop up in the corner (while ERP is open)")} />
        <ToggleSwitch size="sm" on={v.sound} onChange={(s) => set({ sound: s })} label={t("มีเสียง", "Sound")} />
      </div>
      {value && <button type="button" onClick={() => onChange(null)} className="text-[11.5px] text-slate-500 hover:underline">{t("กลับไปแบบเดิม", "Back to default")}</button>}
    </div>
  );
}

/** ตัวอย่างการ์ดในกระดิ่ง (การ์ดจริง) + ปุ่มเล่นแอนิเมชันซ้ำ */
export function AlertAppPreview({ title, text, font, look, imgs, imgMode, round, no, gif }: { gif?: string; title: string; text: string; font?: string; look: EvAppSpec | null; imgs?: string[]; imgMode?: NotifStyle["imgMode"]; round?: boolean; no?: string }) {
  const t = useT();
  const [k, setK] = useState(0);
  const v = look ?? DEFAULT_APP;
  const s: NotifStyle = { text, ...(font ? { font } : {}), ...(v.icon ? { icon: v.icon } : {}), anim: look ? v.anim : "none", tone: v.tone, ...(imgs?.length ? { images: imgs, round, imgMode } : {}), buttons: v.buttons, ...(no ? { copy: no } : {}), ...(gif ? { gif } : {}) };
  const n = { id: "preview", user_id: "", event_type: "flow_rule.fire", title, body: text, link_url: null, entity_type: null, entity_id: null, priority: "normal", read_at: null, created_at: new Date().toISOString(), pinned_at: null, snoozed_until: null, due_at: null } as Notification;
  return (
    <div className="space-y-1">
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white" key={k}><StyledNotifCard n={n} s={s} onOpen={() => undefined} onAck={() => undefined} /></div>
      <button type="button" onClick={() => { setK((x) => x + 1); if (v.sound) notifBeep(v.tone); }} className="text-[11.5px] text-slate-500 hover:underline inline-flex items-center gap-1"><Icon value="i:refresh" size={12} />{t("เล่นแอนิเมชัน/เสียงอีกครั้ง", "Replay animation/sound")}</button>
    </div>
  );
}

/** ตัวอย่างการ์ด LINE (รอบ 5 · หน้าตาใกล้ของจริง: หัวสีตามโทน · ข้อความแต่งเท่าที่ LINE ทำได้ · รูป · ปุ่ม) — ของจริงสร้างที่ lib/line-flex-msg */
export function LineCardPreview({ title, text, tone, no, imgs, imgMode, round }: { title: string; text: string; tone: NotifTone; no?: string; imgs?: string[]; imgMode?: NotifStyle["imgMode"]; round?: boolean }) {
  const t = useT();
  const c = NOTIF_TONES[tone].color;
  const list = imgs ?? [];
  const mode = imgMode ?? "thumb";
  const rc = round === false ? "" : "rounded-lg";
  // eslint-disable-next-line @next/next/no-img-element
  const img = (k: string, w: number, cls: string) => <img key={k} src={r2ImageUrl(k, w) ?? ""} alt="" className={`object-cover ${cls}`} />;
  return (
    <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="px-3 py-2.5 text-[13px] font-bold text-white" style={{ background: c }}>{title}</div>
      {mode !== "thumb" && list[0] && img(list[0], 600, "aspect-[20/13] w-full")}
      <div className="flex gap-2 p-3">
        <IconText text={text} caps={CHANNEL_CAPS.line} className="min-w-0 flex-1 text-[12.5px] text-slate-700" />
        {mode === "thumb" && list[0] && img(list[0], 160, `h-[72px] w-[72px] shrink-0 ${rc}`)}
      </div>
      {mode === "gallery" && list.length > 1 && <div className="flex gap-1 px-3 pb-2">{list.slice(1).map((k) => img(k, 200, "aspect-square min-w-0 flex-1"))}</div>}
      <div className="flex gap-2 px-3 pb-3">
        <span className="flex-1 rounded-md py-1.5 text-center text-[12px] font-medium text-white" style={{ background: c }}>{t("เปิดเอกสาร", "Open")}</span>
        {no && <span className="flex-1 truncate rounded-md bg-slate-100 py-1.5 text-center text-[12px] text-slate-700">{t("คัดลอก", "Copy")} {no}</span>}
      </div>
    </div>
  );
}
