"use client";

// ============================================================
// แผง "สั่งกระดานด้วยเสียง" (ของกระดานแผนผังกลาง · เจ้าของเลือกแบบ B + ข้อ 1-5 · 2026-12-04)
//   ปุ่ม "สั่งด้วยเสียง" บนแถบเครื่องมือกระดาน → แผงนี้ (คอม = มุมขวาบนของกระดาน · มือถือ = ล่างจอเต็มกว้าง)
//   กดค้าง/แตะไมค์ (ตัวฟังเสียงกลาง useVoiceInput) หรือพิมพ์ → /api/voice-assistant/board → กระดานโชว์เส้นประฟ้า (ยังไม่บันทึก)
//   → "ใส่ลงกระดาน" (1 ขั้นในประวัติ · Ctrl+Z ย้อนได้) / "ยกเลิก"
// ไม่บันทึกเอง · ไม่ลบเอง — ทุกอย่างผ่านการกดของคน · กติกา: lib/flowchart-voice
// ============================================================

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useVoiceInput } from "@/components/voice-assistant/use-voice-input";
import { apiFetch } from "@/lib/api";
import { boardOpsRisky, describeBoardOps, type BoardRefMap, type BoardSummary, type BoardVoiceOp } from "@/lib/flowchart-voice";

type T = (th: string, en: string) => string;
type Prev = { say: string; lines: string[]; risky: boolean; ops: BoardVoiceOp[] };

const EXAMPLES = [
  "เพิ่มกล่อง รับของเข้าโกดัง",
  "เพิ่มรายการงาน ชื่อตรวจของ มีข้อ นับจำนวน, เช็กตำหนิ, ถ่ายรูป",
  "เชื่อมรับของเข้าโกดัง ไปที่ตรวจของ",
  "เชื่อมข้อเช็กตำหนิ ไปกล่องใหม่ ส่งคืนร้าน สีแดง",
  "เพิ่มข้อ ติดป้ายราคา ในกล่องนี้ มีข้อย่อย ป้ายหน้า, ป้ายหลัง",
  "ติ๊กข้อนับจำนวนว่าเสร็จ",
  "จัดเรียงให้หน่อย",
];

