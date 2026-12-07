"use client";

// ============================================================
// Overview Customizer — แต่งหน้าภาพรวม "ของแต่ละคน" (per-user)
// Hero: ไล่สี / สีเดียว / รูปพื้นหลัง · การ์ด 4 ใบ: ไอคอน (emoji/รูป) + สี
// เก็บใน user_ui_prefs key=tasks_overview_theme (บันทึกอัตโนมัติ) · อัปรูปผ่าน /api/admin/upload (ต้อง files.upload)
// ============================================================

import { useState, useEffect } from "react";
import { ERPModal } from "@/components/modal";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { FontSelect } from "@/components/font-select";
import { tr } from "@/lib/lang";
import { KanbanSettingsControls } from "./kanban-settings";
import { useCreativeStatuses } from "./use-statuses";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";

import { CARD_KEYS, SHORTCUT_KEYS, hiddenShortcutsOf, SHORTCUT_LABELS, SHORTCUT_DEFAULT_ICONS, hiddenCardsOf, OV_FONTS, ovStatusBg, DEFAULT_THEME, CARD_COLORS, COLOR_NAMES, HERO_POS9, heroStyle, CARD_LABEL, PRESETS } from "./overview-theme";
import type { CardKey, HeroTheme, CardTheme, PageTheme, SectionsTheme, KanbanTheme, AnimTheme, PetConfig, Density, OverviewTheme } from "./overview-theme";
// ค่า/ชนิดข้อมูลธีมย้ายไป ./overview-theme แล้ว — re-export ไว้ให้ import เดิมจากไฟล์นี้ยังใช้ได้
export { CARD_KEYS, SHORTCUT_KEYS, DEFAULT_HIDDEN_SHORTCUTS, hiddenShortcutsOf, SHORTCUT_LABELS, SHORTCUT_DEFAULT_ICONS, animIconOf, hiddenCardsOf, OV_FONTS, fontStack, fontGoogleHref, OV_ZOOM, OV_DENSITY, ovStatusBg, DEFAULT_THEME, CARD_COLORS, COLOR_NAMES, mergeTheme, HERO_POS9, heroStyle, pageStyle, CARD_LABEL, PRESETS } from "./overview-theme";
export type { CardKey, HeroTheme, CardTheme, PageTheme, ShortcutAnim, SectionsTheme, ShortcutKey, KanbanGroupBy, KanbanView, WipCols, CoverSize, CardGap, CardScale, CardLook, WipGroup, KanbanTheme, CardAlign, AnimTheme, StatusColorMap, PetCorner, PetConfig, FontScale, Density, OverviewTheme, ThemePreset } from "./overview-theme";


async function uploadImage(file: File): Promise<string> {
  const fd = new FormData(); fd.append("file", file); fd.append("folder", "overview-theme");
  const j = await apiFetch("/api/admin/upload", { method: "POST", body: fd }).then((r) => r.json());
  if (j.error || !j.r2_key) throw new Error(j.error || tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
  return j.r2_key as string;
}

// ตัวช่วย prompt สร้างรูป PET — พิมพ์ตัวการ์ตูนที่อยากได้ แล้วคัดลอก prompt ไปวางใน AI สร้างรูป
function PetPromptHelper() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("a chubby baby chick");
  const [copied, setCopied] = useState<number | null>(null);
  const base = subject.trim() || "a chubby baby chick";
  const prompts: { label: string; text: string }[] = [
    { label: t("ท่าปกติ (ลืมตา ยิ้ม)", "Idle (eyes open, smiling)"),
      text: `A cute mascot character, ${base}, friendly big smile, large sparkly eyes, arms down relaxed, simple flat vector sticker style, thick clean outlines, soft pastel colors, full body front view, centered, isolated on a fully transparent background, high quality, 512x512` },
    { label: t("ท่าขยับ (หลับตา โบกมือ) — สำหรับหลายรูป", "Motion (blink, waving) — for multi-frame"),
      text: `The SAME mascot (${base}), identical style and colors, but eyes closed (blinking) and both arms raised waving, full body front view, centered, isolated on a fully transparent background, 512x512` },
    { label: t("ท่าตกใจ (สำหรับหน้า alert)", "Alert face (worried)"),
      text: `The SAME mascot (${base}), identical style and colors, worried panicked expression, wide eyes, a sweat drop, holding a small red "!" alert sign, full body front view, centered, isolated on a fully transparent background, 512x512` },
  ];
  const copy = async (i: number, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(i); setTimeout(() => setCopied((c) => (c === i ? null : c)), 1500); } catch { /* clipboard ไม่ให้ */ }
  };
  return (
    <div className="mt-3 rounded-lg border border-violet-100 bg-violet-50/40 p-3">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 text-xs font-semibold text-violet-700">
        <span>{open ? "▾" : "▸"}</span><Icon value="i:bulb" className="mr-1" />{t("ตัวช่วย: prompt สร้างรูป PET (คัดลอกได้)", "Helper: prompts to create a PET image (copyable)")}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <label className="block text-[11px] text-slate-500">{t("ตัวการ์ตูนที่อยากได้ (พิมพ์อังกฤษได้ผลดีกว่า)", "Character you want (English works best)")}
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="a chubby baby chick / a fluffy orange cat / a little robot" className="mt-1 w-full h-8 px-2 text-sm border border-slate-200 rounded bg-white" />
          </label>
          {prompts.map((p, i) => (
            <div key={i} className="rounded border border-slate-200 bg-white p-2">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-medium text-slate-600">{p.label}</span>
                <button onClick={() => copy(i, p.text)} className="h-6 px-2 text-[11px] font-medium rounded bg-violet-600 text-white hover:bg-violet-700 shrink-0">{copied === i ? t("คัดลอกแล้ว ✓", "Copied ✓") : t("คัดลอก prompt", "Copy prompt")}</button>
              </div>
              <textarea readOnly value={p.text} rows={2} onFocus={(e) => e.currentTarget.select()} className="w-full text-[11px] text-slate-500 bg-slate-50 border border-slate-100 rounded px-2 py-1 resize-none" />
            </div>
          ))}
          <p className="text-[11px] text-slate-400">{t("วิธีใช้: คัดลอก → วางในแอปสร้างรูป AI (ChatGPT/DALL·E, Midjourney, Ideogram, Firefly) → ลบพื้นหลังให้โปร่งใสถ้าจำเป็น (remove.bg) → อัปที่ช่อง “หลายรูป” ด้านบน (2-3 ท่า = ขยับ)", "How to: copy → paste into an AI image tool → make the background transparent if needed (remove.bg) → upload to “Multi-frame” above (2-3 poses = animation)")}</p>
        </div>
      )}
    </div>
  );
}

