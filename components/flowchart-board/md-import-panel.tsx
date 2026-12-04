"use client";

// ============================================================
// หน้าต่าง "นำเข้า md" ของกระดานแผนผังกลาง (เจ้าของเลือกแบบ B + ข้อ 1-6 · 2026-12-04)
//   ปุ่ม "นำเข้า md" บนแถบเครื่องมือ / ลากไฟล์ .md มาวางบนกระดาน → หน้าต่างนี้ (คอม = มุมขวาบน · มือถือ = ล่างจอเต็มกว้าง)
//   วางข้อความที่คุยกับ Claude / ChatGPT หรือเลือกไฟล์ → "ดูภาพร่าง" (แปลงในเครื่อง ไม่เสียค่า AI) → เส้นประบนกระดาน
//   → "ใส่ลงกระดาน" (1 ขั้นในประวัติ · Ctrl+Z ย้อนได้) / "ยกเลิก"
//   ข้อเสนอ 3 คัดลอกคำสั่งให้แชต · ข้อ 4 จัดด้วย AI (ด่านกลาง ai.voice_assistant · โชว์เมื่อเปิดผู้ช่วยเสียงให้คนนี้) · ข้อ 6 ส่งออกเป็น .md
// กติกาแปลง: lib/flowchart-markdown · ภาพร่าง/ใส่ลงกระดาน = ตัวเดียวกับสั่งด้วยเสียง (lib/flowchart-voice)
// ============================================================

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { copyText } from "@/components/copy-button";
import { apiFetch } from "@/lib/api";
import { downloadBlob } from "@/lib/image-clipboard";
import { MD_CHAT_PROMPT, markdownToBoardOps, type MdImportStats } from "@/lib/flowchart-markdown";
import { describeBoardOps, type BoardRefMap, type BoardSummary, type BoardVoiceOp } from "@/lib/flowchart-voice";

type T = (th: string, en: string) => string;
type Prev = { stats: MdImportStats; warnings: string[]; lines: string[]; skipped: number; ready: boolean };

export const MD_FILE_RE = /\.(md|markdown|txt)$/i;
const MAX_FILE = 1_000_000;