export function BoardVoicePanel({ t, listen, entity, selectedCount, getBoard, preview, apply, cancel, onClose }: {
  t: T;
  /** ศูนย์ AI เปิดตัวฟังของ OpenAI ให้คนนี้ไหม (ปิด = ใช้ตัวฟังของเบราว์เซอร์) */
  listen: boolean;
  /** "ชนิด/รหัสกระดาน" ลงประวัติ */
  entity: string;
  selectedCount: number;
  getBoard: () => { summary: BoardSummary; refs: BoardRefMap };
  /** โชว์เส้นประบนกระดาน → คืนจำนวนคำสั่งที่ทำไม่ได้ + มีอะไรเปลี่ยนไหม */
  preview: (ops: BoardVoiceOp[], refs: BoardRefMap) => { skipped: number; empty: boolean };
  apply: () => void;
  cancel: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [prev, setPrev] = useState<Prev | null>(null);
  const [help, setHelp] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);

  const send = async (said: string) => {
    const q = said.replace(/\s+/g, " ").trim();
    if (!q || busy) return;
    setBusy(true); setErr(null); cancel(); setPrev(null);
    try {
      const { summary, refs } = getBoard();
      const r = await apiFetch("/api/voice-assistant/board", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: q, board: summary, entity }) });
      const j = (await r.json().catch(() => ({}))) as { say?: string; ops?: BoardVoiceOp[]; error?: string };
      if (!r.ok || j.error) throw new Error(j.error || t("ผู้ช่วยตอบไม่ได้ตอนนี้ ลองใหม่อีกครั้ง", "The assistant can't answer right now"));
      const ops = j.ops ?? [];
      if (!ops.length) { setPrev({ say: j.say ?? "", lines: [], risky: false, ops }); return; }
      const p = preview(ops, refs);
      const lines = describeBoardOps(ops, summary);
      if (p.skipped) lines.push(t(`ข้าม ${p.skipped} คำสั่งที่ทำไม่ได้ (กล่องอาจถูกลบไปแล้ว)`, `Skipped ${p.skipped} step(s)`));
      setPrev({ say: j.say ?? "", lines, risky: boardOpsRisky(ops), ops: p.empty ? [] : ops });
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("ทำไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong"));
    } finally {
      setBusy(false);
    }
  };
  const sendRef = useRef(send); sendRef.current = send;

  const v = useVoiceInput({
    listenAvailable: listen,
    onInterim: (s) => setText(s),
    onText: (s) => { setText(s); void sendRef.current(s); },   // พูดจบ = ส่งเลย (ยังต้องกด "ใส่ลงกระดาน" อีกที)
    disabled: busy,
  });

  // Esc = ปิดแผง (ล้างเส้นประ)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); cancel(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cancel, onClose]);

  const doApply = () => { apply(); setPrev(null); setText(""); boxRef.current?.focus(); };
  const doCancel = () => { cancel(); setPrev(null); };
  const listening = v.phase === "recording" || v.phase === "starting";
  const micLabel = v.phase === "starting" ? t("รอสีแดงแล้วค่อยพูด…", "Wait for red…")
    : v.phase === "recording" ? (v.latched ? t(`กำลังฟัง ${v.elapsed} วิ · แตะอีกครั้งเพื่อส่ง`, `Listening ${v.elapsed}s · tap to send`) : t(`กำลังฟัง ${v.elapsed} วิ · ปล่อยเพื่อส่ง`, `Listening ${v.elapsed}s · release to send`))
    : v.phase === "transcribing" ? t("กำลังแปลงเสียงเป็นข้อความ…", "Transcribing…")
    : busy ? t("กำลังเข้าใจคำสั่ง…", "Thinking…")
    : t("กดค้างแล้วพูด · หรือแตะ 1 ครั้ง = ฟังค้าง", "Hold to talk · or tap once");

  return (
    <div role="dialog" aria-label={t("สั่งกระดานด้วยเสียง", "Voice commands for the board")}
      className="absolute right-2 top-2 z-30 flex max-h-[calc(100%-1rem)] w-[22rem] flex-col overflow-hidden rounded-xl border border-blue-200 bg-white shadow-xl max-sm:inset-x-2 max-sm:bottom-2 max-sm:top-auto max-sm:w-auto"
      onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onCopy={(e) => e.stopPropagation()} onPaste={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2">
        <Icon value="i:microphone" className="text-blue-600" />
        <span className="flex-1 text-[13px] font-medium text-slate-800">{t("สั่งกระดานด้วยเสียง", "Voice commands")}</span>
        <button type="button" onClick={() => setHelp((x) => !x)} className={`rounded-md p-1 text-slate-500 hover:bg-slate-100 ${help ? "bg-blue-50 text-blue-600" : ""}`} title={t("ตัวอย่างคำสั่ง", "Examples")} aria-label={t("ตัวอย่างคำสั่ง", "Examples")}><Icon value="i:help-circle" /></button>
        <button type="button" onClick={() => { cancel(); onClose(); }} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" title={t("ปิด (Esc)", "Close (Esc)")} aria-label={t("ปิด", "Close")}><Icon value="i:x" /></button>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
        {help && (
          <div className="rounded-lg bg-slate-50 p-2">
            <div className="mb-1 text-[11px] text-slate-500">{t("แตะตัวอย่างเพื่อใส่ในช่อง (แก้ได้ก่อนส่ง)", "Tap an example to use it")}</div>
            <div className="flex flex-wrap gap-1">
              {EXAMPLES.map((x) => (
                <button key={x} type="button" onClick={() => { setText(x); setHelp(false); boxRef.current?.focus(); }}
                  className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-left text-[11.5px] text-slate-600 hover:border-blue-300 hover:text-blue-700">{x}</button>
              ))}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500">{t("ลบ / ย้าย / จัดเรียง ทำได้ แต่ต้องกดยืนยัน · กด Ctrl+Z ย้อนได้เสมอ", "Delete / move / arrange need a confirm · Ctrl+Z undoes")}</div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <button type="button" {...v.holdProps} disabled={busy}
            className={`relative grid h-12 w-12 shrink-0 select-none place-items-center rounded-full text-white transition touch-none ${listening ? "bg-rose-500" : "bg-blue-600 hover:bg-blue-700"} disabled:opacity-50`}
            aria-label={t("กดค้างแล้วพูด", "Hold to talk")}>
            {listening && <span className="absolute inset-0 animate-ping rounded-full bg-rose-400 opacity-40" />}
            <Icon value={v.phase === "transcribing" || busy ? "i:loader-2" : "i:microphone"} className={`relative text-xl ${v.phase === "transcribing" || busy ? "animate-spin" : ""}`} />
          </button>
          <div className="min-w-0 text-[12px] text-slate-500">
            {micLabel}
            {selectedCount > 0 && !listening && <div className="text-[11px] text-blue-600">{t(`เลือกอยู่ ${selectedCount} กล่อง — พูดว่า "กล่องนี้" ได้`, `${selectedCount} selected — say "this box"`)}</div>}
          </div>
        </div>

        <div className="flex items-end gap-1.5">
          <textarea ref={boxRef} rows={2} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }}
            placeholder={t("หรือพิมพ์คำสั่ง เช่น เพิ่มกล่อง รับของ แล้วเชื่อมกับตรวจของ", "Or type a command")}
            className="min-h-[2.5rem] flex-1 resize-none rounded-lg border border-slate-200 px-2 py-1.5 text-[13px] outline-none focus:border-blue-400" />
          <button type="button" onClick={() => void send(text)} disabled={busy || !text.trim()}
            className="h-9 shrink-0 rounded-lg border border-slate-300 px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("ส่ง", "Send")}</button>
        </div>

        {err && <div className="rounded-lg bg-rose-50 px-2 py-1.5 text-[12px] text-rose-700">{err}</div>}

        {prev && (
          <div className="rounded-lg border border-slate-200 p-2">
            {prev.say && <div className="mb-1 text-[12.5px] text-slate-700">{prev.say}</div>}
            {prev.lines.length > 0 && (
              <>
                <div className="text-[11px] text-slate-500">{t("ระบบจะ… (เส้นประฟ้าบนกระดาน = ของที่จะเปลี่ยน)", "Will do… (dashed blue = changes)")}</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] text-slate-800">
                  {prev.lines.map((l, i) => <li key={i}>{l}</li>)}
                </ul>
              </>
            )}
            {prev.risky && prev.ops.length > 0 && (
              <div className="mt-1.5 flex items-start gap-1 rounded-md bg-amber-50 px-1.5 py-1 text-[11.5px] text-amber-800">
                <Icon value="i:alert-triangle" className="mt-0.5 shrink-0" />{t("มีลบหรือย้ายของเดิม — ดูกล่องสีแดง/จางบนกระดานก่อนกด (Ctrl+Z ย้อนได้)", "Deletes or moves existing boxes — check first (Ctrl+Z undoes)")}
              </div>
            )}
            {prev.ops.length > 0 ? (
              <div className="mt-2 flex gap-1.5">
                <button type="button" onClick={doApply} className="h-9 flex-1 rounded-lg bg-blue-600 px-3 text-[13px] font-medium text-white hover:bg-blue-700">{t("ใส่ลงกระดาน", "Apply to board")}</button>
                <button type="button" onClick={doCancel} className="h-9 rounded-lg border border-slate-300 px-3 text-[13px] text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
              </div>
            ) : (
              <div className="mt-1 text-[11.5px] text-slate-500">{t("ลองพูดใหม่ หรือแตะ ? ดูตัวอย่าง", "Try again or tap ? for examples")}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