export function OverviewCustomizer({ open, theme, canUpload, isAdmin, onChange, onClose }: {
  open: boolean;
  theme: OverviewTheme;
  canUpload: boolean;
  isAdmin?: boolean;
  onChange: (t: OverviewTheme) => void;   // อัปเดต + บันทึก (parent จัดการ)
  onClose: () => void;
}) {
  const t = useT();
  const { statuses } = useCreativeStatuses();
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"theme" | "hero" | "cards">("theme");   // แยกหมวดเป็นแท็บ (LINE ย้ายไปหน้าตั้งค่าแล้ว)
  const [err, setErr] = useState<string | null>(null);
  // ธีมที่ผู้ใช้บันทึกเอง (เก็บใน user_ui_prefs key=tasks_overview_themes)
  const [saved, setSaved] = useState<{ name: string; theme: OverviewTheme }[]>([]);
  const [newName, setNewName] = useState("");
  const [teamMsg, setTeamMsg] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<OverviewTheme[]>([]);   // เก็บธีมก่อนกดพรีเซ็ต/ธีมที่บันทึก → กดย้อนกลับได้ (กันเผลอกดแล้วของหาย)

  // เปลี่ยนธีมทั้งชุด (พรีเซ็ต/ธีมที่บันทึก) — snapshot ธีมเดิมไว้ก่อน เพื่อ "ย้อนกลับ"
  const applyFullTheme = (next: OverviewTheme) => { setUndoStack((s) => [...s, theme].slice(-15)); onChange(next); };
  const undoTheme = () => { setUndoStack((s) => { if (!s.length) return s; onChange(s[s.length - 1]); return s.slice(0, -1); }); };

  // (แอดมิน) ตั้งธีมปัจจุบันเป็นค่าเริ่มต้นของทีม — เก็บ ui_config (global) คนที่ยังไม่เคยแต่งจะได้ธีมนี้
  const setTeamDefault = async () => {
    setTeamMsg(t("กำลังบันทึก…", "Saving…"));
    try {
      const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "tasks_overview_theme_default", value: theme }) });
      setTeamMsg((await r.json()).error ? t("บันทึกไม่สำเร็จ", "Failed") : t("ตั้งเป็นธีมทีมแล้ว ✓", "Set as team default ✓"));
    } catch { setTeamMsg(t("บันทึกไม่สำเร็จ", "Failed")); }
    setTimeout(() => setTeamMsg(null), 2500);
  };

  useEffect(() => {
    if (!open) return;
    setTab("theme");
    apiFetch("/api/user-prefs?key=tasks_overview_themes").then((r) => r.json())
      .then((j) => { if (j && !j.error && Array.isArray(j.value)) setSaved(j.value); }).catch(() => {});
  }, [open]);
  const persistSaved = (list: { name: string; theme: OverviewTheme }[]) => {
    setSaved(list);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "tasks_overview_themes", value: list }) });
  };
  const saveCurrent = () => {
    const name = newName.trim(); if (!name) return;
    persistSaved([...saved.filter((s) => s.name !== name), { name, theme }]);
    setNewName("");
  };

  const setHero = (p: Partial<HeroTheme>) => onChange({ ...theme, hero: { ...theme.hero, ...p } });
  const setCard = (k: CardKey, p: Partial<CardTheme>) => onChange({ ...theme, cards: { ...theme.cards, [k]: { ...theme.cards[k], ...p } } });
  const setPage = (p: Partial<PageTheme>) => onChange({ ...theme, page: { ...theme.page, ...p } });
  const setShow = (p: Partial<SectionsTheme>) => onChange({ ...theme, show: { ...theme.show, ...p } });
  const setKanban = (p: Partial<KanbanTheme>) => onChange({ ...theme, kanban: { ...theme.kanban, ...p } });
  const setAnim = (p: Partial<AnimTheme>) => onChange({ ...theme, anim: { ...theme.anim, ...p } });
  const setPet = (p: Partial<PetConfig>) => onChange({ ...theme, pet: { ...(theme.pet ?? DEFAULT_THEME.pet!), ...p } });
  // หลายรูป (เฟรมอนิเมชั่น): อัปหลายไฟล์→ต่อท้าย, สลับลำดับ, ลบ
  const addFrames = async (files: FileList) => {
    setBusy("frames"); setErr(null);
    try {
      const keys: string[] = [];
      for (const f of Array.from(files)) keys.push(await uploadImage(f));
      setHero({ petFrames: [...(theme.hero.petFrames ?? []), ...keys] });
    } catch (e) { setErr(String(e)); } finally { setBusy(null); }
  };
  const moveFrame = (i: number, dir: -1 | 1) => {
    const a = [...(theme.hero.petFrames ?? [])]; const j = i + dir;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; setHero({ petFrames: a });
  };
  const removeFrame = (i: number) => {
    const a = [...(theme.hero.petFrames ?? [])]; a.splice(i, 1); setHero({ petFrames: a });
  };
  const setStatusColor = (key: string, c: { c1: string; c2?: string | null } | null) => {
    const next = { ...(theme.statusColors ?? {}) }; if (c) next[key] = c; else delete next[key];
    onChange({ ...theme, statusColors: next });
  };

  const doUpload = async (file: File, apply: (key: string) => void, tag: string) => {
    setBusy(tag); setErr(null);
    try { apply(await uploadImage(file)); } catch (e) { setErr(String(e)); } finally { setBusy(null); }
  };
  // Lottie: อ่านไฟล์ในเบราว์เซอร์แล้วเก็บ JSON ลงธีมตรง ๆ (ไม่ผ่าน R2 — เลี่ยงบั๊กอัปโหลด/เสิร์ฟ + ขึ้นทันที)
  const loadLottieFile = async (f: File) => {
    setBusy("lottie"); setErr(null);
    try {
      const text = await f.text();
      if (text.length > 400_000) throw new Error(tr("ไฟล์ใหญ่ไป (จำกัด ~400KB) — ใช้ช่องวางลิงก์แทน", "Too large (~400KB) — paste a URL instead"));
      const json = JSON.parse(text) as Record<string, unknown>;
      if (!json || typeof json !== "object" || !("layers" in json || "v" in json)) throw new Error(tr("ไม่ใช่ไฟล์ Lottie (.json)", "Not a Lottie .json"));
      setHero({ petLottieData: json, petLottieUrl: null });
    } catch (e) { setErr(tr("โหลด Lottie ไม่ได้: ", "Failed to load Lottie: ") + (e as Error).message); } finally { setBusy(null); }
  };

  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={t("แต่งหน้าภาพรวม (ของฉัน)", "Customize my overview")}
      footer={<>
        <button onClick={() => onChange(DEFAULT_THEME)} className="h-9 px-4 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">{t("รีเซ็ตค่าเริ่มต้น", "Reset")}</button>
        <button onClick={onClose} className="h-9 px-4 text-sm font-medium bg-violet-600 text-white rounded-lg hover:bg-violet-700">{t("เสร็จ", "Done")}</button>
      </>}>
      {err && <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between"><span><Icon value="i:alert-triangle" className="mr-1" />{err}</span><button onClick={() => setErr(null)} className="text-red-400 hover:text-red-700">✕</button></div>}
      <p className="text-[11px] text-slate-400 mb-3">{t("ทุกการเปลี่ยนบันทึกอัตโนมัติ (เห็นผลทันที) · เป็นการแต่งของคุณคนเดียว ไม่กระทบคนอื่น", "Saves automatically (live) · personal to you")}</p>

      {/* ===== แท็บ ===== */}
      <div className="flex items-center gap-1 mb-4 border-b border-slate-200 overflow-x-auto">
        {([["theme", "i:palette", t("ธีม & สี", "Theme & colors")], ["hero", "i:hand-stop", t("แถบทักทาย & PET", "Banner & PET")], ["cards", "i:folders", t("การ์ด & มุมมอง", "Cards & views")]] as const).map(([k, ic, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`shrink-0 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${tab === k ? "border-violet-600 text-violet-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}><Icon value={ic} className="mr-1" />{label}</button>
        ))}
      </div>

      {/* ===== ธีมสำเร็จรูป (preset) ===== */}
      <section hidden={tab !== "theme"} className="mb-5">
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold text-slate-700">{t("ธีมสำเร็จรูป (กดเปลี่ยนทั้งหน้า)", "Preset themes (one-click)")}</div>
          {undoStack.length > 0 && (
            <button onClick={undoTheme} title={t("ย้อนธีมกลับก่อนกดพรีเซ็ต", "Undo theme change")}
              className="h-7 px-2.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"><Icon value="i:arrow-back-up" className="mr-1" />{t("ย้อนกลับ", "Undo")}{undoStack.length > 1 ? ` (${undoStack.length})` : ""}</button>
          )}
        </div>
        <p className="text-[11px] text-amber-600 mb-2"><Icon value="i:alert-triangle" className="mr-1" />{t("กดพรีเซ็ตจะเปลี่ยนทั้งหน้า (ทับที่แต่งไว้) — เผลอกดใช้ปุ่มย้อนกลับได้", "Presets replace your whole setup — use Undo if you tapped by accident")}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {PRESETS.map((p) => (
            <button key={p.key} onClick={() => applyFullTheme(p.theme)} title={p.name()}
              className="rounded-lg border border-slate-200 overflow-hidden text-left hover:border-violet-300 hover:shadow-sm transition">
              <div className="h-10" style={{ background: `linear-gradient(135deg, ${p.c1}, ${p.c2})` }} />
              <div className="px-2 py-1 text-xs font-medium text-slate-700">{p.name()}</div>
            </button>
          ))}
        </div>
        {/* ธีมที่บันทึกเอง */}
        <div className="mt-3">
          <div className="flex items-center gap-2 flex-wrap">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("ตั้งชื่อธีมนี้แล้วบันทึก", "Name this theme to save")}
              className="h-8 px-2 text-sm border border-slate-200 rounded flex-1 min-w-[160px]" />
            <button onClick={saveCurrent} disabled={!newName.trim()} className="h-8 px-3 text-xs font-medium text-white bg-violet-600 rounded hover:bg-violet-700 disabled:opacity-40"><Icon value="i:device-floppy" className="mr-1" />{t("บันทึกธีมของฉัน", "Save my theme")}</button>
          </div>
          {isAdmin && (
            <div className="flex items-center gap-2 mt-2">
              <button onClick={setTeamDefault} className="h-8 px-3 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-50"><Icon value="i:building" className="mr-1" />{t("ตั้งธีมนี้เป็นค่าเริ่มต้นของทีม", "Set as team default")}</button>
              {teamMsg && <span className="text-[11px] text-emerald-600">{teamMsg}</span>}
              <span className="text-[11px] text-slate-400">{t("(คนที่ยังไม่เคยแต่งหน้าจะได้ธีมนี้)", "(new users get this theme)")}</span>
            </div>
          )}
          {saved.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap mt-2">
              <span className="text-[11px] text-slate-400">{t("ธีมของฉัน", "My themes")}:</span>
              {saved.map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1 text-xs rounded-full border border-slate-200 bg-white pl-2.5 pr-1 py-0.5">
                  <button onClick={() => applyFullTheme(s.theme)} className="text-slate-700 hover:text-violet-700">{s.name}</button>
                  <button onClick={() => persistSaved(saved.filter((x) => x.name !== s.name))} className="text-slate-300 hover:text-red-500" title={t("ลบ", "Delete")}>✕</button>
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ===== สีหลักของหน้า (accent) ===== */}
      <section hidden={tab !== "theme"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-1">{t("สีหลักของหน้า (ปุ่ม/ไฮไลต์)", "Page accent (buttons/highlights)")}</div>
        <div className="flex items-center gap-3">
          <input type="color" value={theme.accent} onChange={(e) => onChange({ ...theme, accent: e.target.value })} className="w-10 h-9 p-0 border border-slate-200 rounded cursor-pointer" />
          <span className="inline-flex items-center gap-1.5 text-xs">
            <span className="px-2.5 py-1 rounded-lg text-white text-[11px] font-medium" style={{ background: theme.accent }}>{t("ตัวอย่างปุ่ม", "Button")}</span>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-medium border" style={{ borderColor: theme.accent, color: theme.accent, background: theme.accent + "14" }}>{t("ตัวกรอง", "Chip")}</span>
          </span>
          <span className="text-[11px] text-slate-400">{t("ใช้กับแถบกรอง/ปุ่มลัด/ลิงก์บนหน้าภาพรวม", "Applies to filters/links on the overview")}</span>
        </div>
      </section>

      {/* ===== Hero ===== */}
      <section hidden={tab !== "hero"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-2">{t("แถบทักทาย (Hero)", "Greeting banner (Hero)")}</div>
        <div className="flex items-center gap-2 mb-3">
          {([["gradient", t("ไล่สี", "Gradient")], ["solid", t("สีเดียว", "Solid")], ["image", t("รูปพื้นหลัง", "Image")]] as const).map(([m, label]) => (
            <button key={m} onClick={() => setHero({ mode: m })} className={`h-8 px-3 text-sm rounded-lg border ${theme.hero.mode === m ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{label}</button>
          ))}
        </div>
        <div className="flex items-center gap-4 flex-wrap">
          {/* พรีวิว */}
          <div className="h-16 w-40 rounded-lg border border-slate-200 flex items-center justify-center text-white text-xs font-medium shadow-inner" style={heroStyle(theme.hero)}>
            {theme.hero.mode === "image" && !theme.hero.imageUrl ? <span className="text-slate-400">{t("ยังไม่มีรูป", "No image")}</span> : t("ตัวอย่าง", "Preview")}
          </div>
          {theme.hero.mode !== "image" && (
            <label className="flex items-center gap-2 text-xs text-slate-600">{t("สีหลัก", "Color 1")}
              <input type="color" value={theme.hero.color1} onChange={(e) => setHero({ color1: e.target.value })} className="w-9 h-8 p-0 border border-slate-200 rounded cursor-pointer" /></label>
          )}
          {theme.hero.mode === "gradient" && (
            <label className="flex items-center gap-2 text-xs text-slate-600">{t("สีที่สอง", "Color 2")}
              <input type="color" value={theme.hero.color2} onChange={(e) => setHero({ color2: e.target.value })} className="w-9 h-8 p-0 border border-slate-200 rounded cursor-pointer" /></label>
          )}
          {theme.hero.mode === "image" && (
            canUpload ? (
              <div className="flex items-center gap-2">
                <label className={`h-8 px-3 leading-8 text-xs font-medium rounded cursor-pointer ${busy === "hero" ? "bg-slate-200 text-slate-400" : "bg-violet-600 text-white hover:bg-violet-700"}`}>
                  {busy === "hero" ? t("กำลังอัป…", "Uploading…") : <><Icon value="i:upload" className="mr-1" />{t("อัปโหลดรูป", "Upload")}</>}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" disabled={busy === "hero"}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void doUpload(f, (k) => setHero({ imageUrl: k }), "hero"); e.target.value = ""; }} /></label>
                {theme.hero.imageUrl && <button onClick={() => setHero({ imageUrl: null })} className="text-[11px] text-rose-500 hover:text-rose-700">{t("ลบรูป", "Remove")}</button>}
              </div>
            ) : <span className="text-[11px] text-amber-600">{t("ต้องมีสิทธิ์อัปโหลดไฟล์ถึงจะใส่รูปได้", "Need file-upload permission for images")}</span>
          )}
        </div>
        {/* ตำแหน่งโชว์ของรูปพื้นหลัง (9 จุด) — ไม่ล็อกกลาง */}
        {theme.hero.mode === "image" && theme.hero.imageUrl && (
          <div className="flex items-center gap-3 mt-3">
            <span className="text-xs text-slate-500">{t("จุดที่โชว์ของรูป", "Image focus")}</span>
            <div className="grid grid-cols-3 gap-0.5" style={{ width: 60, height: 60 }}>
              {HERO_POS9.map((val) => (
                <button key={val} onClick={() => setHero({ imagePos: val })} title={val}
                  className={`rounded-sm border transition-colors ${(theme.hero.imagePos ?? "center") === val ? "bg-violet-500 border-violet-600" : "bg-slate-100 border-slate-200 hover:bg-slate-200"}`} />
              ))}
            </div>
            <span className="text-[11px] text-slate-400">{t("เลือกว่าจะให้เห็นส่วนไหนของรูป (บน/กลาง/ล่าง · ซ้าย/ขวา)", "Pick which part of the image shows (top/center/bottom · left/right)")}</span>
          </div>
        )}
        {/* ข้อความ + สีตัวอักษร Hero */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          <label className="text-xs text-slate-500">{t("ข้อความทักทาย (เว้นว่าง = ใช้ค่าเริ่มต้น)", "Greeting text (blank = default)")}
            <input value={theme.hero.title ?? ""} onChange={(e) => setHero({ title: e.target.value || null })} placeholder={t("เช่น สวัสดีทีมครีเอทีฟ", "e.g. Hi creative team")} className="mt-1 w-full h-8 px-2 text-sm border border-slate-200 rounded" /></label>
          <label className="text-xs text-slate-500">{t("ข้อความรอง (เว้นว่าง = สรุปงานอัตโนมัติ)", "Subtitle (blank = auto summary)")}
            <input value={theme.hero.subtitle ?? ""} onChange={(e) => setHero({ subtitle: e.target.value || null })} placeholder={t("เช่น ลุยงานวันนี้กันเลย!", "e.g. Let's get to work!")} className="mt-1 w-full h-8 px-2 text-sm border border-slate-200 rounded" /></label>
          <label className="flex items-center gap-2 text-xs text-slate-600">{t("สีตัวอักษร", "Text color")}
            <input type="color" value={theme.hero.textColor} onChange={(e) => setHero({ textColor: e.target.value })} className="w-9 h-8 p-0 border border-slate-200 rounded cursor-pointer" /></label>
        </div>
        {/* ขนาด/ตำแหน่งหัวข้อ + ไอคอนลอย (Pet) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">{t("ขนาดหัวข้อ", "Title size")}</span>
            {(["sm", "md", "lg", "xl"] as const).map((s) => (
              <button key={s} onClick={() => setHero({ titleSize: s })} className={`h-7 w-9 text-xs rounded border ${(theme.hero.titleSize ?? "lg") === s ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{s.toUpperCase()}</button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">{t("ตำแหน่ง", "Align")}</span>
            {([["left", t("ซ้าย", "Left")], ["center", t("กลาง", "Center")]] as const).map(([a, lbl]) => (
              <button key={a} onClick={() => setHero({ align: a })} className={`h-7 px-2.5 text-xs rounded border ${(theme.hero.align ?? "left") === a ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{lbl}</button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">{t("ไอคอนลอย (Pet)", "Floating pet")}</span>
            {canUpload ? (
              <label className={`h-7 px-2 leading-7 text-[11px] font-medium rounded cursor-pointer ${busy === "pet" ? "bg-slate-200 text-slate-400" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`} title={t("รองรับ GIF — ลอยมุมล่างขวาของแถบ Hero", "Supports GIF — floats at the hero's bottom-right")}>
                {busy === "pet" ? "…" : (theme.hero.petUrl ? t("เปลี่ยน", "Change") : <><Icon value="i:upload" className="mr-1" />{t("อัปโหลด (GIF ได้)", "Upload (GIF ok)")}</>)}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" disabled={busy === "pet"} onChange={(e) => { const f = e.target.files?.[0]; if (f) void doUpload(f, (k) => setHero({ petUrl: k }), "pet"); e.target.value = ""; }} /></label>
            ) : <span className="text-[11px] text-amber-600">{t("ต้องมีสิทธิ์อัปโหลด", "Need upload permission")}</span>}
            {theme.hero.petUrl && <button onClick={() => setHero({ petUrl: null })} className="text-[11px] text-rose-500 hover:text-rose-700">{t("ลบ", "Remove")}</button>}
          </div>
          {/* Lottie (ขยับลื่น) — อ่านไฟล์ในเครื่อง (ไม่ผ่าน R2 → ขึ้นทันที) หรือวางลิงก์ · ใช้แทนรูป/GIF ถ้าตั้งไว้ */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-500">{t("Lottie (ขยับลื่น)", "Lottie (smooth)")}</span>
            <label className={`h-7 px-2 leading-7 text-[11px] font-medium rounded cursor-pointer ${busy === "lottie" ? "bg-slate-200 text-slate-400" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`} title={t("เลือกไฟล์ .json (ดาวน์โหลดฟรีจาก LottieFiles)", "Pick a .json (free from LottieFiles)")}>
              {busy === "lottie" ? "…" : ((theme.hero.petLottieData || theme.hero.petLottieUrl) ? t("เปลี่ยนไฟล์", "Change") : <><Icon value="i:upload" className="mr-1" />{t("เลือกไฟล์ .json", "Choose .json")}</>)}
              <input type="file" accept=".json,application/json" className="hidden" disabled={busy === "lottie"} onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadLottieFile(f); e.target.value = ""; }} />
            </label>
            {theme.hero.petLottieData ? <span className="text-[11px] text-emerald-600">✓ {t("โหลดแล้ว", "Loaded")}</span> : null}
            <input value={(theme.hero.petLottieUrl && /^https?:/i.test(theme.hero.petLottieUrl)) ? theme.hero.petLottieUrl : ""} onChange={(e) => setHero({ petLottieUrl: e.target.value.trim() || null, petLottieData: null })} placeholder={t("หรือวางลิงก์ .json", "or paste .json URL")} className="h-7 px-2 text-[11px] border border-slate-200 rounded w-40" />
            {(theme.hero.petLottieData || theme.hero.petLottieUrl) ? <button onClick={() => setHero({ petLottieData: null, petLottieUrl: null })} className="text-[11px] text-rose-500 hover:text-rose-700">{t("ลบ", "Remove")}</button> : null}
          </div>
          <p className="text-[11px] text-slate-400">{t("Lottie = อนิเมชั่นเวกเตอร์ ขยับลื่น (ดาวน์โหลดฟรีที่ lottiefiles.com → Lottie JSON) · เก็บในธีมของคุณ ขึ้นทันที · ถ้าตั้ง Lottie จะใช้แทนรูป/GIF", "Lottie = smooth vector animation (free at lottiefiles.com → Lottie JSON) · stored in your theme, shows instantly · overrides image/GIF when set")}</p>
          {/* หลายรูป (เฟรมอนิเมชั่น) — อัปหลาย PNG แล้วระบบสลับให้ขยับ */}
          <div className="pt-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-500">{t("หลายรูป (สลับให้ขยับ)", "Multi-frame (animate)")}</span>
              {canUpload ? (
                <label className={`h-7 px-2 leading-7 text-[11px] font-medium rounded cursor-pointer ${busy === "frames" ? "bg-slate-200 text-slate-400" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`} title={t("เลือกได้หลายรูปพร้อมกัน — ระบบจะสลับรูปเรียงซ้าย→ขวา", "Pick several at once — frames play left→right")}>
                  {busy === "frames" ? "…" : <><Icon value="i:upload" className="mr-1" />{t("เพิ่มรูป (เลือกหลายรูปได้)", "Add frames (multi-select)")}</>}
                  <input type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy === "frames"} onChange={(e) => { const fs = e.target.files; if (fs && fs.length) void addFrames(fs); e.target.value = ""; }} />
                </label>
              ) : <span className="text-[11px] text-amber-600">{t("ต้องมีสิทธิ์อัปโหลด", "Need upload permission")}</span>}
              {(theme.hero.petFrames?.length ?? 0) >= 2 && (
                <span className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">{t("ความเร็ว", "Speed")}</span>
                  <input type="range" min={150} max={1000} step={50} value={theme.pet?.frameMs ?? 400} onChange={(e) => setPet({ frameMs: Number(e.target.value) })} className="w-24 accent-violet-600" />
                  <span className="text-[11px] text-slate-400 w-12">{theme.pet?.frameMs ?? 400}ms</span>
                </span>
              )}
            </div>
            {(theme.hero.petFrames?.length ?? 0) > 0 && (
              <div className="flex items-center gap-2 flex-wrap mt-2">
                {(theme.hero.petFrames ?? []).map((k, i) => (
                  <div key={`${k}-${i}`} className="relative group">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/r2-image?key=${encodeURIComponent(k)}&w=120`} alt="" className="w-12 h-12 object-contain rounded border border-slate-200 bg-slate-50" />
                    <span className="absolute -top-1.5 -left-1.5 bg-slate-700 text-white text-[9px] rounded-full w-4 h-4 flex items-center justify-center">{i + 1}</span>
                    <div className="flex items-center justify-center gap-0.5 mt-0.5">
                      <button onClick={() => moveFrame(i, -1)} disabled={i === 0} className="text-[11px] text-slate-400 hover:text-violet-600 disabled:opacity-30" title={t("เลื่อนซ้าย", "Move left")}>◀</button>
                      <button onClick={() => removeFrame(i)} className="text-[11px] text-rose-400 hover:text-rose-600" title={t("ลบ", "Remove")}>✕</button>
                      <button onClick={() => moveFrame(i, 1)} disabled={i === (theme.hero.petFrames?.length ?? 0) - 1} className="text-[11px] text-slate-400 hover:text-violet-600 disabled:opacity-30" title={t("เลื่อนขวา", "Move right")}>▶</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400 mt-1">{t("ใส่ 2 รูปขึ้นไป PET จะสลับรูปไปมา = ขยับ (เช่น ลืมตา/หลับตา, ยกมือขึ้น/ลง) · เรียงลำดับด้วย ◀ ▶ · ใช้แทน Lottie/รูปเดี่ยวถ้าตั้งไว้", "2+ frames make the pet animate (e.g. eyes open/closed) · reorder with ◀ ▶ · overrides Lottie/single image when set")}</p>
          </div>
        </div>
        <PetPromptHelper />
      </section>

      {/* ===== พื้นหลังทั้งหน้า ===== */}
      <section hidden={tab !== "hero"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-2">{t("พื้นหลังทั้งหน้า", "Page background")}</div>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          {([["none", t("ไม่มี", "None")], ["color", t("สีเดียว", "Solid")], ["image", t("รูปภาพ", "Image")]] as const).map(([m, label]) => (
            <button key={m} onClick={() => setPage({ mode: m })} className={`h-8 px-3 text-sm rounded-lg border ${theme.page.mode === m ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{label}</button>
          ))}
          {theme.page.mode === "color" && (
            <label className="flex items-center gap-2 text-xs text-slate-600">{t("สี", "Color")}
              <input type="color" value={theme.page.color} onChange={(e) => setPage({ color: e.target.value })} className="w-9 h-8 p-0 border border-slate-200 rounded cursor-pointer" /></label>
          )}
          {theme.page.mode === "image" && (
            canUpload ? (
              <div className="flex items-center gap-2">
                <label className={`h-8 px-3 leading-8 text-xs font-medium rounded cursor-pointer ${busy === "page" ? "bg-slate-200 text-slate-400" : "bg-violet-600 text-white hover:bg-violet-700"}`}>
                  {busy === "page" ? t("กำลังอัป…", "Uploading…") : <><Icon value="i:upload" className="mr-1" />{t("อัปโหลดรูป", "Upload")}</>}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" disabled={busy === "page"}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void doUpload(f, (k) => setPage({ imageUrl: k }), "page"); e.target.value = ""; }} /></label>
                {theme.page.imageUrl && <button onClick={() => setPage({ imageUrl: null })} className="text-[11px] text-rose-500 hover:text-rose-700">{t("ลบรูป", "Remove")}</button>}
              </div>
            ) : <span className="text-[11px] text-amber-600">{t("ต้องมีสิทธิ์อัปโหลดไฟล์ถึงจะใส่รูปได้", "Need file-upload permission for images")}</span>
          )}
        </div>
        <p className="text-[11px] text-slate-400">{t("รูปพื้นหลังจะอยู่หลังการ์ด/ตาราง (มีฉากจางทับให้อ่านง่าย)", "Background sits behind cards/table (with a soft scrim for readability)")}</p>
      </section>

      {/* ===== ส่วนที่แสดงบนหน้า ===== */}
      <section hidden={tab !== "cards"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-2">{t("ส่วนที่แสดงบนหน้า", "Sections to show")}</div>
        <div className="flex flex-wrap gap-3">
          {([["shortcuts", t("ทางลัด", "Shortcuts")], ["filters", t("แถบกรอง (ประเภท/แบรนด์)", "Filter bar")], ["campaigns", t("แคมเปญที่กำลังทำ", "Active campaigns")]] as const).map(([k, label]) => (
            <label key={k} className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
              <input type="checkbox" checked={theme.show[k]} onChange={(e) => setShow({ [k]: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-violet-600" />{label}
            </label>
          ))}
        </div>
        {/* ปุ่มลัดในแถบทักทาย — ติ๊กออก = ซ่อน (กดเปิดคืนได้เสมอ · หน้าเดิมไม่หาย) */}
        {theme.show.shortcuts && (<>
          <div className="text-xs text-slate-500 mt-3 mb-1.5">{t("ปุ่มลัดที่โชว์ · ไอคอน · สี (ไม่ตั้งสี = ตามสีหัว)", "Shortcuts shown · icon · colour (no colour = header colour)")}</div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {SHORTCUT_KEYS.map((k) => {
              const cur = hiddenShortcutsOf(theme.show);
              const color = theme.show.shortcutColors?.[k];
              return (
                <div key={k} className="flex items-center gap-2 rounded-lg border border-slate-100 px-2 py-1">
                  <input type="checkbox" checked={!cur.includes(k)} onChange={(e) => setShow({ hiddenShortcuts: e.target.checked ? cur.filter((x) => x !== k) : [...cur, k] })} aria-label={t(SHORTCUT_LABELS[k][0], SHORTCUT_LABELS[k][1])} className="h-4 w-4 rounded border-slate-300 text-violet-600" />
                  <IconField size="sm" value={theme.show.shortcutIcons?.[k] ?? null} placeholderIcon={SHORTCUT_DEFAULT_ICONS[k]} title={t("ไอคอนปุ่มลัด (แท็บ ขยับ = ไอคอนเคลื่อนไหว)", "Shortcut icon")}
                    onChange={(v) => { const m = { ...(theme.show.shortcutIcons ?? {}) }; if (v) m[k] = v; else delete m[k]; setShow({ shortcutIcons: m }); }} />
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-600">{t(SHORTCUT_LABELS[k][0], SHORTCUT_LABELS[k][1])}</span>
                  <input type="color" value={color ?? "#ffffff"} onChange={(e) => setShow({ shortcutColors: { ...(theme.show.shortcutColors ?? {}), [k]: e.target.value } })} title={t("สีปุ่ม", "Button colour")} className="h-7 w-8 cursor-pointer rounded border border-slate-200 p-0" />
                  {color && <button type="button" onClick={() => { const m = { ...(theme.show.shortcutColors ?? {}) }; delete m[k]; setShow({ shortcutColors: m }); }} className="text-[11px] text-slate-400 hover:text-rose-600">{t("ตามหัว", "Reset")}</button>}
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="text-xs text-slate-500">{t("ไอคอนขยับ", "Icon animation")}</span>
            {([["hover", t("ชี้แล้วขยับ", "On hover")], ["loop", t("ขยับตลอด", "Always")], ["once", t("ครั้งเดียวตอนเปิด", "Once on open")], ["off", t("ปิด", "Off")]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setShow({ shortcutAnim: v })} className={`h-7 rounded border px-2.5 text-xs ${(theme.show.shortcutAnim ?? "hover") === v ? "border-violet-300 bg-violet-50 font-medium text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{label}</button>
            ))}
          </div>
        </>)}
        {/* การ์ดสรุป 4 ใบ — ติ๊กออก = ซ่อน (กดรูปตาบนการ์ดในหน้าก็ได้) */}
        <div className="text-xs text-slate-500 mt-3 mb-1.5">{t("การ์ดสรุปที่โชว์", "Summary cards shown")}</div>
        <div className="flex flex-wrap gap-3">
          {CARD_KEYS.map((k) => {
            const cur = hiddenCardsOf(theme.show);
            const hidden = cur.includes(k);
            return (
              <label key={k} className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                <input type="checkbox" checked={!hidden} onChange={(e) => setShow({ hiddenCards: e.target.checked ? cur.filter((x) => x !== k) : [...cur, k] })} className="h-4 w-4 rounded border-slate-300 text-violet-600" />{theme.cards[k].label || CARD_LABEL[k]()}
              </label>
            );
          })}
        </div>
      </section>

      {/* ===== มุมมองงานหลัก (Kanban / ตาราง) ===== */}
      <section hidden={tab !== "cards"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-2">{t("มุมมองงานหลัก", "Main task view")}</div>
        {/* เลือกแบบ Kanban / ตาราง */}
        <div className="flex items-center gap-2 mb-3">
          {([["kanban", "i:clipboard-list", t("การ์ด Kanban", "Kanban cards")], ["wip", "i:hammer", t("WIP งานค้าง", "WIP")], ["table", "i:table", t("ตาราง", "Table")], ["calendar", "i:calendar", t("ปฏิทิน", "Calendar")]] as const).map(([m, ic, label]) => (
            <button key={m} onClick={() => setKanban({ view: m })} className={`h-8 px-3 text-sm rounded-lg border ${theme.kanban.view === m ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><Icon value={ic} className="mr-1" />{label}</button>
          ))}
        </div>
        {(theme.kanban.view === "kanban" || theme.kanban.view === "wip") && (
          <KanbanSettingsControls cfg={theme.kanban} onChange={(k) => onChange({ ...theme, kanban: k })} wip={theme.kanban.view === "wip"} />
        )}
      </section>

      {/* ===== อนิเมชั่น ===== */}
      <section hidden={tab !== "cards"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-2">{t("อนิเมชั่น", "Animations")}</div>
        <div className="flex flex-wrap gap-3">
          {([["hover", t("การ์ดเด้ง/ยกตอนชี้เมาส์", "Card lift on hover")], ["entrance", t("การ์ดค่อยๆ โผล่ตอนเปิดหน้า", "Cards fade in on load")], ["heroGradient", t("Hero ไล่สีขยับ", "Animated hero gradient")]] as const).map(([k, label]) => (
            <label key={k} className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
              <input type="checkbox" checked={!!theme.anim?.[k]} onChange={(e) => setAnim({ [k]: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-violet-600" />{label}
            </label>
          ))}
        </div>
      </section>

      {/* ===== ฟอนต์ & ความหนาแน่น ===== */}
      <section hidden={tab !== "theme"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-2">{t("ฟอนต์ & ความหนาแน่น", "Font & density")}</div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-xs text-slate-600">{t("ฟอนต์", "Font")}
            <FontSelect
              value={theme.fontFamily ?? "default"}
              onChange={(v) => onChange({ ...theme, fontFamily: v })}
              options={OV_FONTS.map((f) => ({ value: f.key, label: f.label(), family: f.stack || null }))}
              googleFonts={OV_FONTS.filter((f) => f.google).map((f) => (f.google as string).split(":")[0].replace(/\+/g, " "))}
              className="w-44"
              size="sm"
            />
          </label>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">{t("ขนาดตัวอักษร", "Text size")}</span>
            {(["sm", "md", "lg", "xl"] as const).map((s) => (
              <button key={s} onClick={() => onChange({ ...theme, fontScale: s })} className={`h-7 w-9 text-xs rounded border ${(theme.fontScale ?? "md") === s ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{s.toUpperCase()}</button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">{t("ความหนาแน่น", "Density")}</span>
            {([["compact", t("แน่น", "Compact")], ["normal", t("ปกติ", "Normal")], ["spacious", t("โปร่ง", "Spacious")]] as const).map(([d, lbl]) => (
              <button key={d} onClick={() => onChange({ ...theme, density: d })} className={`h-7 px-2.5 text-xs rounded border ${(theme.density ?? "normal") === d ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{lbl}</button>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-slate-400 mt-1.5">{t("ฟอนต์/ขนาด มีผลทั้งหน้าภาพรวม · ความหนาแน่น = ระยะห่างการ์ดและช่องไฟ", "Font/size apply to the whole overview · density = card spacing")}</p>
      </section>

      {/* ===== PET แจ้งเตือน ===== */}
      <section hidden={tab !== "hero"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-1">{t("PET แจ้งเตือน (ตัวการ์ตูนมุมแถบทักทาย)", "Pet alerts (mascot on the banner)")}</div>
        <label className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
          <input type="checkbox" checked={!!theme.pet?.notify} onChange={(e) => setPet({ notify: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-violet-600" />
          {t("เปิดให้ PET เด้งเตือน + พูดสรุปงาน + ป้ายตัวเลข", "Let the pet alert, speak, and show a count badge")}
        </label>
        {theme.pet?.notify && (
          <>
            <div className="flex flex-wrap gap-3 mt-2 pl-1">
              {([["overdue", t("งานเกินกำหนด", "Overdue")], ["dueToday", t("ครบกำหนดวันนี้", "Due today")], ["review", t("งานรอตรวจ/อนุมัติ", "In review")], ["newTasks", t("งานใหม่ที่เพิ่งมอบให้ฉัน", "New tasks for me")]] as const).map(([k, lbl]) => (
                <label key={k} className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={!!theme.pet?.[k]} onChange={(e) => setPet({ [k]: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-violet-600" />{lbl}
                </label>
              ))}
            </div>
            {/* มุม + ขนาด */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3 pl-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-500">{t("มุม (หรือลาก PET เอง)", "Corner (or drag the pet)")}</span>
                {([["tl", "↖"], ["tr", "↗"], ["bl", "↙"], ["br", "↘"]] as const).map(([cn, arrow]) => (
                  <button key={cn} onClick={() => setPet({ corner: cn, posX: undefined, posY: undefined })} className={`h-7 w-8 text-sm rounded border ${(theme.pet?.corner ?? "br") === cn && theme.pet?.posX == null ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{arrow}</button>
                ))}
                {theme.pet?.posX != null && <span className="text-[10px] text-violet-500"><Icon value="i:pin" className="mr-1" />{t("ตำแหน่งเอง", "custom")}</span>}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">{t("ขนาด", "Size")}</span>
                <input type="range" min={40} max={120} value={theme.pet?.size ?? 64} onChange={(e) => setPet({ size: Number(e.target.value) })} className="w-28 accent-violet-600" />
                <span className="text-xs text-slate-400 w-9">{theme.pet?.size ?? 64}px</span>
              </div>
            </div>
            {/* ข้อความทักทาย + หน้าตามอารมณ์ */}
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2 mt-2 pl-1">
              <label className="text-xs text-slate-500 w-full">{t("ข้อความที่ PET พูด (บรรทัดละ 1 ข้อความ)", "Pet messages (one per line)")}
                <textarea value={(theme.pet?.messages && theme.pet.messages.length ? theme.pet.messages : theme.pet?.greeting ? [theme.pet.greeting] : []).join("\n")} onChange={(e) => setPet({ messages: e.target.value.split("\n"), greeting: null })} rows={3} placeholder={t("เช่น (พิมพ์หลายบรรทัด)\nเก่งมาก! พักก่อนได้เลย ☕\nสู้ ๆ นะ 💪\nอย่าลืมดื่มน้ำ 💧", "e.g. (multi-line)\nGreat job! Take a break ☕\nKeep going 💪")} className="mt-1 w-full px-2 py-1.5 text-sm border border-slate-200 rounded resize-none" /></label>
              <label className="flex items-center gap-1.5 text-xs text-slate-500">{t("พูดเล่นทุกกี่นาที (0 = ปิด)", "Chat every (min, 0 = off)")}
                <input type="number" min={0} value={theme.pet?.chatEveryMin ?? 10} onChange={(e) => setPet({ chatEveryMin: Math.max(0, Number(e.target.value) || 0) })} className="w-16 h-8 px-2 text-sm border border-slate-200 rounded" /></label>
              <label className="flex items-center gap-1.5 text-xs text-slate-500">{t("หน้าสบายดี", "Happy face")}
                <input value={theme.pet?.emojiHappy ?? "🐥"} onChange={(e) => setPet({ emojiHappy: e.target.value })} className="w-12 h-8 px-1 text-center text-base border border-slate-200 rounded" /></label>
              <label className="flex items-center gap-1.5 text-xs text-slate-500">{t("หน้าตกใจ", "Alert face")}
                <input value={theme.pet?.emojiAlert ?? "🙀"} onChange={(e) => setPet({ emojiAlert: e.target.value })} className="w-12 h-8 px-1 text-center text-base border border-slate-200 rounded" /></label>
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">{t("หน้าสบายดี/ตกใจ ใช้เมื่อยังไม่ได้อัปโหลด GIF · อัปโหลดรูป/GIF เองได้ที่ส่วน “แถบทักทาย” ด้านบน · คลิก PET เพื่อดู/ปิดการแจ้งเตือน", "Happy/alert faces apply when no GIF is uploaded · upload your own in the banner section above · click the pet to toggle alerts")}</p>
          </>
        )}
      </section>

      {/* ===== สีสถานะ (ของฉัน) ===== */}
      <section hidden={tab !== "cards"} className="mb-5">
        <div className="text-sm font-semibold text-slate-700 mb-1">{t("สีสถานะงาน (ของฉัน · ไล่สีได้)", "Status colors (yours · gradient)")}</div>
        <p className="text-[11px] text-slate-400 mb-2">{t("เปลี่ยนสีหัวคอลัมน์/ป้ายสถานะบนหน้านี้ · ติ๊กไล่สีเพื่อใส่สีที่สอง · เว้น = ใช้สีเริ่มต้น", "Recolor status columns/badges on this page · check gradient for a 2nd color · blank = default")}</p>
        <div className="space-y-1.5">
          {statuses.map((s) => {
            const c = theme.statusColors?.[s.key];
            const preview = ovStatusBg(theme, s.key);
            return (
              <div key={s.key} className="flex items-center gap-2 flex-wrap">
                <span className="h-4 w-6 rounded shrink-0 border border-slate-200" style={preview ? { background: preview } : undefined} />
                <span className="text-sm text-slate-600 w-28 truncate">{s.label}</span>
                <input type="color" value={c?.c1 ?? "#7c3aed"} onChange={(e) => setStatusColor(s.key, { c1: e.target.value, c2: c?.c2 ?? null })} className="w-8 h-7 p-0 border border-slate-200 rounded cursor-pointer" />
                <label className="inline-flex items-center gap-1 text-[11px] text-slate-500"><input type="checkbox" checked={!!c?.c2} onChange={(e) => setStatusColor(s.key, { c1: c?.c1 ?? "#7c3aed", c2: e.target.checked ? "#ec4899" : null })} className="h-3.5 w-3.5 rounded border-slate-300 text-violet-600" />{t("ไล่สี", "Gradient")}</label>
                {c?.c2 && <input type="color" value={c.c2} onChange={(e) => setStatusColor(s.key, { c1: c?.c1 ?? "#7c3aed", c2: e.target.value })} className="w-8 h-7 p-0 border border-slate-200 rounded cursor-pointer" />}
                {c && <button onClick={() => setStatusColor(s.key, null)} className="text-[11px] text-slate-300 hover:text-red-500" title={t("ใช้สีเริ่มต้น", "Use default")}>✕</button>}
              </div>
            );
          })}
          {statuses.length === 0 && <p className="text-xs text-slate-400">{t("ยังไม่มีสถานะ", "No statuses")}</p>}
        </div>
      </section>

      {/* ===== Cards ===== */}
      <section hidden={tab !== "cards"}>
        <div className="text-sm font-semibold text-slate-700 mb-2">{t("การ์ดสรุป (ไอคอน · รูปเต็ม · ชื่อ · สี)", "Summary cards (icon · full image · label · color)")}</div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 w-20">{t("ขนาดไอคอน", "Icon size")}</span>
            <input type="range" min={14} max={40} value={theme.cardIconSize ?? 18} onChange={(e) => onChange({ ...theme, cardIconSize: Number(e.target.value) })} className="w-28 accent-violet-600" />
            <span className="text-xs text-slate-400 w-9">{theme.cardIconSize ?? 18}px</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 w-20">{t("ขนาดตัวเลข", "Number size")}</span>
            <input type="range" min={16} max={48} value={theme.cardValueSize ?? 24} onChange={(e) => onChange({ ...theme, cardValueSize: Number(e.target.value) })} className="w-28 accent-violet-600" />
            <span className="text-xs text-slate-400 w-9">{theme.cardValueSize ?? 24}px</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 w-20">{t("ขนาดหัวข้อ", "Label size")}</span>
            <input type="range" min={11} max={22} value={theme.cardLabelSize ?? 14} onChange={(e) => onChange({ ...theme, cardLabelSize: Number(e.target.value) })} className="w-28 accent-violet-600" />
            <span className="text-xs text-slate-400 w-9">{theme.cardLabelSize ?? 14}px</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">{t("ตำแหน่งตัวอักษร", "Text position")}</span>
            {([["left", t("ซ้าย", "Left")], ["center", t("กลาง", "Center")], ["right", t("ขวา", "Right")]] as const).map(([a, lbl]) => (
              <button key={a} onClick={() => onChange({ ...theme, cardAlign: a })} className={`h-7 px-2.5 text-xs rounded border ${(theme.cardAlign ?? "left") === a ? "bg-violet-50 border-violet-300 text-violet-700 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{lbl}</button>
            ))}
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-1.5 text-xs text-slate-500">{t("สีตัวเลข", "Number color")}
              <input type="color" value={theme.cardValueColor ?? "#0f172a"} onChange={(e) => onChange({ ...theme, cardValueColor: e.target.value })} className="w-8 h-7 p-0 border border-slate-200 rounded cursor-pointer" />
              {theme.cardValueColor && <button onClick={() => onChange({ ...theme, cardValueColor: null })} className="text-[11px] text-slate-300 hover:text-red-500" title={t("ตามชุดสีการ์ด", "Follow card color")}>✕</button>}
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-500">{t("สีหัวข้อ", "Label color")}
              <input type="color" value={theme.cardLabelColor ?? "#334155"} onChange={(e) => onChange({ ...theme, cardLabelColor: e.target.value })} className="w-8 h-7 p-0 border border-slate-200 rounded cursor-pointer" />
              {theme.cardLabelColor && <button onClick={() => onChange({ ...theme, cardLabelColor: null })} className="text-[11px] text-slate-300 hover:text-red-500" title={t("ตามชุดสีการ์ด", "Follow card color")}>✕</button>}
            </label>
            <span className="text-[11px] text-slate-400">{t("(เว้น = สีตามชุดสีการ์ด)", "(blank = follow card color)")}</span>
          </div>
          <span className="text-[11px] text-slate-400 w-full"><Icon value="i:bulb" className="mr-1" />{t("รูปเต็มแนะนำ ~400×400 · ไอคอน ~64×64 · ใส่ GIF ได้ (ภาพขยับ)", "Full image ~400×400 · icon ~64×64 · GIF supported (animated)")}</span>
        </div>
        <div className="space-y-2">
          {CARD_KEYS.map((k) => {
            const c = theme.cards[k];
            return (
              <div key={k} className={`flex flex-wrap items-center gap-2 p-2.5 rounded-lg border ${CARD_COLORS[c.color]?.box ?? CARD_COLORS.slate.box}`}>
                <div className="w-9 h-9 rounded-lg bg-white/70 border border-white flex items-center justify-center overflow-hidden shrink-0">
                  {c.bgUrl
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={`/api/r2-image?key=${encodeURIComponent(c.bgUrl)}&w=120`} alt="" className="w-full h-full object-cover" />
                    : c.iconUrl
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={`/api/r2-image?key=${encodeURIComponent(c.iconUrl)}`} alt="" className="w-7 h-7 object-contain" />
                    : <span className="text-lg inline-flex"><Icon value={c.icon} /></span>}
                </div>
                <input value={c.label ?? ""} onChange={(e) => setCard(k, { label: e.target.value || null })} placeholder={CARD_LABEL[k]()} className="text-sm font-medium w-28 shrink-0 h-7 px-1.5 border border-slate-200 rounded bg-white" title={t("ชื่อการ์ด (เว้นว่าง = ค่าเริ่มต้น)", "Card label (blank = default)")} />
                <IconField size="sm" value={c.icon} onChange={(v) => setCard(k, { icon: v })} suggestFrom={c.label ?? CARD_LABEL[k]()} title={t("ไอคอน", "Icon")} />
                {canUpload && (
                  <label className={`h-7 px-2 leading-7 text-[11px] font-medium rounded cursor-pointer ${busy === `c:${k}` ? "bg-slate-200 text-slate-400" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                    {busy === `c:${k}` ? "…" : <><Icon value="i:upload" className="mr-1" />{t("ไอคอน", "Icon")}</>}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" disabled={busy === `c:${k}`}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) void doUpload(f, (key) => setCard(k, { iconUrl: key }), `c:${k}`); e.target.value = ""; }} /></label>
                )}
                {c.iconUrl && <button onClick={() => setCard(k, { iconUrl: null })} className="text-[11px] text-rose-500 hover:text-rose-700">×</button>}
                {canUpload && (
                  <label className={`h-7 px-2 leading-7 text-[11px] font-medium rounded cursor-pointer ${busy === `cb:${k}` ? "bg-slate-200 text-slate-400" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                    {busy === `cb:${k}` ? "…" : (c.bgUrl ? t("เปลี่ยนรูปเต็ม", "Full") : <><Icon value="i:upload" className="mr-1" />{t("รูปเต็ม", "Full")}</>)}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" disabled={busy === `cb:${k}`}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) void doUpload(f, (key) => setCard(k, { bgUrl: key }), `cb:${k}`); e.target.value = ""; }} /></label>
                )}
                {c.bgUrl && <button onClick={() => setCard(k, { bgUrl: null })} className="text-[11px] text-rose-500 hover:text-rose-700">{t("ลบรูปเต็ม", "× full")}</button>}
                <div className="flex items-center gap-1 ml-auto flex-wrap">
                  {COLOR_NAMES.map((name) => (
                    <button key={name} onClick={() => setCard(k, { color: name })} title={name}
                      className={`w-5 h-5 rounded-full ${CARD_COLORS[name].swatch} ${c.color === name ? "ring-2 ring-offset-1 ring-slate-500" : ""}`} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </ERPModal>
  );
}