export function BoardMdImportPanel({ t, entity, fileName, aiEnabled, seed, getBoard, getMarkdown, preview, apply, cancel, onClose, notify }: {
  t: T;
  /** "ชนิด/รหัสกระดาน" ลงประวัติ (ปุ่ม AI) */
  entity: string;
  /** ชื่อไฟล์ตอนส่งออก */
  fileName: string;
  /** โชว์ปุ่ม "จัดด้วย AI" (ผู้ดูแลเปิดผู้ช่วยเสียงให้คนนี้) */
  aiEnabled: boolean;
  /** ข้อความตั้งต้น (ลากไฟล์มาวาง) — เปลี่ยน key = โหลดใหม่ */
  seed: { key: number; text: string; name?: string } | null;
  getBoard: () => { summary: BoardSummary; refs: BoardRefMap };
  getMarkdown: () => string;
  preview: (ops: BoardVoiceOp[], refs: BoardRefMap) => { skipped: number; empty: boolean };
  apply: () => void;
  cancel: () => void;
  onClose: () => void;
  notify: (msg: string, variant?: "success" | "error") => void;
}) {
  const [text, setText] = useState("");
  const [zones, setZones] = useState(true);
  const [prev, setPrev] = useState<Prev | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [beforeAi, setBeforeAi] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const [help, setHelp] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);

  const show = (md: string, z = zones) => {
    cancel(); setErr(null); setDetail(false);
    if (!md.trim()) { setPrev(null); return; }
    const { summary, refs } = getBoard();
    const r = markdownToBoardOps(md, summary, { zones: z });
    if (!r.ops.length) { setPrev({ stats: r.stats, warnings: r.warnings, lines: [], skipped: 0, ready: false }); return; }
    const p = preview(r.ops, refs);
    setPrev({ stats: r.stats, warnings: r.warnings, lines: describeBoardOps(r.ops, summary), skipped: p.skipped, ready: !p.empty });
  };

  // ลากไฟล์มาวางบนกระดาน → โหลดข้อความ + โชว์ภาพร่างทันที
  useEffect(() => {
    if (!seed) return;
    setText(seed.text); setBeforeAi(null); show(seed.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); cancel(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cancel, onClose]);

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    if (!MD_FILE_RE.test(f.name)) { setErr(t("รับเฉพาะไฟล์ .md / .markdown / .txt", "Only .md / .markdown / .txt files")); return; }
    if (f.size > MAX_FILE) { setErr(t("ไฟล์ใหญ่เกิน 1 MB", "File is over 1 MB")); return; }
    const s = await f.text();
    setText(s); setBeforeAi(null); show(s);
  };

  const tidy = async () => {
    if (!text.trim() || busy) return;
    setBusy(true); setErr(null); cancel(); setPrev(null);
    try {
      const r = await apiFetch("/api/voice-assistant/board", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "md", text, entity }) });
      const j = (await r.json().catch(() => ({}))) as { markdown?: string; error?: string };
      if (!r.ok || !j.markdown) throw new Error(j.error || t("AI จัดข้อความไม่ได้ตอนนี้ ลองใหม่อีกครั้ง", "AI couldn't tidy the text"));
      setBeforeAi(text); setText(j.markdown); show(j.markdown);
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("ทำไม่สำเร็จ", "Something went wrong"));
    } finally {
      setBusy(false);
    }
  };

  const exportMd = async () => {
    const md = getMarkdown();
    if (!md.trim()) { notify(t("กระดานยังว่าง ไม่มีอะไรให้ส่งออก", "The board is empty"), "error"); return; }
    downloadBlob(new Blob([md], { type: "text/markdown;charset=utf-8" }), `${(fileName || "flowchart").replace(/[\\/:*?"<>|]+/g, "-")}.md`);
    const ok = await copyText(md);
    notify(ok ? t("ส่งออกเป็นไฟล์ .md แล้ว + คัดลอกข้อความไว้ให้วางในแชตได้เลย", "Saved .md and copied the text") : t("ส่งออกเป็นไฟล์ .md แล้ว", "Saved .md"));
  };
  const copyPrompt = async () => {
    const ok = await copyText(MD_CHAT_PROMPT);
    notify(ok ? t("คัดลอกคำสั่งแล้ว — วางท้ายแชตกับ Claude / ChatGPT แล้วเอาคำตอบมาวางที่นี่", "Prompt copied — paste it at the end of your chat") : t("คัดลอกไม่ได้ ลองใหม่อีกครั้ง", "Couldn't copy"), ok ? "success" : "error");
  };

  const doApply = () => { apply(); setPrev(null); setText(""); setBeforeAi(null); onClose(); };
  const doCancel = () => { cancel(); setPrev(null); };
  const s = prev?.stats;
  const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";

  return (
    <div role="dialog" aria-label={t("นำเข้า md ลงกระดาน", "Import Markdown")}
      className="absolute right-2 top-2 z-30 flex max-h-[calc(100%-1rem)] w-[26rem] flex-col overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-xl max-sm:inset-x-2 max-sm:bottom-2 max-sm:top-auto max-sm:w-auto"
      onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onCopy={(e) => e.stopPropagation()} onPaste={(e) => e.stopPropagation()}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.stopPropagation(); } }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void pickFile(e.dataTransfer.files[0]); } }}>
      <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2">
        <Icon value="i:file-import" className="text-emerald-600" />
        <span className="flex-1 text-[13px] font-medium text-slate-800">{t("นำเข้า md ลงกระดาน", "Import Markdown")}</span>
        <button type="button" onClick={() => setHelp((x) => !x)} className={`rounded-md p-1 text-slate-500 hover:bg-slate-100 ${help ? "bg-emerald-50 text-emerald-700" : ""}`} title={t("รูปแบบที่อ่านได้", "Format")} aria-label={t("รูปแบบที่อ่านได้", "Format")}><Icon value="i:help-circle" /></button>
        <button type="button" onClick={() => { cancel(); onClose(); }} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" title={t("ปิด (Esc)", "Close (Esc)")} aria-label={t("ปิด", "Close")}><Icon value="i:x" /></button>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
        {help && (
          <div className="rounded-lg bg-slate-50 p-2 text-[11.5px] leading-relaxed text-slate-600">
            <div><b># หัวข้อใหญ่</b> = {t("กรอบโซน (ถ้าติ๊กไว้)", "zone frame")} · <b>## หัวข้อ</b> = {t("กล่อง", "box")}</div>
            <div><b>- [ ]</b> / <b>- [x]</b> = {t("ข้อติ๊ก (ย่อหน้าเข้า = ข้อย่อย)", "checkbox (indent = sub-item)")} · <b>-</b> / <b>1.</b> = {t("บุลเล็ต", "bullets")}</div>
            <div><b>A → B</b> = {t("เส้นเชื่อม (ชื่อตรงหัวข้อ/ข้อ/กล่องเดิม)", "line (matches a heading, item or existing box)")}</div>
            <div>{t("ย่อหน้าลอย = โน้ต · ตาราง = กล่องบุลเล็ต · โค้ด = ข้าม", "paragraph = note · table = bullets · code = skipped")}</div>
          </div>
        )}

        <div className="flex flex-wrap gap-1">
          <button type="button" className={btn} onClick={() => fileRef.current?.click()}><Icon value="i:upload" />{t("เลือกไฟล์", "Pick file")}</button>
          <button type="button" className={btn} onClick={() => void copyPrompt()} title={t("คำสั่งให้แชตตอบเป็นรูปแบบที่กระดานอ่านได้", "Prompt that makes the chat answer in this format")}><Icon value="i:copy" />{t("คำสั่งให้แชต", "Chat prompt")}</button>
          <button type="button" className={btn} onClick={() => void exportMd()} title={t("ส่งออกกระดานนี้เป็นไฟล์ .md (นำกลับเข้ามาได้)", "Export this board as .md")}><Icon value="i:download" />{t("ส่งออก .md", "Export .md")}</button>
          <input ref={fileRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={(e) => { void pickFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>

        <textarea ref={boxRef} rows={8} value={text} onChange={(e) => { setText(e.target.value); if (prev) { cancel(); setPrev(null); } }}
          placeholder={t("วางข้อความจาก Claude / ChatGPT ที่นี่ หรือลากไฟล์ .md มาวาง\n\n## รับของ\n- [ ] นับจำนวน\n- [ ] เช็กตำหนิ\n\n## เส้นเชื่อม\n- รับของ → ตรวจของ", "Paste text from Claude / ChatGPT or drop a .md file")}
          className="w-full resize-y rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[12px] leading-snug outline-none focus:border-emerald-400" />

        <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-slate-700">
          <input type="checkbox" checked={zones} onChange={(e) => { setZones(e.target.checked); if (prev && text.trim()) show(text, e.target.checked); }} />
          {t("หัวข้อใหญ่ (#) เป็นกรอบโซน ครอบกล่องข้างใต้", "Top headings (#) become zone frames")}
        </label>

        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => show(text)} disabled={!text.trim() || busy}
            className="h-9 rounded-lg bg-emerald-600 px-3 text-[13px] font-medium text-white hover:bg-emerald-700 disabled:opacity-40">{t("ดูภาพร่าง", "Preview")}</button>
          {aiEnabled && (
            <button type="button" onClick={() => void tidy()} disabled={!text.trim() || busy}
              title={t("ข้อความยังไม่เป็นรูปแบบ — ให้ AI จัดเป็นหัวข้อ/ข้อ/เส้นก่อน (เสียค่า AI · แก้ข้อความได้ก่อนใส่)", "Let AI tidy unformatted text first (uses AI credit)")}
              className={`${btn} h-9`}><Icon value={busy ? "i:loader-2" : "i:sparkles"} className={busy ? "animate-spin" : ""} />{busy ? t("AI กำลังจัด…", "Tidying…") : t("จัดด้วย AI", "Tidy with AI")}</button>
          )}
          {beforeAi != null && !busy && (
            <button type="button" onClick={() => { setText(beforeAi); setBeforeAi(null); cancel(); setPrev(null); }} className="h-9 px-1 text-[12px] text-slate-500 underline hover:text-slate-700">{t("ย้อนข้อความเดิม", "Restore original")}</button>
          )}
        </div>

        {err && <div className="rounded-lg bg-rose-50 px-2 py-1.5 text-[12px] text-rose-700">{err}</div>}

        {prev && s && (
          <div className="rounded-lg border border-slate-200 p-2">
            {prev.ready ? (
              <div className="text-[12.5px] text-slate-800">
                {t("จะเพิ่ม", "Will add")} <b>{s.boxes}</b> {t("กล่อง", "boxes")}{s.items ? <> · <b>{s.items}</b> {t("ข้อ", "items")}</> : null}{s.edges ? <> · <b>{s.edges}</b> {t("เส้น", "lines")}</> : null}{s.zones ? <> · <b>{s.zones}</b> {t("กรอบโซน", "zones")}</> : null}
                <div className="text-[11px] text-slate-500">{t("เส้นประฟ้าบนกระดาน = ของที่จะใส่ · วางทางขวาของของเดิม", "Dashed blue on the board = what will be added")}</div>
              </div>
            ) : (
              <div className="text-[12px] text-slate-500">{t("ไม่เจอหัวข้อ/รายการที่แปลงได้ ลองกด ? ดูรูปแบบ หรือ \"จัดด้วย AI\"", "Nothing to convert — see ? for the format")}</div>
            )}
            {[...prev.warnings, ...(prev.skipped ? [t(`ข้าม ${prev.skipped} คำสั่งที่ทำไม่ได้`, `Skipped ${prev.skipped}`)] : [])].map((w, i) => (
              <div key={i} className="mt-1 flex items-start gap-1 rounded-md bg-amber-50 px-1.5 py-1 text-[11.5px] text-amber-800"><Icon value="i:alert-triangle" className="mt-0.5 shrink-0" />{w}</div>
            ))}
            {prev.ready && prev.lines.length > 0 && (
              <button type="button" onClick={() => setDetail((x) => !x)} className="mt-1 text-[11.5px] text-slate-500 underline">{detail ? t("ซ่อนรายละเอียด", "Hide details") : t(`ดูรายละเอียด (${prev.lines.length} รายการ)`, `Details (${prev.lines.length})`)}</button>
            )}
            {detail && (
              <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-4 text-[12px] text-slate-700">
                {prev.lines.map((l, i) => <li key={i}>{l}</li>)}
              </ul>
            )}
            {prev.ready && (
              <div className="mt-2 flex gap-1.5">
                <button type="button" onClick={doApply} className="h-9 flex-1 rounded-lg bg-blue-600 px-3 text-[13px] font-medium text-white hover:bg-blue-700">{t("ใส่ลงกระดาน", "Apply to board")}</button>
                <button type="button" onClick={doCancel} className="h-9 rounded-lg border border-slate-300 px-3 text-[13px] text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
