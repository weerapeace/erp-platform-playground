"use client";

/**
 * 📦 Box Studio — ส่งออก · เวอร์ชัน · ผลทดลอง
 *   ไฟล์ผลิต (SVG/PDF 1:1 · DXF แยกชั้น lib/box-production · CSV) ปิดไว้จนกว่าค่าจะถูก (DXF ต้องผ่านตรวจก่อนส่งร้านด้วย) · JSON/PNG ส่งออกได้เสมอ (ไว้สื่อสาร/เปิดแก้ต่อ)
 *   "ต้นแบบอย่างละหนึ่ง" กับ "ครบตามยอดผลิต" แยกกัน · โปรไฟล์ชื่อชั้น/สีเส้นของร้านทำบล็อก จำในเครื่องนี้
 *   ผลทดลอง: วัดจริง · ปัญหา · รูป (ImageAttachKeys ของกลาง) · ใช้ระยะก้นร่องที่วัดได้กับแผ่นกั้น · สถานะผู้ใช้ยืนยันเอง
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { ImageAttachKeys } from "@/components/image-attach";
import { SaveButton } from "@/components/save-button";
import { exportTable } from "@/lib/export";
import { r2ImageUrl } from "@/lib/r2-image";
import { cleanDoc, generateParts, partRows, STATUS_LABEL, type BoxDoc, type partPickSkipped, type Generated, type ProjectStatus, type TrialRecord } from "@/lib/box-studio";
import { CSV_COLUMNS, cutListRows, DEFAULT_LAYERS, fileSlug, partSvg, sheetSvg, type LayerProfile } from "@/lib/box-studio-export";
import { PROD_LAYERS, preflight, productionDxf, setDxf, type ProdLayer } from "@/lib/box-production";
import { DEFAULT_BLEED, DEFAULT_SAFE } from "@/lib/box-artwork";
import { fold3dSnapshot } from "./fold-3d";
import { LaserPanel } from "./laser-panel";
import { STATUS_CLS } from "./box-app";
import { downloadText, fmtWhen, type ProjectVersion } from "./use-box-studio";

type SkippedPart = ReturnType<typeof partPickSkipped>[number];
const LAYER_KEY = "box-studio.layers";
export function useLayerProfile(): [LayerProfile, (l: LayerProfile) => void] {
  const [l, setL] = useState<LayerProfile>(DEFAULT_LAYERS);
  useEffect(() => { try { const s = localStorage.getItem(LAYER_KEY); if (s) setL({ ...DEFAULT_LAYERS, ...JSON.parse(s) }); } catch { /* ไม่มี */ } }, []);
  return [l, (v) => { setL(v); try { localStorage.setItem(LAYER_KEY, JSON.stringify(v)); } catch { /* เต็ม */ } }];
}

