"use client";

/**
 * 🎨 ธีมประจำ — /tasks/studio/themes (เจ้าของเลือกแบบ A + ข้อ 1–4 · 2027-01-01)
 *   ซ้าย = ธีมแบรนด์/เทศกาล (เทศกาลที่กำลังมาถึงขึ้นก่อน) · ขวา = ตัวอย่างบนเทมเพลตจริง + ปรับสี ฟอนต์ โทนแสง วันที่ คำ
 *   กติกา lib/studio-themes.ts · API /api/studio/themes · คู่มือ docs/studio-themes.md
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { ListDetailLayout, ldItem } from "@/components/list-detail-layout";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { HEAD_FONTS, SCRIPT_FONTS, THEME_FIELDS, bkkToday, googleCss, newTheme, sortFestivals, type StudioTheme, type ThemeInput, type ThemeKind } from "@/lib/studio-themes";
import { useTemplates } from "../ps-templates/use-ps-templates";
import { studioWrite, useStudioData } from "../use-studio";
import { useBrandFonts } from "../use-type";
import { ThemeEditor } from "./theme-editor";
import { useThemes } from "./use-themes";
import { WhenBadge } from "./when-badge";

const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50";
const pick = (x: ThemeInput): ThemeInput => Object.fromEntries(THEME_FIELDS.map((k) => [k, x[k]])) as ThemeInput;
const same = (a: ThemeInput, b: ThemeInput) => JSON.stringify(pick(a)) === JSON.stringify(pick(b));

function ThemesPage() {
  const t = useT();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const api = useThemes(trash);
  const tpls = useTemplates(false), studio = useStudioData(false), fonts = useBrandFonts();
  const [active, setActive] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ThemeInput>>({});
  const [saving, setSaving] = useState(false);
  const [hard, setHard] = useState<StudioTheme | null>(null);

  useEffect(() => {
    const id = "studio-theme-fonts";
    if (document.getElementById(id)) return;
    const l = document.createElement("link"); l.id = id; l.rel = "stylesheet"; l.href = googleCss([...HEAD_FONTS, ...SCRIPT_FONTS]) ?? ""; document.head.appendChild(l);
  }, []);
  const byId = useMemo(() => new Map(api.rows.map((r) => [r.id, r])), [api.rows]);
  const dirtyOf = (id: string) => { const d = drafts[id], r = byId.get(id); return !!d && (!r || !same(d, r)); };
  const anyDirty = Object.keys(drafts).some(dirtyOf);
  useEffect(() => {
    if (!anyDirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [anyDirty]);

  const brandList = api.rows.filter((r) => r.kind === "brand"), festList = sortFestivals(api.rows.filter((r) => r.kind === "festival"), bkkToday());
  const draftNew = drafts.new ?? null, cur = active ? drafts[active] ?? byId.get(active) ?? null : null;
  const drop = (id: string) => setDrafts((d) => { const n = { ...d }; delete n[id]; return n; });
  const startNew = (v: ThemeInput) => { if (draftNew) { setActive("new"); toast.info(t("มีธีมใหม่ที่ยังไม่บันทึกอยู่ บันทึกหรือทิ้งก่อน", "You have an unsaved new theme. Save or discard it first")); return; } setDrafts((d) => ({ ...d, new: v })); setActive("new"); };
  const act = async (fn: () => Promise<void>) => { try { await fn(); await api.reload(); } catch (e) { toast.error((e as Error).message); } };
  const save = async () => {
    if (!active || !cur) return;
    setSaving(true);
    const before = byId.get(active);
    await act(async () => {
      const r = (await studioWrite<{ data: StudioTheme }>(before ? `/api/studio/themes/${active}` : "/api/studio/themes", before ? "PATCH" : "POST", { ...pick(cur), ...(before ? { updated_at: before.updated_at } : {}) })).data;
      await api.reload(); drop(active); setActive(r.id);
      toast.undo(t("บันทึกธีมแล้ว", "Theme saved"), () => act(async () => {
        if (before) await studioWrite(`/api/studio/themes/${r.id}`, "PATCH", { ...pick(before), updated_at: r.updated_at });
        else { await studioWrite(`/api/studio/themes/${r.id}`, "DELETE"); setActive(null); }
      }));
    });
    setSaving(false);
  };
  const remove = async () => {
    if (!active) return;
    const id = active, old = drafts[id];
    if (id === "new") { drop("new"); setActive(null); toast.undo(t("ทิ้งธีมที่ยังไม่บันทึกแล้ว", "Unsaved theme discarded"), () => { setDrafts((d) => ({ ...d, new: old })); setActive("new"); }); return; }
    await act(async () => { await studioWrite(`/api/studio/themes/${id}`, "DELETE"); setActive(null); toast.undo(t("ย้ายธีมเข้าถังขยะแล้ว", "Theme moved to trash"), () => act(async () => { await studioWrite(`/api/studio/themes/${id}`, "PATCH", { action: "restore" }); })); });
  };

  const card = (id: string, v: ThemeInput) => (
    <li key={id} {...ldItem(id)} className={`rounded-xl border bg-white ${active === id ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-300"}`}>
      <button type="button" disabled={trash} onClick={() => setActive(id)} className="block w-full p-2.5 text-left">
        <span className="flex items-center gap-1.5"><span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{t(v.name, v.name_en || v.name) || t("ธีมใหม่", "New theme")}</span>{dirtyOf(id) && <span className="shrink-0 text-[11px] text-amber-700">{t("ยังไม่บันทึก", "Not saved")}</span>}</span>
        {v.kind === "festival" && <span className="mt-0.5 block"><WhenBadge theme={v} /></span>}
        <span className="mt-1.5 flex h-3.5 overflow-hidden rounded border border-slate-200">{[v.colors.main, v.colors.second, v.colors.mid].map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
      </button>
      {trash && <div className="flex gap-3 px-2.5 pb-2 text-[13px]">
        <button type="button" className="text-violet-700 hover:underline" onClick={() => void act(async () => { await studioWrite(`/api/studio/themes/${id}`, "PATCH", { action: "restore" }); toast.success(t("กู้คืนธีมแล้ว", "Theme restored")); })}>{t("กู้คืน", "Restore")}</button>
        {api.can.manage && <button type="button" className="text-rose-600 hover:underline" onClick={() => setHard(byId.get(id) ?? null)}>{t("ลบถาวร", "Delete permanently")}</button>}
      </div>}
    </li>
  );
  const group = (kind: ThemeKind, rows: StudioTheme[]) => (
    <section key={kind} className="space-y-2">
      <div className="flex items-center"><h2 className="text-[13px] font-semibold text-slate-600">{kind === "brand" ? t("แบรนด์", "Brands") : t("เทศกาล", "Festivals")}</h2>
        {api.can.edit && !trash && <button type="button" className="ml-auto text-[13px] text-violet-700 hover:underline" onClick={() => startNew(newTheme(kind))}><Icon name="plus" /> {t("ธีมใหม่", "New theme")}</button>}</div>
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-1">{draftNew?.kind === kind && !trash && card("new", draftNew)}{rows.map((r) => card(r.id, drafts[r.id] ?? r))}</ul>
      {!rows.length && !(draftNew?.kind === kind) && <p className="text-[12px] text-slate-400">{t("ยังไม่มีธีม", "No themes yet")}</p>}
    </section>
  );
  const list = api.loading ? <div className="p-3"><LoadingState variant="cards" rows={4} /></div>
    : api.error ? <ErrorState title={t("โหลดธีมไม่สำเร็จ", "Couldn't load the themes")} hint={api.error} onRetry={() => void api.reload()} />
    : trash && !api.rows.length ? <EmptyState icon={<Icon name="trash" />} title={t("ถังขยะว่าง", "Trash is empty")} />
    : <div className="space-y-4 p-3">{group("brand", brandList)}{group("festival", festList)}</div>;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/tasks/studio/ps-templates" className={BTN}><Icon name="arrow-left" /> {t("คลังเทมเพลต", "Templates")}</Link>
        <div className="min-w-0 flex-1"><h1 className="text-lg font-semibold text-slate-800">{t("ธีมประจำ", "Themes")}</h1>
          <p className="hidden text-[13px] text-slate-500 sm:block">{t("ตั้งสี ฟอนต์ และโทนแสงของแบรนด์กับเทศกาลไว้ครั้งเดียว แล้วเลือกใช้กับทุกเทมเพลต", "Set each brand's and festival's colours, fonts and light once, then use them on any template")}</p></div>
        {api.can.edit && <button type="button" className={BTN} onClick={() => { setTrash((v) => !v); setActive(null); }}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>}
      </div>
      <ListDetailLayout ids={trash ? [] : [...(draftNew ? ["new"] : []), ...brandList.map((r) => r.id), ...festList.map((r) => r.id)]} activeId={cur && !trash ? active : null} onActivate={setActive} storageKey="studio-themes" detailWidth="minmax(480px,78%)"
        mobileTitle={cur ? t(cur.name, cur.name_en || cur.name) : undefined} emptyDetail={t("เลือกธีมทางซ้ายเพื่อดูและปรับ", "Pick a theme on the left to view and adjust it")} list={list}
        detail={cur && active && <ThemeEditor key={active} id={active} value={cur} dirty={dirtyOf(active)} saving={saving} canEdit={api.can.edit} templates={tpls.rows} brands={studio.data.brands} fonts={fonts.fonts} brandThemes={brandList}
          onChange={(p) => setDrafts((d) => { const base = d[active] ?? byId.get(active); return base ? { ...d, [active]: { ...pick(base), ...p } } : d; })} onSave={save}
          onRevert={() => { const old = drafts[active]; drop(active); toast.undo(t("กลับไปเป็นค่าที่บันทึกไว้แล้ว", "Back to the saved version"), () => setDrafts((d) => ({ ...d, [active]: old }))); }}
          onDuplicate={() => startNew({ ...pick(cur), name: `${cur.name} (${t("สำเนา", "copy")})`.slice(0, 60), name_en: cur.name_en ? `${cur.name_en} (copy)`.slice(0, 60) : null })} onDelete={() => void remove()} />} />
      <ConfirmDialog open={!!hard} onClose={() => setHard(null)} variant="danger" title={t("ลบธีมนี้ถาวร?", "Delete this theme permanently?")} confirmText={t("ลบถาวร", "Delete permanently")}
        message={t(`"${hard?.name ?? ""}" จะกู้คืนไม่ได้ · งานที่ส่งไปแล้วไม่เปลี่ยน`, `"${hard?.name_en || hard?.name || ""}" can't be restored. Jobs already sent don't change.`)}
        onConfirm={() => { const x = hard; setHard(null); if (x) void act(async () => { await studioWrite(`/api/studio/themes/${x.id}?hard=1`, "DELETE"); toast.success(t("ลบถาวรแล้ว", "Deleted permanently")); }); }} />
    </div>
  );
}

export default function Page() {
  return (
    <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet">
      <ThemesPage />
    </StandaloneShell>
  );
}
