"use client";
/**
 * ห้องแชทรวม — ส่วนตั้งค่าเพิ่ม (หน้าต่างตั้งค่าแชท): ป้ายลูกค้า · ตอบอัตโนมัติตามคีย์เวิร์ด · ข้อความแจ้งเลขพัสดุ
 *   แก้ในร่าง → กด "บันทึก" ของหน้าต่างตั้งค่า (ยังไม่บันทึก = ปิดทิ้งได้ · ลบป้าย/กฎในร่าง = กดย้อนกลับได้)
 * ของกลาง: ToggleSwitch · ERPInput · ERPTextarea · ERPTime24 · BrandSelect · ConfirmDialog · useToast · Icon
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { ERPInput, ERPTextarea, ERPTime24 } from "@/components/form";
import { ToggleSwitch } from "@/components/toggle-switch";
import { BrandSelect, type BrandSelectOption } from "@/components/brand-select";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import {
  AUTO_REPLY_DEFAULT_CHANNELS, CHAT_CHANNEL_INFO, TRACKING_TEMPLATE_DEFAULT, TRACKING_VARS, newTagKey, renderTrackingMessage,
} from "@/lib/chat/rules";
import { CHAT_CHANNELS, CHAT_TAG_COLORS, type ChatAutoReply, type ChatAutoRule, type ChatSettings, type ChatTagColor } from "@/lib/chat/types";
import { TAG_COLOR_CLASS } from "./tags";

type Setter = (fn: (d: ChatSettings | null) => ChatSettings | null) => void;

const COLOR_LABEL: Record<ChatTagColor, string> = { slate: "เทา", blue: "ฟ้า", green: "เขียว", amber: "เหลือง", rose: "แดง", violet: "ม่วง", teal: "เขียวน้ำทะเล" };
const newRuleId = () => `ar${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** ป้ายลูกค้าที่ตั้งเอง (ชื่อ + สี) */
export function TagDefsSection({ draft, setDraft }: { draft: ChatSettings; setDraft: Setter }) {
  const toast = useToast();
  const set = (i: number, v: Partial<{ label: string; color: ChatTagColor }>) =>
    setDraft((d) => d ? { ...d, tags: d.tags.map((t, j) => (j === i ? { ...t, ...v } : t)) } : d);
  const remove = (i: number) => {
    const gone = draft.tags[i];
    setDraft((d) => d ? { ...d, tags: d.tags.filter((_, j) => j !== i) } : d);
    toast.undo(`เอาป้าย ${gone.label || "ใหม่"} ออกจากร่างแล้ว (กดบันทึกถึงจะมีผล)`, () =>
      setDraft((d) => d ? { ...d, tags: [...d.tags.slice(0, i), gone, ...d.tags.slice(i)] } : d));
  };
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800"><Icon value="i:tag" /> ป้ายลูกค้า</h3>
        <button type="button" onClick={() => setDraft((d) => d ? { ...d, tags: [...d.tags, { key: newTagKey("tag", d.tags.map((t) => t.key)), label: "", color: "slate" }] } : d)}
          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:plus" /> เพิ่มป้าย</button>
      </div>
      <p className="mb-2 text-xs text-slate-500">
        &quot;ลูกค้าใหม่ / ลูกค้าเก่า&quot; ระบบติดให้เอง (เจอออเดอร์ของลูกค้า = ลูกค้าเก่า) · ป้ายที่ตั้งเองติดได้ในแผงลูกค้า หรือติ๊กหลายห้องแล้วติดพร้อมกัน ·
        ลบป้าย = ห้องที่เคยติดไว้จะไม่โชว์ป้ายนั้น (เพิ่มกลับชื่อเดิม = กลับมาโชว์)
      </p>
      {draft.tags.length === 0 && <p className="text-xs text-slate-400">ยังไม่มีป้ายที่ตั้งเอง — เช่น VIP · รอโอน · เก็บปลายทาง · ขายส่ง</p>}
      <div className="space-y-1.5">
        {draft.tags.map((t, i) => (
          <div key={t.key} className="grid grid-cols-[1fr_130px_auto_auto] items-center gap-2">
            <ERPInput value={t.label} maxLength={24} placeholder="ชื่อป้าย เช่น VIP" onChange={(e) => set(i, { label: e.target.value })} />
            <select value={t.color} onChange={(e) => set(i, { color: e.target.value as ChatTagColor })} aria-label="สีป้าย"
              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
              {CHAT_TAG_COLORS.map((c) => <option key={c} value={c}>{COLOR_LABEL[c]}</option>)}
            </select>
            <span className={`rounded-full px-2 text-[11px] leading-5 ${TAG_COLOR_CLASS[t.color]}`}>{t.label || "ตัวอย่าง"}</span>
            <button type="button" title="ลบป้ายนี้" onClick={() => remove(i)} className="h-9 rounded-md px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:trash" /></button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** ตอบอัตโนมัติตามคีย์เวิร์ด */
export function AutoReplySection({ draft, setDraft, brands }: { draft: ChatSettings; setDraft: Setter; brands: BrandSelectOption[] }) {
  const toast = useToast();
  const ar = draft.auto_reply;
  const [confirmOn, setConfirmOn] = useState(false);
  const setAr = (v: Partial<ChatAutoReply>) => setDraft((d) => d ? { ...d, auto_reply: { ...d.auto_reply, ...v } } : d);
  const setRule = (i: number, v: Partial<ChatAutoRule>) => setAr({ rules: ar.rules.map((r, j) => (j === i ? { ...r, ...v } : r)) });
  const removeRule = (i: number) => {
    const gone = ar.rules[i];
    setAr({ rules: ar.rules.filter((_, j) => j !== i) });
    toast.undo("ลบกฎออกจากร่างแล้ว (กดบันทึกถึงจะมีผล)", () => setDraft((d) => d ? { ...d, auto_reply: { ...d.auto_reply, rules: [...d.auto_reply.rules.slice(0, i), gone, ...d.auto_reply.rules.slice(i)] } } : d));
  };
  const modeBtn = (m: ChatAutoReply["mode"], label: string) => (
    <button type="button" onClick={() => (m === "on" && ar.mode !== "on" ? setConfirmOn(true) : setAr({ mode: m }))}
      className={`rounded-md border px-3 py-1 text-xs ${ar.mode === m ? (m === "on" ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-indigo-300 bg-indigo-50 text-indigo-800") : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      {label}
    </button>
  );
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800"><Icon value="i:robot" /> ตอบอัตโนมัติตามคีย์เวิร์ด</h3>
        <div className="flex gap-1">{modeBtn("off", "ปิด")}{modeBtn("trial", "ทดลอง")}{modeBtn("on", "เปิดส่งจริง")}</div>
      </div>
      <p className="mb-2 text-xs text-slate-500">
        ทดลอง = ในห้องแชทจะเห็นกล่องเส้นประว่าบอท &quot;จะ&quot; ตอบอะไร แต่ยังไม่ส่งถึงลูกค้า · เปิดส่งจริง = ส่งถึงลูกค้า (ส่งแล้วดึงกลับไม่ได้) ·
        LINE ตอบทันที = ฟรีไม่กินโควตา · บอทตอบแล้วห้องยังนับว่า &quot;รอคำตอบ&quot; ให้พนักงานดูต่อ · ห้องเดิมบอทตอบซ้ำได้อีกเมื่อพ้นเวลาที่ตั้ง
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
        <ToggleSwitch on={ar.off_hours_only} onChange={(v) => setAr({ off_hours_only: v })} label="ตอบเฉพาะนอกเวลาทำการ" size="sm" />
        {ar.off_hours_only && (
          <span className="inline-flex items-center gap-1">ตั้งแต่ <ERPTime24 value={ar.off_start} onChange={(v) => setAr({ off_start: v })} className="w-20" />
            ถึง <ERPTime24 value={ar.off_end} onChange={(v) => setAr({ off_end: v })} className="w-20" /> (เวลาไทย · ข้ามเที่ยงคืนได้)</span>
        )}
        <span className="inline-flex items-center gap-1">ห้องเดิมตอบซ้ำได้อีกหลัง
          <ERPInput type="number" min={5} max={1440} value={String(ar.cooldown_min)} onChange={(e) => setAr({ cooldown_min: Number(e.target.value) || 5 })} className="w-20" /> นาที</span>
      </div>
      <div className="space-y-2">
        {ar.rules.map((r, i) => (
          <div key={r.id} className={`rounded-lg border p-2 ${r.enabled ? "border-slate-200" : "border-dashed border-slate-200 opacity-70"}`}>
            <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto_auto] sm:items-center">
              <ERPInput value={r.keywords.join(", ")} placeholder="คำที่จับ คั่นด้วยจุลภาค เช่น ราคา, เท่าไหร่"
                onChange={(e) => setRule(i, { keywords: e.target.value.split(",").map((k) => k.trimStart()).slice(0, 20) })} />
              <BrandSelect brands={brands} value={r.brand_id ?? ""} onChange={(id) => setRule(i, { brand_id: id || null })} emptyLabel="ทุกแบรนด์" />
              <ToggleSwitch on={r.enabled} onChange={(v) => setRule(i, { enabled: v })} label="ใช้" size="sm" />
              <button type="button" title="ลบกฎนี้" onClick={() => removeRule(i)} className="h-9 rounded-md px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:trash" /></button>
            </div>
            <ERPTextarea value={r.reply} maxLength={1000} rows={2} className="mt-2" placeholder="ข้อความที่บอทตอบ — ใส่ {customer} = ชื่อลูกค้า" onChange={(e) => setRule(i, { reply: e.target.value })} />
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
              {CHAT_CHANNELS.map((ch) => (
                <label key={ch} className="inline-flex items-center gap-1">
                  <input type="checkbox" checked={r.channels.includes(ch)} className="accent-indigo-600"
                    onChange={(e) => setRule(i, { channels: e.target.checked ? [...r.channels, ch] : r.channels.filter((c) => c !== ch) })} />
                  {CHAT_CHANNEL_INFO[ch].label}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setAr({ rules: [...ar.rules, { id: newRuleId(), keywords: [], reply: "", channels: AUTO_REPLY_DEFAULT_CHANNELS, brand_id: null, enabled: true }] })}
        className="mt-2 inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:plus" /> เพิ่มกฎ</button>
      <p className="mt-1 text-[11px] text-slate-400">ค่าเริ่มของกฎใหม่ = LINE + Facebook + Instagram (Shopee/Lazada/TikTok มีตอบอัตโนมัติของแพลตฟอร์มเองอยู่แล้ว ติ๊กเพิ่มได้) · กฎที่ไม่มีคำหรือข้อความจะไม่ถูกบันทึก</p>

      <ConfirmDialog open={confirmOn} onClose={() => setConfirmOn(false)} onConfirm={() => { setAr({ mode: "on" }); setConfirmOn(false); }}
        title="เปิดตอบอัตโนมัติส่งจริง?" confirmText="เปิดส่งจริง" variant="danger"
        message="บอทจะส่งข้อความถึงลูกค้าจริงตามกฎที่ตั้ง — ส่งแล้วดึงกลับไม่ได้ · แนะนำให้ใช้โหมดทดลองดูผลในห้องก่อนสักพัก (มีผลหลังกดบันทึก)" />
    </section>
  );
}

/** ข้อความแจ้งเลขพัสดุ (พนักงานกดส่งเองจากคิว) */
export function TrackingTemplateSection({ draft, setDraft }: { draft: ChatSettings; setDraft: Setter }) {
  const sample = renderTrackingMessage(draft.tracking_template, {
    customer: "คุณนก", order_no: "M261130-0012", carrier: "Flash Express", tracking: "TH0123456789", track_url: "https://www.flashexpress.co.th/fle/tracking?se=TH0123456789",
  });
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-slate-800"><Icon value="i:truck-delivery" /> ข้อความแจ้งเลขพัสดุ</h3>
      <p className="mb-2 text-xs text-slate-500">
        ใช้กับออเดอร์ที่สร้างจากแชท — ได้เลขพัสดุแล้วขึ้นคิว &quot;เลขพัสดุรอส่ง&quot; ให้พนักงานกดส่ง (ระบบไม่ส่งเอง) · ตัวแปร:
        {TRACKING_VARS.map((v) => <code key={v.key} className="mx-0.5 rounded bg-slate-100 px-1" title={v.label}>{`{${v.key}}`}</code>)} · เว้นว่าง = ข้อความมาตรฐาน
      </p>
      <ERPTextarea value={draft.tracking_template} maxLength={1000} rows={4} placeholder={TRACKING_TEMPLATE_DEFAULT}
        onChange={(e) => setDraft((d) => d ? { ...d, tracking_template: e.target.value } : d)} />
      <div className="mt-2 rounded-md bg-slate-50 p-2 text-xs text-slate-700">
        <div className="mb-1 text-[11px] text-slate-400">ตัวอย่างที่ลูกค้าจะได้รับ</div>
        <pre className="whitespace-pre-wrap font-sans">{sample}</pre>
      </div>
    </section>
  );
}
