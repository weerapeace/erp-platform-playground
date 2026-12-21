"use client";

/**
 * 📦 Box Studio — ตัวแก้แบบ (เจ้าของเลือก 2026-12-20: PC 3 แผง + แถบล่าง / มือถือ 4 แท็บ ขนาด · แบบตัด · 3D · ส่งออก)
 *   แถบบน: ชื่องาน เวอร์ชัน สถานะการบันทึก ย้อนกลับ ทำซ้ำ บันทึกสำเนา ส่งออก
 *   ซ้าย = ขนาด/วัสดุ/ราง/เสริม/จำนวน · กลาง = แบบคลี่ 2D · ขวา = ทดลองพับ 3D · ล่าง = สรุป รายการชิ้น ข้อผิดพลาด ส่งออก ผลทดลอง เวอร์ชัน
 *   ทุกครั้งที่แก้ขนาด → generateParts ชุดเดียว ส่งให้ 2D / 3D / รายการชิ้น / ไฟล์ผลิต
 *   ค่าผิด = เก็บภาพล่าสุดที่ถูกไว้ + แถบ "ภาพก่อนแก้" + ปิดส่งออกไฟล์ผลิต (ไม่แก้ค่าที่ผู้ใช้กรอกเอง)
 *   ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y) ทุกการแก้ · บันทึก (Ctrl+S) = เวอร์ชันใหม่ · เปิดเวอร์ชันเก่าแล้ว "ใช้เวอร์ชันนี้" ได้
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { isTypingTarget } from "@/lib/board-kit";
import { shortcutKey } from "@/lib/shortcut-key";
import {
  checkGeometry, defaultDoc, isKit, templateOf, phasesFor, templateDoc, generateParts, hasErrors, lostDividers, partRows, round, straightTrayDoc, toDisplay, validateParameters,
  type BoxDoc, type BoxParams, type Generated, type Issue, type ProjectStatus, type TrialRecord,
} from "@/lib/box-studio";
import { ParamsPanel } from "./params-panel";
import { scaleDocTo } from "@/lib/box-scale";
import { FlatView, type FlatMarker, type Selection } from "./flat-view";
import { preflight } from "@/lib/box-production";
import { Fold3D } from "./fold-3d";
import { ExportPanel, ImportJsonButton, TrialsPanel, VersionsPanel } from "./export-panel";
import { NestingPanel } from "./nesting-panel";
import { PartPickBar, usePartPick } from "./part-pick";
import { STATUS_CLS } from "./box-app";
import { CompanyTemplateModal } from "./library-parts";
import { bsCall, type ProjectFull, type ProjectVersion } from "./use-box-studio";
import { applyPartPick, partPickSkipped, STATUS_LABEL, templateMeta } from "@/lib/box-studio";
import { useArtworkEditor } from "./artwork-state";
import { ArtworkCanvas } from "./artwork-canvas";
import { ArtworkTools } from "./artwork-tools";
import { ArtworkExportButtons } from "./artwork-export";
import { hasArtwork } from "@/lib/box-artwork";
import { crossDividerGridPatch } from "@/lib/box-templates/divider";

type MobileTab = "size" | "flat" | "3d" | "export";
type BottomTab = "summary" | "issues" | "export" | "nest" | "trials" | "versions";

/** คลิกแผงใน 3D/2D → ช่องที่เกี่ยวข้อง */
const PANEL_FIELD: Record<string, string> = {
  base: "W", back: "H", front: "F", left: "L", right: "L", flapBL: "G", flapBR: "G", flapFL: "G", flapFR: "G",
  rail: "railH", divider: "dividerH", A: "allowA", B: "allowB", C: "allowC",
};

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const apply = () => setPhone(mq.matches);
    apply(); mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);
  return phone;
}

