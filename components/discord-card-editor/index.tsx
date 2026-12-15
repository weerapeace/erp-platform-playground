"use client";
/**
 * 💬 ตัวแก้การ์ด Discord (ของกลาง · เจ้าของเลือก 2026-12-13 ข้อ 1-4 · A · B · C · E · F1 · G)
 *   ใช้กับทุกที่ที่ส่ง Discord: ป๊อปตั้งค่าแจ้งเตือน (components/flow-map/steps/alert-popup) · ต่อไป: ระบบอัตโนมัติ · รายงาน
 *   ตั้งได้: แบบการ์ด (บรรทัดสั้น / การ์ด / การ์ด + ตาราง) · สีแถบข้าง (ตามสถานะ / เลือกเอง) · รูปจากเอกสาร · ช่อง ชื่อ/ค่า · ปุ่ม
 *   ปุ่ม: เปิดเอกสาร · PDF/พิมพ์ · ยืนยัน (เปลี่ยนสถานะผ่านประตูเดิม · คนผูก Discord + มีสิทธิ์เท่านั้น) · รับทราบ · ตอบกลับ
 *   DiscordCardPreview = ตัวอย่างหน้าตาแบบ Discord สด (ไอคอนเส้นสีเทา · ตัวหนา · เส้นคั่น · รูป · ปุ่ม)
 *   ค่าที่ได้ = DiscordCardSpec (lib/discord-card) · ตัวส่ง lib/doc-events-server · ตัวรับปุ่ม lib/discord-card-actions-server
 *   ช่องพิมพ์ที่มีไอคอนจริง = ./icon-text (IconTextBox) · doc: docs/discord-card-editor.md
 */
import { Choice, ChoiceLabel, type ChoiceOption } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EV_DOCS, EV_TONES, evVarName, fieldIcon, type EvDoc, type EvTone } from "@/lib/doc-events";
import { CARD_BUTTONS, CARD_BUTTON_KEYS, CARD_LAYOUTS, CARD_LIMITS, cardColor, confirmTargets, type CardButton, type CardField, type CardLayout, type DiscordCardSpec } from "@/lib/discord-card";
import { IconText, IconTextBox } from "./icon-text";
import { CHANNEL_CAPS } from "@/lib/msg-format";

export { IconTextBox, IconText, MsgIconPanel, useMsgFontLink } from "./icon-text";

export type CardPreviewData = { title: string; body: string; fields: CardField[]; image?: string | null; status?: string | null; print?: string | null };

