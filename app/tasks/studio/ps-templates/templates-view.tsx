"use client";

/**
 * 🖼 คลังเทมเพลต Photoshop — หน้าแรกของ /tasks/studio (ลิงก์เดิม /tasks/studio/ps-templates ยังใช้ได้) (เจ้าของเลือกแบบ B + ข้อ 1–5 · 2027-01-01)
 *   การ์ดเทมเพลต → กดแล้วเปิดตัวแก้หน้าใหญ่ (?t=<id> · editor-shell.tsx) ใส่รูป/คำ/ชิ้นส่วน/สี → ส่งไป Photoshop หรือโหลด PSD จาก Google Drive
 *   เทมเพลตใหม่จาก Claude/Codex เข้ามาเป็น "ร่าง" · คนมีสิทธิ์ studio.approve กดเปิดให้ทีมใช้
 *   กติกา lib/studio-psd-templates.ts · คลังคำ lib/studio-tpl-words.ts · API /api/studio/psd-* · คู่มือ docs/studio-psd-templates.md
 */
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Choice } from "@/components/choice";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { Popover } from "@/components/popover";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import type { PsdJob, PsdTemplate } from "@/lib/studio-psd-templates";
import { studioWrite, useStudioData } from "../use-studio";
import { apiFetch } from "@/lib/api";
import { hasHead, isReady, type Lettering } from "@/lib/studio-lettering";
import { draftLettering, draftOfJob, newDraft, type DraftLettering } from "./detail-parts";
import { DraftBar } from "./draft-bar";
import { DraftList } from "./draft-list";
import { TplJobList } from "./job-list";
import { draftApi, keyFor, useDraftCounts, useDraftDesk } from "./use-tpl-drafts";
import { useTemplates } from "./use-ps-templates";
import { FestBar, FestTags, MoreButton } from "./fest-bar";
import { useSizeRequests } from "./use-size-requests";
import { askRows } from "@/lib/studio-size-requests";
import { FEST_ALL, useFestivals } from "./use-festivals";
import { useThemes } from "../themes/use-themes";
import { StudioNav, type StudioTab } from "../studio-nav";

const TemplateDetail = dynamic(() => import("./template-detail").then((m) => m.TemplateDetail), { ssr: false, loading: () => <div className="p-3"><LoadingState rows={5} /></div> });
const AlbumDetail = dynamic(() => import("./album-detail").then((m) => m.AlbumDetail), { ssr: false, loading: () => <div className="p-3"><LoadingState rows={5} /></div> });
const MotionTab = dynamic(() => import("./motion-tab").then((m) => m.MotionTab), { ssr: false, loading: () => <LoadingState rows={5} /> });
const LessonModal = dynamic(() => import("./template-modals").then((m) => m.LessonModal), { ssr: false });
const SizeAskModal = dynamic(() => import("./size-ask").then((m) => m.SizeAskModal), { ssr: false });
const EditTemplateModal = dynamic(() => import("./template-modals").then((m) => m.EditTemplateModal), { ssr: false });
const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50";

type Kind = "all" | "one" | "many" | "album" | "info";
const kindOf = (r: PsdTemplate): Kind => (r.kind === "album" ? "album" : r.sizes[0]?.swatches?.length ? "info" : (r.sizes[0]?.slots.length ?? 0) > 1 ? "many" : "one");

