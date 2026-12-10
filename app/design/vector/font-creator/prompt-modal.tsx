"use client";
/**
 * ป๊อป "Prompt สำหรับ ChatGPT" — ขั้น 1 คัดลอก prompt ทีละรูป (12/24/36 ตัว · เฉพาะตัวที่ว่าง/ทุกตัว)
 *   ขั้น 2 วาง/ลากรูปที่ได้ → ตัดตามตาราง → ขั้น 3 ตรวจ แก้ตัวที่เพี้ยน → ขั้น 4 แปลงเป็นเส้น ลงกล่องเป็น "ร่าง AI"
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  PER_IMAGE_CHOICES, chunk, glyphsOfSets, gridCols, gridRows, sheetPrompt, styleSentence, type GlyphItem,
} from "@/lib/font-creator/glyphs";
import { cellRect, cutCell, detectGrid, type Grid } from "@/lib/font-creator/slice";
import { autoPlace, sheetScale } from "@/lib/font-creator/place";
import { traceImage, type RawImage } from "@/lib/vector-editor/trace";
import { loadRawImage, rawToDataUrl, readPromptMemo, undoGlyphs, writeGlyphs, writePromptMemo } from "@/lib/font-creator/client";
import type { FontGlyph, FontProject, GlyphWrite } from "@/lib/font-creator/types";

type Cut = { i: number; ch: string; url: string | null; image: RawImage | null; inkH: number; on: boolean };

const pill = (on: boolean) => `h-[30px] rounded-full px-3 text-[13px] ${on ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#3E3E3A]"}`;

export function PromptModal({ open, onClose, project, glyphs, onSaved, canEdit, initialFile, onInitialUsed }: {
  open: boolean; onClose: () => void; project: FontProject; glyphs: Map<string, FontGlyph>;
  onSaved: (rows: FontGlyph[]) => void; canEdit: boolean;
  /** รูปแผ่นที่วาง/ลากมาบนหน้าหลัก → เปิดขั้นตรวจการตัดทันที */
  initialFile?: File | null; onInitialUsed?: () => void;
}) {
  const toast = useToast();
  const phone = useMediaQuery("(max-width: 767px)");
  const [per, setPer] = useState<number>(24);
  const [only, setOnly] = useState<"empty" | "all">("empty");
  const [batch, setBatch] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  // ขั้นตรวจรูป
  const [sheet, setSheet] = useState<RawImage | null>(null);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [threshold, setThreshold] = useState(140);
  const [inset, setInset] = useState(5);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const pool: GlyphItem[] = useMemo(() => glyphsOfSets(project.sets).filter((g) => only === "all" || !((glyphs.get(g.ch)?.status ?? 0) > 0)), [project.sets, glyphs, only]);
  const chunks = useMemo(() => chunk(pool, per), [pool, per]);
  const bi = Math.min(batch, Math.max(0, chunks.length - 1));
  const cur = chunks[bi] ?? [];
  const chars = cur.map((g) => g.ch);
  const cols = gridCols(chars.length), rows = gridRows(chars.length);
  const promptText = chars.length ? sheetPrompt(chars, styleSentence(project)) : "ไม่มีตัวที่ต้องสร้างในชุดที่เลือก";

  // เปิดป๊อป = กลับไปที่ prompt รูปล่าสุดที่คัดลอก (จำในเครื่อง) · รูปที่วางมาจากหน้าหลัก → รอให้ตารางรูปนั้นพร้อมแล้วค่อยตัด
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  useEffect(() => {
    if (!open) { setSheet(null); setSheetUrl(null); setCuts([]); setCopied(null); return; }
    const m = readPromptMemo(project.id);
    if (m.per && PER_IMAGE_CHOICES.includes(m.per as never)) setPer(m.per);
    if (m.only) setOnly(m.only);
    setBatch(m.batch ?? 0);
    if (initialFile) { setPendingFile(initialFile); onInitialUsed?.(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!pendingFile || !open) return;
    const f = pendingFile;
    setPendingFile(null);
    void takeFile(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFile, open]);
  // ตรวจรูปอยู่แล้วเปลี่ยน "รูปที่" = ตัดรูปเดิมใหม่ตามตารางของรูปนั้น (ไม่ต้องวางรูปซ้ำ)
  useEffect(() => {
    if (sheet && chars.length) recut(sheet, threshold, inset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bi, per, only]);
  const pickPer = (n: number) => { setPer(n); setBatch(0); };
  const pickOnly = (v: "empty" | "all") => { setOnly(v); setBatch(0); };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(promptText); setCopied(`b${bi}`);
      writePromptMemo(project.id, { per, only, batch: bi, copiedAt: Date.now() });
      toast.success(`คัดลอก prompt รูปที่ ${bi + 1} แล้ว — ไปวางใน ChatGPT · ได้รูปแล้ววาง (Ctrl+V) บนหน้าหลักได้เลย`);
    }
    catch { toast.error("คัดลอกไม่ได้ — เลือกข้อความในกล่องแล้วกด Ctrl+C เอง"); }
  };

  // ตัดใหม่ทุกครั้งที่ปรับความเข้ม/ขอบ
  const recut = (img: RawImage, th: number, ins: number) => {
    const g = detectGrid(img, cols, rows);
    setGrid(g);
    setCuts(chars.map((ch, i) => {
      const c = cutCell(img, cellRect(g, i), { inset: ins / 100, threshold: th });
      return { i, ch, url: c ? rawToDataUrl(c.image) : null, image: c?.image ?? null, inkH: c?.ink.h ?? 0, on: !!c };
    }));
  };
  const takeFile = async (f: File) => {
    if (!chars.length) { toast.warning("รูปนี้ไม่มีตัวที่ต้องสร้าง — เลือกรูปที่ (แท็บ) ให้ตรงกับภาพก่อน"); return; }
    setBusy("กำลังเปิดรูป…");
    try {
      const img = await loadRawImage(f);
      setSheet(img); setSheetUrl(URL.createObjectURL(f));
      recut(img, threshold, inset);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const drop = useFileDrop((files) => void takeFile(files[0]), { accept: "image/", disabled: !open || !!busy || !canEdit, onReject: () => toast.error("วางได้เฉพาะรูป") });
  const zone = drop.zone("sheet");

  const reassign = (i: number, ch: string) => setCuts((cs) => cs.map((c) => (c.i === i ? { ...c, ch } : c)));
  const toggle = (i: number) => setCuts((cs) => cs.map((c) => (c.i === i ? { ...c, on: !c.on && !!c.image } : c)));

  const apply = async () => {
    const take = cuts.filter((c) => c.on && c.image);
    if (!take.length) { toast.warning("ยังไม่ได้เลือกตัวที่จะลงกล่อง"); return; }
    const dup = take.map((c) => c.ch).filter((ch, i, a) => a.indexOf(ch) !== i);
    if (dup.length) { toast.warning(`มีตัวซ้ำกัน: ${Array.from(new Set(dup)).join(" ")} — แก้ช่อง "ตัวนี้คือ" ก่อน`); return; }
    const cellPx = grid ? (grid.xs[grid.xs.length - 1] - grid.xs[0]) / cols : 200;
    const scale = sheetScale(take.map((c) => ({ ch: c.ch, inkH: c.inkH })), 700 / (cellPx * 0.7));
    const out: GlyphWrite[] = [];
    try {
      for (let k = 0; k < take.length; k++) {
        const c = take[k];
        setBusy(`กำลังแปลงเป็นเส้น ${k + 1}/${take.length} (ตัว ${c.ch})`);
        const { contours } = await traceImage(c.image!, { threshold: 128, filterSpeckle: Math.max(4, Math.round(c.image!.width / 60)) });
        const placed = autoPlace(c.ch, contours, scale);
        if (placed) out.push({ ch: c.ch, status: 1, path: placed.path, advance: placed.advance, source: "sheet" });
      }
      if (!out.length) throw new Error("แปลงเป็นเส้นไม่ได้สักตัว — ลองปรับความเข้มของเส้น");
      setBusy("กำลังบันทึก…");
      const rowsSaved = await writeGlyphs(project.id, out, "sheet");
      onSaved(rowsSaved);
      writePromptMemo(project.id, { appliedAt: Date.now() });
      const chs = out.map((o) => o.ch);
      toast.undo(`ลงกล่องแล้ว ${out.length} ตัว (สถานะ ร่าง AI) — ตรวจทีละตัวแล้วกดอนุมัติ`, async () => {
        try { onSaved(await undoGlyphs(project.id, chs)); toast.info("ย้อนกลับแล้ว"); } catch (e) { toast.error((e as Error).message); }
      }, { ms: 10000 });
      setSheet(null); setSheetUrl(null); setCuts([]);
      if (bi < chunks.length - 1 && only === "all") setBatch(bi + 1);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const reviewing = !!sheet;
  const sheetGrid = { display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } as const;

  return (
    <ERPModal open={open} onClose={onClose} size="xl" storageKey="font-creator-prompt" defaultExpanded={false}
      title={reviewing ? "ตรวจการตัดก่อนลงกล่อง" : "Prompt สำหรับ ChatGPT"}
      description={reviewing ? `รูปที่ ${bi + 1} · ${chars.length} ช่อง (${cols}×${rows}) · ตัวที่ติ๊กจะแปลงเป็นเส้นแล้วลงกล่องเป็น "ร่าง AI"` : `${pool.length} ตัว จาก ${project.sets.length} ชุด · แบ่งเป็น ${chunks.length} รูป (รูปละไม่เกิน ${per} ตัว)`}
      hasUnsavedChanges={reviewing && !busy}
      footer={reviewing ? (
        <div className="flex w-full flex-wrap items-center gap-2">
          <button type="button" onClick={() => { setSheet(null); setCuts([]); }} disabled={!!busy} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm">‹ กลับไปหน้า prompt</button>
          <span className="flex-1 text-xs text-[#8A8984]">{busy ?? `เลือกแล้ว ${cuts.filter((c) => c.on).length}/${cuts.length} ตัว · ช่องที่ตัดเพี้ยน กดเอาติ๊กออก หรือแก้ "ตัวนี้คือ"`}</span>
          <button type="button" onClick={() => void apply()} disabled={!!busy || !canEdit} className="h-10 rounded-lg bg-[#1C1C1B] px-4 text-sm font-medium text-white disabled:opacity-50">แปลงเป็นเส้น ลงกล่อง {cuts.filter((c) => c.on).length} ตัว</button>
        </div>
      ) : undefined}>
      {!reviewing ? (
        <div className="flex flex-col gap-4 md:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="text-[#6B6B66]">ตัวต่อรูป</span>
              {PER_IMAGE_CHOICES.map((n) => <button key={n} type="button" onClick={() => pickPer(n)} className={pill(per === n)}>{n} ตัว</button>)}
              <span className="mx-1 h-5 w-px bg-[#E6E5E1]" />
              <span className="text-[#6B6B66]">เอาเฉพาะ</span>
              <button type="button" onClick={() => pickOnly("empty")} className={pill(only === "empty")}>ตัวที่ยังว่าง</button>
              <button type="button" onClick={() => pickOnly("all")} className={pill(only === "all")}>ทุกตัวในชุด</button>
            </div>
            <div role="tablist" className="flex gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap">
              {chunks.map((c, i) => (
                <button key={i} type="button" role="tab" aria-selected={i === bi} onClick={() => { setBatch(i); setCopied(null); }}
                  className={`h-8 shrink-0 rounded-lg px-3 text-[13px] ${i === bi ? "border-[1.5px] border-[#2B55C8] bg-[#EEF2FD] text-[#1D3E9A]" : "border border-[#E6E5E1] bg-white text-[#3E3E3A]"}`}>
                  รูปที่ {i + 1} · {c[0].ch}–{c[c.length - 1].ch}
                </button>
              ))}
            </div>
            <textarea readOnly aria-label="prompt" value={promptText}
              className="h-[220px] w-full resize-none rounded-[10px] border border-[#DCDBD6] bg-[#FAFAF8] p-3 font-mono text-[12.5px] leading-[1.55] text-[#2A2A28] md:h-[300px]" />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void copy()} disabled={!chars.length} className="h-10 rounded-lg bg-[#1C1C1B] px-[18px] text-sm font-medium text-white disabled:opacity-40">
                <Icon name="copy" /> {copied === `b${bi}` ? "คัดลอกแล้ว" : `คัดลอก prompt รูปที่ ${bi + 1}`}
              </button>
              <a href="https://chatgpt.com/" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#DCDBD6] bg-white px-3.5 text-[13px] text-[#1C1C1B]">เปิด ChatGPT <Icon name="external-link" /></a>
              <span className="flex-1" />
              <span className="text-xs text-[#8A8984]">prompt เป็นภาษาอังกฤษ เพราะ AI วาดรูปตามคำสั่งอังกฤษได้แม่นกว่า</span>
            </div>
          </div>
          <div className="flex w-full flex-none flex-col gap-3 md:w-[300px]">
            <div className="text-xs font-semibold text-[#3E3E3A]">ภาพที่ควรได้กลับมา</div>
            <div style={sheetGrid} className="border-l border-t border-[#ECEBE7] bg-white">
              {cur.map((g, i) => (
                <div key={i} className="flex aspect-square items-center justify-center border-b border-r border-[#ECEBE7] text-lg text-[#1C1C1B]">{g.ch}</div>
              ))}
            </div>
            <div className="text-xs leading-normal text-[#6B6B66]">ตารางเรียงตามลำดับเดียวกับ prompt ระบบจะใช้ลำดับนี้ตัดภาพลงกล่องทีละตัว</div>
            <label {...drop.guard} {...zone} className="relative block cursor-pointer rounded-xl border-[1.5px] border-dashed border-[#C9C8C2] bg-[#FAFAF8] p-3.5 text-center text-[13px] text-[#5E5E59]">
              <FileDropHint show={drop.over === "sheet"} label="วางรูปตรงนี้" />
              <input type="file" accept="image/*" className="hidden" disabled={!canEdit} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void takeFile(f); }} />
              {busy ?? "ขั้น 2 · อัปภาพที่ได้จาก ChatGPT"}
              <div className="mt-1 text-xs text-[#8A8984]">{phone ? "แตะเพื่อเลือกรูป" : "วาง (Ctrl+V) หรือลากรูปมาวาง"} ระบบตัดตามตาราง แล้วให้ตรวจก่อนลงกล่อง</div>
              {!canEdit && <div className="mt-1 text-xs text-[#A32626]">ต้องมีสิทธิ์ vector.edit</div>}
            </label>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 md:flex-row">
          <div className="w-full flex-none md:w-[300px]">
            <div className="relative">
              {sheetUrl && <img src={sheetUrl} alt="รูปที่อัป" className="w-full rounded-lg border border-[#E6E5E1]" />}
              {grid && sheet && (
                <svg viewBox={`0 0 ${sheet.width} ${sheet.height}`} className="pointer-events-none absolute inset-0 h-full w-full">
                  {grid.xs.map((x, i) => <line key={`x${i}`} x1={x} x2={x} y1={grid.ys[0]} y2={grid.ys[grid.ys.length - 1]} stroke="#2B55C8" strokeWidth={Math.max(2, sheet.width / 300)} opacity={0.7} />)}
                  {grid.ys.map((y, i) => <line key={`y${i}`} y1={y} y2={y} x1={grid.xs[0]} x2={grid.xs[grid.xs.length - 1]} stroke="#2B55C8" strokeWidth={Math.max(2, sheet.width / 300)} opacity={0.7} />)}
                </svg>
              )}
            </div>
            <div className="mt-3 space-y-2 text-xs text-[#6B6B66]">
              <label className="block">ความเข้มของเส้น ({threshold}) — เส้นขาดให้เพิ่ม · มีฝุ่นให้ลด
                <input type="range" min={60} max={220} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} onMouseUp={() => sheet && recut(sheet, threshold, inset)} onTouchEnd={() => sheet && recut(sheet, threshold, inset)} className="w-full" />
              </label>
              <label className="block">เว้นขอบช่อง ({inset}%) — ติดเส้นตารางให้เพิ่ม · ตัวโดนตัดให้ลด
                <input type="range" min={0} max={15} value={inset} onChange={(e) => setInset(Number(e.target.value))} onMouseUp={() => sheet && recut(sheet, threshold, inset)} onTouchEnd={() => sheet && recut(sheet, threshold, inset)} className="w-full" />
              </label>
              {chunks.length > 1 && (
                <label className="flex items-center gap-2">รูปนี้คือ
                  <select value={bi} onChange={(e) => setBatch(Number(e.target.value))} disabled={!!busy} className="min-w-0 flex-1 rounded border border-[#DCDBD6] bg-white px-1.5 py-1 text-[13px] text-[#1C1C1B]">
                    {chunks.map((c, i) => <option key={i} value={i}>รูปที่ {i + 1} · {c[0].ch}–{c[c.length - 1].ch} ({c.length} ตัว)</option>)}
                  </select>
                </label>
              )}
              <p>เส้นสีน้ำเงิน = ตารางที่ระบบหาเจอ · ถ้าจำนวนช่องในรูปไม่ตรง ให้กลับไปเลือกรูปที่ (แท็บ) ให้ตรงก่อน</p>
            </div>
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {cuts.map((c) => (
              <div key={c.i} className={`rounded-lg border p-1.5 ${c.on ? "border-[#2B55C8] bg-white" : "border-[#E6E5E1] bg-[#F6F6F4] opacity-70"}`}>
                <button type="button" onClick={() => toggle(c.i)} className="flex aspect-square w-full items-center justify-center rounded bg-white" aria-label={`ช่อง ${c.i + 1}`}>
                  {c.url ? <img src={c.url} alt="" className="max-h-full max-w-full object-contain p-1" /> : <span className="text-xs text-[#A8A7A1]">ช่องว่าง</span>}
                </button>
                <div className="mt-1 flex items-center gap-1 text-[11px] text-[#6B6B66]">
                  <input type="checkbox" checked={c.on} disabled={!c.image} onChange={() => toggle(c.i)} aria-label="ใช้ช่องนี้" />
                  <span>ตัวนี้คือ</span>
                  <select value={c.ch} onChange={(e) => reassign(c.i, e.target.value)} className="min-w-0 flex-1 rounded border border-[#DCDBD6] bg-white px-1 text-sm">
                    {chars.map((ch) => <option key={ch} value={ch}>{ch}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {!reviewing && <p className="mt-3 text-xs text-[#8A8984]">ขั้นตอน: 1 คัดลอก prompt ไปวางใน ChatGPT → 2 ได้รูปแล้วอัปกลับที่นี่ → 3 ตรวจการตัด แก้ตัวที่เพี้ยน → 4 แปลงเป็นเส้น วางลงกล่องเป็นสถานะ &quot;ร่าง AI&quot; · รูปถัดไปให้ส่งในแชตเดิมของ ChatGPT สไตล์จะได้ต่อเนื่อง</p>}
    </ERPModal>
  );
}
