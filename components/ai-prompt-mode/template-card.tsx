"use client";

/**
 * 🤖 การ์ด "prompt กลางของปุ่ม AI" ในศูนย์ AI (/admin/paid-services) — แอดมินแก้ prompt ที่ใช้ทั้งตอนเรียก AI และตอนคัดลอกในโหมด prompt
 *   แก้ → บันทึก (อันเดิมเก็บเป็นประวัติ) · กดประวัติ = เอากลับมาใช้ · คืนค่าเดิม = ใช้ prompt ในโค้ด · ทุกอย่างย้อนได้ + ลงประวัติ
 *   ปุ่มที่มีโหมด prompt = AI_PROMPT_BUTTONS (lib/ai-prompt-mode.ts)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { formatDateTime } from "@/lib/date";
import { tr } from "@/lib/lang";
import { AI_PROMPT_BUTTONS, AI_PROMPT_NOT_NEEDED, type AiPromptButton } from "@/lib/ai-prompt-mode";
import { PAID_SERVICES } from "@/lib/paid-services";

type Info = { template: string; is_custom: boolean; default_prompt: string; template_by: string | null; template_at: string | null; history: { id: string; body: string; updated_at: string }[] };

async function write(method: "PUT" | "DELETE", body?: unknown, key?: string) {
  const res = await apiFetch(method === "DELETE" ? `/api/ai-prompts?key=${encodeURIComponent(key ?? "")}` : "/api/ai-prompts",
    { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Couldn't save. Please try again."));
}
const btnName = (t: (th: string, en: string) => string, b: AiPromptButton) => t(b.th, b.en ?? b.th);

/** บริการ AI ที่ยังไม่มีโหมด prompt (ทยอยเพิ่มทีละกลุ่ม) */
const PENDING = PAID_SERVICES.filter((s) => !AI_PROMPT_NOT_NEEDED.has(s.key) && !AI_PROMPT_BUTTONS.some((b) => b.key === s.key));

