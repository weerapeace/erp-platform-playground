"use client";

/**
 * 🖼 คลังเทมเพลต Photoshop — /tasks/studio/ps-templates (เจ้าของเลือกแบบ B + ข้อ 1–5 · 2027-01-01)
 *   ซ้าย = การ์ดเทมเพลต · ขวา = ใส่รูป/เลือกคำจากคลังคำ/สีหลัก เห็นตัวอย่างทันที → ส่งไป Photoshop หรือโหลด PSD จาก Google Drive
 *   เทมเพลตใหม่จาก Claude/Codex เข้ามาเป็น "ร่าง" · คนมีสิทธิ์ studio.approve กดเปิดให้ทีมใช้
 *   กติกา lib/studio-psd-templates.ts · คลังคำ lib/studio-tpl-words.ts · API /api/studio/psd-* · คู่มือ docs/studio-psd-templates.md
 */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ListDetailLayout, ldItem } from "@/components/list-detail-layout";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import type { PsdJob, PsdTemplate } from "@/lib/studio-psd-templates";
import { studioWrite, useStudioData } from "../use-studio";
import { apiFetch } from "@/lib/api";
import { hasHead, isReady, type Lettering } from "@/lib/studio-lettering";
import { draftLettering, draftOfJob, newDraft, type Draft, type DraftLettering } from "./detail-parts";
import { TemplateDetail } from "./template-detail";
import { TplJobList } from "./job-list";
import { useTemplates } from "./use-ps-templates";
import { useThemes } from "../themes/use-themes";

const AlbumDetail = dynamic(() => import("./album-detail").then((m) => m.AlbumDetail), { ssr: false, loading: () => <div className="p-3"><LoadingState rows={5} /></div> });
const MotionTab = dynamic(() => import("./motion-tab").then((m) => m.MotionTab), { ssr: false, loading: () => <LoadingState rows={5} /> });
const LessonModal = dynamic(() => import("./template-modals").then((m) => m.LessonModal), { ssr: false });
const EditTemplateModal = dynamic(() => import("./template-modals").then((m) => m.EditTemplateModal), { ssr: false });
const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50";

