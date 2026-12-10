"use client";
/**
 * สร้างฟอนต์เอง — หน้ารายการฟอนต์ (ไม่มี ?id) และหน้าทำฟอนต์ (?id=...)
 *   PC: หัว + แผงซ้าย (ชุดตัวอักษร · สไตล์) + ตารางตัวอักษร + แถบทดสอบพิมพ์ + แผงขวา (ตัวที่เลือก) — ตาม FontCreator.dc.html
 *   มือถือ: หัวย่อ · ชุดตัวอักษรเป็นชิปเลื่อนข้าง · ตารางเล็กลง · กดตัวไหน = แผ่นล่าง (BottomSheet) แสดงแผงตัวที่เลือก
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { BottomSheet } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useMediaQuery } from "@/lib/use-media-query";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { VectorPageLayout } from "@/components/vector-editor/vector-nav";
import { FONT_STEPS, fontStep, GLYPH_SETS, STATUS_DOT, STATUS_LABEL, STYLE_TAGS, glyphsOfSets, setOf, uniCode, weightLabel, weightName, type SetKey } from "@/lib/font-creator/glyphs";
import {
  addFontToLibrary, promptPending, readPromptMemo, createFontProject, deleteFontProject, getFontProject, listFontProjects, restoreFontProject, undoGlyphs, updateFontProject, writeGlyphs,
} from "@/lib/font-creator/client";
import type { FontGlyph, FontProject } from "@/lib/font-creator/types";
import { svgToGlyph } from "@/lib/font-creator/handoff";
import { onHandoffResult, type HandoffResult } from "@/lib/vector-editor/handoff";
import { GlyphMini, TestLine } from "./glyph-svg";
import { GlyphPanel } from "./glyph-panel";
import { PromptModal } from "./prompt-modal";
import { SettingsModal, type SettingsForm } from "./settings-modal";
import { ExportModal } from "./export-modal";

const BORDER = "#E6E5E1";
const STEPS_KEY = "font-creator:steps-hidden";
const btnLine = "h-9 shrink-0 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] text-[#1C1C1B] disabled:opacity-40";

export function FontCreatorView() {
  const sp = useSearchParams();
  const id = sp.get("id");
  const { can, permsReady } = useAuth();
  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <div className="p-8 text-sm text-[#6B6B66]">คุณไม่มีสิทธิ์ใช้หน้าสร้างฟอนต์ (ต้องมีสิทธิ์ดู Vector Editor)</div>;
  return id ? <FontEditor id={id} canEdit={can("vector.edit")} /> : <ProjectList canEdit={can("vector.edit")} />;
}

/* ───────── รายการฟอนต์ ───────── */
function ProjectList({ canEdit }: { canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<FontProject[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await listFontProjects(trash)); } catch (e) { setErr((e as Error).message); }
  }, [trash]);
  useEffect(() => { void load(); }, [load]);

  const create = async (f: SettingsForm) => {
    const p = await createFontProject({ ...f, sets: ["thc", "up"] as SetKey[] });
    router.push(`/design/vector/font-creator?id=${p.id}`);
  };
  const remove = async (p: FontProject) => {
    try {
      await deleteFontProject(p.id);
      setRows((xs) => (xs ?? []).filter((x) => x.id !== p.id));
      toast.undo(`ย้าย "${p.name}" ลงถังขยะแล้ว`, async () => { await restoreFontProject(p.id); void load(); }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (p: FontProject) => {
    try { await restoreFontProject(p.id); setRows((xs) => (xs ?? []).filter((x) => x.id !== p.id)); toast.success(`กู้ "${p.name}" คืนแล้ว`); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <VectorPageLayout active="font-creator">
      <div className="mx-auto max-w-5xl p-4 md:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold text-[#1C1C1B]">{trash ? "ฟอนต์ในถังขยะ" : "สร้างฟอนต์เอง"}</h1>
            <p className="text-[13px] text-[#6B6B66]">ให้ AI ช่วยร่างตัวอักษร แล้วจัดลงกล่องทีละตัว · ส่งออกเป็น TTF/OTF ได้เลย</p>
          </div>
          <button type="button" className={btnLine} onClick={() => setTrash(!trash)}>{trash ? "‹ กลับรายการ" : "ถังขยะ"}</button>
          {!trash && canEdit && <button type="button" onClick={() => setCreating(true)} className="h-9 rounded-lg bg-[#1C1C1B] px-3 text-[13px] font-medium text-white">+ ฟอนต์ใหม่</button>}
        </div>
        {err ? <ErrorState hint={err} onRetry={() => void load()} /> : !rows ? <LoadingState /> : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DCDBD6] bg-white p-10 text-center text-sm text-[#6B6B66]">
            {trash ? "ถังขยะว่าง" : "ยังไม่มีฟอนต์ — กด “+ ฟอนต์ใหม่” เพื่อเริ่ม"}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((p) => {
              const c = p.counts ?? { approved: 0, drawn: 0, total: 0 };
              const pct = c.total ? Math.round((c.approved / c.total) * 100) : 0;
              const body = (
                <>
                  <div className="flex items-start gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F2] text-2xl text-[#1C1C1B]">{p.ref_glyph || "ก"}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[#1C1C1B]">{p.name}</div>
                      <div className="truncate text-xs text-[#6B6B66]">{p.style_desc || "ยังไม่ได้เขียนสไตล์"}</div>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-between text-xs text-[#6B6B66]"><span>อนุมัติ {c.approved}/{c.total} · ร่าง {c.drawn}</span><span>{pct}%</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#ECEBE7]"><div className="h-full bg-[#2E7D4F]" style={{ width: `${pct}%` }} /></div>
                </>
              );
              return (
                <div key={p.id} className="relative rounded-xl border bg-white p-3" style={{ borderColor: BORDER }}>
                  {trash ? body : <Link href={`/design/vector/font-creator?id=${p.id}`} className="block text-inherit hover:text-inherit">{body}</Link>}
                  {canEdit && (
                    <div className="mt-2 flex justify-end">
                      {trash
                        ? <button type="button" className={btnLine} onClick={() => void restore(p)}>กู้คืน</button>
                        : <button type="button" className="h-8 px-2 text-xs text-[#A32626]" onClick={() => void remove(p)}>ย้ายลงถังขยะ</button>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <SettingsModal open={creating} onClose={() => setCreating(false)} project={null} onSave={create} canEdit={canEdit} />
    </VectorPageLayout>
  );
}

/* ───────── หน้าทำฟอนต์ ───────── */
function FontEditor({ id, canEdit }: { id: string; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const phone = useMediaQuery("(max-width: 767px)");
  const [project, setProject] = useState<FontProject | null>(null);
  const [glyphs, setGlyphs] = useState<Map<string, FontGlyph>>(new Map());
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [modal, setModal] = useState<null | "prompt" | "settings" | "export">(null);
  const [testText, setTestText] = useState("");
  const [adding, setAdding] = useState(false);
  // วาง/ลากรูปแผ่นจาก ChatGPT บนตารางหน้าหลัก → เปิดป๊อปที่ขั้นตรวจการตัดเลย (ไม่ต้องเปิดป๊อป prompt ซ้ำ)
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  // แถบ 4 ขั้น — ซ่อนได้ (จำในเครื่อง)
  const [stepsHidden, setStepsHidden] = useState(false);
  useEffect(() => { try { setStepsHidden(localStorage.getItem(STEPS_KEY) === "1"); } catch { /* */ } }, []);
  const hideSteps = (v: boolean) => { setStepsHidden(v); try { localStorage.setItem(STEPS_KEY, v ? "1" : "0"); } catch { /* */ } };
  const stepFileRef = useRef<HTMLInputElement>(null);
  // กรองตารางตามสถานะ (C3) — null = ทั้งหมด
  const [filter, setFilter] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);   // มือถือ: เมนู ⋯ มีข้อความกำกับ (C6)
  const sheetDrop = useFileDrop((files) => { setSheetFile(files[0]); setModal("prompt"); }, {
    accept: "image/", disabled: !canEdit || modal !== null, folders: false,
    onReject: () => toast.error("วางได้เฉพาะรูปแผ่นตัวอักษรจาก ChatGPT"),
  });

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await getFontProject(id);
      setProject(r.project);
      setGlyphs(new Map(r.glyphs.map((g) => [g.ch, g])));
      setTestText(r.project.test_text ?? "");
    } catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const items = useMemo(() => glyphsOfSets(project?.sets ?? []), [project?.sets]);
  const cur = sel && items.some((x) => x.ch === sel) ? sel : items[0]?.ch ?? null;
  const onSaved = useCallback((rows: FontGlyph[]) => setGlyphs((m) => { const n = new Map(m); rows.forEach((g) => n.set(g.ch, g)); return n; }), []);

  /* รับเส้นกลับจากตัวแก้ไข Vector (C5) — ทุกครั้งที่กดบันทึกในตัวแก้ไข (แท็บอื่น) · สถานะ = แปลงเป็นเส้นแล้ว (ต้องอนุมัติใหม่) · ย้อนกลับได้ */
  const glyphsRef = useRef(glyphs);
  glyphsRef.current = glyphs;
  const receiveFromEditor = useCallback(async (r: HandoffResult) => {
    const ch = String(r.meta.ch ?? "");
    if (!ch || !canEdit) return;
    const g = svgToGlyph(r.svg);
    if (!g.path) { toast.warning(`ตัว ${ch}: งานที่บันทึกในตัวแก้ไขไม่มีรูปทรงที่มีสีพื้น${g.skippedStroke ? " (มีแต่เส้นขอบ — ฟอนต์ใช้ได้เฉพาะพื้น)" : ""} — ไม่ได้เปลี่ยนตัวนี้`); return; }
    const cur = glyphsRef.current.get(ch);
    if (cur?.path === g.path) return;
    const metaAdv = Number(r.meta.advance);
    const advance = cur?.advance ?? (Number.isFinite(metaAdv) && r.meta.advance != null ? metaAdv : Math.round((g.box?.maxX ?? 500) + 40));
    try {
      const rows = await writeGlyphs(id, [{ ch, status: 2, path: g.path, advance, source: "editor" }], "editor");
      onSaved(rows); setSel(ch);
      toast.undo(`รับเส้นตัว ${ch} จากตัวแก้ไขแล้ว (${g.count} ชิ้น · สถานะ แปลงเป็นเส้นแล้ว — ตรวจแล้วกดอนุมัติ)${g.skippedStroke ? ` · ข้ามเส้นขอบล้วน ${g.skippedStroke} ชิ้น` : ""}`, async () => {
        try { onSaved(await undoGlyphs(id, [ch])); toast.info("ย้อนกลับแล้ว"); } catch (e) { toast.error((e as Error).message); }
      }, { ms: 12000 });
    } catch (e) { toast.error((e as Error).message); }
  }, [id, canEdit, onSaved, toast]);
  useEffect(() => onHandoffResult("font-glyph", (r) => void receiveFromEditor(r), (r) => r.meta.projectId === id), [id, receiveFromEditor]);

  if (err) return <VectorPageLayout active="font-creator"><div className="p-6"><ErrorState hint={err} onRetry={() => void load()} /></div></VectorPageLayout>;
  if (!project) return <LoadingState />;

  const approvedAll = items.filter((x) => glyphs.get(x.ch)?.status === 3).length;
  const pct = items.length ? Math.round((approvedAll / items.length) * 100) : 0;
  const allOn = project.sets.length === GLYPH_SETS.length;

  const saveProject = async (patch: Partial<FontProject>) => {
    const prev = project;
    setProject({ ...project, ...patch });
    try { setProject(await updateFontProject(id, patch)); }
    catch (e) { setProject(prev); toast.error((e as Error).message); }
  };
  const toggleSet = (k: SetKey) => {
    const on = project.sets.includes(k);
    void saveProject({ sets: on ? project.sets.filter((x) => x !== k) : GLYPH_SETS.map((s) => s.key).filter((x) => x === k || project.sets.includes(x)) });
  };
  const pickAll = () => void saveProject({ sets: allOn ? [] : GLYPH_SETS.map((s) => s.key) });
  const saveSettings = async (f: SettingsForm) => { setProject(await updateFontProject(id, f)); toast.success("บันทึกตั้งค่าแล้ว"); };
  const trashProject = async () => {
    try {
      await deleteFontProject(id);
      toast.undo(`ย้าย "${project.name}" ลงถังขยะแล้ว`, async () => { await restoreFontProject(id); router.push(`/design/vector/font-creator?id=${id}`); }, { ms: 10000 });
      router.push("/design/vector/font-creator");
    } catch (e) { toast.error((e as Error).message); }
  };
  const stOf = (ch: string) => glyphs.get(ch)?.status ?? 0;
  const shown = (ch: string) => filter === null || stOf(ch) === filter;
  const step = (d: number) => {
    if (!cur) return;
    // ก่อน/ถัดไป เดินเฉพาะตัวที่โชว์ตามตัวกรอง (ถ้าตัวที่เลือกอยู่ในนั้น)
    const nav = filter !== null && shown(cur) ? items.filter((x) => shown(x.ch)) : items;
    const i = nav.findIndex((x) => x.ch === cur);
    setSel(nav[(i + d + nav.length) % nav.length].ch);
  };
  const pick = (ch: string) => { setSel(ch); if (phone) setSheet(true); };
  const refG = project.ref_glyph ? glyphs.get(project.ref_glyph) : undefined;
  const baseFor = (ch: string | null) => {
    // เครื่องหมาย: ใช้ตัวต้นแบบ (หรือ ก) เป็นตัวพื้นจาง ๆ
    if (!ch) return undefined;
    return glyphs.get(project.ref_glyph && project.ref_glyph !== ch ? project.ref_glyph : "ก");
  };
  const glyphList = Array.from(glyphs.values());

  const panel = cur && (
    <GlyphPanel project={project} ch={cur} glyph={glyphs.get(cur)} base={baseFor(cur)} all={glyphs} onSaved={onSaved}
      onPrev={() => step(-1)} onNext={() => step(1)} canEdit={canEdit} compact={phone} />
  );

  const approvedWithPath = Array.from(glyphs.values()).filter((g) => g.status === 3 && g.path).length;
  const doAddToLibrary = async () => {
    setAdding(true);
    try {
      const r = await addFontToLibrary(project, Array.from(glyphs.values()));
      toast.success(`เพิ่ม "${project.name}" (${r.count} ตัว) เข้าคลังฟอนต์แล้ว — ดู/ลบได้ที่หน้าคลังฟอนต์`);
    } catch (e) { toast.error((e as Error).message); } finally { setAdding(false); }
  };
  const addToLibrary = (
    <button type="button" disabled={!canEdit || adding || approvedWithPath === 0} onClick={() => void doAddToLibrary()}
      title={approvedWithPath === 0 ? "อนุมัติอย่างน้อย 1 ตัวก่อน" : "ส่งไฟล์ TTF (เฉพาะตัวที่อนุมัติ) เข้าคลังฟอนต์ — ชื่อตระกูล = ชื่อฟอนต์นี้"}
      className="h-9 shrink-0 rounded-lg bg-[#1C1C1B] px-3 text-[13px] font-medium text-white disabled:opacity-40">
      {adding ? "กำลังเพิ่ม…" : phone ? "เข้าคลังฟอนต์" : "เพิ่มเข้าคลังฟอนต์"}
    </button>
  );

  /* ตารางตัวอักษรแบ่งกลุ่มตามชุด */
  const groups = project.sets.map((k) => {
    const s = setOf(k)!;
    const all = items.filter((x) => x.set === k);
    return { key: k, label: s.th, total: all.length, list: all.filter((x) => shown(x.ch)), done: all.filter((x) => glyphs.get(x.ch)?.status === 3).length };
  }).filter((gr) => filter === null || gr.list.length > 0);
  const counts = [0, 1, 2, 3].map((st) => items.filter((x) => stOf(x.ch) === st).length);
  const grid = (
    <div className="space-y-4">
      {groups.map((gr) => (
        <section key={gr.key}>
          <div className="mb-2 flex items-baseline gap-2"><span className="text-[13px] font-semibold text-[#3E3E3A]">{gr.label}</span><span className="text-xs text-[#8A8A84]">{gr.done}/{gr.total}</span></div>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 64 : 84}px, 1fr))` }}>
            {gr.list.map((x) => {
              const g = glyphs.get(x.ch);
              const st = g?.status ?? 0;
              const on = x.ch === cur;
              return (
                <button key={x.ch} type="button" onClick={() => pick(x.ch)} aria-label={`ตัว ${x.ch}`}
                  className="relative flex items-center justify-center rounded-[10px] bg-white"
                  style={{ height: phone ? 76 : 100, border: on ? "2px solid #2B55C8" : `1px solid ${BORDER}` }}>
                  <span className="absolute left-2 top-2 h-2 w-2 rounded-full" style={{ background: STATUS_DOT[st] }} title={STATUS_LABEL[st]} />
                  <GlyphMini g={g} ch={x.ch} size={phone ? 38 : 52} faint={st === 1} />
                  <span className="absolute bottom-1 right-1.5 text-[9px] text-[#A8A7A1]">{uniCode(x.ch)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {project.sets.length > 0 && filter !== null && groups.length === 0 && (
        <div className="rounded-xl border border-dashed border-[#DCDBD6] p-8 text-center text-sm text-[#6B6B66]">
          ไม่มีตัวที่สถานะ “{STATUS_LABEL[filter]}” · <button type="button" onClick={() => setFilter(null)} className="text-[#2B55C8]">ดูทั้งหมด</button>
        </div>
      )}
      {project.sets.length === 0 && <div className="rounded-xl border border-dashed border-[#DCDBD6] p-8 text-center text-sm text-[#6B6B66]">ติ๊กเลือกชุดตัวอักษร{phone ? "ด้านบน" : "ทางซ้าย"}อย่างน้อย 1 ชุด</div>}
    </div>
  );

  /* สัญลักษณ์สี = ตัวกรอง (กดสีไหน โชว์เฉพาะสถานะนั้น · กดซ้ำ = ทั้งหมด) */
  const chip = (on: boolean) => `flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs ${on ? "bg-[#1C1C1B] text-white" : "text-[#6B6B66] hover:bg-[#ECEBE7]"}`;
  const legend = (
    <span role="group" aria-label="กรองตามสถานะ" className="flex flex-wrap items-center gap-1">
      <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)} className={chip(filter === null)}>ทั้งหมด {items.length}</button>
      {STATUS_LABEL.map((l, i) => (
        <button key={l} type="button" aria-pressed={filter === i} onClick={() => setFilter(filter === i ? null : i)} className={chip(filter === i)} title={`โชว์เฉพาะตัวที่ ${l}`}>
          <span className="h-2 w-2 rounded-full" style={{ background: STATUS_DOT[i] }} />{l} <span className={filter === i ? "text-white/70" : "text-[#A8A7A1]"}>{counts[i]}</span>
        </button>
      ))}
    </span>
  );
  const testStrip = (
    <div className="flex items-center gap-3 border-t bg-white px-4 py-2" style={{ borderColor: BORDER }}>
      <span className="shrink-0 text-xs text-[#6B6B66]">ทดสอบพิมพ์</span>
      <div className="min-w-0 flex-1 overflow-x-auto">
        <TestLine text={testText || `กขค ${project.name}`} glyphs={glyphs} height={phone ? 30 : 40} />
      </div>
      <input value={testText} onChange={(e) => setTestText(e.target.value)} maxLength={120}
        onBlur={() => { if ((project.test_text ?? "") !== testText && canEdit) void saveProject({ test_text: testText }); }}
        placeholder="พิมพ์ทดสอบ…" className="w-28 shrink-0 rounded-lg border border-[#DCDBD6] px-2 py-1 text-xs md:w-44" />
      {!phone && <span className="shrink-0 text-[11px] text-[#A8A7A1]">กรอบประ = ยังไม่มีตัวนั้น</span>}
    </div>
  );
  const modals = (
    <>
      <PromptModal open={modal === "prompt"} onClose={() => setModal(null)} project={project} glyphs={glyphs} onSaved={onSaved} canEdit={canEdit}
        initialFile={sheetFile} onInitialUsed={() => setSheetFile(null)} />
      <SettingsModal open={modal === "settings"} onClose={() => setModal(null)} project={project} onSave={saveSettings} onDelete={() => { setModal(null); void trashProject(); }} canEdit={canEdit} />
      <ExportModal open={modal === "export"} onClose={() => setModal(null)} project={project} glyphs={glyphList} />
    </>
  );
  const promptBtn = (
    <button type="button" onClick={() => setModal("prompt")} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#6A2A7A] px-3 text-[13px] font-medium text-white">
      <Icon value="i:sparkles" size={15} />{phone ? "prompt ChatGPT" : "สร้าง prompt สำหรับ ChatGPT"}
    </button>
  );

  const sheetBtn = canEdit && (
    <label className={`${btnLine} flex cursor-pointer items-center gap-1.5`} title="เลือกรูปแผ่นที่ได้จาก ChatGPT — ระบบตัดตามตาราง prompt รูปล่าสุดที่คัดลอก แล้วให้ตรวจก่อนลงกล่อง">
      <Icon value="i:upload" size={15} />{phone ? "อัปรูปแผ่น" : "วางรูปแผ่น"}
      <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setSheetFile(f); setModal("prompt"); } }} />
    </label>
  );
  const dropHint = <FileDropHint show={sheetDrop.over === "grid"} label="วางรูปแผ่นจาก ChatGPT — ระบบจะตัดให้ตรวจก่อนลงกล่อง" />;

  /* แถบ 4 ขั้น (C1) — ไฮไลต์ขั้นที่ทำอยู่ตามสถานะตัวอักษร · กดขั้นไหน = ไปทำขั้นนั้น */
  const stepNow = fontStep(items.map((x) => glyphs.get(x.ch)?.status ?? 0), promptPending(readPromptMemo(id)));
  const goStep = (n: number) => {
    if (n === 1) setModal("prompt");
    else if (n === 2) { if (canEdit) stepFileRef.current?.click(); else setModal("prompt"); }
    else if (n === 3) { const x = items.find((it) => { const st = glyphs.get(it.ch)?.status ?? 0; return st === 1 || st === 2; }); if (x) pick(x.ch); else toast.info("ยังไม่มีตัวที่รอตรวจ — วางรูปแผ่นจาก ChatGPT ก่อน"); }
    else setModal("export");
  };
  const stepHint = stepNow === 1 ? "เริ่มที่นี่: กดสร้าง prompt แล้วคัดลอกไปวางใน ChatGPT"
    : stepNow === 2 ? "ได้รูปจาก ChatGPT แล้ว วาง (Ctrl+V) หรือลากมาวางบนตารางได้เลย"
    : stepNow === 3 ? "ตรวจทีละตัว จัดตำแหน่ง แล้วกดอนุมัติ"
    : "อนุมัติครบแล้ว ส่งออก TTF/OTF หรือเพิ่มเข้าคลังฟอนต์";
  const stepBar = stepsHidden ? null : (
    <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b bg-white px-3 py-1.5 md:px-4" style={{ borderColor: BORDER }}>
      <input ref={stepFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setSheetFile(f); setModal("prompt"); } }} />
      {FONT_STEPS.map((st, i) => {
        const done = st.n < stepNow, now = st.n === stepNow;
        return (
          <span key={st.n} className="flex shrink-0 items-center gap-1">
            {i > 0 && <span className="h-px w-3 bg-[#DCDBD6] md:w-6" />}
            <button type="button" onClick={() => goStep(st.n)} aria-current={now ? "step" : undefined}
              className={`flex h-7 items-center gap-1.5 rounded-full px-2 text-xs ${now ? "bg-[#EEF2FD] font-semibold text-[#1D3E9A]" : done ? "text-[#2E7D4F]" : "text-[#8A8A84]"} hover:bg-[#F4F4F2]`}>
              <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] ${now ? "bg-[#2B55C8] text-white" : done ? "bg-[#2E7D4F] text-white" : "border border-[#C9C8C2]"}`}>
                {done ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" aria-hidden><path d="M5 12l5 5 9-10" /></svg> : st.n}
              </span>
              {phone ? st.short : st.th}
            </button>
          </span>
        );
      })}
      <span className="ml-2 hidden truncate text-[11px] text-[#6B6B66] lg:inline">{stepHint}</span>
      <span className="flex-1" />
      <button type="button" onClick={() => hideSteps(true)} aria-label="ซ่อนแถบขั้นตอน" title="ซ่อนแถบขั้นตอน (เปิดกลับได้ที่ปุ่ม “ขั้นตอน” ข้างสัญลักษณ์สี)" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8A8A84] hover:bg-[#F4F4F2]"><Icon value="i:x" size={14} /></button>
    </div>
  );
  const showStepsBtn = stepsHidden && <button type="button" onClick={() => hideSteps(false)} className="text-xs text-[#2B55C8]">ขั้นตอน ▸</button>;

  /* ── มือถือ ── */
  if (phone) {
    return (
      <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col bg-[#F4F4F2]">
        <header className="flex items-center gap-2 border-b bg-white px-3 py-2" style={{ borderColor: BORDER }}>
          <Link href="/design/vector/font-creator" aria-label="กลับรายการฟอนต์" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#1C1C1B]"><Icon value="i:arrow-left" size={18} /></Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold">{project.name} <span className="text-xs font-normal text-[#8A8A84]">· {weightName(project.weight)}</span></div>
            <div className="flex items-center gap-2 text-[11px] text-[#6B6B66]"><div className="h-1 w-20 overflow-hidden rounded-full bg-[#ECEBE7]"><div className="h-full bg-[#2E7D4F]" style={{ width: `${pct}%` }} /></div>{approvedAll}/{items.length}</div>
          </div>
          <button type="button" aria-label="เมนูฟอนต์" aria-haspopup="dialog" onClick={() => setMenu(true)} className="flex h-9 items-center gap-1 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs text-[#1C1C1B]"><Icon value="i:dots-vertical" size={16} />เมนู</button>
        </header>
        <BottomSheet open={menu} onClose={() => setMenu(false)} title={project.name} subtitle="เมนูฟอนต์" backKey="font-menu">
          <div className="flex flex-col pb-2">
            {[
              { icon: "i:settings", label: "ตั้งค่าฟอนต์", hint: "ชื่อ · สไตล์ · น้ำหนัก · ตัวต้นแบบ · ลบฟอนต์", run: () => setModal("settings") },
              { icon: "i:download", label: "ส่งออก TTF / OTF", hint: "ดาวน์โหลดไฟล์ฟอนต์ไปติดตั้ง", run: () => setModal("export") },
              { icon: "i:list-check", label: stepsHidden ? "แสดงแถบขั้นตอน" : "ซ่อนแถบขั้นตอน", hint: "แถบ 1 prompt → 2 วางรูป → 3 ตรวจ → 4 ส่งออก", run: () => hideSteps(!stepsHidden) },
            ].map((it) => (
              <button key={it.label} type="button" onClick={() => { setMenu(false); it.run(); }} className="flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-2 text-left active:bg-[#F4F4F2]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F2]"><Icon value={it.icon} size={18} /></span>
                <span className="min-w-0"><span className="block text-sm text-[#1C1C1B]">{it.label}</span><span className="block text-xs text-[#8A8A84]">{it.hint}</span></span>
              </button>
            ))}
          </div>
        </BottomSheet>
        {stepBar}
        <div className="flex gap-1.5 overflow-x-auto border-b bg-white px-3 py-2" style={{ borderColor: BORDER }}>
          <button type="button" disabled={!canEdit} onClick={pickAll} className="h-8 shrink-0 rounded-full bg-[#F0EFEB] px-3 text-xs disabled:opacity-40">{allOn ? "ล้าง" : "ทั้งหมด"}</button>
          {GLYPH_SETS.map((s) => { const on = project.sets.includes(s.key); return (
            <button key={s.key} type="button" disabled={!canEdit} onClick={() => toggleSet(s.key)} aria-pressed={on}
              className={`h-8 shrink-0 rounded-full px-3 text-xs ${on ? "bg-[#2B55C8] text-white" : "border border-[#DCDBD6] bg-white text-[#3E3E3A]"}`}>{s.th}</button>
          ); })}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 pt-3">{promptBtn}{sheetBtn}<div className="flex-1" />{addToLibrary}</div>
        <div className="flex items-center gap-3 px-3 pt-2">{legend}{showStepsBtn}</div>
        <div {...sheetDrop.zone("grid")} className="relative flex-1 p-3">{dropHint}{grid}</div>
        <div className="sticky bottom-0">{testStrip}</div>
        <BottomSheet open={sheet && !!cur} onClose={() => setSheet(false)} title={cur ? `ตัว ${cur}` : ""} subtitle={cur ? `${uniCode(cur)} · ${STATUS_LABEL[glyphs.get(cur)?.status ?? 0]}` : undefined} backKey="font-glyph">
          {panel}
        </BottomSheet>
        {modals}
      </div>
    );
  }

  /* ── PC ── */
  const tags = STYLE_TAGS.filter((t) => project.style_tags.includes(t.key));
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col bg-[#F4F4F2]">
      <header className="flex h-[60px] shrink-0 items-center gap-3 border-b bg-white px-4" style={{ borderColor: BORDER }}>
        <Link href="/design/vector/font-creator" aria-label="กลับรายการฟอนต์" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#1C1C1B] hover:bg-[#F4F4F2]"><Icon value="i:arrow-left" size={18} /></Link>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold text-[#1C1C1B]">{project.name} <span className="text-[13px] font-normal text-[#8A8A84]">· ร่าง · {weightName(project.weight)}</span></div>
          <div className="truncate text-xs text-[#6B6B66]">สร้างฟอนต์เอง — ให้ AI ช่วยร่างตัวอักษร แล้วจัดลงกล่องทีละตัว</div>
        </div>
        <div className="flex-1" />
        <div className="w-48">
          <div className="flex justify-between text-[11px] text-[#6B6B66]"><span>อนุมัติแล้ว {approvedAll} / {items.length} ตัว</span><span>{pct}%</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#ECEBE7]"><div className="h-full bg-[#2E7D4F]" style={{ width: `${pct}%` }} /></div>
        </div>
        <button type="button" className={btnLine} onClick={() => setModal("settings")}>ตั้งค่าฟอนต์</button>
        <button type="button" className={btnLine} onClick={() => setModal("export")}>ส่งออก TTF / OTF</button>
        {addToLibrary}
      </header>
      {stepBar}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[240px] shrink-0 flex-col gap-3.5 overflow-y-auto overscroll-contain border-r bg-white px-2.5 py-3.5" style={{ borderColor: BORDER }}>
          <div>
            <div className="mb-1.5 flex items-center justify-between px-1.5"><span className="text-xs font-semibold text-[#6B6B66]">ชุดตัวอักษร · เลือกได้หลายชุด</span>
              {canEdit && <button type="button" onClick={pickAll} className="text-xs text-[#2B55C8]">{allOn ? "ล้าง" : "เลือกทั้งหมด"}</button>}</div>
            {GLYPH_SETS.map((s) => {
              const on = project.sets.includes(s.key);
              const list = Array.from(s.chars);
              const d = list.filter((ch) => glyphs.get(ch)?.status === 3).length;
              return (
                <button key={s.key} type="button" role="checkbox" aria-checked={on} disabled={!canEdit} onClick={() => toggleSet(s.key)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-2 text-left text-[13px] hover:bg-[#F4F4F2]">
                  <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px]" style={{ background: on ? "#2B55C8" : "#fff", border: on ? 0 : "1.5px solid #BEBDB7" }}>
                    {on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" aria-hidden><path d="M5 12l5 5 9-10" /></svg>}
                  </span>
                  <span className="flex-1 text-[#1C1C1B]">{s.th}</span>
                  <span className="text-xs text-[#8A8A84]">{d}/{list.length}</span>
                </button>
              );
            })}
          </div>
          <div className="rounded-xl border p-3" style={{ borderColor: BORDER }}>
            <div className="flex items-center justify-between"><span className="text-[13px] font-semibold">สไตล์ของฟอนต์</span>
              {canEdit && <button type="button" onClick={() => setModal("settings")} className="text-xs text-[#2B55C8]">แก้</button>}</div>
            <div className="text-[11px] text-[#8A8A84]">ใช้คุมทุกตัวให้หน้าตาไปทางเดียวกัน</div>
            <div className="mt-2 text-[13px] text-[#3E3E3A]">{project.style_desc || "ยังไม่ได้เขียนสไตล์ — กด “แก้”"}</div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tags.map((t) => <span key={t.key} className="rounded-full bg-[#F0EFEB] px-2 py-0.5 text-[11px] text-[#3E3E3A]">{t.th}</span>)}
              <span className="rounded-full bg-[#F0EFEB] px-2 py-0.5 text-[11px] text-[#3E3E3A]">{weightLabel(project.weight)}</span>
            </div>
            {project.ref_glyph && (
              <div className="mt-3 flex items-center gap-2.5 rounded-lg bg-[#F4F4F2] p-2">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-white"><GlyphMini g={refG} ch={project.ref_glyph} size={34} /></div>
                <div className="text-[11px] text-[#6B6B66]">ตัวต้นแบบ: {project.ref_glyph} ({STATUS_LABEL[refG?.status ?? 0]}) — AI จะยึดตัวนี้</div>
              </div>
            )}
          </div>
        </aside>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-3 px-5 pb-2 pt-4">
            <h1 className="text-base font-semibold text-[#1C1C1B]">{project.sets.length === 1 ? setOf(project.sets[0])?.th : `${project.sets.length} ชุดที่เลือก`}</h1>
            {legend}
            {showStepsBtn}
            <div className="flex-1" />
            {canEdit && <span className="text-[11px] text-[#A8A7A1]">ได้รูปแล้ว กด Ctrl+V หรือลากมาวางบนตารางได้เลย</span>}
            {sheetBtn}
            {promptBtn}
          </div>
          <div {...sheetDrop.zone("grid")} className="relative flex min-h-0 flex-1 flex-col">{dropHint}<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{grid}</div></div>
          {testStrip}
        </main>
        <aside className="w-[360px] shrink-0 overflow-y-auto overscroll-contain border-l bg-white" style={{ borderColor: BORDER }}>
          {panel ?? <div className="p-6 text-sm text-[#6B6B66]">เลือกชุดตัวอักษรก่อน</div>}
        </aside>
      </div>
      {modals}
    </div>
  );
}