export function ExportPanel({ doc, g, canExport, name, version, status, onPreflight, skipped = [] }: {
  doc: BoxDoc; g: Generated; canExport: boolean; name: string; version: number; status: ProjectStatus;
  /** ชิ้นที่ผู้ใช้เลือกไม่ผลิตครบ (g ส่งมาเป็นชุดหลังเลือกแล้ว) — บอกในใบปะหน้าเลเซอร์ */
  skipped?: SkippedPart[];
  /** กด "ดูรายการ" ตรวจก่อนส่งร้าน → ไปแท็บข้อผิดพลาด */
  onPreflight?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const [mode, setMode] = useState<"prototype" | "production">("prototype");
  const [busy, setBusy] = useState<string | null>(null);
  const [layers, setLayers] = useLayerProfile();
  const [profileOpen, setProfileOpen] = useState(false);
  const base = `${fileSlug(name)}-v${version}`;
  const pf = useMemo(() => preflight(g), [g]);
  const pfErr = pf.filter((x) => x.level === "error").length, pfWarn = pf.length - pfErr;
  const [dxfOn, setDxfOn] = useState<Record<ProdLayer, boolean>>({ CUT: true, CREASE: true, PERF: true, HALF: true, BLEED: true, SAFE: true, GLUE: true });
  const prodOpts = { bleed: doc.artwork?.bleed ?? DEFAULT_BLEED, safe: doc.artwork?.safe ?? DEFAULT_SAFE, layers, include: dxfOn };
  const dxfOk = canExport && !pfErr;
  const dxfAll = () => run("dxf", () => downloadText(setDxf(g, mode, doc.quantity, prodOpts), `${base}-${mode === "prototype" ? "prototype" : `x${doc.quantity}`}.dxf`, "application/dxf"));
  const run = async (key: string, fn: () => Promise<void> | void) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งออกไม่สำเร็จ", "Export failed")); }
    setBusy(null);
  };
  const svgAll = () => run("svg", () => downloadText(sheetSvg(g, mode, doc.quantity, layers), `${base}-${mode === "prototype" ? "prototype" : `x${doc.quantity}`}.svg`));
  const pdf11 = () => run("pdf11", async () => { const { buildPdf11 } = await import("@/lib/box-studio-pdf"); downloadText(await buildPdf11(g, { title: `${name} v${version}`, layers }), `${base}-1to1.pdf`); });
  const pdfA4 = () => run("a4", async () => { const { buildPdfA4 } = await import("@/lib/box-studio-pdf"); downloadText(await buildPdfA4(doc, g, { name, version, status, snapshot: fold3dSnapshot.current?.() ?? null, layers }), `${base}-A4-test.pdf`); });
  const csv = () => run("csv", async () => {
    const rows = partRows(g, doc.quantity, mode);
    await exportTable({ format: "csv", filename: `${base}-cut-list`, rows: cutListRows(doc, rows), columns: CSV_COLUMNS.map((c) => ({ key: c.key, header: c.header })), context: { entityType: "box_projects", mode: "visible", totalRows: rows.length }, can: (p: string) => can(p as Parameters<typeof can>[0]) });
  });
  const json = () => run("json", () => downloadText(JSON.stringify({ ...doc, projectName: name, version }, null, 2), `${base}.box.json`, "application/json"));
  const png = () => run("png", () => {
    const url = fold3dSnapshot.current?.();
    if (!url) throw new Error(t("เปิดภาพ 3D ก่อน แล้วกดอีกครั้ง", "Open the 3D view first, then try again"));
    const a = document.createElement("a"); a.href = url; a.download = `${base}-preview.png`; a.click();
  });

  const btn = "flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <span className="text-slate-500">{t("จำนวนในไฟล์", "Quantity in file")}:</span>
        {([["prototype", t("ต้นแบบอย่างละหนึ่ง", "One of each (prototype)")], ["production", t(`ครบตามยอดผลิต (${doc.quantity} ชุด)`, `Full run (${doc.quantity} sets)`)]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setMode(k)} className={`rounded-md border px-2 py-0.5 ${mode === k ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{l}</button>
        ))}
      </div>
      {!canExport && <div className="rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{t("ปิดส่งออกไฟล์ผลิตไว้ — แก้ข้อผิดพลาดก่อน", "Production files are off until the errors are fixed")}</div>}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" disabled={!canExport || !!busy} onClick={svgAll} className={btn}><Icon value="i:file-vector" />{busy === "svg" ? "…" : t("SVG 1:1 (ไฟล์มีด)", "SVG 1:1 (die file)")}</button>
        <button type="button" disabled={!canExport || !!busy} onClick={pdf11} className={btn}><Icon value="i:file-type-pdf" />{busy === "pdf11" ? "…" : t("PDF 1:1 แยกหน้า", "PDF 1:1 per part")}</button>
        <button type="button" disabled={!canExport || !!busy} onClick={pdfA4} className={btn}><Icon value="i:printer" />{busy === "a4" ? "…" : t("PDF A4 พิมพ์ทดสอบ", "PDF A4 test print")}</button>
        <button type="button" disabled={!canExport || !!busy} onClick={csv} className={btn}><Icon value="i:table" />{busy === "csv" ? "…" : t("CSV รายการตัด", "CSV cut list")}</button>
        <button type="button" disabled={!!busy} onClick={json} className={btn}><Icon value="i:braces" />JSON</button>
        <button type="button" disabled={!!busy} onClick={png} className={btn}><Icon value="i:photo" />{t("PNG ภาพพับ", "PNG preview")}</button>
      </div>
      <div className="space-y-1.5 rounded-lg border border-slate-200 p-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-700">{t("ไฟล์ผลิต DXF (แยกชั้น)", "Production DXF (layered)")}</span>
          {pfErr ? <button type="button" onClick={onPreflight} className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700 hover:underline">{t(`ตรวจก่อนส่งร้าน: ต้องแก้ ${pfErr}${pfWarn ? ` · เตือน ${pfWarn}` : ""}`, `Pre-flight: ${pfErr} to fix${pfWarn ? ` · ${pfWarn} warnings` : ""}`)}</button>
            : pfWarn ? <button type="button" onClick={onPreflight} className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800 hover:underline">{t(`ตรวจก่อนส่งร้าน: เตือน ${pfWarn}`, `Pre-flight: ${pfWarn} warnings`)}</button>
            : <span className="flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700"><Icon value="i:circle-check" />{t("ตรวจก่อนส่งร้านผ่าน", "Pre-flight passed")}</span>}
        </div>
        <div className="flex flex-wrap gap-1">
          {PROD_LAYERS.map((x) => <button key={x.key} type="button" aria-pressed={dxfOn[x.key]} onClick={() => setDxfOn((v) => ({ ...v, [x.key]: !v[x.key] }))}
            className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${dxfOn[x.key] ? "border-slate-300 bg-white" : "border-slate-200 text-slate-400 line-through"}`}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: x.color }} />{x.key === "CUT" ? layers.cutName : x.key === "CREASE" ? layers.creaseName : x.key} · {t(x.th, x.en)}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={!dxfOk || !!busy} onClick={dxfAll} className={btn}><Icon value="i:file-vector" />{busy === "dxf" ? "…" : t("DXF ทั้งชุด", "DXF full set")}</button>
          {g.parts.filter((p) => !p.material).map((p) => <button key={p.code} type="button" disabled={!dxfOk} onClick={() => downloadText(productionDxf([p], () => 1, prodOpts), `${base}-${p.code}.dxf`, "application/dxf")} className={btn}>{t(p.th, p.en)}</button>)}
        </div>
        <div className="text-[11px] text-slate-500">{t(`หน่วย มม. · ตกขอบ ${prodOpts.bleed} มม. · ระยะปลอดภัย ${prodOpts.safe} มม. (ตั้งได้ในโหมดใส่ลาย) · ปิดชั้นที่ร้านไม่ต้องการได้`, `Millimetres · bleed ${prodOpts.bleed} mm · safe ${prodOpts.safe} mm (set in Artwork mode) · switch off layers the shop does not need`)}</div>
      </div>
      <LaserPanel doc={doc} g={g} canExport={dxfOk} name={name} version={version} skipped={skipped} />
      <details className="rounded-md border border-slate-100 px-2 py-1 text-xs">
        <summary className="cursor-pointer text-slate-600">{t("SVG รายชิ้น", "SVG per part")}</summary>
        <div className="flex flex-wrap gap-1.5 py-1.5">
          {g.parts.map((p) => <button key={p.code} type="button" disabled={!canExport} onClick={() => downloadText(partSvg(p, layers), `${base}-${p.code}.svg`)} className={btn}>{t(p.th, p.en)}</button>)}
        </div>
      </details>
      <button type="button" onClick={() => setProfileOpen(true)} className="text-[11px] text-indigo-600 hover:underline">{t(`โปรไฟล์ร้าน: ชั้น ${layers.cutName} / ${layers.creaseName}`, `Shop profile: layers ${layers.cutName} / ${layers.creaseName}`)}</button>
      <p className="text-[11px] text-slate-400">{t("ไฟล์มีดมีแค่เส้นตัดและเส้นพับ ไม่มีข้อความ มิติ หรือเส้นกาว · PDF A4 มีคู่มือ เลขแถว/คอลัมน์ และเส้นตรวจ 50 มม. — พิมพ์ 100%", "Die files hold only cut and crease lines · the A4 PDF has the guide, row/column numbers and a 50 mm check bar — print at 100%")}</p>
      {profileOpen && <ERPModal open onClose={() => setProfileOpen(false)} title={t("โปรไฟล์ชั้นเส้นของร้าน", "Shop layer profile")} size="sm"
        footer={<div className="flex justify-between"><button type="button" onClick={() => setLayers(DEFAULT_LAYERS)} className="text-xs text-slate-500">{t("คืนค่าเริ่มต้น", "Reset")}</button><button type="button" onClick={() => setProfileOpen(false)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm text-white">{t("เสร็จ", "Done")}</button></div>}>
        <div className="grid grid-cols-2 gap-2 text-xs">
          {([["cutName", t("ชื่อชั้นตัด", "Cut layer")], ["cutColor", t("สีเส้นตัด", "Cut color")], ["creaseName", t("ชื่อชั้นพับ", "Crease layer")], ["creaseColor", t("สีเส้นพับ", "Crease color")]] as const).map(([k, l]) => (
            <label key={k} className="block"><span className="text-slate-500">{l}</span>
              <input type={k.endsWith("Color") ? "color" : "text"} value={layers[k]} onChange={(e) => setLayers({ ...layers, [k]: e.target.value })} className="h-8 w-full rounded border border-slate-200 px-1" /></label>
          ))}
          <label className="col-span-2 block"><span className="text-slate-500">{t("ความหนาเส้น (มม.)", "Stroke width (mm)")}</span>
            <input type="number" step="0.05" min="0.05" value={layers.strokeWidth} onChange={(e) => setLayers({ ...layers, strokeWidth: Math.max(0.05, Number(e.target.value) || 0.25) })} className="h-8 w-full rounded border border-slate-200 px-1" /></label>
        </div>
      </ERPModal>}
    </div>
  );
}

/** นำเข้า JSON (ไฟล์งานจากแอปนี้ หรือ Box-Studio.sample.json) */
export function ImportJsonButton({ onDoc, disabled }: { onDoc: (d: BoxDoc) => void; disabled?: boolean }) {
  const t = useT();
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => ref.current?.click()} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50 disabled:opacity-40"><Icon value="i:upload" />{t("นำเข้า JSON", "Import JSON")}</button>
      <input ref={ref} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        if (f.size > 2 * 1024 * 1024) { toast.error(t("ไฟล์ใหญ่เกิน 2MB", "File is over 2 MB")); return; }
        try {
          const c = cleanDoc(JSON.parse(await f.text()));
          if (!c.ok) { toast.error(c.error); return; }
          generateParts(c.doc);
          onDoc(c.doc);
        } catch { toast.error(t("อ่านไฟล์ JSON ไม่ได้", "Couldn't read the JSON file")); }
      }} />
    </>
  );
}