function PsTemplatesPage() {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<"templates" | "motion" | "jobs">("templates");
  const [motion, setMotion] = useState(false);   // เคยเปิดแท็บภาพขยับแล้ว → เก็บไว้ งานที่ทำค้างไม่หายตอนสลับแท็บ
  const [trash, setTrash] = useState(false);
  const api = useTemplates(trash);
  const studio = useStudioData(false);
  const themes = useThemes();
  const [q, setQ] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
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

  const shown = api.rows.filter((r) => `${r.name} ${r.name_en ?? ""} ${r.note ?? ""} ${r.code}`.toLowerCase().includes(q.trim().toLowerCase()));
  const tpl = api.rows.find((r) => r.id === active) ?? null;
  // ร่างเปล่าต้องนิ่งระหว่างวาดหน้า (อัลบั้มสุ่มรหัสแผ่นให้)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const blank = useMemo(() => (tpl ? { ...newDraft(tpl), lettering: (tpl.kind === "album" ? (tpl.sizes[0]?.pages ?? []) : tpl.sizes.slice(0, 1)).some((x) => hasHead(x.texts)) ? art : null } : null), [tpl?.id, art]);
  const Detail = tpl?.kind === "album" ? AlbumDetail : TemplateDetail;
  const act = async (fn: () => Promise<void>) => { try { await fn(); await api.reload(); } catch (e) { toast.error((e as Error).message); } };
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
    setDrafts((d) => ({ ...d, [j.template_id]: draftOfJob(j, mode === "edit") }));
    setActive(j.template_id); setTab("templates");
  };

  const list = api.loading ? <div className="p-3"><LoadingState variant="cards" rows={4} /></div>
    : api.error ? <ErrorState title={t("โหลดเทมเพลตไม่สำเร็จ", "Couldn't load templates")} hint={api.error} onRetry={() => void api.reload()} />
    : !shown.length ? <EmptyState icon={<Icon name="image" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : q ? t("ไม่พบเทมเพลต ลองคำอื่น", "No templates found. Try another word") : t("ยังไม่มีเทมเพลต", "No templates yet")} hint={trash || q ? undefined : t("ส่งรูปตัวอย่างให้ Claude หรือ Codex ทำเป็นเทมเพลต แล้วแบบจะมารออนุมัติที่นี่", "Give Claude or Codex a sample picture. The new template will wait here for approval")} />
    : (
      <ul className="grid grid-cols-2 gap-3 p-3 xl:grid-cols-3">
        {shown.map((r) => (
          <li key={r.id} {...ldItem(r.id)} className={`overflow-hidden rounded-xl border bg-white ${active === r.id ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-300"}`}>
            <button type="button" className="block w-full text-left" disabled={trash} onClick={() => setActive(r.id)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(r.sizes[0]?.cover_key, 480) ?? ""} alt="" loading="lazy" className="aspect-[3/4] w-full bg-slate-100 object-cover" />
              <span className="block p-2">
                <span className="block text-sm font-medium text-slate-800">{t(r.name, r.name_en || r.name)}</span>
                <span className="block text-[12px] text-slate-500">{r.kind === "album" ? t(`อัลบั้ม ${r.sizes[0]?.pages?.length ?? 0} แบบแผ่น`, `Album, ${r.sizes[0]?.pages?.length ?? 0} page designs`) : t(`ใช้ ${r.sizes[0]?.slots.length ?? 0} รูป`, `${r.sizes[0]?.slots.length ?? 0} photo(s)`)} · {r.sizes.map((s) => s.label).join(" ")}</span>
                {r.status === "draft" && !trash && <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">{t("ร่าง รออนุมัติ", "Draft")}{r.version_no > 1 ? t(` · รุ่น ${r.version_no}`, ` · v${r.version_no}`) : ""}</span>}
              </span>
            </button>
            {trash && <div className="flex gap-2 p-2 pt-0 text-[13px]">
              <button type="button" className="text-violet-700 hover:underline" onClick={() => void act(async () => { await patch(r.id, "restore"); toast.success(t("กู้คืนเป็นร่างแล้ว", "Restored as a draft")); })}>{t("กู้คืน", "Restore")}</button>
              {api.can.manage && <button type="button" className="text-rose-600 hover:underline" onClick={() => setHard(r)}>{t("ลบถาวร", "Delete permanently")}</button>}
            </div>}
          </li>
        ))}
      </ul>
    );

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/tasks/studio" className={BTN}><Icon name="arrow-left" /> Creative Studio</Link>
        <div className="min-w-0 flex-1"><h1 className="text-lg font-semibold text-slate-800">{t("คลังเทมเพลต Photoshop", "Photoshop template library")}</h1>
          <p className="text-[13px] text-slate-500">{t("เลือกแบบ โยนรูป เลือกคำ แล้วส่งไป Photoshop", "Pick a design, drop in photos, choose the words and send it to Photoshop")}</p></div>
        <Link href="/tasks/studio/lettering" className={BTN}><Icon name="typography" /> {t("ตัวหนังสือแต่ง", "Lettering")}</Link>
        <Link href="/tasks/studio/themes" className={BTN}><Icon name="palette" /> {t("ธีมประจำ", "Themes")}</Link>
      </div>
      <ScrollTabs activeKey={tab} onChange={(k) => { setTab(k as "templates" | "motion" | "jobs"); if (k === "motion") setMotion(true); }} items={[{ key: "templates", label: t("เทมเพลต", "Templates") }, { key: "motion", label: t("ภาพขยับ", "Motion") }, { key: "jobs", label: t("งานที่ส่งไป", "Sent jobs") }]} />
      {art && tab === "templates" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-[13px] text-violet-800">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r2ImageUrl(art.key, 200) ?? ""} alt="" className="h-8 max-w-24 rounded bg-slate-700 object-contain p-0.5" />
        <span className="min-w-0 flex-1">{t(`เลือกแบบที่จะใส่ "${art.label}" แทนหัวเรื่อง`, `Pick the design where "${art.label}" will replace the headline`)}</span>
        <button type="button" className="underline" onClick={() => setArt(null)}>{t("ไม่ใส่แล้ว", "Don't use it")}</button>
      </div>}
      {motion && <div className={tab === "motion" ? "" : "hidden"}><MotionTab canEdit={api.can.edit} active={tab === "motion"} /></div>}
      {tab === "motion" ? null : tab === "jobs" ? <TplJobList canEdit={api.can.edit} canManage={api.can.manage} onUse={useJob} /> : (
        <ListDetailLayout ids={trash ? [] : shown.map((r) => r.id)} activeId={tpl && !trash ? tpl.id : null} onActivate={setActive} storageKey="studio-ps-templates" detailWidth={tpl?.kind === "album" ? "minmax(560px,70%)" : "minmax(420px,50%)"}
          mobileTitle={tpl ? t(tpl.name, tpl.name_en || tpl.name) : undefined} emptyDetail={t("เลือกแบบทางซ้ายเพื่อใส่รูป", "Pick a design on the left to add photos")}
          toolbar={<div className="flex items-center gap-2">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาเทมเพลต", "Search templates")} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            {api.can.edit && <button type="button" className={BTN} onClick={() => { setTrash((v) => !v); setActive(null); }}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>}
          </div>}
          list={list}
          detail={tpl && blank && <Detail key={tpl.id} tpl={tpl} draft={drafts[tpl.id] ?? blank} onDraft={(d) => setDrafts((x) => ({ ...x, [tpl.id]: d }))} can={api.can} projects={studio.data.rows} themes={themes.rows}
            onSent={() => undefined} onLesson={() => setPop("lesson")} onEdit={() => setPop("edit")} onApprove={() => void approve(tpl)} onUnpublish={() => void unpublish(tpl)} onDelete={() => void remove(tpl)} />} />
      )}
      {tpl && pop === "lesson" && <LessonModal tpl={tpl} onClose={() => setPop(null)} />}
      {tpl && pop === "edit" && <EditTemplateModal tpl={tpl} onClose={() => setPop(null)} onSaved={() => void api.reload()} />}
      <ConfirmDialog open={!!hard} onClose={() => setHard(null)} variant="danger" title={t("ลบเทมเพลตนี้ถาวร?", "Delete this template permanently?")}
        message={t(`"${hard?.name ?? ""}" จะกู้คืนไม่ได้ · ไฟล์ PSD ใน Google Drive ยังอยู่`, `"${hard?.name_en || hard?.name || ""}" can't be restored. The PSDs in Google Drive are kept.`)} confirmText={t("ลบถาวร", "Delete permanently")}
        onConfirm={() => { const x = hard; setHard(null); if (x) void act(async () => { await studioWrite(`/api/studio/psd-templates/${x.id}?hard=1`, "DELETE"); toast.success(t("ลบถาวรแล้ว", "Deleted permanently")); }); }} />
    </div>
  );
}

export default function Page() {
  return (
    <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet">
      <PsTemplatesPage />
    </StandaloneShell>
  );
}