export function BoxEditor({ project: initial, canEdit, onBack, onRename, onDuplicated }: {
  project: ProjectFull; canEdit: boolean; onBack: () => void; onRename: () => void; onDuplicated: (id: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const phone = useIsPhone();
  const [proj, setProj] = useState(initial);
  const [doc, setDoc] = useState<BoxDoc>(initial.doc!);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial.doc));
  const [past, setPast] = useState<BoxDoc[]>([]);
  const [future, setFuture] = useState<BoxDoc[]>([]);
  const [viewing, setViewing] = useState<{ v: ProjectVersion; doc: BoxDoc } | null>(null);
  const [sel, setSel] = useState<Selection>({});
  const [focusField, setFocusField] = useState<string | null>(null);
  const [pct, setPct] = useState(100);
  const [explode, setExplode] = useState(false);
  const [inside, setInside] = useState(false);
  const [artMode, setArtMode] = useState(false);   // แบบคลี่: แก้แบบ | ใส่ลาย (รอบ 3)
  const [mtab, setMtab] = useState<MobileTab>("size");
  const [btab, setBtab] = useState<BottomTab>("summary");
  const [saving, setSaving] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [label, setLabel] = useState("");
  const readOnly = !canEdit || !!viewing;
  const shown = viewing?.doc ?? doc;
  const dirty = JSON.stringify(doc) !== savedJson;

  // ── ล็อกสัดส่วน (จำต่อเครื่อง) — แผงซ้ายและการลากจุดจับใน 2D ใช้ร่วมกัน ──
  const [scaleLock, setScaleLockState] = useState(false);
  useEffect(() => { try { setScaleLockState(localStorage.getItem("box-studio:scale-lock") === "1"); } catch { /* ไม่มี localStorage */ } }, []);
  const setScaleLock = useCallback((v: boolean) => { setScaleLockState(v); try { localStorage.setItem("box-studio:scale-lock", v ? "1" : "0"); } catch { /* ไม่มี localStorage */ } }, []);

  // ── ย้อนกลับ / ทำซ้ำ ──
  const docRef = useRef(doc); docRef.current = doc;
  const change = useCallback((fn: (d: BoxDoc) => BoxDoc) => {
    const prev = docRef.current;
    const next = fn(prev);
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    setPast((p) => [...p.slice(-99), prev]);
    setFuture([]);
    setDoc(next);
  }, []);
  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1];
      setFuture((f) => [docRef.current, ...f].slice(0, 100));
      setDoc(prev);
      return p.slice(0, -1);
    });
  }, []);
  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setPast((p) => [...p.slice(-99), docRef.current]);
      setDoc(next);
      return f.slice(1);
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || readOnly) return;
      const k = shortcutKey(e);
      if (isTypingTarget(e.target as HTMLElement) && k !== "z" && k !== "y") return;
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, readOnly]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // ── คำนวณชุดเดียว (เก็บภาพล่าสุดที่ถูก) ──
  const lastGood = useRef<Generated>(generateParts(initial.doc!));
  const { g, issues, stale } = useMemo(() => {
    const iss: Issue[] = validateParameters(shown);
    let gen: Generated | null = null;
    if (!hasErrors(iss)) {
      try {
        gen = generateParts(shown);
        for (const gi of checkGeometry(gen.parts)) iss.push({ level: "error", part: gi.part, th: gi.th, en: gi.en });
      } catch { iss.push({ level: "error", th: "สร้างชิ้นจากค่านี้ไม่ได้", en: "Couldn't build parts from these values" }); gen = null; }
    }
    const ok = !!gen && !hasErrors(iss);
    if (ok && gen) lastGood.current = gen;
    return { g: ok && gen ? gen : lastGood.current, issues: iss, stale: !ok };
  }, [shown]);
  const errors = issues.filter((i) => i.level === "error"), warnings = issues.filter((i) => i.level === "warning");
  // ตรวจก่อนส่งร้าน (เส้นเปิด · เส้นซ้ำ · ฯลฯ) — แสดงในแท็บข้อผิดพลาด กดชี้จุดบนแบบได้
  const pf = useMemo(() => (stale ? [] : preflight(g)), [g, stale]);
  // เลือกชิ้นที่จะผลิต (ไฟล์มีด · เลเซอร์ · ต้นทุน ใช้ชุดเดียวกัน · จำต่อโปรเจกต์ในเครื่องนี้)
  const [partPick, setPartPick] = usePartPick(proj.id);
  const gp = useMemo(() => applyPartPick(g, partPick), [g, partPick]);
  const pickSkipped = useMemo(() => partPickSkipped(g, partPick), [g, partPick]);
  const [marker, setMarker] = useState<FlatMarker>(null);
  const pointAt = (part: string, at: [number, number] | null) => { setArtMode(false); setMarker((m) => ({ part, at, n: (m?.n ?? 0) + 1 })); if (phone) setMtab("flat"); };
  const lost = useMemo(() => lostDividers(shown), [shown]);
  const art = useArtworkEditor({ doc: shown, g, change, readOnly, extPanel: artMode ? sel.panel : null });
  const u = shown.displayUnit;
  const L = (n: number) => toDisplay(n, u);
  const unitLabel = u === "mm" ? t("มม.", "mm") : t("ซม.", "cm");

  const select = (s: Selection) => {
    setSel(s);
    const map = isKit(shown.templateId) ? (templateOf(shown.templateId).panelField ?? {}) : PANEL_FIELD;
    if (s.panel && map[s.panel]) setFocusField(map[s.panel]);
  };
  const jump = (field?: string) => {
    if (!field) return;
    setFocusField(null);
    setTimeout(() => setFocusField(field === "positions" ? null : field), 0);
    if (field === "positions") { if (phone) setMtab("flat"); }
    else if (phone) setMtab("size");
  };

  // ── บันทึก ──
  const save = async () => {
    if (readOnly) return;
    setSaving(true);
    const r = await bsCall<ProjectFull>(`/api/box-studio/${proj.id}`, "PATCH", { doc, base_version: proj.version, label: label.trim() || undefined });
    if (r.error || !r.data) { setSaving(false); toast.error(r.error ?? t("บันทึกไม่สำเร็จ", "Save failed")); return; }
    const v = await bsCall<ProjectFull>(`/api/box-studio/${proj.id}`);
    setSaving(false);
    setProj(v.data ?? { ...proj, version: r.data.version });
    setSavedJson(JSON.stringify(doc));
    setLabel("");
    toast.success(t(`บันทึกเวอร์ชัน ${r.data.version} แล้ว`, `Saved version ${r.data.version}`));
  };
  const patchMeta = async (body: Record<string, unknown>): Promise<ProjectFull | null> => {
    const r = await bsCall<ProjectFull>(`/api/box-studio/${proj.id}`, "PATCH", body);
    if (r.error || !r.data) { toast.error(r.error ?? t("บันทึกไม่สำเร็จ", "Save failed")); return null; }
    setProj((p) => ({ ...p, status: r.data!.status, trials: r.data!.trials, updated_at: r.data!.updated_at }));
    return r.data;
  };
  const setStatus = async (s: ProjectStatus) => {
    const prev = proj.status;
    if (s === prev) return;
    if (await patchMeta({ status: s })) toast.undo(t(`เปลี่ยนสถานะเป็น "${STATUS_LABEL[s].th}"`, `Status set to "${STATUS_LABEL[s].en}"`), async () => { await patchMeta({ status: prev }); });
  };
  const saveTrials = async (next: TrialRecord[], msg: string) => {
    const prev = proj.trials;
    const ok = await patchMeta({ trials: next });
    if (ok) toast.undo(msg, async () => { await patchMeta({ trials: prev }); });
    return !!ok;
  };
  const [coTpl, setCoTpl] = useState(false);
  const saveCopy = async () => {
    const r = await bsCall<{ id: string }>("/api/box-studio", "POST", { name: `${proj.name} (${t("สำเนา", "copy")})`, owner_name: proj.owner_name, note: proj.note, doc });
    if (r.error || !r.data) { toast.error(r.error ?? t("ทำสำเนาไม่ได้", "Couldn't duplicate")); return; }
    toast.success(t("บันทึกสำเนาแล้ว — เปิดสำเนาให้", "Copy saved — opening it"));
    onDuplicated(r.data.id);
  };
  const openVersion = async (v: ProjectVersion) => {
    const r = await bsCall<{ doc: BoxDoc | null }>(`/api/box-studio/${proj.id}?version=${v.id}`);
    if (r.error || !r.data?.doc) { toast.error(r.error ?? t("เปิดเวอร์ชันนี้ไม่ได้", "Couldn't open this version")); return; }
    setViewing({ v, doc: r.data.doc });
  };
  const useVersion = () => {
    if (!viewing) return;
    const d = viewing.doc;
    setViewing(null);
    change(() => d);
    toast.success(t(`นำ v${viewing.v.version} มาแก้ต่อแล้ว — กดบันทึกเพื่อเป็นเวอร์ชันใหม่`, `Loaded v${viewing.v.version} — save to make it the newest version`));
  };
  const reset = () => change((d) => ({ ...templateDoc(d.templateId), displayUnit: d.displayUnit, quantity: d.quantity, artwork: d.artwork }));
  const template = (k: "sample" | "tray") => change((d) => ({ ...(k === "tray" ? straightTrayDoc() : defaultDoc()), displayUnit: d.displayUnit, artwork: d.artwork }));
  const moveLost = (index: number, to: number) => change((d) => { const pos = [...d.options.dividerPositionsFromFront]; pos[index] = to; return { ...d, options: { ...d.options, dividerPositionsFromFront: pos } }; });

  const back = () => { if (dirty && !readOnly) setLeaveAsk(true); else onBack(); };
  const phases = phasesFor(shown);
  const rows = partRows(g, Math.max(1, Number.isFinite(shown.quantity) ? shown.quantity : 1));
  const totalPieces = rows.reduce((s, r) => s + r.total, 0);

  // ── ชิ้นส่วนหน้าจอ ──
  const topBar = (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5">
      <button type="button" onClick={back} className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100" aria-label={t("กลับ", "Back")}><Icon value="i:arrow-left" /></button>
      <button type="button" onClick={canEdit ? onRename : undefined} className="min-w-0 max-w-[40vw] truncate text-left font-semibold text-slate-800" title={t("แก้ชื่อ", "Rename")}>{proj.name}</button>
      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">v{proj.version}</span>
      <span className={`rounded px-1.5 py-0.5 text-[11px] ${STATUS_CLS[proj.status]}`}>{t(STATUS_LABEL[proj.status].th, STATUS_LABEL[proj.status].en)}</span>
      <span className={`text-[11px] ${viewing ? "text-indigo-600" : dirty ? "text-amber-600" : "text-emerald-600"}`}>
        {viewing ? t(`กำลังดู v${viewing.v.version} (อ่านอย่างเดียว)`, `Viewing v${viewing.v.version} (read-only)`) : dirty ? t("ยังไม่บันทึก", "Unsaved") : t("บันทึกแล้ว", "Saved")}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-1">
        {viewing ? <>
          <button type="button" onClick={() => setViewing(null)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">{t("กลับไปฉบับที่แก้อยู่", "Back to current")}</button>
          {canEdit && <button type="button" onClick={useVersion} className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs text-white">{t("ใช้เวอร์ชันนี้", "Use this version")}</button>}
        </> : <>
          <button type="button" disabled={readOnly || !past.length} onClick={undo} className="rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-30" title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}><Icon value="i:arrow-back-up" /></button>
          <button type="button" disabled={readOnly || !future.length} onClick={redo} className="rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-30" title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} aria-label={t("ทำซ้ำ", "Redo")}><Icon value="i:arrow-forward-up" /></button>
          {canEdit && <>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("โน้ตเวอร์ชัน", "Version note")} className="hidden h-8 w-36 rounded-md border border-slate-200 px-2 text-xs md:block" />
            <button type="button" onClick={() => void saveCopy()} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50">{t("บันทึกสำเนา", "Save copy")}</button>
            <button type="button" onClick={() => setCoTpl(true)} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50" title={t("เก็บขนาด+วัสดุนี้ไว้ในคลังแบบ ให้ทุกคนเริ่มจากแบบนี้ได้", "Keep this size and material in the library so everyone can start from it")}><Icon value="i:building" />{t("บันทึกเป็นแบบบริษัท", "Save as company template")}</button>
            <SaveButton onSave={save} saving={saving} disabled={!dirty} label={t("บันทึกเวอร์ชัน", "Save version")} size="sm" />
          </>}
          <button type="button" onClick={() => { if (phone) setMtab("export"); else setBtab("export"); }} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50"><Icon value="i:download" />{t("ส่งออก", "Export")}</button>
        </>}
      </div>
    </div>
  );

  const paramsPanel = <ParamsPanel doc={shown} onChange={change} issues={issues} focusField={focusField} readOnly={readOnly} onReset={reset} onTemplate={template} scaleLock={scaleLock} onScaleLock={setScaleLock} />;
  const modeBar = (
    <div className="flex items-center gap-1 border-b border-slate-100 px-2 py-1">
      {([[false, "i:scissors", t("แก้แบบ", "Pattern")], [true, "i:palette", t("ใส่ลาย", "Artwork")]] as const).map(([v, ic, l]) => (
        <button key={String(v)} type="button" onClick={() => setArtMode(v)} aria-pressed={artMode === v} className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${artMode === v ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}><Icon value={ic} />{l}</button>
      ))}
      {art.issues.length > 0 && <span className="ml-auto rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">{t(`ลาย: เตือน ${art.issues.length}`, `Artwork: ${art.issues.length} warnings`)}</span>}
    </div>
  );
  const artTools = <ArtworkTools a={art} compact={phone} onUndo={undo} name={proj.name} version={proj.version} />;
  const patternPanel = <FlatView doc={shown} g={g} stale={stale} sel={sel} onSelect={select} readOnly={readOnly} marker={marker}
    scaleLock={scaleLock}
    onParam={(k, v, from) => change((d) => (from ? scaleDocTo(from, k, v) : { ...d, parameters: { ...d.parameters, [k]: v } }))}
    onPositions={(pos) => change((d) => ({ ...d, options: { ...d.options, dividerPositionsFromFront: pos } }))}
    onGrid={(patch) => change((d) => (d.templateId === "cross-divider" ? crossDividerGridPatch(d, patch) : { ...d, options: { ...d.options, ...patch } }))}
    lostIdx={lost.map((x) => x.index)} />;
  const flatPanel = <div className="flex h-full min-h-0 flex-col">{modeBar}<div className="min-h-0 flex-1">{artMode ? <ArtworkCanvas a={art} /> : patternPanel}</div></div>;
  const foldPanel = (
    <div className="flex h-full min-h-0 flex-col gap-1.5 p-1.5">
      <div className="min-h-0 flex-1"><Fold3D doc={shown} g={g} pct={pct} explode={explode} inside={inside} sel={sel} onSelect={select} height="100%" /></div>
      <div className="flex items-center gap-2 px-1 text-xs">
        <button type="button" onClick={() => setPct(pct >= 100 ? 0 : 100)} className="rounded border border-slate-200 px-1.5 py-0.5" aria-label={t("ราบ/พับเสร็จ", "Flat / folded")}><Icon value={pct >= 100 ? "i:arrow-bar-to-left" : "i:arrow-bar-to-right"} /></button>
        <input type="range" min={0} max={100} step={1} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="flex-1 accent-indigo-600" aria-label={t("ระดับการพับ", "Fold level")} />
        <span className="w-10 text-right tabular-nums">{pct}%</span>
      </div>
      <div className="flex flex-wrap gap-1 px-1">
        {phases.map((ph) => <button key={ph.key} type="button" onClick={() => setPct(Math.round(ph.to))} className={`rounded px-1.5 py-0.5 text-[10px] ${pct >= ph.from && pct <= ph.to ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-100"}`}>{t(ph.th, ph.en)}</button>)}
        <span className="ml-auto flex gap-1">
          <button type="button" onClick={() => setExplode(!explode)} aria-pressed={explode} className={`rounded border px-1.5 py-0.5 text-[11px] ${explode ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{t("แยกชิ้น", "Exploded")}</button>
          <button type="button" onClick={() => setInside(!inside)} aria-pressed={inside} className={`rounded border px-1.5 py-0.5 text-[11px] ${inside ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{t("ดูภายใน", "See inside")}</button>
        </span>
      </div>
      <p className="px-1 text-[10px] text-slate-400">{t("การพับเป็นการจำลองตำแหน่ง ไม่ใช่ผลทดสอบแรง · ตรวจชนแบบประมาณจากกฎขนาด (ดูคำเตือน)", "Folding simulates position only, not strength · collisions are estimated from size rules (see warnings)")}</p>
    </div>
  );

  const summary = (
    <div className="space-y-2 text-xs">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label={t("แผ่นคลี่ตัวกล่อง", "Body sheet")} value={`${L(g.body.w)} × ${L(g.body.h)}`} unit={unitLabel} />
        <Metric label={t("หลังพับ (ประมาณ)", "Folded (approx.)")} value={`${L(g.envelope[0])} × ${L(g.envelope[1])} × ${L(g.envelope[2])}`} unit={unitLabel} />
        <Metric label={t("ช่องใน (ประมาณ)", "Inside (approx.)")} value={`${L(g.inner[0])} × ${L(g.inner[1])}`} unit={unitLabel} />
        <Metric label={t("จำนวนชิ้น", "Pieces")} value={`${g.piecesPerSet} / ${t("ชุด", "set")}`} unit={`${t("รวม", "total")} ${totalPieces}`} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] table-fixed text-left">
          <colgroup><col className="w-[34%]" /><col className="w-[26%]" /><col className="w-[12%]" /><col className="w-[12%]" /><col className="w-[16%]" /></colgroup>
          <thead className="text-[11px] text-slate-500"><tr><th className="py-1">{t("ชิ้น", "Part")}</th><th>{t("ขนาด", "Size")} ({unitLabel})</th><th className="text-right">{t("ต่อชุด", "Per set")}</th><th className="text-right">{t("รวม", "Total")}</th><th className="pl-2">{t("ลอน", "Flute")}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.code} className={`border-t border-slate-100 ${sel.panel === r.code ? "bg-indigo-50" : ""}`} onClick={() => select({ panel: r.code === "body" ? "base" : r.code })}>
              <td className="truncate py-1">{t(r.th, r.en)}{r.used !== undefined ? <span className="text-slate-400"> ({t("ใช้", "use")} {r.used})</span> : null}</td>
              <td className="tabular-nums">{L(r.w)} × {L(r.h)}{r.code === "divider" && g.divider?.approx ? <span className="text-amber-600"> ~</span> : null}</td>
              <td className="text-right tabular-nums">{r.perSet}</td><td className="text-right tabular-nums">{r.total}</td>
              <td className="truncate pl-2 text-slate-500">{r.flute}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {g.divider?.approx && <p className="text-[11px] text-amber-700">~ {t("แผ่นกั้นกว้างประมาณจาก W − t (ยังไม่วัดก้นร่องจริง) — วัดแล้วกรอกที่ \"ระยะก้นร่องที่วัดจริง\"", "Divider width estimated from W − t — measure the slot span and enter it")}</p>}
      <p className="text-[11px] text-slate-400">{t("ขนาดหลังพับและช่องในเป็นค่าประมาณจากความหนากระดาษ จนกว่าจะมีค่าที่วัดจริง · ไม่ใช่พิกัดรับน้ำหนัก", "Folded and inside sizes are estimates until measured · not a load rating")}</p>
    </div>
  );

  const issuesList = (
    <div className="space-y-1 text-xs">
      {!issues.length && !lost.length && !pf.length && <div className="flex items-center gap-1.5 text-emerald-700"><Icon value="i:circle-check" />{t("ไม่พบข้อผิดพลาด ส่งออกไฟล์ผลิตได้", "No problems — production files are ready")}</div>}
      {lost.map((x) => (
        <div key={x.index} className="flex flex-wrap items-center gap-2 rounded-md bg-rose-50 px-2 py-1 text-rose-700">
          <Icon value="i:alert-triangle" /> {t(`แผ่นกั้น #${x.index + 1} ที่ ${x.from} มม. ไม่มีร่องแล้ว`, `Divider #${x.index + 1} at ${x.from} mm lost its slot`)}
          {x.suggest != null && !readOnly && <button type="button" onClick={() => moveLost(x.index, x.suggest!)} className="rounded border border-rose-300 bg-white px-1.5 py-0.5">{t(`ย้ายไป ${x.suggest} มม.`, `Move to ${x.suggest} mm`)}</button>}
        </div>
      ))}
      {[...errors, ...warnings].filter((i) => !(i.field === "positions" && lost.length)).map((i, k) => (
        <div key={k} className={`flex items-start gap-2 rounded-md px-2 py-1 ${i.level === "error" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
          <Icon value={i.level === "error" ? "i:circle-x" : "i:alert-triangle"} />
          <span className="flex-1">{i.level === "error" ? t("ต้องแก้: ", "Fix: ") : t("ทดลองกับวัสดุจริง: ", "Check with real material: ")}{t(i.th, i.en)}</span>
          {i.field && i.field !== "positions" && <button type="button" onClick={() => jump(i.field)} className="shrink-0 rounded border border-current px-1.5 py-0.5 text-[11px]">{t("ไปแก้", "Go fix")}</button>}
        </div>
      ))}
      {pf.length > 0 && <div className="pt-1 text-[11px] font-medium text-slate-600">{t("ตรวจก่อนส่งร้าน", "Pre-flight check")}</div>}
      {pf.map((i, k) => (
        <div key={`pf${k}`} className={`flex items-start gap-2 rounded-md px-2 py-1 ${i.level === "error" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
          <Icon value={i.level === "error" ? "i:circle-x" : "i:alert-triangle"} />
          <span className="flex-1">{i.level === "error" ? t("ต้องแก้: ", "Fix: ") : t("เตือน: ", "Warning: ")}{t(i.th, i.en)}</span>
          {i.at && <button type="button" onClick={() => pointAt(i.part, i.at)} className="flex shrink-0 items-center gap-0.5 rounded border border-current px-1.5 py-0.5 text-[11px]"><Icon value="i:target" />{t("ชี้จุด", "Show")}</button>}
        </div>
      ))}
    </div>
  );

  const exportBox = (
    <div className="space-y-3">
      <PartPickBar g={g} pick={partPick} onPick={setPartPick} />
      <ExportPanel doc={shown} g={gp} skipped={pickSkipped} canExport={!stale && !lost.length && gp.parts.length > 0} name={proj.name} version={proj.version} status={proj.status} onPreflight={() => { if (phone) setMtab("export"); else setBtab("issues"); }} />
      {hasArtwork(shown.artwork) && <div className="rounded-lg border border-slate-200 p-2"><div className="mb-1 text-xs font-semibold text-slate-700">{t("ลายบนกล่อง", "Box artwork")}</div><ArtworkExportButtons a={art} name={proj.name} version={proj.version} /></div>}
      {canEdit && !viewing && <ImportJsonButton onDoc={(d) => { change(() => d); toast.success(t("นำเข้าแล้ว — ตรวจแล้วกดบันทึก", "Imported — review and save")); }} />}
    </div>
  );
  // รอบ 4: จัดลงแผ่น + ต้นทุน + ใบสรุปส่งร้าน (อ่านแค่ g.parts → ใช้ได้กับทุกแบบ)
  const nestBox = (
    <div className="space-y-2">
      {!phone && <PartPickBar g={g} pick={partPick} onPick={setPartPick} />}
      {gp.parts.length === 0 ? <p className="rounded-md bg-slate-50 px-2 py-3 text-center text-xs text-slate-500">{t("ยังไม่ได้เลือกชิ้น — ติ๊กชิ้นที่จะผลิตก่อน", "No parts picked — tick the parts to produce first")}</p> : <NestingPanel doc={shown} g={gp} name={proj.name} version={proj.version} projectId={proj.id} canExport={!stale && !lost.length && gp.parts.length > 0} phone={phone}
        styleLabel={t(templateMeta(shown.templateId).th, templateMeta(shown.templateId).en)} />}
    </div>
  );
  const trialsBox = <TrialsPanel trials={proj.trials} status={proj.status} version={proj.version} readOnly={!canEdit}
    onSave={saveTrials} onStatus={(s) => void setStatus(s)} onUseSlotSpan={(v) => { change((d) => ({ ...d, options: { ...d.options, measuredSlotSpan: v } })); toast.success(t(`ใช้ก้นร่อง ${v} มม. — แผ่นกั้นกว้าง ${round(v - doc.parameters.clearance, 2)} มม. (ยังไม่บันทึก)`, `Using slot span ${v} mm (not saved yet)`)); }} />;
  const versionsBox = <VersionsPanel versions={proj.versions} current={proj.version} viewing={viewing?.v.version ?? null} onOpen={(v) => void openVersion(v)} />;

  const bottomTabs: { k: BottomTab; th: string; en: string; badge?: number; tone?: string }[] = [
    { k: "summary", th: "สรุปและรายการชิ้น", en: "Summary and parts" },
    { k: "issues", th: "ข้อผิดพลาด", en: "Problems", badge: errors.length + warnings.length + lost.length + pf.length, tone: errors.length || lost.length || pf.some((x) => x.level === "error") ? "bg-rose-500" : "bg-amber-500" },
    { k: "export", th: "ส่งออก", en: "Export" },
    { k: "nest", th: "จัดแผ่น · ต้นทุน", en: "Sheet · Cost" },
    { k: "trials", th: "ผลทดลอง", en: "Trials", badge: proj.trials.length, tone: "bg-slate-400" },
    { k: "versions", th: "เวอร์ชัน", en: "Versions", badge: proj.versions.length, tone: "bg-slate-400" },
  ];
  const leave = <ConfirmDialog open={leaveAsk} onClose={() => setLeaveAsk(false)} onConfirm={() => { setLeaveAsk(false); onBack(); }} variant="danger"
    title={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก", "You have unsaved changes")} message={t("ต้องการออกโดยไม่บันทึกหรือไม่?", "Leave without saving?")} confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} />;
  const errorChip = (errors.length > 0 || lost.length > 0) && (
    <button type="button" onClick={() => { if (phone) setMtab("export"); else setBtab("issues"); }} className="flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">
      <Icon value="i:circle-x" />{t(`ต้องแก้ ${errors.length + lost.length} ข้อ`, `${errors.length + lost.length} to fix`)}
    </button>
  );

  if (phone) {
    const mt: { k: MobileTab; th: string; en: string; icon: string }[] = [
      { k: "size", th: "ขนาด", en: "Size", icon: "i:ruler-measure" }, { k: "flat", th: "แบบตัด", en: "Pattern", icon: "i:scissors" },
      { k: "3d", th: "3D", en: "3D", icon: "i:box" }, { k: "export", th: "ส่งออก", en: "Export", icon: "i:download" },
    ];
    return (
      <div className="space-y-2 pb-16">
        {topBar}
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>{t("แผ่นคลี่", "Sheet")} {L(g.body.w)} × {L(g.body.h)} {unitLabel} · {g.piecesPerSet} {t("ชิ้น/ชุด", "pcs/set")}</span>{errorChip}
        </div>
        {/* ทุกแท็บยังอยู่ (ซ่อนด้วย CSS) — สลับแท็บแล้วไม่เสียสถานะ */}
        <div className={mtab === "size" ? "rounded-xl border border-slate-200 bg-white p-2" : "hidden"}>{paramsPanel}</div>
        <div className={mtab === "flat" ? `${artMode ? "h-[56vh]" : "h-[70vh]"} overflow-hidden rounded-xl border border-slate-200 bg-white` : "hidden"}>{flatPanel}</div>
        {mtab === "flat" && artMode && <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">{artTools}</div>}
        <div className={mtab === "3d" ? "h-[72vh] overflow-hidden rounded-xl border border-slate-200 bg-white" : "hidden"}>{foldPanel}</div>
        <div className={mtab === "export" ? "space-y-3" : "hidden"}>
          <Card title={t("ข้อผิดพลาด", "Problems")}>{issuesList}</Card>
          <Card title={t("ส่งออก", "Export")}>{exportBox}</Card>
          <Card title={t("จัดแผ่น · ต้นทุน", "Sheet · Cost")}>{nestBox}</Card>
          <Card title={t("สรุปและรายการชิ้น", "Summary and parts")}>{summary}</Card>
          <Card title={t("ผลทดลอง", "Trials")}>{trialsBox}</Card>
          <Card title={t("เวอร์ชัน", "Versions")}>{versionsBox}</Card>
        </div>
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
          {mt.map((x) => (
            <button key={x.k} type="button" onClick={() => setMtab(x.k)} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${mtab === x.k ? "text-indigo-600" : "text-slate-500"}`}>
              <Icon value={x.icon} />{t(x.th, x.en)}
            </button>
          ))}
        </nav>
        {leave}
        {coTpl && <CompanyTemplateModal mode="new" doc={doc} onClose={() => setCoTpl(false)} onSaved={() => setCoTpl(false)} />}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {topBar}
      <div className="grid gap-2" style={{ gridTemplateColumns: "300px minmax(0,1fr) minmax(0,1fr)", height: "max(540px, calc(100vh - 330px))" }}>
        <div className="min-h-0 overflow-y-auto rounded-xl border border-slate-200 bg-white px-3 py-1">{artMode ? artTools : paramsPanel}</div>
        <div className="min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white">{flatPanel}</div>
        <div className="min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white">{foldPanel}</div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-2 py-1.5">
          {bottomTabs.map((x) => (
            <button key={x.k} type="button" onClick={() => setBtab(x.k)} className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${btab === x.k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              {t(x.th, x.en)}{!!x.badge && <span className={`rounded-full px-1.5 text-[10px] text-white ${x.tone}`}>{x.badge}</span>}
            </button>
          ))}
          <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">
            {t("แผ่นคลี่", "Sheet")} {L(g.body.w)} × {L(g.body.h)} {unitLabel} · {t("หลังพับ ~", "folded ~")}{L(g.envelope[0])} × {L(g.envelope[1])} × {L(g.envelope[2])} · {totalPieces} {t("ชิ้น", "pcs")}
            {errorChip}
          </span>
        </div>
        <div className="max-h-[42vh] overflow-y-auto p-3">
          {btab === "summary" && summary}
          {btab === "issues" && issuesList}
          {btab === "export" && exportBox}
          {btab === "nest" && nestBox}
          {btab === "trials" && trialsBox}
          {btab === "versions" && versionsBox}
        </div>
      </div>
      {leave}
      {coTpl && <CompanyTemplateModal mode="new" doc={doc} onClose={() => setCoTpl(false)} onSaved={() => setCoTpl(false)} />}
    </div>
  );
}

function Metric({ label, value, unit }: { label: string; value: string; unit: string }) {
  return <div className="rounded-lg bg-slate-50 px-2.5 py-2"><div className="text-[11px] text-slate-500">{label}</div><div className="text-sm font-semibold tabular-nums text-slate-800">{value}</div><div className="text-[10px] text-slate-400">{unit}</div></div>;
}
function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="mb-2 text-xs font-semibold text-slate-700">{title}</div>{children}</div>;
}