export function VersionsPanel({ versions, current, viewing, onOpen }: { versions: ProjectVersion[]; current: number; viewing: number | null; onOpen: (v: ProjectVersion) => void }) {
  const t = useT();
  if (!versions.length) return <div className="text-xs text-slate-400">{t("ยังไม่มีเวอร์ชัน", "No versions yet")}</div>;
  return (
    <div className="max-h-64 space-y-1 overflow-y-auto text-xs">
      {versions.map((v) => (
        <div key={v.id} className={`flex items-center gap-2 rounded-md border px-2 py-1 ${viewing === v.version ? "border-indigo-300 bg-indigo-50" : "border-slate-100"}`}>
          <span className="font-medium">v{v.version}</span>
          <span className="min-w-0 flex-1 truncate text-slate-500">{v.label || "-"} · {fmtWhen(v.created_at)} · {v.created_by ?? "-"}</span>
          {v.version === current ? <span className="text-[11px] text-emerald-600">{t("ล่าสุด", "Latest")}</span>
            : <button type="button" onClick={() => onOpen(v)} className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-white">{t("เปิดดู", "Open")}</button>}
        </div>
      ))}
    </div>
  );
}

type TrialForm = { id?: string; W: string; D: string; F: string; H: string; slotSpan: string; check50: string; problems: string; photos: string[] };
const emptyTrial = (): TrialForm => ({ W: "", D: "", F: "", H: "", slotSpan: "", check50: "", problems: "", photos: [] });

export function TrialsPanel({ trials, status, version, readOnly, onSave, onStatus, onUseSlotSpan }: {
  trials: TrialRecord[]; status: ProjectStatus; version: number; readOnly: boolean;
  onSave: (next: TrialRecord[], undoMsg: string) => Promise<boolean>;
  onStatus: (s: ProjectStatus) => void;
  onUseSlotSpan: (v: number) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [form, setForm] = useState<TrialForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [askPass, setAskPass] = useState(false);
  const num = (s: string) => (s.trim() === "" ? null : Number.isFinite(Number(s)) ? Number(s) : NaN);
  const save = async () => {
    if (!form) return;
    const m = { W: num(form.W), D: num(form.D), F: num(form.F), H: num(form.H), slotSpan: num(form.slotSpan), check50: num(form.check50) };
    if (Object.values(m).some((v) => v !== null && Number.isNaN(v))) { toast.error(t("ค่าที่วัดต้องเป็นตัวเลข", "Measurements must be numbers")); return; }
    if (Object.values(m).every((v) => v === null) && !form.problems.trim() && !form.photos.length) { toast.error(t("กรอกค่าที่วัด ปัญหา หรือแนบรูปอย่างน้อย 1 อย่าง", "Add a measurement, a problem or a photo")); return; }
    setSaving(true);
    const rec: TrialRecord = { id: form.id ?? Math.random().toString(36).slice(2, 10), at: new Date().toISOString(), by: null, measured: m as TrialRecord["measured"], problems: form.problems.trim(), photos: form.photos, version };
    const next = form.id ? trials.map((x) => (x.id === form.id ? { ...rec, at: x.at, by: x.by } : x)) : [rec, ...trials];
    const ok = await onSave(next, form.id ? t("แก้ผลทดลองแล้ว", "Trial updated") : t("บันทึกผลทดลองแล้ว", "Trial saved"));
    setSaving(false);
    if (ok) setForm(null);
  };
  const remove = (r: TrialRecord) => void onSave(trials.filter((x) => x.id !== r.id), t("ลบผลทดลองแล้ว", "Trial deleted"));
  const inp = "h-8 w-full rounded border border-slate-200 px-2 text-right text-sm";

  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-slate-500">{t("สถานะ", "Status")}:</span>
        {(Object.keys(STATUS_LABEL) as ProjectStatus[]).map((s) => (
          <button key={s} type="button" disabled={readOnly} onClick={() => (s === "trial_passed" ? setAskPass(true) : onStatus(s))}
            className={`rounded-md border px-2 py-0.5 ${status === s ? `${STATUS_CLS[s]} border-transparent font-medium` : "border-slate-200 text-slate-500"}`}>{t(STATUS_LABEL[s].th, STATUS_LABEL[s].en)}</button>
        ))}
        {!readOnly && <button type="button" onClick={() => setForm(emptyTrial())} className="ml-auto flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-white"><Icon value="i:plus" />{t("บันทึกผลทดลอง", "Add trial")}</button>}
      </div>
      {!trials.length ? <div className="text-slate-400">{t("หลังตัดพับจริง บันทึกขนาดที่วัดได้ ปัญหา และรูปต้นแบบไว้ที่นี่", "After a real cut and fold, record measurements, problems and photos here")}</div>
        : trials.map((r) => (
          <div key={r.id} className="rounded-md border border-slate-100 p-2">
            <div className="mb-1 flex items-center gap-2 text-slate-500"><span>{fmtWhen(r.at)} · {r.by ?? "-"} · v{r.version ?? "-"}</span>
              {!readOnly && <span className="ml-auto flex gap-1">
                <button type="button" onClick={() => setForm({ id: r.id, W: s(r.measured.W), D: s(r.measured.D), F: s(r.measured.F), H: s(r.measured.H), slotSpan: s(r.measured.slotSpan), check50: s(r.measured.check50), problems: r.problems, photos: r.photos })} aria-label={t("แก้", "Edit")}><Icon value="i:pencil" /></button>
                <button type="button" onClick={() => remove(r)} className="text-rose-600" aria-label={t("ลบ", "Delete")}><Icon value="i:trash" /></button>
              </span>}</div>
            <div className="flex flex-wrap gap-2 text-slate-700">
              {(["W", "D", "F", "H"] as const).map((k) => r.measured[k] != null && <span key={k}>{k} {r.measured[k]}</span>)}
              {r.measured.check50 != null && <span className={Math.abs(r.measured.check50 - 50) > 0.5 ? "text-rose-600" : ""}>{t("เส้นตรวจ", "check bar")} {r.measured.check50}</span>}
              {r.measured.slotSpan != null && <span>{t("ก้นร่อง", "slot span")} {r.measured.slotSpan}
                {!readOnly && <button type="button" onClick={() => onUseSlotSpan(r.measured.slotSpan!)} className="ml-1 text-indigo-600 underline">{t("ใช้ค่านี้กับแผ่นกั้น", "use for dividers")}</button>}</span>}
            </div>
            {r.problems && <div className="mt-1 whitespace-pre-wrap text-slate-600">{r.problems}</div>}
            {!!r.photos.length && <div className="mt-1 flex flex-wrap gap-1">{r.photos.map((k: string) => <a key={k} href={r2ImageUrl(k) ?? "#"} target="_blank" rel="noreferrer"><img src={r2ImageUrl(k, 160) ?? ""} alt="" className="h-14 w-14 rounded object-cover" /></a>)}</div>}
          </div>
        ))}
      {form && <ERPModal open onClose={() => setForm(null)} title={form.id ? t("แก้ผลทดลอง", "Edit trial") : t("บันทึกผลทดลองตัดพับ", "Record a trial fold")} size="md" storageKey="box-trial-form" hasUnsavedChanges
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} saving={saving} label={t("บันทึก", "Save")} /></div>}>
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-3 gap-2">
            {([["W", t("กว้างที่วัด", "Measured W")], ["D", t("ลึกที่วัด", "Measured D")], ["F", t("สูงหน้า", "Front H")], ["H", t("สูงหลัง", "Back H")], ["slotSpan", t("ระยะก้นร่อง ซ้าย-ขวา", "Slot span")], ["check50", t("เส้นตรวจ 50 มม. วัดได้", "50 mm bar measured")]] as const).map(([k, l]) => (
              <label key={k} className="block text-xs"><span className="text-slate-500">{l} ({t("มม.", "mm")})</span><input inputMode="decimal" className={inp} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>
            ))}
          </div>
          <label className="block text-xs"><span className="text-slate-500">{t("ปัญหาที่พบ / สิ่งที่ต้องแก้", "Problems / to fix")}</span>
            <textarea className="h-20 w-full rounded border border-slate-200 p-2 text-sm" value={form.problems} onChange={(e) => setForm({ ...form, problems: e.target.value })} placeholder={t("เช่น ปีกหน้าชนชิ้น B ต้องหักเพิ่ม 1 มม.", "e.g. front flap hits part B, reduce by 1 mm")} /></label>
          <div><div className="mb-1 text-xs text-slate-500">{t("รูปต้นแบบ", "Prototype photos")}</div>
            <ImageAttachKeys value={form.photos} onChange={(photos) => setForm({ ...form, photos })} folder="box-studio" library={false} /></div>
        </div>
      </ERPModal>}
      <ConfirmDialog open={askPass} onClose={() => setAskPass(false)} onConfirm={() => { setAskPass(false); onStatus("trial_passed"); }}
        title={t("ยืนยันว่าผ่านการทดลอง", "Confirm trial passed")} message={t("ยืนยันว่าตัดพับจริงแล้ว วัดเส้นตรวจ 50 มม. ถูก ถอดแผ่นกั้นได้ และวางบนชั้นได้ — ก่อนใช้กับงานล็อตใหญ่", "Confirm a real cut-and-fold was done, the 50 mm bar measured right, dividers lift out and the box fits the shelf")}
        confirmText={t("ผ่านการทดลอง", "Mark as passed")} />
    </div>
  );
}
const s = (v: number | null | undefined) => (v == null ? "" : String(v));