export function PromptTemplatesCard({ canManage }: { canManage: boolean }) {
  const t = useT();
  const [open, setOpen] = useState<AiPromptButton | null>(null);
  const [showPending, setShowPending] = useState(false);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2">
        <Icon name="pencil" />
        <h2 className="text-sm font-semibold text-slate-800">{t("ปุ่มที่มีโหมด prompt แล้ว", "Buttons with prompt mode")} ({AI_PROMPT_BUTTONS.length})</h2>
      </div>
      <p className="mt-1 text-[12px] text-slate-500">{t("ปุ่มที่มีโหมด prompt: ถ้าบริการปิด/งบหมด ระบบให้คัดลอก prompt ไปวางใน ChatGPT / Gemini เองได้ฟรี · ผู้ใช้เลือกโหมด prompt เองได้ (ระบบจำต่อคน) · กด \"แก้ prompt\" ดูว่ามีผลตอนไหน", "Buttons with prompt mode: if the service is off or over budget, people can copy the prompt into ChatGPT / Gemini for free · people can pick prompt mode themselves (remembered per person) · press \"Edit prompt\" to see when it applies")}</p>
      <ul className="mt-2 divide-y divide-slate-100">
        {AI_PROMPT_BUTTONS.map((b) => (
          <li key={b.key} className="flex items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-slate-700">{btnName(t, b)}</span>
              {b.where && <span className="block truncate text-[11px] text-slate-400">{b.where}</span>}
            </span>
            {b.copyOnly && <span className="rounded bg-sky-50 px-1.5 text-[11px] text-sky-700" title={t("ไม่มี AI ในระบบคู่กัน — ผู้ใช้คัดลอกไปวางใน ChatGPT / Gemini เอง", "No in-app AI behind it — people copy it into ChatGPT / Gemini themselves")}>{t("คัดลอกอย่างเดียว", "Copy only")}</span>}
            <span className="text-[11px] text-slate-400">{b.result === "image" ? t("ได้รูป", "Image") : t("ได้ข้อความ", "Text")}</span>
            <button type="button" onClick={() => setOpen(b)} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] text-slate-700 hover:bg-slate-50">{canManage ? t("แก้ prompt", "Edit prompt") : t("ดู prompt", "View prompt")}</button>
          </li>
        ))}
      </ul>
      {PENDING.length > 0 && (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <button type="button" onClick={() => setShowPending((v) => !v)} aria-expanded={showPending} className="inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-700">
            <Icon name={showPending ? "chevron-down" : "chevron-right"} />{t("ยังไม่มีโหมด prompt — ทยอยเพิ่มทีละกลุ่ม", "No prompt mode yet — being added group by group")} ({PENDING.length})
          </button>
          {showPending && (
            <ul className="mt-1 grid gap-x-4 gap-y-0.5 text-[12px] text-slate-500 sm:grid-cols-2">
              {PENDING.map((s) => <li key={s.key} className="truncate">· {t(s.th, s.en)}</li>)}
            </ul>
          )}
        </div>
      )}
      {open && <TemplateModal btn={open} canManage={canManage} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** ป๊อปแก้ prompt กลางของปุ่ม — ใช้ในศูนย์ AI และจากป๊อปของฟีเจอร์ (เช่น ป๊อป prompt การ์ด AI) · onClose หลังบันทึก = ให้หน้าเรียก reload เอง */
export function PromptTemplateModal({ btn, canManage, onClose }: { btn: AiPromptButton; canManage: boolean; onClose: () => void }) {
  return <TemplateModal btn={btn} canManage={canManage} onClose={onClose} />;
}

function TemplateModal({ btn, canManage, onClose }: { btn: AiPromptButton; canManage: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/ai-prompts?key=${encodeURIComponent(btn.key)}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Couldn't load"));
      setInfo(j.data); setText(j.data.template);
    } catch (e) { setError((e as Error).message); }
  }, [btn.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  const dirty = !!info && text !== info.template;

  const put = async (body: string, msg: string) => {
    const before = info?.template ?? btn.defaultPrompt;
    await write("PUT", { service_key: btn.key, body });
    await load();
    toast.undo(msg, async () => {
      try { await write("PUT", { service_key: btn.key, body: before }); await load(); toast.success(t("ย้อนแล้ว", "Undone")); }
      catch (e) { toast.error((e as Error).message); }
    });
  };
  const save = async () => { try { await put(text, t("บันทึก prompt กลางแล้ว", "Default prompt saved")); } catch (e) { toast.error((e as Error).message); } };
  const reset = async () => {
    if (!info?.is_custom) return;
    const before = info.template;
    try {
      await write("DELETE", undefined, btn.key); await load();
      toast.undo(t("คืนค่าเดิมแล้ว", "Restored the original"), async () => {
        try { await write("PUT", { service_key: btn.key, body: before }); await load(); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <ERPModal open onClose={onClose} title={`${t("prompt กลาง", "Default prompt")} — ${btnName(t, btn)}`} size="lg" hasUnsavedChanges={dirty} storageKey="ai-prompt-template">
      {error ? <p className="text-sm text-rose-600">{error}</p> : !info ? <p className="text-sm text-slate-500">{t("กำลังโหลด…", "Loading…")}</p> : (
        <div className="space-y-3">
          <div className="text-[12px] text-slate-500">
            {info.is_custom ? `${t("แก้โดย", "Edited by")} ${info.template_by ?? t("แอดมิน", "admin")}${info.template_at ? ` · ${formatDateTime(info.template_at)}` : ""}` : t("ใช้ค่าเดิมในระบบ", "Using the built-in default")}
            {" · "}{t("ตัวแปร", "Variables")}: {btn.vars.map((v) => <code key={v.key} className="mx-0.5 rounded bg-slate-100 px-1">{`{{${v.key}}}`}</code>)} ({btn.vars.map((v) => t(v.th, v.en ?? v.th)).join(" · ")})
          </div>
          {(btn.templateScope === "copy" || btn.templateNote) && (
            <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-800">
              {btn.templateScope === "copy" ? t("prompt นี้มีผลเฉพาะตอนคัดลอกในโหมด prompt (ตอนให้ AI ทำยังใช้คำสั่งเดิม)", "This prompt only applies when copying in prompt mode (the in-app AI still uses its own instructions)") : ""}
              {btn.templateNote ? `${btn.templateScope === "copy" ? " · " : ""}${t(btn.templateNote, btn.templateNoteEn ?? btn.templateNote)}` : ""}
            </p>
          )}
          <textarea value={text} onChange={(e) => setText(e.target.value)} readOnly={!canManage} rows={10}
            className="w-full rounded-md border border-slate-300 p-2 font-mono text-[12px] leading-5" aria-label={t("prompt กลาง", "Default prompt")} />
          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <SaveButton onSave={save} disabled={!dirty} />
              {dirty && <button type="button" onClick={() => setText(info.template)} className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ทิ้งที่แก้", "Discard changes")}</button>}
              {info.is_custom && <button type="button" onClick={() => void reset()} className="ml-auto h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("คืนค่าเดิม", "Restore original")}</button>}
            </div>
          )}
          {info.history.length > 0 && (
            <div>
              <div className="mb-1 text-[12px] font-medium text-slate-600">{t("ประวัติ (กด = เอากลับมาใช้)", "History (press to use again)")}</div>
              <ul className="max-h-48 divide-y divide-slate-100 overflow-auto rounded-md border border-slate-200">
                {info.history.map((h) => (
                  <li key={h.id} className="flex items-center gap-2 px-2 py-1.5 text-[12px]">
                    <span className="w-28 shrink-0 text-slate-500">{formatDateTime(h.updated_at)}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-700" title={h.body}>{h.body.replace(/\s+/g, " ")}</span>
                    {canManage && <button type="button" onClick={() => setText(h.body)} className="rounded border border-slate-300 px-2 py-0.5 text-slate-600 hover:bg-slate-50">{t("ใช้อันนี้", "Use this")}</button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}