/** buttons = ปุ่มที่ใช้ได้ในที่นี้ (ไม่ส่ง = ทุกปุ่ม · แจ้งเตือนที่ไม่ผูกเอกสาร = ["open"]) */
export function DiscordCardEditor({ value, onChange, doc, vars = [], buttons }: { value: DiscordCardSpec; onChange: (v: DiscordCardSpec) => void; doc: EvDoc; vars?: { key: string; th: string; en: string }[]; buttons?: CardButton[] }) {
  const t = useT();
  const set = (p: Partial<DiscordCardSpec>) => onChange({ ...value, ...p });
  const d = EV_DOCS[doc];
  const targets = confirmTargets(doc);
  const layoutOpts: ChoiceOption<CardLayout>[] = (Object.keys(CARD_LAYOUTS) as CardLayout[]).map((k) => ({ key: k, label: CARD_LAYOUTS[k].th, label_en: CARD_LAYOUTS[k].en, icon: CARD_LAYOUTS[k].icon }));
  const btnOpts: ChoiceOption<CardButton>[] = CARD_BUTTON_KEYS.filter((k) => !buttons || buttons.includes(k)).map((k) => ({
    key: k, label: CARD_BUTTONS[k].th, label_en: CARD_BUTTONS[k].en, icon: CARD_BUTTONS[k].icon,
    disabled: (k === "confirm" && !targets.length) || (k === "pdf" && !d.print),
    title: k === "confirm" && !targets.length ? t("เอกสารชนิดนี้ยังไม่มีประตูเปลี่ยนสถานะ", "This document type has no status gate yet") : k === "pdf" && !d.print ? t("เอกสารชนิดนี้ไม่มีหน้าพิมพ์", "No print page for this document") : undefined,
  }));
  const fields = value.fields;
  const setField = (i: number, p: Partial<CardField>) => set({ fields: fields.map((f, j) => (j === i ? { ...f, ...p } : f)) });
  const move = (i: number, by: number) => { const j = i + by; if (j < 0 || j >= fields.length) return; const n = [...fields]; [n[i], n[j]] = [n[j], n[i]]; set({ fields: n }); };
  const docFields = Object.entries(d.fields).filter(([c]) => c !== "status");
  const sel = "h-8 px-2 rounded-lg border border-slate-200 bg-white text-[12.5px]";
  return (
    <div className="space-y-3">
      <Choice use="one" label={t("แบบการ์ด", "Card style")} options={layoutOpts} value={value.layout} onChange={(layout) => set({ layout })} collapseAt={false} />
      <div className="flex flex-wrap items-center gap-1.5">
        <ChoiceLabel>{t("แถบสีข้าง", "Side colour")}</ChoiceLabel>
        <button type="button" onClick={() => set({ color: "status" })} className={`h-7 px-2.5 rounded-full border text-[11.5px] ${value.color === "status" ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200"}`}>{t("ตามสถานะ", "By status")}</button>
        {(Object.keys(EV_TONES) as EvTone[]).map((k) => <button key={k} type="button" onClick={() => set({ color: k })} title={t(EV_TONES[k].th, EV_TONES[k].en)} aria-label={t(EV_TONES[k].th, EV_TONES[k].en)} className={`h-7 w-7 rounded-full border-2 ${value.color === k ? "border-slate-800" : "border-transparent"}`} style={{ background: EV_TONES[k].color }} />)}
      </div>
      {value.layout !== "line" && (
        <ToggleSwitch size="sm" on={value.image && !!d.img} disabled={!d.img} onChange={(image) => set({ image })}
          label={<span className="text-[12.5px]">{d.img ? t("รูปจากเอกสาร (ไม่มีรูป = ไม่มีกล่องรูป)", "Image from the document (none = no image box)") : t("เอกสารชนิดนี้ไม่มีรูป", "This document type has no image")}</span>} />
      )}
      {value.layout !== "line" && (
        <div className="space-y-1.5">
          <ChoiceLabel note={value.layout === "table" ? t("เรียงเป็นตาราง 3 คอลัมน์", "laid out as a 3-column table") : t("เรียงลงมา", "stacked")}>{t("ช่องข้อมูล (ชื่อ / ค่า)", "Fields (name / value)")}</ChoiceLabel>
          {fields.map((f, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] gap-1.5 items-start">
              <input value={f.name} maxLength={CARD_LIMITS.name} onChange={(e) => setField(i, { name: e.target.value })} placeholder={t("ชื่อ เช่น ลูกค้า", "Name e.g. Customer")} className={`${sel} min-w-0 mt-[33px] sm:mt-[33px]`} />
              <IconTextBox single value={f.value} onChange={(v) => setField(i, { value: v.slice(0, CARD_LIMITS.value) })} vars={vars} placeholder={t("ค่า เช่น {ลูกค้า}", "Value e.g. {ลูกค้า}")} ariaLabel={t("ค่า", "Value")} />
              <div className="flex flex-col pt-[33px]">
                <div className="flex">
                  <button type="button" aria-label={t("ขึ้น", "Up")} onClick={() => move(i, -1)} disabled={i === 0} className="h-7 w-6 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-up" size={13} /></button>
                  <button type="button" aria-label={t("ลง", "Down")} onClick={() => move(i, 1)} disabled={i === fields.length - 1} className="h-7 w-6 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-down" size={13} /></button>
                  <button type="button" aria-label={t("ลบช่อง", "Remove field")} onClick={() => set({ fields: fields.filter((_, j) => j !== i) })} className="h-7 w-6 inline-flex items-center justify-center text-slate-400 hover:text-rose-600"><Icon value="i:x" size={12} /></button>
                </div>
              </div>
            </div>
          ))}
          {fields.length < CARD_LIMITS.fields && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11.5px] text-slate-500">{t("+ เพิ่มช่อง:", "+ Add field:")}</span>
              {docFields.map(([c, f]) => [c, f, evVarName(f)] as const).filter(([, , n]) => !fields.some((x) => x.value.includes(`{${n.th}}`))).slice(0, 10).map(([c, f, n]) => (
                <button key={c} type="button" onClick={() => set({ fields: [...fields, { name: n.th, value: `{i:${fieldIcon(c, f)}} {${n.th}}` }] })} className="h-6 px-2 rounded-md bg-slate-100 text-[11.5px] hover:bg-amber-100">{t(n.th, n.en)}</button>
              ))}
              <button type="button" onClick={() => set({ fields: [...fields, { name: "", value: "" }] })} className="h-6 px-2 rounded-md border border-dashed border-slate-300 text-[11.5px] hover:bg-slate-50">{t("ช่องว่าง", "Blank")}</button>
            </div>
          )}
        </div>
      )}
      <Choice use="few" label={t("ปุ่มในการ์ด", "Buttons")} note={t("สูงสุด 5 ปุ่ม", "up to 5")} options={btnOpts} values={value.buttons}
        onChange={(v) => set({ buttons: CARD_BUTTON_KEYS.filter((k) => v.includes(k)), ...(v.includes("confirm") && !value.confirm_to && targets[0] ? { confirm_to: targets[0].status } : {}) })} />
      {value.buttons.includes("confirm") && targets.length > 0 && (
        <div className="rounded-lg bg-emerald-50/60 border border-emerald-100 p-2 space-y-1">
          <label className="flex flex-wrap items-center gap-2 text-[12.5px]">{t("กดยืนยันแล้วเปลี่ยนเป็น", "Confirm changes status to")}
            <select value={value.confirm_to ?? ""} onChange={(e) => set({ confirm_to: e.target.value })} className={sel}>
              {targets.map((x) => <option key={x.status} value={x.status}>{t(x.th, x.en)}</option>)}
            </select></label>
          <div className="text-[11.5px] text-slate-500">{t("กดได้เฉพาะคนที่ผูกบัญชี Discord กับ ERP แล้ว และมีสิทธิ์เปลี่ยนสถานะเอกสารนี้ · ผ่านประตูสถานะเดิม · ลงประวัติทุกครั้ง", "Only people who linked Discord to the ERP and have permission · goes through the normal status gate · always logged")}</div>
          {(() => { const n = targets.find((x) => x.status === value.confirm_to)?.note; return n ? <div className="text-[11.5px] text-amber-700">{t(n.th, n.en)}</div> : null; })()}
        </div>
      )}
    </div>
  );
}

