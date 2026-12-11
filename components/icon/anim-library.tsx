"use client";

/**
 * 🎞️ คลังไอคอนขยับ (ของกลาง · แท็บในหน้า /admin/icons · เจ้าของเลือก 2026-12-11)
 *   ดูไอคอนขยับทั้งหมดที่เดียว: อัปโหลดเอง (แก้ได้) + ชุดในระบบ (ฉาก · งานผลิต · แอนิเมชันเต็ม · ลิขสิทธิ์เปิด — ดูอย่างเดียว)
 *   อัปโหลด: Lottie .json/.lottie · SVG ขยับ (กรองสคริปต์) · WebP/GIF/APNG ขยับ — components/icon/anim-upload · ลงคลังไฟล์กลาง
 *   แก้ชื่อไทย/อังกฤษ · หมวด · เปลี่ยนสีตามตัวหนังสือ (Lottie) · เปลี่ยนไฟล์ (รหัสเดิม → ทุกที่ที่ใช้เปลี่ยนตาม)
 *   ลบ = ถังขยะ + ปุ่มย้อนกลับ · กู้คืนได้ · ที่ที่ใช้อยู่ไม่พัง
 *   PC = ตาราง + แผงแก้ด้านขวา · มือถือ = แผงแก้อยู่ใต้ตาราง
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useLang, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { Icon, reloadIconSettings, useIconSettings } from "@/components/icon";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { patchAnimIcon, prepareAnimFile, replaceAnimIconFile, saveAnimIcon, trashAnimIcon } from "@/components/icon/anim-upload";
import { ANIM_ICON_CATEGORIES, ANIM_WARN_BYTES, animCategoryLabel, animUploadHint, animUploadValue, type AnimIconKind } from "@/lib/anim-icons";
import { craftAnimItems, sceneAnimItems, type AnimCatalogItem } from "@/lib/anim-icon-catalog";
import { FULL_ANIMS } from "@/lib/icon-anim";
import { ERP_ICONS } from "@/lib/erp-icons";
import { LOTTIE_OSS } from "@/lib/lottie-oss";

type Row = {
  id: string; code: string; name: string; name_en: string | null; category: string; kind: AnimIconKind;
  tint: boolean; size_bytes: number | null; created_by_name: string | null; created_at: string; deleted_at: string | null;
};
type Source = "upload" | "scene" | "craft" | "full" | "oss";
type Sel = { kind: "row"; id: string } | { kind: "builtin"; item: AnimCatalogItem; source: Source } | null;

const KIND_LABEL: Record<AnimIconKind, string> = { lottie: "Lottie", svg: "SVG", webp: "WebP", gif: "GIF", apng: "APNG" };
const kb = (n: number | null) => (n == null ? "–" : n < 1024 ? `${n} B` : `${Math.round(n / 1024)} KB`);

export function AnimIconLibrary() {
  const t = useT();
  const en = useLang().lang === "en";
  const toast = useToast();
  const settings = useIconSettings();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [source, setSource] = useState<Source>("upload");
  const [cat, setCat] = useState<string | null>(null);
  const [trash, setTrash] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ name: string; name_en: string; category: string; tint: boolean } | null>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const swapRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch("/api/admin/anim-icons");
      const j = (await r.json()) as { data?: Row[]; error?: string | null };
      if (!r.ok) throw new Error(j.error ?? "");
      setRows(j.data ?? []);
    } catch (e) {
      setErr((e as Error).message || t("โหลดคลังไอคอนไม่สำเร็จ", "Couldn't load the icon library"));
    } finally { setLoading(false); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  /** หลังเปลี่ยนอะไร: โหลดรายการ + ค่าไอคอนกลาง (ทุก <Icon> วาดตัวใหม่ได้ทันที) */
  const refresh = async () => { await Promise.all([load(), reloadIconSettings()]); };

  const liveCount = rows.filter((r) => !r.deleted_at).length;
  const trashCount = rows.length - liveCount;
  const sceneItems = useMemo(() => sceneAnimItems(), []);
  const craftItems = useMemo(() => craftAnimItems(), []);
  const fullItems = useMemo<AnimCatalogItem[]>(() => Object.keys(FULL_ANIMS).map((k) => { const d = ERP_ICONS.find((i) => i.key === k); return { value: `a:${k}`, th: d?.label ?? k, en: k.replace(/-/g, " ") }; }), []);
  const ossItems = useMemo<AnimCatalogItem[]>(() => LOTTIE_OSS.map((x) => ({ value: `a:lt-${x.key}`, th: x.th, en: x.en })), []);

  const ql = q.trim().toLowerCase();
  const shownRows = rows.filter((r) => (trash ? !!r.deleted_at : !r.deleted_at) && (!cat || r.category === cat) && (!ql || `${r.name} ${r.name_en ?? ""} ${r.code}`.toLowerCase().includes(ql)));
  const builtin = source === "scene" ? sceneItems : source === "craft" ? craftItems : source === "full" ? fullItems : source === "oss" ? ossItems : [];
  const shownBuiltin = builtin.filter((x) => !ql || `${x.th} ${x.en} ${x.value}`.toLowerCase().includes(ql));

  const selRow = sel?.kind === "row" ? rows.find((r) => r.id === sel.id) ?? null : null;
  useEffect(() => {
    setDraft(selRow ? { name: selRow.name, name_en: selRow.name_en ?? "", category: selRow.category, tint: selRow.tint } : null);
  }, [selRow?.id, selRow?.name, selRow?.name_en, selRow?.category, selRow?.tint]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!(selRow && draft && (draft.name !== selRow.name || draft.name_en !== (selRow.name_en ?? "") || draft.category !== selRow.category || draft.tint !== selRow.tint));

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let last: Row | null = null;
    for (const f of [...files].slice(0, 20)) {
      try {
        const p = await prepareAnimFile(f);
        if (p.size > ANIM_WARN_BYTES && !(await askConfirm({
          title: t("ไฟล์ค่อนข้างใหญ่", "This file is quite large"),
          message: t(`${f.name} ขนาด ${kb(p.size)} (แนะนำไม่เกิน 300 KB) — หน้าที่ใช้ไอคอนนี้จะโหลดช้าลง ใช้ต่อไหม?`, `${f.name} is ${kb(p.size)} (300 KB or less is best) — pages using it will load slower. Use it anyway?`),
          confirmText: t("ใช้ต่อ", "Use anyway"),
        }))) continue;
        last = (await saveAnimIcon(p, { name: p.name, name_en: null, category: cat ?? "other", tint: false })) as unknown as Row;
      } catch (e) { toast.error(`${f.name}: ${(e as Error).message}`); }
    }
    if (addRef.current) addRef.current.value = "";
    if (last) {
      await refresh();
      setSource("upload"); setTrash(false); setSel({ kind: "row", id: last.id });
      toast.success(t("เพิ่มไอคอนขยับแล้ว — ตั้งชื่อไทย/อังกฤษได้ที่แผงด้านข้าง", "Animated icon added — set its Thai/English name in the side panel"));
    }
    setBusy(false);
  };

  const saveMeta = async () => {
    if (!selRow || !draft) return;
    if (!draft.name.trim()) { toast.warning(t("ใส่ชื่อไทยก่อน", "Enter a Thai name first")); return; }
    setBusy(true);
    const before = { name: selRow.name, name_en: selRow.name_en, category: selRow.category, tint: selRow.tint };
    try {
      await patchAnimIcon({ id: selRow.id, name: draft.name, name_en: draft.name_en, category: draft.category, tint: draft.tint });
      await refresh();
      toast.undo(t("บันทึกแล้ว", "Saved"), async () => { await patchAnimIcon({ id: selRow.id, ...before }); await refresh(); });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const swapFile = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f || !selRow) return;
    setBusy(true);
    try {
      const p = await prepareAnimFile(f);
      await replaceAnimIconFile(selRow.id, p);
      await refresh();
      toast.success(t("เปลี่ยนไฟล์แล้ว — ทุกที่ที่ใช้ไอคอนนี้เปลี่ยนตาม", "File replaced — every place using this icon updates"));
    } catch (e) { toast.error((e as Error).message); } finally {
      setBusy(false);
      if (swapRef.current) swapRef.current.value = "";
    }
  };

  const moveToTrash = async (r: Row) => {
    setBusy(true);
    try {
      await trashAnimIcon(r.id);
      await refresh();
      setSel(null);
      toast.undo(t(`ย้าย “${r.name}” ไปถังขยะแล้ว`, `Moved “${r.name_en || r.name}” to trash`), async () => { await patchAnimIcon({ id: r.id, restore: true }); await refresh(); });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const restore = async (r: Row) => {
    setBusy(true);
    try { await patchAnimIcon({ id: r.id, restore: true }); await refresh(); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const chip = (on: boolean, onClick: () => void, label: React.ReactNode, key: string) => (
    <button key={key} type="button" data-tab-key={key} onClick={onClick}
      className={`shrink-0 h-8 px-3 rounded-full text-xs border ${on ? "border-violet-500 bg-violet-50 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{label}</button>
  );
  const cell = (value: string, label: string, selected: boolean, onClick: () => void, faded = false) => (
    <button key={value} type="button" onClick={onClick} title={label}
      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition-colors ${selected ? "border-violet-500 bg-violet-50 ring-2 ring-violet-200" : "border-slate-200 bg-white hover:border-slate-300"} ${faded ? "opacity-50" : ""}`}>
      <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-[26px] text-slate-700"><Icon value={value} settings={settings} animate={selected ? "loop" : "hover"} /></span>
      <span className="w-full truncate text-[11px] text-slate-500">{label}</span>
    </button>
  );

  const sources: { key: Source; th: string; en: string; n: number }[] = [
    { key: "upload", th: "อัปโหลดเอง", en: "Uploaded", n: liveCount },
    { key: "full", th: "ชิ้นส่วนขยับ", en: "Moving parts", n: fullItems.length },
    { key: "scene", th: "ฉาก", en: "Scenes", n: sceneItems.length },
    { key: "craft", th: "งานผลิต", en: "Production", n: craftItems.length },
    { key: "oss", th: "ลิขสิทธิ์เปิด", en: "Open licence", n: ossItems.length },
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      {/* หัว + ปุ่มอัปโหลด */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-800">{t("คลังไอคอนขยับ", "Animated icon library")}</div>
          <div className="text-xs text-slate-500">{t("ไอคอนที่อัปโหลดที่นี่เลือกใช้ได้ทุกที่ที่มีช่องเลือกไอคอน (แท็บ “ขยับ”)", "Icons uploaded here can be picked anywhere that has an icon field (“Animated” tab)")}</div>
        </div>
        {source === "upload" && (
          <button type="button" onClick={() => setTrash((v) => !v)}
            className={`h-9 px-3 rounded-lg border text-sm inline-flex items-center gap-1.5 ${trash ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            <Icon name="trash" /> {t("ถังขยะ", "Trash")} ({trashCount})
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => addRef.current?.click()}
          className="h-9 px-3 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50 inline-flex items-center gap-1.5">
          <Icon value="a:upload" animate="loop" /> {busy ? t("กำลังทำงาน…", "Working…") : t("อัปโหลด", "Upload")}
        </button>
        <input ref={addRef} type="file" multiple className="hidden" accept=".json,.lottie,.svg,.webp,.gif,.png,.apng,application/json,image/svg+xml,image/webp,image/gif,image/png"
          onChange={(e) => void addFiles(e.target.files)} />
      </div>
      <p className="border-b border-slate-100 bg-slate-50/60 px-4 py-2 text-[11px] leading-snug text-slate-500"><Icon value="i:info-circle" className="mr-1" />{animUploadHint(en)}</p>

      {/* ที่มา + หมวด + ค้นหา */}
      <div className="space-y-2 border-b border-slate-200 px-4 py-3">
        <ScrollTabRow activeKey={source} className="flex gap-1.5">
          {sources.map((s) => chip(source === s.key, () => { setSource(s.key); setSel(null); }, <>{en ? s.en : s.th} <span className="opacity-60">{s.n}</span></>, s.key))}
        </ScrollTabRow>
        {source === "upload" && (
          <ScrollTabRow activeKey={cat ?? "all"} className="flex gap-1.5">
            {chip(!cat, () => setCat(null), t("ทุกหมวด", "All categories"), "all")}
            {ANIM_ICON_CATEGORIES.map((c) => chip(cat === c.key, () => setCat(c.key), en ? c.en : c.th, c.key))}
          </ScrollTabRow>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา ไทย / English", "Search Thai / English")}
          className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-200" />
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_280px]">
        {/* ตาราง */}
        <div className="p-4">
          {loading ? (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">{Array.from({ length: 16 }).map((_, i) => <div key={i} className="h-[76px] animate-pulse rounded-xl bg-slate-100" />)}</div>
          ) : err && source === "upload" ? (
            <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <Icon name="warning" /> {err}
              <button type="button" onClick={() => void load()} className="ml-auto rounded-lg border border-red-200 bg-white px-3 py-1">{t("ลองใหม่", "Retry")}</button>
            </div>
          ) : source === "upload" ? (
            shownRows.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                {trash ? t("ถังขยะว่าง", "Trash is empty") : ql || cat ? t("ไม่พบไอคอนที่ตรงกัน", "No matching icons") : (
                  <>
                    <div className="mb-3 text-[40px] text-violet-400"><Icon value="a:cloud-upload" animate="loop" /></div>
                    {t("ยังไม่มีไอคอนที่อัปโหลดเอง — กด “อัปโหลด” เพื่อเพิ่มไฟล์ Lottie / SVG / WebP / GIF", "No uploaded icons yet — press “Upload” to add Lottie / SVG / WebP / GIF files")}
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">
                {shownRows.map((r) => cell(animUploadValue(r.code), en ? r.name_en || r.name : r.name, sel?.kind === "row" && sel.id === r.id, () => setSel({ kind: "row", id: r.id }), !!r.deleted_at))}
              </div>
            )
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">
              {shownBuiltin.map((x) => cell(x.value, en ? x.en : x.th, sel?.kind === "builtin" && sel.item.value === x.value, () => setSel({ kind: "builtin", item: x, source })))}
            </div>
          )}
        </div>

        {/* แผงรายละเอียด (PC ขวา · มือถือล่าง) */}
        <aside className="border-t border-slate-200 p-4 lg:border-l lg:border-t-0">
          {!sel ? (
            <p className="py-6 text-center text-sm text-slate-400">{t("กดที่ไอคอนเพื่อดูรายละเอียด", "Pick an icon to see details")}</p>
          ) : sel.kind === "builtin" ? (
            <div className="space-y-3 text-sm">
              <div className="flex justify-center py-2 text-[64px] text-slate-700"><Icon value={sel.item.value} settings={settings} animate="loop" /></div>
              <div className="font-medium text-slate-800">{en ? sel.item.en : sel.item.th}</div>
              <div className="text-xs text-slate-500">{en ? sel.item.th : sel.item.en}</div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                {t("ชุดในระบบ — ใช้ได้เลยจากช่องเลือกไอคอน แท็บ “ขยับ” (แก้/ลบที่นี่ไม่ได้)", "Built-in set — pick it from any icon field, “Animated” tab (can't be edited here)")}
              </div>
              <code className="block truncate rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-500">{sel.item.value}</code>
            </div>
          ) : selRow && draft ? (
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-center py-2 text-[64px]" style={{ color: draft.tint ? "#7c3aed" : undefined }}>
                <Icon key={selRow.code + selRow.kind} value={animUploadValue(selRow.code)} settings={settings} animate="loop" />
              </div>
              {selRow.deleted_at && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{t("อยู่ในถังขยะ — ที่ที่ใช้อยู่ยังแสดงได้ แต่เลือกใช้ใหม่ไม่ได้", "In trash — places already using it still show it, but it can't be picked")}</div>}
              <label className="block text-xs text-slate-500">{t("ชื่อไทย", "Thai name")}
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />
              </label>
              <label className="block text-xs text-slate-500">{t("ชื่ออังกฤษ", "English name")}
                <input value={draft.name_en} onChange={(e) => setDraft({ ...draft, name_en: e.target.value })} placeholder={t("ว่าง = ใช้ชื่อไทย", "Empty = use Thai name")} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />
              </label>
              <label className="block text-xs text-slate-500">{t("หมวด", "Category")}
                <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
                  {ANIM_ICON_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{en ? c.en : c.th}</option>)}
                </select>
              </label>
              {selRow.kind === "lottie" ? (
                <label className="flex cursor-pointer select-none items-start gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={draft.tint} onChange={(e) => setDraft({ ...draft, tint: e.target.checked })} className="mt-0.5" />
                  <span>{t("เปลี่ยนสีตามตัวหนังสือ/สีที่เลือก (ได้เฉพาะไฟล์เส้นสีดำสีเดียว — ไฟล์หลายสีจะคงสีเดิม)", "Recolour to the text / picked colour (works for single-colour black line files — multi-colour files keep their colours)")}</span>
                </label>
              ) : (
                <p className="text-[11px] text-slate-400">{t("ไฟล์ชนิดนี้ขยับตลอดและใช้สีเดิมของไฟล์ (อยากให้ชี้แล้วขยับ/เปลี่ยนสีได้ ใช้ Lottie)", "This file type always animates and keeps its own colours (use Lottie for hover play and recolouring)")}</p>
              )}
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                <span>{t("ชนิด", "Type")}</span><span className="text-right text-slate-700">{KIND_LABEL[selRow.kind]}</span>
                <span>{t("ขนาด", "Size")}</span><span className="text-right text-slate-700">{kb(selRow.size_bytes)}</span>
                <span>{t("หมวด", "Category")}</span><span className="truncate text-right text-slate-700">{animCategoryLabel(selRow.category, en)}</span>
                <span>{t("เพิ่มโดย", "Added by")}</span><span className="truncate text-right text-slate-700">{selRow.created_by_name ?? "–"}</span>
              </div>
              <code className="block truncate rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-500">{animUploadValue(selRow.code)}</code>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selRow.deleted_at ? (
                  <button type="button" disabled={busy} onClick={() => void restore(selRow)} className="h-9 flex-1 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{t("กู้คืน", "Restore")}</button>
                ) : (
                  <>
                    <button type="button" disabled={busy || !dirty} onClick={() => void saveMeta()} className="h-9 flex-1 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">{t("บันทึก", "Save")}</button>
                    <button type="button" disabled={busy} onClick={() => swapRef.current?.click()} title={t("เปลี่ยนไฟล์ (ทุกที่ที่ใช้เปลี่ยนตาม)", "Replace file (updates everywhere it's used)")}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="refresh" /> {t("เปลี่ยนไฟล์", "Replace")}</button>
                    <button type="button" disabled={busy} onClick={() => void moveToTrash(selRow)} aria-label={t("ย้ายไปถังขยะ", "Move to trash")} title={t("ย้ายไปถังขยะ", "Move to trash")}
                      className="h-9 w-9 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Icon name="trash" /></button>
                  </>
                )}
              </div>
              <input ref={swapRef} type="file" className="hidden" accept=".json,.lottie,.svg,.webp,.gif,.png,.apng,application/json,image/svg+xml,image/webp,image/gif,image/png"
                onChange={(e) => void swapFile(e.target.files)} />
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
