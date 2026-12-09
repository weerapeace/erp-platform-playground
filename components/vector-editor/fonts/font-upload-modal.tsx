"use client";

/**
 * ป๊อปอัปฟอนต์ — คลังฟอนต์แบบใหม่ (Vector R-D) · แท็บ ไฟล์เดียว / ทั้งตระกูล (หลายไฟล์หรือ .zip)
 *   อ่านชื่อตระกูล + น้ำหนักจากหัวไฟล์ฟอนต์ (แก้ได้) · ชื่อ · สิทธิ์ · ประเภท (เดาให้ แก้ได้) · ใช้กับงาน · ตรวจภาษาไทย
 *   addTo = โหมด "เพิ่มน้ำหนัก" ให้ตระกูลที่มีอยู่ (ชื่อ/ประเภท/สิทธิ์ ล็อกตามตระกูล)
 *   บันทึกผ่าน uploadFontToLibrary (ทีละไฟล์ · แถบความคืบหน้า) · บันทึกแล้วกด "ย้อนกลับ" = ย้ายไฟล์ที่เพิ่งอัปลงถังขยะ
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPFormField, ERPInput, ERPSelect } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { useFileDrop } from "@/components/file-drop";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { Icon } from "@/components/icon";
import { FONT_LICENSES, FONT_USES, type BrandFont, type FontLicense, type FontType, type FontUse } from "@/lib/creative-studio-type";
import { FONT_TYPE_LIST, FONT_WEIGHTS, familyKey, type FontFamily } from "@/lib/font-family";
import { FONT_UPLOAD_MAX, expandFontFiles, readFontFile, uploadFontToLibrary, type FontFileInfo } from "@/lib/font-library-client";
import type { FontLibraryApi } from "./use-font-library";

type Row = FontFileInfo & { key: string; url: string };
const chip = (on: boolean) => `h-8 rounded-full px-3 text-[13px] ${on ? "bg-slate-900 text-white" : "bg-[#F0EFEB] text-slate-700 hover:bg-slate-200"}`;

export function FontUploadModal({ open, onClose, api, addTo, defaultUses = [] }: {
  open: boolean; onClose: () => void; api: FontLibraryApi; addTo?: FontFamily | null; defaultUses?: FontUse[];
}) {
  const toast = useToast();
  const [mode, setMode] = useState<"single" | "family">("family");
  const [rows, setRows] = useState<Row[]>([]);
  const [name, setName] = useState("");
  const [license, setLicense] = useState<FontLicense>("unknown");
  const [type, setType] = useState<FontType | null>(null);
  const [uses, setUses] = useState<FontUse[]>(defaultUses);
  const [progress, setProgress] = useState<UploadProgressState | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const touched = useRef({ name: false, type: false });

  useEffect(() => {
    if (!open) return;
    setRows([]); setProgress(null); touched.current = { name: false, type: false };
    setMode(addTo ? "family" : "family");
    setName(addTo?.name ?? ""); setLicense(addTo?.license ?? "unknown"); setType(addTo?.font_type ?? null); setUses(addTo?.uses ?? defaultUses);
  }, [open, addTo]); // eslint-disable-line react-hooks/exhaustive-deps

  // คืนหน่วยความจำของไฟล์ตัวอย่างฟอนต์ ตอนปิดป๊อป (ไม่คืนระหว่างเลือก — ฟอนต์ยังโหลดอยู่)
  const urls = useRef<string[]>([]);
  useEffect(() => { if (open) return; urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current = []; }, [open]);
  useEffect(() => {
    rows.forEach((r) => {
      const fam = `fu-${r.key}`;
      if ([...document.fonts].some((f) => f.family === fam)) return;
      const ff = new FontFace(fam, `url(${r.url})`);
      ff.load().then((x) => document.fonts.add(x)).catch(() => { /* ไฟล์อ่านไม่ได้ = โชว์ฟอนต์สำรอง */ });
    });
  }, [rows]);

  const addFiles = async (list: File[]) => {
    let files: File[];
    try { files = await expandFontFiles(list); } catch (e) { toast.error((e as Error).message); return; }
    const big = files.filter((f) => f.size > FONT_UPLOAD_MAX);
    if (big.length) toast.error(`ข้าม ${big.length} ไฟล์ที่ใหญ่เกิน 4 MB — ลองใช้ไฟล์ .woff2`);
    files = files.filter((f) => f.size <= FONT_UPLOAD_MAX);
    if (!files.length) { if (!big.length) toast.error("ไม่พบไฟล์ฟอนต์ (.ttf · .otf · .woff · .woff2 · .zip)"); return; }
    if (mode === "single") files = files.slice(0, 1);
    const infos = await Promise.all(files.map(readFontFile));
    const next: Row[] = infos.map((i) => ({ ...i, key: Math.random().toString(36).slice(2, 10), url: URL.createObjectURL(i.file) }));
    urls.current.push(...next.map((n) => n.url));
    setRows((l) => (mode === "single" ? next : [...l, ...next.filter((n) => !l.some((x) => x.file.name === n.file.name && x.file.size === n.file.size))]));
    if (!addTo && !touched.current.name && next[0]) setName(next[0].family);
    if (!addTo && !touched.current.type && next[0]) setType(next[0].guessedType);
  };
  const drop = useFileDrop((files) => void addFiles(files), { disabled: !!progress });

  const setRow = (key: string, p: Partial<Row>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const existing = !addTo && name.trim() ? api.families.find((f) => f.key === familyKey(name)) : null;
  const dupWeights = useMemo(() => {
    const fam = addTo ?? existing;
    if (!fam) return [];
    return rows.filter((r) => fam.weights.some((w) => w.weight === r.weight && w.italic === r.italic));
  }, [rows, addTo, existing]);

  const thai = useMemo(() => {
    if (!rows.length) return null;
    if (rows.some((r) => r.oldThai)) return { tone: "warn", text: "ฟอนต์ไทยรุ่นเก่า: ไม่มีข้อมูลจัดตำแหน่งวรรณยุกต์ สระและวรรณยุกต์อาจลอยหรือซ้อนกัน — ใช้ได้ แต่ควรแปลงเป็นเส้นแล้วตรวจก่อนส่งผลิต" };
    if (rows.every((r) => r.coversThai === true)) return { tone: "ok", text: "ตรวจแล้ว: รองรับภาษาไทยครบ สระและวรรณยุกต์วางถูกตำแหน่ง" };
    if (rows.every((r) => r.coversThai === false)) return { tone: "info", text: "ฟอนต์นี้ไม่มีอักษรไทย — ใช้กับข้อความภาษาอังกฤษ/ตัวเลข" };
    return { tone: "info", text: "ตรวจภาษาไทยจากไฟล์นี้ไม่ได้ (เช่น .woff2) — ลองพิมพ์ข้อความไทยดูในคลังหลังบันทึก" };
  }, [rows]);

  const save = async () => {
    const fam = (addTo?.name ?? name).trim();
    if (!rows.length) { toast.error("ยังไม่ได้เลือกไฟล์ฟอนต์"); return; }
    if (!fam) { toast.error("กรุณาใส่ชื่อฟอนต์"); return; }
    const done: BrandFont[] = []; const failed: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      setProgress({ name: r.file.name, size: r.file.size, pct: null, count: { current: i + 1, total: rows.length } });
      try {
        done.push(await uploadFontToLibrary(r.file, { family: fam, weight: r.weight, italic: r.italic, fontType: type ?? undefined, uses, license, from: "vector-fonts" }));
      } catch (e) { failed.push(`${r.file.name}: ${(e as Error).message}`); }
    }
    setProgress(null);
    if (done.length) {
      api.addFonts(done);
      const ids = done.map((f) => f.id);
      toast.undo(`บันทึก ${fam} ${done.length} น้ำหนักแล้ว`, async () => {
        try { await api.trashIds(ids); toast.success("ย้อนกลับแล้ว (ย้ายไฟล์ที่เพิ่งอัปลงถังขยะ)"); } catch (e) { toast.error((e as Error).message); }
      });
    }
    if (failed.length) { toast.error(`อัปไม่สำเร็จ ${failed.length} ไฟล์ — ${failed[0]}`); setRows((l) => l.filter((r) => failed.some((f) => f.startsWith(`${r.file.name}:`)))); return; }
    onClose();
  };

  const isFamily = mode === "family";
  const title = addTo ? `เพิ่มน้ำหนัก · ${addTo.name}` : "อัปฟอนต์";
  return (
    <ERPModal open={open} onClose={onClose} title={title} size="lg" defaultExpanded={false} storageKey="vector-font-upload"
      hasUnsavedChanges={rows.length > 0 && !progress}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm">ยกเลิก</button>
        <SaveButton onSave={save} disabled={!rows.length || !!progress} label={rows.length > 1 ? `บันทึก ${rows.length} น้ำหนัก` : "บันทึกฟอนต์"} />
      </div>}>
      <div {...drop.guard} className="space-y-4">
        {!addTo && (
          <div role="tablist" className="flex gap-2">
            {([["single", "ไฟล์เดียว", "ฟอนต์ที่มีน้ำหนักเดียว"], ["family", "ทั้งตระกูล", "หลายน้ำหนักในชื่อเดียว"]] as const).map(([k, label, sub]) => (
              <button key={k} role="tab" aria-selected={mode === k} type="button" onClick={() => { setMode(k); if (k === "single") setRows((l) => l.slice(0, 1)); }}
                className={`flex-1 rounded-xl px-3.5 py-2.5 text-left ${mode === k ? "border-2 border-[#2B55C8] bg-[#EEF2FD]" : "border border-slate-200 bg-white"}`}>
                <div className="text-sm font-semibold">{label}</div><div className="mt-0.5 text-xs text-slate-500">{sub}</div>
              </button>
            ))}
          </div>
        )}
        <button type="button" {...drop.zone("fonts")} onClick={() => inputRef.current?.click()}
          className={`w-full rounded-xl border-[1.5px] border-dashed p-4 text-center text-sm text-slate-600 ${drop.over === "fonts" ? "border-[#2B55C8] bg-[#EEF2FD]" : "border-[#C9C8C2] bg-[#FAFAF8]"}`}>
          <Icon name="upload" /> {isFamily ? "ลากไฟล์ฟอนต์หลายไฟล์ หรือไฟล์ .zip ทั้งตระกูลมาวางตรงนี้ (หรือกดเลือก)" : "ลากไฟล์ฟอนต์ 1 ไฟล์มาวางตรงนี้ (หรือกดเลือก)"}
          <div className="mt-1 text-xs text-slate-400">รองรับ .ttf · .otf · .woff · .woff2 · .zip · ไฟล์ละไม่เกิน 4 MB</div>
        </button>
        <input ref={inputRef} type="file" hidden multiple={isFamily} accept=".ttf,.otf,.woff,.woff2,.zip" onChange={(e) => { void addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />

        {rows.length > 0 && (
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-700">ไฟล์ที่เลือก · ระบบอ่านน้ำหนักจากไฟล์ให้ แก้ได้ถ้าไม่ตรง</div>
            <div className="overflow-hidden rounded-xl border border-slate-200">
              {rows.map((r) => (
                <div key={r.key} className="flex flex-wrap items-center gap-2 border-b border-[#F0EFEB] px-3 py-2 text-[13px] last:border-0 sm:flex-nowrap">
                  <span className="min-w-0 flex-1 truncate text-slate-600" title={r.file.name}>{r.file.name}{!r.fromTable && <span className="text-slate-400"> · เดาจากชื่อไฟล์</span>}</span>
                  <span className="w-24 truncate text-base" style={{ fontFamily: `'fu-${r.key}', sans-serif` }}>ศิลปะ Art</span>
                  <ERPSelect aria-label="น้ำหนัก" value={String(r.weight)} onChange={(e) => setRow(r.key, { weight: Number(e.target.value) })} className="!h-8 !w-32"
                    options={[...FONT_WEIGHTS.map((w) => ({ value: String(w.w), label: `${w.label} · ${w.w}` })), ...(FONT_WEIGHTS.some((w) => w.w === r.weight) ? [] : [{ value: String(r.weight), label: String(r.weight) }])]} />
                  <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={r.italic} onChange={(e) => setRow(r.key, { italic: e.target.checked })} />เอียง</label>
                  <button type="button" aria-label="เอาออก" onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))} className="h-7 w-7 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon name="cancel" /></button>
                </div>
              ))}
            </div>
            {dupWeights.length > 0 && <div className="mt-1.5 text-xs text-amber-700">มีน้ำหนักนี้ในตระกูลอยู่แล้ว {dupWeights.length} ไฟล์ — บันทึกได้ แต่จะมีซ้ำ 2 ไฟล์ (ลบตัวเก่าทีหลังได้)</div>}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <ERPFormField label="ชื่อฟอนต์" hint={existing ? `มีตระกูล "${existing.name}" อยู่แล้ว — จะเพิ่มเป็นน้ำหนักในตระกูลนั้น` : undefined}>
            <ERPInput value={addTo?.name ?? name} disabled={!!addTo} onChange={(e) => { touched.current.name = true; setName(e.target.value); }} maxLength={60} />
          </ERPFormField>
          <ERPFormField label="สิทธิ์ใช้งาน">
            <ERPSelect value={license} disabled={!!addTo} onChange={(e) => setLicense(e.target.value as FontLicense)}
              options={FONT_LICENSES.map((l) => ({ value: l.key, label: l.key === "commercial" ? "ใช้เชิงพาณิชย์ได้" : l.th }))} />
          </ERPFormField>
        </div>
        <div>
          <div className="mb-1.5 text-xs text-slate-500">ประเภท {!addTo && <span className="text-slate-400">(ระบบเดาให้จากชื่อฟอนต์ แก้ได้)</span>}</div>
          <div className="flex flex-wrap gap-1.5">
            {FONT_TYPE_LIST.map((t) => <button key={t.key} type="button" disabled={!!addTo} onClick={() => { touched.current.type = true; setType(t.key); }} className={chip(type === t.key)}>{t.short}</button>)}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-xs text-slate-500">ใช้กับงาน</div>
          <div className="flex gap-1.5">
            {FONT_USES.map((u) => <button key={u.key} type="button" onClick={() => setUses((l) => (l.includes(u.key) ? l.filter((x) => x !== u.key) : [...l, u.key]))} className={chip(uses.includes(u.key))}>{u.th}</button>)}
          </div>
        </div>
        {thai && <div className={`rounded-xl px-3 py-2.5 text-xs ${thai.tone === "ok" ? "bg-[#EEF6F0] text-[#1E5A33]" : thai.tone === "warn" ? "bg-[#FFF8EA] text-[#5A3A00]" : "bg-slate-50 text-slate-600"}`}>{thai.text}</div>}
        {progress && <UploadProgress {...progress} />}
      </div>
    </ERPModal>
  );
}