/** หน้าตาแบบ Discord (ตัวอย่างสด) — title/body/fields ต้องแทนตัวแปรแล้ว (ยังมีโทเคนไอคอนได้) */
export function DiscordCardPreview({ spec, data, doc, ruleName }: { spec: DiscordCardSpec; data: CardPreviewData | null; doc: EvDoc; ruleName?: string }) {
  const t = useT();
  if (!data) return <div className="rounded-lg bg-[#313338] p-3 text-[12px] text-slate-400">{t("ยังไม่มีเอกสารตัวอย่าง", "No sample document yet")}</div>;
  const color = cardColor(spec, data.status);
  const targets = confirmTargets(doc);
  const btns = spec.buttons.filter((b) => (b === "pdf" ? !!data.print : true));
  const btnCls = (b: CardButton) => b === "confirm" ? "bg-[#248046] text-white" : b === "reply" ? "bg-[#5865f2] text-white" : "bg-[#4e5058] text-white";
  const btnLabel = (b: CardButton) => b === "confirm" ? `${t("ยืนยัน", "Confirm")} → ${(() => { const x = targets.find((y) => y.status === spec.confirm_to); return x ? t(x.th, x.en) : ""; })()}` : t(CARD_BUTTONS[b].th, CARD_BUTTONS[b].en);
  const buttons = btns.length > 0 && (
    <div className="flex flex-wrap gap-1.5 pt-1">
      {btns.map((b) => <span key={b} className={`h-7 px-3 rounded inline-flex items-center gap-1 text-[12px] ${btnCls(b)}`}>{btnLabel(b)}{(b === "open" || b === "pdf") && <Icon value="i:external-link" size={11} />}</span>)}
    </div>
  );
  const head = (
    <div className="flex items-center gap-2 pb-1">
      <span className="h-7 w-7 rounded-full bg-[#5865f2] inline-flex items-center justify-center text-white"><Icon value="i:robot" size={15} /></span>
      <span className="text-[12.5px] font-semibold text-white">ERP Bot</span><span className="text-[10px] px-1 rounded bg-[#5865f2] text-white">APP</span>
    </div>
  );
  if (spec.layout === "line") {
    const first = data.body.split("\n").find((l) => l.trim()) ?? "";
    return (
      <div className="rounded-lg bg-[#313338] p-3 text-[12.5px] text-[#dbdee1]">{head}
        <IconText caps={CHANNEL_CAPS.discord} text={`**${data.title.replace(/\{i:[a-z0-9-]+\}/g, "").trim()}**${first ? ` · ${first.trim()}` : ""}`} />{buttons}
      </div>
    );
  }
  const fields = data.fields.filter((f) => f.name.trim() || f.value.trim());
  if (spec.layout === "v2") {
    // Components V2 (รอบ 7): กรอบเดียว · หัวใหญ่ · ช่องข้อมูลคั่นเส้น · ปุ่มอยู่ในกรอบ · ท้ายตัวเล็ก (ของจริง = buildCardV2 ใน lib/discord-card)
    return (
      <div className="rounded-lg bg-[#313338] p-3 text-[12.5px] text-[#dbdee1]">{head}
        <div className="flex rounded-lg border border-[#3f4147] bg-[#2b2d31] overflow-hidden max-w-[520px]">
          <span className="w-1 shrink-0" style={{ background: color }} />
          <div className="flex-1 min-w-0 p-3 space-y-2">
            <div className="flex gap-3">
              <div className="flex-1 min-w-0 space-y-1">
                <div className="font-bold text-white text-[16px] leading-snug">{data.title.replace(/\{i:[a-z0-9-]+\}/g, "").trim()}</div>
                {data.body.trim() && <IconText caps={CHANNEL_CAPS.discord} text={data.body} className="text-[#dbdee1]" />}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {spec.image && data.image && <img src={data.image} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />}
            </div>
            {fields.length > 0 && (
              <div className="border-t border-[#3f4147] pt-2 space-y-0.5">
                {fields.map((f, i) => <div key={i} className="min-w-0 flex gap-2"><span className="font-semibold text-white shrink-0">{f.name || "—"}</span><IconText caps={CHANNEL_CAPS.discord} text={f.value || "—"} className="text-[12px] min-w-0" /></div>)}
              </div>
            )}
            {ruleName && <div className="text-[10.5px] text-[#949ba4]">{ruleName}</div>}
            {buttons}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-lg bg-[#313338] p-3 text-[12.5px] text-[#dbdee1]">{head}
      <div className="flex rounded bg-[#2b2d31] overflow-hidden max-w-[520px]">
        <span className="w-1 shrink-0" style={{ background: color }} />
        <div className="flex-1 min-w-0 p-3 flex gap-3">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="font-semibold text-[#00a8fc] text-[13.5px]">{data.title.replace(/\{i:[a-z0-9-]+\}/g, "").trim()}</div>
            {data.body.trim() && <IconText caps={CHANNEL_CAPS.discord} text={data.body} className="text-[#dbdee1]" />}
            {fields.length > 0 && (
              <div className={`grid gap-x-3 gap-y-1.5 pt-0.5 ${spec.layout === "table" ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1"}`}>
                {fields.map((f, i) => <div key={i} className="min-w-0"><div className="text-[11.5px] font-semibold text-white">{f.name || "​"}</div><IconText caps={CHANNEL_CAPS.discord} text={f.value || "—"} className="text-[12px]" /></div>)}
              </div>
            )}
            {ruleName && <div className="text-[10.5px] text-[#949ba4] pt-0.5">{ruleName}</div>}
          </div>
          {spec.image && data.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.image} alt="" className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded object-cover" />
          )}
        </div>
      </div>
      {buttons}
    </div>
  );
}

/** ตัวอย่างข้อความของช่องทางอื่น (LINE / อีเมล / ในระบบ) — ไอคอนเป็นอีโมจิ เหมือนที่ผู้รับเห็นจริง */
export function PlainChannelPreview({ title, body }: { title: string; body: string }) {
  return <div className="rounded-lg bg-slate-50 border border-slate-100 p-3"><div className="font-medium text-slate-800">{title}</div><div className="whitespace-pre-wrap text-slate-600">{body}</div></div>;
}