export function TemplatesView() {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<"templates" | "motion" | "jobs">("templates");
  const [motion, setMotion] = useState(false);   // เคยเปิดแท็บภาพขยับแล้ว → เก็บไว้ งานที่ทำค้างไม่หายตอนสลับแท็บ
  const [trash, setTrash] = useState(false);
  const api = useTemplates(trash);
  const studio = useStudioData(false);
  const themes = useThemes();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all"), [festPick, setFestPick] = useState(FEST_ALL), [motionEdit, setMotionEdit] = useState(false);
  const fest = useFestivals(themes.rows, api.can.edit), menu = useContextMenu(), [rename, setRename] = useState<PsdTemplate | null>(null);
  const asks = useSizeRequests(api.can.edit, api.can.manage), [askOpen, setAskOpen] = useState(false), askList = useMemo(() => (trash ? [] : askRows(asks.rows, api.rows)), [trash, asks.rows, api.rows]);
  // แบบที่เปิดแก้อยู่ในลิงก์ (?t=) — ปุ่มย้อนของเบราว์เซอร์กลับหน้ารวมได้ · รีเฟรชแล้วยังอยู่แบบเดิม
  const sp = useSearchParams(), active = sp.get("t"), draftId = sp.get("d"), opened = useRef(false);
  /** d = เปิดดราฟต์ย่อยนั้นเลย */
  const setActive = (id: string | null, d: string | null = null) => {
    // อ่านจากลิงก์ตอนกดจริง (ปุ่ม "ย้อนกลับ" มุมจอจำค่าเก่าไว้)
    const u = new URL(window.location.href), now = u.searchParams.get("t");
    if (id === now && d === u.searchParams.get("d")) return;
    if (!id && opened.current) { opened.current = false; window.history.back(); return; }
    u.searchParams.delete("d"); if (d) u.searchParams.set("d", d);
    if (id && id === now) { window.history.replaceState(null, "", u.toString()); return; }
    if (id) { u.searchParams.set("t", id); u.searchParams.delete("tab"); opened.current = true; window.history.pushState(null, "", u.toString()); } else { u.searchParams.delete("t"); window.history.replaceState(null, "", u.toString()); }
  };
  useEffect(() => { if (!active) opened.current = false; }, [active]);
  const counts = useDraftCounts();
  const [pop, setPop] = useState<"lesson" | "edit" | null>(null);
  const [hard, setHard] = useState<PsdTemplate | null>(null);
  // มาจากหน้าตัวหนังสือแต่งแบนเนอร์ (?lettering=<id>) → ใส่ให้แบบที่เลือกเลย
  const [art, setArt] = useState<DraftLettering | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("lettering");
    if (!id) return;
    void apiFetch("/api/studio/letterings").then((r) => r.json()).then((j: { data?: Lettering[] }) => { const x = j.data?.find((y) => y.id === id && isReady(y)); if (x) setArt(draftLettering(x)); else toast.warning(t("ไม่พบตัวหนังสือที่เลือก เลือกใหม่ได้ในขั้น \"เลือกคำ\"", "That lettering wasn't found. Pick one in the \"Choose the words\" step")); }, () => toast.error(t("โหลดตัวหนังสือที่เลือกไม่สำเร็จ", "Couldn't load the chosen lettering")));
    // อ่านครั้งเดียวตอนเปิดหน้า
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const count = (k: Kind) => (k === "all" ? api.rows.length : api.rows.filter((r) => kindOf(r) === k).length);
  // แท็บจากลิงก์ (?tab=motion|jobs) · กดแท็บแล้วจำไว้ในลิงก์ รีเฟรช/ส่งต่อได้
  const tabParam = sp.get("tab");
  useEffect(() => {
    const k = tabParam === "motion" || tabParam === "jobs" ? tabParam : "templates";
    setTab(k); if (k === "motion") setMotion(true);
  }, [tabParam]);
  const pickTab = (k: StudioTab) => {
    if (k !== "templates" && k !== "motion" && k !== "jobs") return false;
    setTab(k); if (k === "motion") setMotion(true);
    const u = new URL(window.location.href);
    if (k === "templates") u.searchParams.delete("tab"); else u.searchParams.set("tab", k);
    window.history.replaceState(null, "", u.toString());
    return true;
  };
  const shown = api.rows.filter((r) => (kind === "all" || kindOf(r) === kind) && (trash || fest.fits(r.code, festPick)) && `${r.name} ${r.name_en ?? ""} ${r.note ?? ""} ${r.code}`.toLowerCase().includes(q.trim().toLowerCase()));
  const tpl = api.rows.find((r) => r.id === active) ?? null;
  // ร่างเปล่าต้องนิ่งระหว่างวาดหน้า (อัลบั้มสุ่มรหัสแผ่นให้)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const blank = useMemo(() => (tpl ? { ...newDraft(tpl), lettering: (tpl.kind === "album" ? (tpl.sizes[0]?.pages ?? []) : tpl.sizes.slice(0, 1)).some((x) => hasHead(x.texts)) ? art : null } : null), [tpl?.id, art]);
  const d = useDraftDesk({ tpl: trash || tpl?.deleted_at ? null : tpl, draftId, blank, onMissing: () => setActive(active), onSaved: () => undefined });
  const Detail = tpl?.kind === "album" ? AlbumDetail : TemplateDetail;
  const act = async (fn: () => Promise<void>) => { try { await fn(); await api.reload(); void asks.reload(); } catch (e) { toast.error((e as Error).message); } };
  const patch = (id: string, action: string) => studioWrite<{ replaced?: string[] }>(`/api/studio/psd-templates/${id}`, "PATCH", { action });
  const approve = (x: PsdTemplate) => act(async () => {
    const r = await patch(x.id, "approve");
    toast.undo(r.replaced?.length ? t("เปิดให้ทีมใช้แล้ว รุ่นเก่าย้ายไปถังขยะ", "Now available. The old version moved to trash") : t("เปิดให้ทีมใช้แล้ว", "Now available to the team"), async () => {
      await patch(x.id, "unpublish");
      for (const o of r.replaced ?? []) { await patch(o, "restore"); await patch(o, "approve"); }
      await api.reload();
    });
  });
  const unpublish = (x: PsdTemplate) => act(async () => { await patch(x.id, "unpublish"); toast.undo(t("เอากลับเป็นร่างแล้ว", "Turned back into a draft"), async () => { await patch(x.id, "approve"); await api.reload(); }); });
  const remove = (x: PsdTemplate) => act(async () => {
    await studioWrite(`/api/studio/psd-templates/${x.id}`, "DELETE"); setActive(null);
    toast.undo(t("ย้ายเทมเพลตเข้าถังขยะแล้ว", "Template moved to trash"), async () => { await patch(x.id, "restore"); if (x.status === "live") await patch(x.id, "approve"); await api.reload(); });
  });
  const useJob = (j: PsdJob, mode: "edit" | "copy") => {
    if (!api.rows.some((r) => r.id === j.template_id)) { toast.warning(t("เทมเพลตของงานนี้ไม่ได้เปิดใช้แล้ว", "This job's template is no longer available")); return; }
    d.desk.setMain(j.template_id, draftOfJob(j, mode === "edit"));
    setKind("all"); setFestPick(FEST_ALL); setQ(""); setTrash(false); setActive(j.template_id);
  };

  // คลิกขวา / กดค้าง / ปุ่ม ⋯ ของการ์ด
  const cardMenu = (r: PsdTemplate): ContextMenuItem[] => trash ? [] : [
    { key: "open", icon: "photo", label: t("เปิด", "Open"), onSelect: () => setActive(r.id) },
    ...(api.can.edit ? [{ key: "edit", icon: "pencil", label: t("แก้ชื่อ", "Edit name"), onSelect: () => setRename(r) }] : []),
    ...asks.menu(r),
    ...fest.menu(r.code, menu.close),
    ...((r.status === "live" ? api.can.approve : api.can.edit) ? [{ key: "del", icon: "trash", label: t("ลบ", "Delete"), danger: true, onSelect: () => void remove(r) }] : []),
  ];
  const list = api.loading ? <div className="p-3"><LoadingState variant="cards" rows={4} /></div>
    : api.error ? <ErrorState title={t("โหลดเทมเพลตไม่สำเร็จ", "Couldn't load templates")} hint={api.error} onRetry={() => void api.reload()} />
    : !shown.length ? <EmptyState icon={<Icon name="image" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : q || kind !== "all" || festPick !== FEST_ALL ? t("ไม่พบเทมเพลต ลองคำอื่นหรือกดทั้งหมด", "No templates found. Try another word or show all") : t("ยังไม่มีเทมเพลต", "No templates yet")} hint={trash || q ? undefined : t("ส่งรูปตัวอย่างให้ Claude หรือ Codex ทำเป็นเทมเพลต แล้วแบบจะมารออนุมัติที่นี่", "Give Claude or Codex a sample picture. The new template will wait here for approval")} />
    : (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {shown.map((r) => (
          <li key={r.id} {...menu.bind(() => cardMenu(r), { title: t(r.name, r.name_en || r.name) })} className="relative overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-violet-300">
            <button type="button" className="block w-full select-none text-left" style={{ WebkitTouchCallout: "none" }} disabled={trash} onClick={() => setActive(r.id)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(r.sizes[0]?.cover_key, 480) ?? ""} alt="" loading="lazy" className="aspect-[3/4] w-full bg-slate-100 object-cover" />
              <span className="block p-2">
                <span className="block text-sm font-medium text-slate-800">{t(r.name, r.name_en || r.name)}</span>
                <span className="block text-[12px] text-slate-500">{r.kind === "album" ? t(`อัลบั้ม ${r.sizes[0]?.pages?.length ?? 0} แบบแผ่น`, `Album, ${r.sizes[0]?.pages?.length ?? 0} page designs`) : t(`ใช้ ${r.sizes[0]?.slots.length ?? 0} รูป`, `${r.sizes[0]?.slots.length ?? 0} photo(s)`)} · {r.sizes.map((s) => s.label).join(" ")}</span>
                {r.status === "draft" && !trash && <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">{t("ร่าง รออนุมัติ", "Draft")}{r.version_no > 1 ? t(` · รุ่น ${r.version_no}`, ` · v${r.version_no}`) : ""}</span>}
                <FestTags fest={fest} code={r.code} />
              </span>
            </button>
            {!trash && <MoreButton label={t(r.name, r.name_en || r.name)} onOpen={(e) => menu.open(e, cardMenu(r), { title: t(r.name, r.name_en || r.name) })} />}
            {trash && <div className="flex gap-2 p-2 pt-0 text-[13px]">
              <button type="button" className="text-violet-700 hover:underline" onClick={() => void act(async () => { await patch(r.id, "restore"); toast.success(t("กู้คืนเป็นร่างแล้ว", "Restored as a draft")); })}>{t("กู้คืน", "Restore")}</button>
              {api.can.manage && <button type="button" className="text-rose-600 hover:underline" onClick={() => setHard(r)}>{t("ลบถาวร", "Delete permanently")}</button>}
            </div>}
            {!trash && !!counts.counts[r.code] && <div className="px-2 pb-2"><Popover width={320} panelClassName="w-[320px] max-w-[calc(100vw-16px)] p-1.5" trigger={(toggle, on) => (
              <button type="button" onClick={toggle} aria-expanded={on} className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[12px] text-violet-800 hover:border-violet-400"><Icon name="file" /> {t(`ดราฟต์ ${counts.counts[r.code]}`, `${counts.counts[r.code]} draft(s)`)} <Icon value="i:chevron-down" /></button>)}>
              {(close) => <DraftList code={r.code} canEdit={api.can.edit} close={close} onOpen={(id) => { close(); setActive(r.id, id); }} onChanged={() => void counts.reload()} />}
            </Popover></div>}
          </li>
        ))}
      </ul>
    );

  const editing = tpl && blank && !trash && !tpl.deleted_at ? tpl : null;
  const saveNew = async (name: string) => {
    if (!editing || !d.draft) return;
    const sent = d.draft, r = await draftApi.create(editing, name, sent);
    d.desk.adopt({ id: r.id, tplId: editing.id, name: r.name, rev: r.rev, keyOf: keyFor(editing) }, sent);
    setActive(editing.id, r.id); void counts.reload();
    toast.success(t(`บันทึกเป็น "${r.name}" แล้ว แก้ต่อได้เลย ระบบบันทึกให้เอง`, `Saved as "${r.name}". Keep editing; it saves by itself`));
  };
  const bar = editing && d.draft ? <DraftBar code={editing.code} count={counts.counts[editing.code] ?? 0} open={d.open} dirty={d.dirty} canEdit={api.can.edit} sentJob={!!d.draft.jobId} onMain={() => setActive(editing.id)} onSave={() => d.desk.save()} onCreate={saveNew} onReload={d.reload}
    onOpen={(id) => setActive(editing.id, id)} onChanged={() => void counts.reload()} onRenamed={(id, name) => d.desk.rename(id, name)} onRemoved={(id) => { if (d.open?.id === id) { d.desk.leave(false); setActive(editing.id); } }} flush={async (id) => (d.open?.id === id ? d.desk.save() : true)} /> : null;
  return (
    <>
    {editing && blank && <div className="mx-auto w-full max-w-[2200px] p-1.5 sm:p-2">{d.draft ? <Detail key={`${editing.id}:${d.token}`} tpl={editing} draft={d.draft} onDraft={(x) => d.desk.write(d.token, editing.id, x)} bar={bar} can={api.can} asks={asks} projects={studio.data.rows} themes={themes.rows}
      onBack={() => setActive(null)} onSent={() => undefined} onLesson={() => setPop("lesson")} onEdit={() => setPop("edit")} onApprove={() => void approve(editing)} onUnpublish={() => void unpublish(editing)} onDelete={() => void remove(editing)} /> : <LoadingState rows={5} />}</div>}
    <div className={editing ? "hidden" : "mx-auto w-full max-w-[1600px] space-y-3 p-3 sm:p-4"}>
      {!(tab === "motion" && motionEdit) && <StudioNav active={tab} onPick={pickTab} trash={tab === "templates" && trash} hint={t("เลือกแบบ โยนรูป เลือกคำ แล้วส่งไป Photoshop", "Pick a design, drop in photos, choose the words and send it to Photoshop")}
        onTrash={tab === "templates" && api.can.edit ? () => { setTrash((v) => !v); setActive(null); setKind("all"); } : undefined} />}
      {art && tab === "templates" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-[13px] text-violet-800">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r2ImageUrl(art.key, 200) ?? ""} alt="" className="h-8 max-w-24 rounded bg-slate-700 object-contain p-0.5" />
        <span className="min-w-0 flex-1">{t(`เลือกแบบที่จะใส่ "${art.label}" แทนหัวเรื่อง`, `Pick the design where "${art.label}" will replace the headline`)}</span>
        <button type="button" className="underline" onClick={() => setArt(null)}>{t("ไม่ใส่แล้ว", "Don't use it")}</button>
      </div>}
      {motion && <div className={tab === "motion" ? "" : "hidden"}><MotionTab canEdit={api.can.edit} active={tab === "motion"} fest={fest} onEditing={setMotionEdit} /></div>}
      {tab === "motion" ? null : tab === "jobs" ? <TplJobList canEdit={api.can.edit} canManage={api.can.manage} onUse={useJob} /> : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาเทมเพลต", "Search templates")} className="min-w-40 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            <Choice use="one" value={kind} onChange={setKind} options={[
              { key: "all", label: "ทั้งหมด", label_en: "All", count: count("all") }, { key: "one", label: "รูปเดียว", label_en: "One photo", count: count("one") },
              { key: "many", label: "หลายรูป", label_en: "Several photos", count: count("many") }, { key: "album", label: "อัลบั้ม", label_en: "Album", count: count("album") }, { key: "info", label: "อินโฟกราฟิก", label_en: "Infographic", count: count("info") }]} />
          </div>
          {!!askList.length && <button type="button" onClick={() => setAskOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[13px] text-amber-800 hover:border-amber-400"><Icon value="i:clock" /> {t(`ขนาดที่ขอไว้ ${askList.length}`, `${askList.length} requested size(s)`)}</button>}
          {!trash && <FestBar fest={fest} codes={api.rows.map((r) => r.code)} value={festPick} onChange={setFestPick} />}
          {list}
        </div>
      )}
      {tpl && pop === "lesson" && <LessonModal tpl={tpl} onClose={() => setPop(null)} />}
      {tpl && pop === "edit" && <EditTemplateModal tpl={tpl} onClose={() => setPop(null)} onSaved={() => void api.reload()} />}
      {rename && <EditTemplateModal tpl={rename} onClose={() => setRename(null)} onSaved={() => void api.reload()} />}
      {askOpen && <SizeAskModal rows={askList} asks={asks} onClose={() => setAskOpen(false)} onOpen={(code) => { const x = api.rows.find((r) => r.code === code && r.status === "live") ?? api.rows.find((r) => r.code === code); setAskOpen(false); if (x) setActive(x.id); }} />}
      {menu.element}
      <ConfirmDialog open={!!hard} onClose={() => setHard(null)} variant="danger" title={t("ลบเทมเพลตนี้ถาวร?", "Delete this template permanently?")}
        message={t(`"${hard?.name ?? ""}" จะกู้คืนไม่ได้ · ไฟล์ PSD ใน Google Drive ยังอยู่`, `"${hard?.name_en || hard?.name || ""}" can't be restored. The PSDs in Google Drive are kept.`)} confirmText={t("ลบถาวร", "Delete permanently")}
        onConfirm={() => { const x = hard; setHard(null); if (x) void act(async () => { await studioWrite(`/api/studio/psd-templates/${x.id}?hard=1`, "DELETE"); toast.success(t("ลบถาวรแล้ว", "Deleted permanently")); }); }} />
    </div>
    </>
  );
}
