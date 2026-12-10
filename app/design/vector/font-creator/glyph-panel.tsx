"use client";
/**
 * แผงตัวที่เลือก (PC = แผงขวา · มือถือ = แผ่นเลื่อนจากล่าง)
 *   กล่องใหญ่ + เส้นอ้างอิง · ขยับ/ย่อขยาย/ระยะซ้ายขวา · ให้ AI ร่าง 4 แบบ · คัดลอก prompt ตัวเดียว · อัปรูปเอง
 *   แก้เส้นใน Editor (ส่งเส้นเป็นงานชั่วคราวในคลัง Vector · บันทึกในตัวแก้ไข = เส้นกลับมาที่ฟอนต์เอง — lib/vector-editor/handoff) · อนุมัติ / ยกเลิกอนุมัติ · ล้างตัวนี้ (มีปุ่มย้อนกลับ)
 */
import { useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { r2ImageUrl } from "@/lib/r2-image";
import { STATUS_LABEL, isMark, singlePrompt, styleSentence, uniCode } from "@/lib/font-creator/glyphs";
import { adjustGlyph, bearings } from "@/lib/font-creator/place";
import { FONT_AI_N } from "@/lib/font-creator/ai";
import { fontAiDraft, fontAiStatus, loadRawImage, traceSingle, undoGlyphs, writeGlyphs, type AiAllowance } from "@/lib/font-creator/client";
import type { FontGlyph, FontProject } from "@/lib/font-creator/types";
import { glyphToSvg } from "@/lib/font-creator/handoff";
import { findHandoffFile, startVectorHandoff } from "@/lib/vector-editor/handoff";
import { uploadVectorBlob } from "@/lib/vector-editor/client";
import { GlyphBox, TestLine } from "./glyph-svg";
import { markSamples } from "@/lib/font-creator/thai-layout";

const btn = "h-9 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs text-[#1C1C1B] disabled:opacity-40";

export function GlyphPanel({ project, ch, glyph, base, all, onSaved, onPrev, onNext, canEdit, compact }: {
  project: FontProject; ch: string; glyph: FontGlyph | undefined; base: FontGlyph | undefined; all?: Map<string, FontGlyph>;
  onSaved: (rows: FontGlyph[]) => void; onPrev: () => void; onNext: () => void; canEdit: boolean; compact?: boolean;
}) {
  const toast = useToast();
  const status = glyph?.status ?? 0;
  const [draft, setDraft] = useState<{ path: string; advance: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ai, setAi] = useState<AiAllowance | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setDraft(null); setCopied(false); }, [ch, glyph?.updated_at]);
  useEffect(() => { void fontAiStatus(project.id).then(setAi).catch(() => setAi(null)); }, [project.id]);

  const path = draft?.path ?? glyph?.path ?? null;
  const advance = draft?.advance ?? glyph?.advance ?? 0;
  const b = useMemo(() => bearings(path, advance), [path, advance]);
  const mark = isMark(ch);
  const style = styleSentence(project);
  // ตัวอย่างจัดสระ/วรรณยุกต์ (C4): ใช้เส้นที่กำลังแก้ด้วย · ไม่มีสระบน / มีสระบน
  const samples = markSamples(ch);
  const sampleMap = useMemo(() => {
    if (!samples || !all) return null;
    const m = new Map(all);
    if (path) m.set(ch, { ...(glyph ?? ({ ch } as FontGlyph)), path, advance, status: Math.max(2, glyph?.status ?? 0) } as FontGlyph);
    return m;
  }, [samples, all, path, advance, ch, glyph]);
  const ref = project.ref_glyph && project.ref_glyph !== ch ? project.ref_glyph : null;

  const save = async (rows: Parameters<typeof writeGlyphs>[1], why: string, undoMsg?: string) => {
    setBusy("กำลังบันทึก…");
    try {
      const saved = await writeGlyphs(project.id, rows, why);
      onSaved(saved); setDraft(null);
      if (undoMsg) toast.undo(undoMsg, async () => {
        try { onSaved(await undoGlyphs(project.id, rows.map((r) => r.ch))); toast.info("ย้อนกลับแล้ว"); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  /* แก้เส้นใน Editor (C5): ส่งเส้นตัวนี้เข้าคลัง Vector เป็นงานชั่วคราว (ตัวเดิมของฟอนต์เดิม = งานเดิม · เวอร์ชันใหม่) แล้วเปิดตัวแก้ไขแท็บใหม่ */
  const openInEditor = async () => {
    // เปิดแท็บก่อน (กันเบราว์เซอร์บล็อกป๊อปอัปเพราะรออัปโหลด) แล้วค่อยพาไปหน้าตัวแก้ไข
    const tab = window.open("about:blank", "_blank");
    setBusy("กำลังส่งเส้นเข้าตัวแก้ไข…");
    try {
      const svg = glyphToSvg({ ch, path: glyph?.path ?? null, advance: glyph?.advance ?? null, base: mark && base ? { path: base.path, advance: base.advance } : null, fontName: project.name });
      const file = new File([svg], `ฟอนต์-${project.name}-${uniCode(ch)}.svg`.replace(/[/:*?"<>|]+/g, "-"), { type: "image/svg+xml" });
      const key = `font-glyph:${project.id}:${(ch.codePointAt(0) ?? 0).toString(16)}`;
      const label = `สร้างฟอนต์ · ${project.name} · ตัว ${ch}`;
      const returnHref = `/design/vector/font-creator?id=${project.id}`;
      let fileId = await findHandoffFile(key);
      if (fileId) await uploadVectorBlob(file, { kind: "version", fileId, note: "ส่งเส้นล่าสุดจากหน้าสร้างฟอนต์" });
      else fileId = (await uploadVectorBlob(file, { kind: "original", tags: ["ฟอนต์"], source: { key, label, href: returnHref } })).id;
      startVectorHandoff({ fileId, app: "font-glyph", label, returnHref, meta: { projectId: project.id, ch, advance: glyph?.advance ?? null } });
      const url = `/design/vector/${fileId}`;
      if (tab && !tab.closed) tab.location.href = url;
      else toast.info(`เปิดตัวแก้ไขไม่ได้ (เบราว์เซอร์บล็อกหน้าต่างใหม่) — ไปที่ ${location.origin}${url}`);
      toast.success(`เปิดตัว ${ch} ในตัวแก้ไขแล้ว — แก้เสร็จกดบันทึก (Ctrl+S) เส้นจะกลับมาที่หน้านี้เอง`);
    } catch (e) { tab?.close(); toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const fromImage = async (src: Blob | string, source: "upload" | "ai") => {
    setBusy("กำลังแปลงเป็นเส้น…");
    try {
      const img = await loadRawImage(src, 1400);
      const placed = await traceSingle(ch, img);
      await save([{ ch, status: source === "ai" ? 1 : 2, path: placed.path, advance: placed.advance, source }], source, `ลงกล่องตัว ${ch} แล้ว`);
    } catch (e) { toast.error((e as Error).message); setBusy(null); }
  };
  const drop = useFileDrop((files) => void fromImage(files[0], "upload"), { accept: "image/", disabled: !canEdit || !!busy, onReject: () => toast.error("วางได้เฉพาะรูป") });
  const zone = drop.zone("glyph");

  const nudge = (op: Parameters<typeof adjustGlyph>[3]) => { if (path) setDraft(adjustGlyph(ch, path, advance, op)); };
  const gen = async () => {
    setBusy(`AI กำลังวาด ${FONT_AI_N} แบบ… (ราว 30–60 วินาที)`);
    try {
      const r = await fontAiDraft(project.id, ch);
      onSaved([{ ...(glyph ?? { ch, status: 0, path: null, advance: null, source: null, history_count: 0, last_why: null, updated_at: null, updated_by_name: null }), ai_options: r.ai_options }]);
      void fontAiStatus(project.id).then(setAi).catch(() => {});
    } catch (e) {
      const err = e as Error & { promptMode?: boolean };
      toast.error(err.promptMode ? `${err.message} · กด "คัดลอก prompt ตัวนี้" ไปใช้ใน ChatGPT ได้ฟรี` : err.message);
    } finally { setBusy(null); }
  };
  const copyOne = async () => {
    try { await navigator.clipboard.writeText(singlePrompt(ch, style)); setCopied(true); } catch { toast.error("คัดลอกไม่ได้"); }
  };

  const steps = ["1 ร่างภาพ", "2 แปลงเป็นเส้น", "3 จัดลงกล่อง", "4 อนุมัติ"];
  const stepNow = status === 0 ? (glyph?.ai_options.length ? 1 : 0) : status === 1 ? 2 : status === 2 ? 3 : 4;

  return (
    <div className="flex flex-col" {...drop.guard}>
      <div className="flex items-center gap-2.5 border-b border-[#ECEBE7] px-4 py-3.5">
        <div className="flex-1">
          <div className="text-xs text-[#6B6B66]">ตัวที่เลือก</div>
          <div className="text-base font-semibold">{ch} <span className="text-[13px] font-normal text-[#6B6B66]">{uniCode(ch)} · {STATUS_LABEL[status]}</span></div>
        </div>
        <button type="button" onClick={onPrev} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs">‹ ก่อนหน้า</button>
        <button type="button" onClick={onNext} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs">ถัดไป ›</button>
      </div>
      <div className="px-4 pb-1.5 pt-3.5">
        <div {...zone} className={`relative overflow-hidden rounded-[10px] border border-[#E6E5E1] bg-[#FCFCFB] ${compact ? "h-[220px]" : "h-[270px]"}`}>
          <FileDropHint show={drop.over === "glyph"} label="วางรูปตัวนี้" />
          <GlyphBox ch={ch} path={path} advance={advance} base={mark ? base : undefined} faint={status === 1 && !draft} />
        </div>
        {path ? (
          <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-[#8A8984]">
            {mark ? <span>เครื่องหมาย ไม่กินที่ (ซ้อนตัวก่อนหน้า)</span> : <>
              <label className="flex items-center gap-1">ระยะซ้าย <input type="number" value={b.lsb} disabled={!canEdit} onChange={(e) => nudge({ lsb: Number(e.target.value) })} className="w-14 rounded border border-[#E6E5E1] px-1" /></label>
              <span>กว้าง {b.width}</span>
              <label className="flex items-center gap-1">ระยะขวา <input type="number" value={b.rsb} disabled={!canEdit} onChange={(e) => nudge({ rsb: Number(e.target.value) })} className="w-14 rounded border border-[#E6E5E1] px-1" /></label>
            </>}
          </div>
        ) : <div className="mt-1.5 text-[11px] text-[#8A8984]">ยังไม่มีเส้น — ลากรูปตัวนี้มาวางในกล่อง หรือเลือกวิธีด้านล่าง</div>}
        {path && canEdit && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <button type="button" className={btn} onClick={() => nudge({ dy: 20 })} aria-label="ขึ้น"><Icon name="arrow-up" /></button>
            <button type="button" className={btn} onClick={() => nudge({ dy: -20 })} aria-label="ลง"><Icon name="arrow-down" /></button>
            <button type="button" className={btn} onClick={() => nudge({ dx: -20 })} aria-label="ซ้าย"><Icon name="arrow-left" /></button>
            <button type="button" className={btn} onClick={() => nudge({ dx: 20 })} aria-label="ขวา"><Icon name="arrow-right" /></button>
            <button type="button" className={btn} onClick={() => nudge({ scale: 0.95 })}>ย่อ</button>
            <button type="button" className={btn} onClick={() => nudge({ scale: 1.05 })}>ขยาย</button>
            {draft && <>
              <button type="button" className="h-9 rounded-lg bg-[#2B55C8] px-3 text-xs font-medium text-white" disabled={!!busy}
                onClick={() => void save([{ ch, status: 2, path: draft.path, advance: draft.advance }], "adjust", `บันทึกตำแหน่งตัว ${ch} แล้ว`)}>บันทึกตำแหน่ง</button>
              <button type="button" className={btn} onClick={() => setDraft(null)}>ยกเลิก</button>
            </>}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3 px-4 pb-3.5 pt-2">
        {samples && sampleMap && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-[#E6E5E1] px-3 py-2.5">
            <div className="text-[11px] text-[#6B6B66]">ตัวอย่างการวางสระ/วรรณยุกต์ (ตรงกับไฟล์ฟอนต์ที่ส่งออก)</div>
            {([["ไม่มีสระบน", samples.plain], ["มีสระบน", samples.upper]] as const).map(([label, text]) => (
              <div key={label} className="flex items-center gap-2">
                <span className="w-[68px] shrink-0 text-[11px] text-[#8A8984]">{label}</span>
                <div className="min-w-0 flex-1 overflow-x-auto"><TestLine text={text} glyphs={sampleMap} height={compact ? 34 : 40} /></div>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-1 text-[11px]">
          {steps.map((s, i) => (
            <span key={s} className={`flex-1 rounded-md py-[5px] text-center ${i < stepNow ? "bg-[#E3F2E8] text-[#1E5A33]" : i === stepNow ? "bg-[#EEF2FD] text-[#1D3E9A]" : "bg-[#F3F2EF] text-[#8A8984]"}`}>{s}</span>
          ))}
        </div>
        <div className="flex flex-col gap-2.5 rounded-xl border border-[#E6E5E1] p-3">
          <div className="flex items-center gap-2"><Icon name="sparkles" className="text-[#6A2A7A]" /><span className="flex-1 text-[13px] font-semibold">ให้ AI ช่วยร่าง</span>
            <span className="text-[11px] text-[#8A8984]">{ai?.remaining != null ? `ใช้ได้อีก ${ai.remaining} ครั้ง${ai.shared ? " (งบรวมของทีม)" : " เดือนนี้"}` : "ใช้เครดิต AI"}</span></div>
          <div className="rounded-lg bg-[#F6F6F4] px-2.5 py-2 text-xs leading-normal text-[#3E3E3A]">ตัว “{ch}” สไตล์เดียวกับ{ref ? `ตัวต้นแบบ ${ref}` : "สไตล์ของฟอนต์"} · พื้นขาว เส้นดำ จัดกลางกล่อง</div>
          <button type="button" onClick={() => void copyOne()} className="h-8 rounded-lg border border-[#DCDBD6] bg-white text-xs">{copied ? "คัดลอกแล้ว" : "คัดลอก prompt ตัวนี้ไปใช้ใน ChatGPT"}</button>
          <button type="button" onClick={() => void gen()} disabled={!canEdit || !!busy || ai?.available === false}
            title={ai?.available === false ? ai.reason ?? "" : undefined}
            className="h-9 rounded-lg bg-[#6A2A7A] text-[13px] font-medium text-white disabled:opacity-50">สร้าง {FONT_AI_N} แบบ</button>
          {ai?.available === false && <div className="text-[11px] text-[#A32626]">{ai.reason}</div>}
          {!!glyph?.ai_options.length && (
            <div className="grid grid-cols-4 gap-1.5">
              {glyph.ai_options.map((k, i) => (
                <button key={k} type="button" disabled={!canEdit || !!busy} onClick={() => void fromImage(r2ImageUrl(k) ?? "", "ai")} aria-label={`แบบที่ ${i + 1}`}
                  className="flex h-16 items-center justify-center overflow-hidden rounded-lg border border-[#E6E5E1] bg-white hover:border-[#6A2A7A]">
                  <img src={r2ImageUrl(k, 160) ?? ""} alt="" crossOrigin="anonymous" className="max-h-full max-w-full object-contain" />
                </button>
              ))}
            </div>
          )}
          <div className="text-[11px] text-[#8A8984]">เลือกแบบที่ชอบ ระบบจะแปลงภาพเป็นเส้นและวางลงกล่องให้อัตโนมัติ</div>
        </div>
        {busy && <div className="rounded-lg bg-[#EEF2FD] px-3 py-2 text-xs text-[#1D3E9A]">{busy}</div>}
        <div className="flex gap-2">
          <label className={`flex h-9 flex-1 cursor-pointer items-center justify-center rounded-lg border border-[#DCDBD6] bg-white text-xs ${!canEdit ? "pointer-events-none opacity-40" : ""}`}>
            อัปรูปเอง
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromImage(f, "upload"); }} />
          </label>
          <button type="button" disabled={!canEdit || !!busy} onClick={() => void openInEditor()}
            title={glyph?.path ? "เปิดเส้นตัวนี้ในตัวแก้ไข Vector (แท็บใหม่) — มีปากกา/แก้จุด · บันทึกแล้วเส้นกลับมาที่นี่" : "ยังไม่มีเส้น — วาดเองในตัวแก้ไขได้ (มีเส้นอ้างอิงให้)"}
            className="flex h-9 flex-1 items-center justify-center rounded-lg border border-[#DCDBD6] bg-white text-xs text-[#1C1C1B] disabled:opacity-40">แก้เส้นใน Editor</button>
        </div>
        <div className="flex gap-2">
          {status === 3 ? (
            <button type="button" disabled={!canEdit || !!busy} onClick={() => void save([{ ch, status: 2, path: glyph!.path, advance: glyph!.advance }], "unapprove", `ยกเลิกอนุมัติตัว ${ch} แล้ว`)}
              className="h-[38px] flex-1 rounded-lg border border-[#2E7D4F] bg-white text-[13px] font-medium text-[#2E7D4F] disabled:opacity-40">ยกเลิกอนุมัติ</button>
          ) : (
            <button type="button" disabled={!canEdit || !!busy || !path} onClick={() => void save([{ ch, status: 3, path: path!, advance }], "approve", `อนุมัติตัว ${ch} แล้ว`)}
              className="h-[38px] flex-1 rounded-lg bg-[#2E7D4F] text-[13px] font-medium text-white disabled:opacity-40">อนุมัติตัวนี้</button>
          )}
          <button type="button" disabled={!canEdit || !!busy || !glyph?.path} onClick={() => void save([{ ch, status: 0, path: null, advance: null }], "clear", `ล้างตัว ${ch} แล้ว`)}
            className="h-[38px] px-3 text-xs text-[#A32626] disabled:opacity-40">ล้างตัวนี้</button>
        </div>
      </div>
    </div>
  );
}
