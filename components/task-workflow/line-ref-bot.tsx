"use client";
/**
 * 🤖 บอทไลน์ Ref — 2 แท็บในป๊อป "ตั้งค่า Workflow" (หน้า /tasks) · เจ้าของเลือก 2026-12-14 ข้อ 1-5 + คำขอเก็บแบบ A
 *   LineRefBotSettings = ตั้งค่า: กลุ่มที่ฟัง · ใครเรียกได้ · ปุ่มที่บอทเสนอ (ลำดับ/ชื่อ 2 ภาษา/ถามวัน) · ช่วงรวมรูป · ข้อความบอท (แก้ได้)
 *     + ตัวอย่างสิ่งที่บอทจะถาม (ข้อ 4) + กล่อง "ส่งให้ Claude ทำ" (= ศูนย์งานแก้แอป /admin/app-changes · issue_reports)
 *     บันทึกได้เฉพาะ admin.users (เหมือนศูนย์ LINE) · บันทึกแล้วมีปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ · ประวัติ = audit
 *   LineRefInbox = กล่องจากไลน์ (ข้อ 1): ชุดรูปที่ยังไม่มีใครตอบ → เปิดงานใหม่ / แนบงานที่มี / Ref คอนเทนต์ / ทิ้ง (กู้คืนได้) · แก้บรีฟได้
 *   ใช้ของกลาง: ToggleSwitch · Choice · ERPInput/ERPTextarea/ERPSelect · DateInput · UserPicker · CreativeTaskPicker · SaveButton · toast · state-views
 *   API /api/creative-tasks/line-ref-bot · กติกา lib/line-ref-bot.ts · คู่มือ docs/line-ref-bot.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useAuthOptional } from "@/components/auth";
import { ToggleSwitch } from "@/components/toggle-switch";
import { Choice } from "@/components/choice";
import { ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { DateInput } from "@/components/date-input";
import { SaveButton } from "@/components/save-button";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { CreativeTaskPicker, UserPicker, type CreativeTaskPickerValue, type UserPickerValue } from "@/components/pickers/master";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  DEFAULT_REF_TEXTS, activeChoices, bangkokDate, fillRefText, fmtRefDate, normalizeRefBotSettings, refStepLabel,
  type RefBotSettings, type RefBotTexts, type RefChoiceKey, type RefDateMode,
} from "@/lib/line-ref-bot";

const API = "/api/creative-tasks/line-ref-bot";
type Group = { id: string; name: string | null; members: number | null; reachable: boolean; uses: string[]; image_conflict: boolean };
type SettingsResp = { settings: RefBotSettings; canEdit: boolean; bots: { key: string; label: string; has_token: boolean }[]; default_bot: string; groups: Group[]; image_groups: string[] };

async function jsonOrThrow(r: Response) {
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?.error) throw new Error(j?.error || "ทำไม่สำเร็จ");
  return j;
}

const TEXT_LABELS = (t: (a: string, b: string) => string): Record<keyof RefBotTexts, string> => ({
  ask_kind: t("ถามว่ารูปคืออะไร ({n} {name})", "Ask what it is ({n} {name})"),
  ask_task: t("ถามว่างานไหน", "Ask which task"),
  ask_date: t("ถามวัน", "Ask date"),
  wait_photos: t("แท็กแล้วยังไม่มีรูป ({min})", "Tagged, no photos yet ({min})"),
  done_task: t("เปิดงานแล้ว ({no} {title} {date} {link})", "Task created ({no} {title} {date} {link})"),
  done_content: t("ลงแผนคอนเทนต์แล้ว", "Content plan created"),
  done_ref: t("แนบเข้างานแล้ว ({n})", "Attached to task ({n})"),
  dismissed: t("กด \"ไม่ต้อง\"", "Picked \"Nothing\""),
  not_tagger: t("คนอื่นกดปุ่ม", "Someone else tapped"),
  no_match: t("ค้นงานไม่เจอ ({q})", "No task found ({q})"),
});

// ================================================================ ตั้งค่า

export function LineRefBotSettings() {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<SettingsResp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<RefBotSettings | null>(null);
  const [callers, setCallers] = useState<UserPickerValue[]>([]);
  const [manualGroup, setManualGroup] = useState("");
  const [showTexts, setShowTexts] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = (await jsonOrThrow(await apiFetch(API))) as SettingsResp;
      setData(j); setDraft(j.settings);
      setCallers((prev) => j.settings.caller_ids.map((id) => prev.find((p) => p.id === id) ?? { id, code: null, name: id.slice(0, 8) }));
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dirty = useMemo(() => !!data && !!draft && JSON.stringify(normalizeRefBotSettings(draft)) !== JSON.stringify(data.settings), [data, draft]);
  if (err) return <ErrorState title={t("โหลดตั้งค่าบอทไลน์ไม่สำเร็จ", "Could not load LINE bot settings")} hint={err} onRetry={() => void load()} />;
  if (!data || !draft) return <LoadingState />;
  const ro = !data.canEdit;
  const set = (patch: Partial<RefBotSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setChoice = (key: RefChoiceKey, patch: Partial<RefBotSettings["choices"][number]>) =>
    set({ choices: draft.choices.map((c) => (c.key === key ? { ...c, ...patch } : c)) });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= draft.choices.length) return;
    const next = [...draft.choices]; [next[i], next[j]] = [next[j], next[i]]; set({ choices: next });
  };
  const groupOn = (id: string) => draft.groups.some((g) => g.id === id);
  const toggleGroup = (g: { id: string; name: string | null }, on: boolean) =>
    set({ groups: on ? [...draft.groups.filter((x) => x.id !== g.id), { id: g.id, name: g.name ?? "" }] : draft.groups.filter((x) => x.id !== g.id) });
  const knownIds = new Set(data.groups.map((g) => g.id));
  const extraGroups = draft.groups.filter((g) => !knownIds.has(g.id));

  const save = async (next: RefBotSettings, isUndo = false) => {
    const j = await jsonOrThrow(await apiFetch(API, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: next }) }));
    const saved = j.settings as RefBotSettings, prev = j.previous as RefBotSettings;
    setData((d) => (d ? { ...d, settings: saved } : d)); setDraft(saved);
    if (isUndo) toast.success(t("ย้อนกลับแล้ว", "Reverted"));
    else toast.undo(t("บันทึกตั้งค่าบอทไลน์แล้ว", "LINE bot settings saved"), () => save(prev, true).catch((e: Error) => toast.error(e.message)), { label: t("ย้อนกลับ", "Undo") });
  };

  return (
    <div className="space-y-5">
      {ro && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[12px] text-amber-800 flex items-center gap-2">
          <Icon value="i:lock" size={13} />{t("ดูได้อย่างเดียว — ตั้งค่าบอทได้เฉพาะแอดมิน (สิทธิ์จัดการผู้ใช้)", "View only — only admins can change bot settings")}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-semibold text-slate-800">{t("บอทไลน์รับรูป Ref", "LINE reference-photo bot")}</div>
          <div className="text-[12px] text-slate-500">{t("แท็กบอทในกลุ่ม + ส่งรูป → บอทถามว่าใช้ทำอะไร → เปิดงาน / แนบงาน / ลงแผนคอนเทนต์ให้ · ตอบกลับฟรี ไม่กินโควตาไลน์", "Tag the bot and send photos → the bot asks what they are for → creates a task, attaches to a task or adds a content plan · replies are free")}</div>
        </div>
        <ToggleSwitch on={draft.enabled} onChange={(v) => set({ enabled: v })} disabled={ro} label={draft.enabled ? t("เปิดใช้", "On") : t("ปิดอยู่", "Off")} />
      </section>

      <div className="grid lg:grid-cols-[1fr_320px] gap-5">
        <div className="space-y-5 min-w-0">
          {/* กลุ่ม */}
          <section className="space-y-2">
            <div className="text-[13px] font-semibold text-slate-700">{t("1 · กลุ่มที่บอทฟัง", "1 · Groups the bot listens in")}</div>
            {data.groups.length === 0 && extraGroups.length === 0 && (
              <div className="text-[12px] text-slate-500">{t("ยังไม่รู้จักกลุ่มไหน — เชิญบอทเข้ากลุ่มแล้วพิมพ์อะไรก็ได้ 1 ครั้ง แล้วกดโหลดใหม่", "No groups known yet — invite the bot and type anything once, then reload")}</div>
            )}
            <div className="space-y-1.5">
              {[...data.groups.map((g) => ({ ...g, extra: false })), ...extraGroups.map((g) => ({ id: g.id, name: g.name, members: null, reachable: true, uses: [] as string[], image_conflict: data.image_groups.includes(g.id), extra: true }))].map((g) => (
                <div key={g.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] text-slate-800 truncate">{g.name || t("กลุ่มไม่มีชื่อ", "Unnamed group")} {g.members ? <span className="text-slate-400 text-[11px]">· {g.members} {t("คน", "members")}</span> : null}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {g.uses.length ? t(`ใช้กับ: ${g.uses.join(", ")}`, `Used for: ${g.uses.join(", ")}`) : g.extra ? t("ใส่เอง", "Added by hand") : t("ยังไม่ได้ใช้กับระบบอื่น", "Not used by other systems")}
                      {!g.reachable && <span className="text-rose-500"> · {t("บอทไม่อยู่ในกลุ่มนี้แล้ว", "Bot is no longer in this group")}</span>}
                    </div>
                    {g.image_conflict && groupOn(g.id) && (
                      <div className="text-[11px] text-amber-700">{t("⚠ กลุ่มนี้รับรูปเข้าระบบอื่นอยู่แล้ว — รูปที่แท็กบอทจะเข้า 2 ที่", "⚠ This group already feeds photos to another system — tagged photos go to both")}</div>
                    )}
                  </div>
                  <ToggleSwitch size="sm" on={groupOn(g.id)} disabled={ro} onChange={(v) => toggleGroup(g, v)} />
                </div>
              ))}
            </div>
            {!ro && (
              <div className="flex gap-2">
                <ERPInput value={manualGroup} onChange={(e) => setManualGroup(e.target.value.trim())} placeholder={t("หรือวาง Group ID (C…)", "Or paste a Group ID (C…)")} className="flex-1" />
                <button type="button" className="h-9 px-3 rounded-lg border border-slate-200 text-[12px] hover:bg-slate-50 disabled:opacity-40"
                  disabled={!/^[A-Za-z0-9]{10,80}$/.test(manualGroup) || groupOn(manualGroup)}
                  onClick={() => { toggleGroup({ id: manualGroup, name: "" }, true); setManualGroup(""); }}>{t("เพิ่ม", "Add")}</button>
              </div>
            )}
            <div className="flex items-center gap-2 text-[12px] text-slate-600">
              <span>{t("บอทที่ใช้ตอบ", "Replying bot")}</span>
              <ERPSelect className="max-w-[240px]" disabled={ro} value={draft.bot_key ?? ""} onChange={(e) => set({ bot_key: e.target.value || null })}
                options={[{ value: "", label: t(`ตามกลุ่มครีเอทีฟ (${data.bots.find((b) => b.key === data.default_bot)?.label ?? data.default_bot})`, `Same as creative group (${data.bots.find((b) => b.key === data.default_bot)?.label ?? data.default_bot})`) },
                  ...data.bots.map((b) => ({ value: b.key, label: b.label + (b.has_token ? "" : t(" (ยังไม่ตั้งโทเคน)", " (no token)")) }))]} />
            </div>
          </section>

          {/* ใคร */}
          <section className="space-y-2">
            <div className="text-[13px] font-semibold text-slate-700">{t("2 · ใครเรียกบอทได้", "2 · Who can call the bot")}</div>
            <Choice use="one" disabled={ro} value={draft.callers} onChange={(v) => set({ callers: v })} options={[
              { key: "linked_staff", label: "พนักงานที่ผูกไลน์แล้วทุกคน", label_en: "All staff with linked LINE" },
              { key: "listed", label: "เฉพาะคนที่เลือก", label_en: "Only selected people" },
            ]} />
            {draft.callers === "listed" && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {callers.map((u) => (
                    <span key={u.id} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-slate-100 text-[12px] text-slate-700">
                      {u.name}
                      {!ro && <button type="button" className="w-5 h-5 rounded-full hover:bg-slate-200 inline-flex items-center justify-center" aria-label={t("เอาออก", "Remove")}
                        onClick={() => { const next = callers.filter((x) => x.id !== u.id); setCallers(next); set({ caller_ids: next.map((x) => x.id) }); }}><Icon value="i:x" size={11} /></button>}
                    </span>
                  ))}
                </div>
                {!ro && <UserPicker value={null} onChange={() => {}} exclude={callers.map((u) => u.id)} placeholder={t("เพิ่มคน…", "Add people…")}
                  onPickMany={(vs) => { const next = [...callers, ...vs.filter((v) => !callers.some((c) => c.id === v.id))]; setCallers(next); set({ caller_ids: next.map((x) => x.id) }); }} />}
              </div>
            )}
            <div className="text-[11px] text-slate-500">{t("ต้องผูกไลน์กับบัญชี ERP และมีสิทธิ์สร้างงาน · รูปที่ไม่แท็กบอท บอทไม่สน", "Must have LINE linked to an ERP account and permission to create tasks · untagged photos are ignored")}</div>
            <label className="flex items-center gap-2 text-[13px] text-slate-700">
              <ToggleSwitch size="sm" on={draft.only_tagger} disabled={ro} onChange={(v) => set({ only_tagger: v })} />
              {t("เฉพาะคนที่แท็กกดปุ่มตอบได้", "Only the person who tagged can tap the buttons")}
            </label>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
              {t("รูปที่ส่งภายใน", "Photos sent within")}
              <ERPInput type="number" min={1} max={30} disabled={ro} className="w-20" value={String(draft.window_min)} onChange={(e) => set({ window_min: Number(e.target.value) || 1 })} />
              {t("นาที หลังแท็ก = ชุดเดียวกัน", "minutes of the tag = one batch")}
            </div>
          </section>

          {/* ปุ่ม */}
          <section className="space-y-2">
            <div className="text-[13px] font-semibold text-slate-700">{t("3 · ปุ่มที่บอทเสนอ และไปที่ไหน", "3 · Buttons the bot offers and where they go")}</div>
            <div className="space-y-1.5">
              {draft.choices.map((c, i) => (
                <div key={c.key} className={`rounded-lg border border-slate-200 px-3 py-2 space-y-2 ${c.on ? "" : "opacity-60"}`}>
                  <div className="flex items-center gap-2">
                    <ToggleSwitch size="sm" on={c.on} disabled={ro} onChange={(v) => setChoice(c.key, { on: v })} />
                    <div className="flex-1 min-w-0 text-[12px] text-slate-500 truncate">{DEST(t)[c.key]}</div>
                    {!ro && <>
                      <button type="button" className="w-7 h-7 rounded hover:bg-slate-100 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("ขึ้น", "Up")}><Icon value="i:chevron-up" size={13} /></button>
                      <button type="button" className="w-7 h-7 rounded hover:bg-slate-100 disabled:opacity-30" disabled={i === draft.choices.length - 1} onClick={() => move(i, 1)} aria-label={t("ลง", "Down")}><Icon value="i:chevron-down" size={13} /></button>
                    </>}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <ERPInput disabled={ro} maxLength={20} value={c.label} onChange={(e) => setChoice(c.key, { label: e.target.value })} placeholder={t("ชื่อปุ่ม (ไทย)", "Button (Thai)")} />
                    <ERPInput disabled={ro} maxLength={20} value={c.label_en} onChange={(e) => setChoice(c.key, { label_en: e.target.value })} placeholder={t("ชื่อปุ่ม (อังกฤษ)", "Button (English)")} />
                  </div>
                  {(c.key === "new_task" || c.key === "content_ref") && (
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600">
                      {t("วัน:", "Date:")}
                      <ERPSelect className="max-w-[200px]" disabled={ro} value={c.date} onChange={(e) => setChoice(c.key, { date: e.target.value as RefDateMode })} options={[
                        { value: "ask", label: t("ถามทุกครั้ง (วันนี้/พรุ่งนี้/เลือกวัน)", "Ask every time") },
                        { value: "today", label: t("วันนี้เลย ไม่ถาม", "Today, don't ask") },
                        { value: "tomorrow", label: t("พรุ่งนี้ ไม่ถาม", "Tomorrow, don't ask") },
                        { value: "none", label: t("ไม่ใส่วัน", "No date") },
                      ]} />
                      {c.key === "new_task" && <ERPInput disabled={ro} className="max-w-[200px]" value={c.task_type ?? ""} onChange={(e) => setChoice(c.key, { task_type: e.target.value || null })} placeholder={t("ประเภทงาน (ว่าง = ไม่ระบุ)", "Task type (blank = none)")} />}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* ข้อความบอท */}
          <section className="space-y-2">
            <button type="button" className="text-[13px] font-semibold text-slate-700 inline-flex items-center gap-1" onClick={() => setShowTexts((v) => !v)}>
              <Icon value={showTexts ? "i:chevron-down" : "i:chevron-right"} size={13} />{t("4 · ข้อความที่บอทพูด (แก้ได้)", "4 · What the bot says (editable)")}
            </button>
            {showTexts && (
              <div className="space-y-2">
                {(Object.keys(DEFAULT_REF_TEXTS) as (keyof RefBotTexts)[]).map((k) => (
                  <div key={k} className="space-y-1">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="flex-1">{TEXT_LABELS(t)[k]}</span>
                      {!ro && draft.texts[k] !== DEFAULT_REF_TEXTS[k] && (
                        <button type="button" className="text-violet-600 hover:underline" onClick={() => set({ texts: { ...draft.texts, [k]: DEFAULT_REF_TEXTS[k] } })}>{t("ใช้ค่าเริ่ม", "Reset")}</button>
                      )}
                    </div>
                    <ERPTextarea disabled={ro} rows={2} value={draft.texts[k]} onChange={(e) => set({ texts: { ...draft.texts, [k]: e.target.value } })} />
                  </div>
                ))}
                <div className="text-[11px] text-slate-400">{t("ข้อความในไลน์เป็นภาษาไทยตามที่ตั้งไว้ที่นี่", "LINE messages use the text set here")}</div>
              </div>
            )}
          </section>
        </div>

        {/* ตัวอย่าง + คำขอ */}
        <aside className="space-y-4 min-w-0">
          <BotPreview cfg={draft} />
          <RequestBox />
        </aside>
      </div>

      {!ro && (
        <div className="sticky bottom-0 bg-white/95 backdrop-blur border-t border-slate-200 -mx-1 px-1 py-2 flex items-center justify-end gap-2">
          {dirty && <button type="button" className="h-9 px-3 rounded-lg text-[13px] text-slate-600 hover:bg-slate-100" onClick={() => setDraft(data.settings)}>{t("ยกเลิกที่แก้", "Discard changes")}</button>}
          <SaveButton disabled={!dirty} onSave={() => save(draft).catch((e: Error) => toast.error(e.message))} />
        </div>
      )}
    </div>
  );
}

const DEST = (t: (a: string, b: string) => string): Record<RefChoiceKey, string> => ({
  new_task: t("→ เปิดงานใหม่ในหน้างาน (รูป = รูปอ้างอิง · ข้อความ = บรีฟ)", "→ New task (photos = references · text = brief)"),
  existing_task: t("→ แนบรูปเข้างานที่มี (เสนองานล่าสุด 3 ใบ หรือพิมพ์ชื่อ/เลขงาน)", "→ Attach to an existing task (3 latest, or type a name/number)"),
  content_ref: t("→ แผนในปฏิทินคอนเทนต์ (การ์ดเส้นประ)", "→ Plan on the content calendar (dashed card)"),
  none: t("→ ไม่ทำอะไร (ปิดชุดนี้)", "→ Do nothing (close the batch)"),
});

/** ข้อ 4: ตัวอย่างแชตตามค่าที่ตั้ง */
function BotPreview({ cfg }: { cfg: RefBotSettings }) {
  const t = useT();
  const today = bangkokDate();
  const chips = (labels: string[]) => (
    <div className="flex flex-wrap gap-1 mt-1.5">{labels.map((l) => <span key={l} className="px-2 h-6 inline-flex items-center rounded-full border border-emerald-500 text-emerald-700 bg-white text-[11px]">{l}</span>)}</div>
  );
  const bubble = (text: string, me = false) => (
    <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[12px] whitespace-pre-line ${me ? "ml-auto bg-emerald-500 text-white" : "bg-white text-slate-800"}`}>{text}</div>
  );
  const newTask = cfg.choices.find((c) => c.key === "new_task");
  return (
    <section className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-3 py-2 text-[12px] font-semibold text-slate-700 border-b border-slate-200">{t("ตัวอย่างสิ่งที่บอทจะถาม", "Preview of the bot")}</div>
      <div className="bg-[#8ca6c9]/30 p-3 space-y-2">
        {bubble("@บอท ทำแบนเนอร์ปีใหม่ตามนี้", true)}
        <div className="ml-auto w-24 h-16 rounded-lg bg-slate-300/80 flex items-center justify-center text-slate-500"><Icon value="i:image" size={18} /></div>
        <div>{bubble(fillRefText(cfg.texts.ask_kind, { n: 3, name: "พี่เอ" }))}{chips(activeChoices(cfg).map((c) => c.label))}</div>
        {newTask?.on && newTask.date === "ask" && <div>{bubble(cfg.texts.ask_date)}{chips(["วันนี้", "พรุ่งนี้", "เลือกวัน", "ไม่ระบุวัน"])}</div>}
        {bubble(fillRefText(cfg.texts.done_task, { no: "T-2026-00123", title: "ทำแบนเนอร์ปีใหม่ตามนี้", date: newTask?.date === "none" ? "" : `📅 ${fmtRefDate(today)}`, link: "isgtrading.com/tasks?task=…" }))}
      </div>
    </section>
  );
}

/** กล่อง "ส่งให้ Claude ทำ" — จดเข้าศูนย์งานแก้แอป (issue_reports) ที่เดียวกับปุ่ม "ขอแก้หน้านี้" */
function RequestBox() {
  const t = useT();
  const toast = useToast();
  const auth = useAuthOptional();
  const [text, setText] = useState("");
  const send = async () => {
    const j = await jsonOrThrow(await apiFetch("/api/issue-reports", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_name: "งานแก้แอป", description: `[บอทไลน์ Ref] ${text.trim()}`, images: [], priority: "medium",
        reporterName: auth?.user?.name ?? auth?.user?.email ?? null, page_path: "/tasks", parts: [], flow_refs: [],
      }),
    }));
    setText("");
    toast.action(t("ส่งคำขอแล้ว — อยู่ในศูนย์งานแก้แอป", "Request sent — it is in the App Change Hub"), t("เปิดดู", "Open"), () => { window.open(`/admin/app-changes${j?.id ? `?id=${j.id}` : ""}`, "_blank"); });
  };
  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 space-y-2">
      <div className="text-[12px] font-semibold text-violet-800 inline-flex items-center gap-1"><Icon value="i:sparkles" size={13} />{t("ส่งให้ Claude ทำ / ขอฟีเจอร์", "Send to Claude / Request a feature")}</div>
      <ERPTextarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("อยากให้บอททำอะไรเพิ่ม เช่น ให้ถามแบรนด์ด้วย", "What should the bot do next? e.g. also ask for the brand")} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">{t("จดไว้ที่ศูนย์งานแก้แอป", "Saved to the App Change Hub")}</span>
        <SaveButton size="sm" shortcut={false} disabled={!text.trim()} label={t("ส่งคำขอ", "Send")} onSave={() => send().catch((e: Error) => toast.error(e.message))} />
      </div>
    </section>
  );
}

// ================================================================ กล่องจากไลน์

type InboxRow = {
  id: string; status: string; step: string; sender_name: string | null; text_body: string | null; image_keys: string[]; pending_images: number;
  group_id: string; group_name: string | null; created_at: string; last_message_at: string; choice: string | null; due_date: string | null;
  result_kind: string | null; result_id: string | null; result_no: string | null; done_by_name: string | null; dismissed_by_name: string | null;
};
type InboxTab = "open" | "done" | "dismissed";

export function LineRefInbox({ onOpenTask, onCount }: { onOpenTask: (id: string) => void; onCount?: (n: number) => void }) {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<InboxTab>("open");
  const [rows, setRows] = useState<InboxRow[] | null>(null);
  const [canAct, setCanAct] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await jsonOrThrow(await apiFetch(`${API}?view=inbox&tab=${tab}`));
      setRows(j.data as InboxRow[]); setCanAct(!!j.canAct);
      if (tab === "open") onCount?.((j.data as InboxRow[]).length);
    } catch (e) { setErr((e as Error).message); }
  }, [tab, onCount]);
  useEffect(() => { setRows(null); void load(); }, [load]);

  const post = async (body: Record<string, unknown>) => jsonOrThrow(await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const dismiss = async (r: InboxRow) => {
    try {
      await post({ action: "dismiss", id: r.id });
      setRows((x) => x?.filter((y) => y.id !== r.id) ?? x);
      toast.undo(t("ทิ้งชุดรูปแล้ว", "Batch dismissed"), async () => { await post({ action: "restore", id: r.id }).catch((e: Error) => toast.error(e.message)); void load(); }, { label: t("ย้อนกลับ", "Undo") });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (r: InboxRow) => {
    try { await post({ action: "restore", id: r.id }); toast.success(t("กู้กลับเข้ากล่องแล้ว", "Restored to the inbox")); void load(); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex-1 text-[12px] text-slate-500">{t("รูปที่หัวหน้าแท็กบอทแล้วยังไม่มีใครตอบในไลน์ — ทำต่อจากตรงนี้ได้", "Photos tagged in LINE that nobody answered yet — finish them here")}</div>
        <Choice use="one" value={tab} onChange={setTab} options={[
          { key: "open", label: "รอทำ", label_en: "To do" }, { key: "done", label: "ทำแล้ว", label_en: "Done" }, { key: "dismissed", label: "ทิ้งแล้ว", label_en: "Dismissed" },
        ]} />
      </div>
      {err ? <ErrorState title={t("โหลดกล่องจากไลน์ไม่สำเร็จ", "Could not load the LINE inbox")} hint={err} onRetry={() => void load()} />
        : !rows ? <LoadingState />
        : rows.length === 0 ? <EmptyState icon={<Icon value="i:inbox" size={22} />} title={tab === "open" ? t("ไม่มีรูปค้าง", "Nothing waiting") : t("ยังไม่มีรายการ", "No items yet")}
            hint={tab === "open" ? t("แท็กบอทในกลุ่มไลน์แล้วส่งรูป ถ้าไม่มีใครกดตอบ จะมาอยู่ที่นี่", "Tag the bot in LINE and send photos — unanswered batches land here") : undefined} />
        : (
          <div className="space-y-2">
            {rows.map((r) => <InboxCard key={r.id} row={r} canAct={canAct} onOpenTask={onOpenTask} onDismiss={() => void dismiss(r)} onRestore={() => void restore(r)} onDone={() => void load()} post={post} />)}
          </div>
        )}
    </div>
  );
}

function InboxCard({ row: r, canAct, onOpenTask, onDismiss, onRestore, onDone, post }: {
  row: InboxRow; canAct: boolean; onOpenTask: (id: string) => void; onDismiss: () => void; onRestore: () => void; onDone: () => void;
  post: (b: Record<string, unknown>) => Promise<Record<string, unknown>>;
}) {
  const t = useT();
  const toast = useToast();
  const [mode, setMode] = useState<"new_task" | "existing_task" | "content_ref" | null>(null);
  const [due, setDue] = useState<string>(bangkokDate());
  const [task, setTask] = useState<CreativeTaskPickerValue | null>(null);
  const [editing, setEditing] = useState(false);
  const [brief, setBrief] = useState(r.text_body ?? "");
  const nImg = r.image_keys.length + r.pending_images;
  const when = new Date(r.last_message_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });

  const convert = async () => {
    if (!mode) return;
    try {
      const j = await post({ action: "convert", id: r.id, choice: mode, task_id: mode === "existing_task" ? task?.id : undefined, due_date: mode === "existing_task" ? null : due || null, brief: editing ? brief : undefined });
      const id = String(j.id ?? "");
      toast.action(j.kind === "content" ? t(`ลงแผนคอนเทนต์แล้ว ${j.no}`, `Content plan ${j.no} created`) : j.kind === "task_ref" ? t(`แนบรูปเข้างาน ${j.no} แล้ว`, `Attached to ${j.no}`) : t(`เปิดงาน ${j.no} แล้ว`, `Task ${j.no} created`),
        t("เปิดดู", "Open"), () => { if (j.kind === "content") window.open(String(j.link), "_blank"); else onOpenTask(id); });
      onDone();
    } catch (e) { toast.error((e as Error).message); }
  };
  const saveBrief = async () => {
    try { await post({ action: "edit", id: r.id, brief }); setEditing(false); toast.success(t("แก้บรีฟแล้ว", "Brief updated")); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="rounded-xl border border-slate-200 p-3 space-y-2">
      <div className="flex items-start gap-3">
        <div className="flex -space-x-2 shrink-0">
          {r.image_keys.slice(0, 4).map((k) => (
            // eslint-disable-next-line @next/next/no-img-element
            <a key={k} href={r2ImageUrl(k) ?? "#"} target="_blank" rel="noreferrer"><img src={r2ImageUrl(k, 160) ?? ""} alt="" className="w-14 h-14 rounded-lg object-cover border-2 border-white bg-slate-100" /></a>
          ))}
          {nImg > 4 && <div className="w-14 h-14 rounded-lg bg-slate-100 border-2 border-white flex items-center justify-center text-[12px] text-slate-500">+{nImg - 4}</div>}
          {nImg === 0 && <div className="w-14 h-14 rounded-lg bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-slate-300"><Icon value="i:image" size={16} /></div>}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] text-slate-800 font-medium truncate">{r.sender_name || t("ไม่ทราบชื่อ", "Unknown")} · {nImg} {t("รูป", "photos")}</div>
          <div className="text-[11px] text-slate-400 truncate">{r.group_name || t("กลุ่มไลน์", "LINE group")} · {when}{r.status === "open" ? ` · ${refStepLabel(r.step, t)}` : ""}</div>
          {editing ? (
            <div className="mt-1.5 space-y-1.5">
              <ERPTextarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} />
              <div className="flex gap-2 justify-end">
                <button type="button" className="h-8 px-3 rounded-lg text-[12px] text-slate-600 hover:bg-slate-100" onClick={() => { setBrief(r.text_body ?? ""); setEditing(false); }}>{t("ยกเลิก", "Cancel")}</button>
                <SaveButton size="sm" shortcut={false} onSave={saveBrief} />
              </div>
            </div>
          ) : (
            <div className="mt-1 text-[12px] text-slate-600 whitespace-pre-line line-clamp-3">{r.text_body || <span className="text-slate-400">{t("(ไม่มีข้อความ)", "(no text)")}</span>}</div>
          )}
        </div>
        {r.status === "open" && canAct && !editing && (
          <button type="button" className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0" title={t("แก้บรีฟ", "Edit brief")} onClick={() => setEditing(true)}><Icon value="i:pencil" size={13} /></button>
        )}
      </div>

      {r.status === "done" && (
        <div className="text-[12px] text-emerald-700 flex items-center gap-2">
          <Icon value="i:check" size={13} />
          {r.result_kind === "content" ? t("ลงแผนคอนเทนต์", "Content plan") : r.result_kind === "task_ref" ? t("แนบเข้างาน", "Attached to") : t("เปิดงาน", "Task")} {r.result_no}
          {r.done_by_name ? <span className="text-slate-400">· {r.done_by_name}</span> : null}
          {r.result_id && (r.result_kind === "content"
            ? <a className="text-violet-600 hover:underline" href={`/tasks/content-calendar?content=${r.result_id}`} target="_blank" rel="noreferrer">{t("เปิด", "Open")}</a>
            : <button type="button" className="text-violet-600 hover:underline" onClick={() => onOpenTask(r.result_id!)}>{t("เปิด", "Open")}</button>)}
        </div>
      )}
      {r.status === "dismissed" && (
        <div className="flex items-center gap-2 text-[12px] text-slate-500">
          {t("ทิ้งโดย", "Dismissed by")} {r.dismissed_by_name || "—"}
          {canAct && <button type="button" className="text-violet-600 hover:underline" onClick={onRestore}>{t("กู้คืน", "Restore")}</button>}
        </div>
      )}

      {r.status === "open" && canAct && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {([["new_task", t("เปิดงานใหม่", "New task"), "i:plus"], ["existing_task", t("Ref ของงานที่มี", "Ref for a task"), "i:paperclip"], ["content_ref", t("Ref คอนเทนต์", "Content ref"), "i:calendar"]] as const).map(([k, label, icon]) => (
              <button key={k} type="button" onClick={() => setMode(mode === k ? null : k)}
                className={`h-8 px-3 rounded-lg border text-[12px] inline-flex items-center gap-1 ${mode === k ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                <Icon value={icon} size={12} />{label}
              </button>
            ))}
            <button type="button" onClick={onDismiss} className="h-8 px-3 rounded-lg text-[12px] text-slate-500 hover:bg-slate-100 inline-flex items-center gap-1 ml-auto"><Icon value="i:trash" size={12} />{t("ทิ้ง", "Dismiss")}</button>
          </div>
          {mode && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg bg-slate-50 p-2">
              {mode === "existing_task"
                ? <div className="flex-1 min-w-0"><CreativeTaskPicker value={task} onChange={setTask} placeholder={t("เลือกงานที่จะแนบรูป…", "Pick the task to attach to…")} /></div>
                : <div className="flex items-center gap-2 flex-1"><span className="text-[12px] text-slate-600 shrink-0">{mode === "new_task" ? t("กำหนดส่ง", "Due") : t("วันลงแผน", "Plan date")}</span><DateInput value={due} onChange={setDue} /></div>}
              <SaveButton size="sm" shortcut={false} disabled={mode === "existing_task" && !task} label={t("ทำเลย", "Go")} onSave={convert} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
