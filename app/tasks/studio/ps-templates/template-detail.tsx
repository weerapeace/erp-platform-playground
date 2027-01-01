"use client";

/** 🖼 แผงใช้เทมเพลต: เลือกขนาด → ใส่รูป → เลือกคำ → สีหลัก → ส่งไป Photoshop หรือโหลด PSD จาก Google Drive */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { AssetPicker } from "@/components/asset-picker";
import { SkuPicker } from "@/components/pickers";
import { ListDetailBody, ListDetailFooter } from "@/components/list-detail-layout";
import { ImageDropBox, resizeAndCap, useUploadResize } from "@/components/upload-resize";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import type { StudioListRow } from "@/lib/creative-studio";
import { psdDownloadHref, type JobPhoto, type PsdJob, type PsdTemplate, startSizes } from "@/lib/studio-psd-templates";
import type { StudioTheme } from "@/lib/studio-themes";
import { isHeadText } from "@/lib/studio-lettering";
import type { Legibility } from "@/lib/studio-legibility";
import { studioWrite } from "../use-studio";
import { cutOut, hasAlpha } from "./cut-photo";
import { BTN, ColorPick, DetailHead, IN, JobFields, TextBox, ThemePick, newDraft, useDraftTheme, type Draft } from "./detail-parts";
import { LetteringSection } from "./lettering-section";
import { SendSizes } from "./send-sizes";
import { letteringFor, useLook, wordsFor } from "./size-look";
import { TemplatePreview } from "./template-preview";
import { WordBank } from "./word-bank";
import type { TplCan } from "./use-ps-templates";

export function TemplateDetail({ tpl, draft, onDraft, can, projects, themes, onSent, onLesson, onEdit, onApprove, onUnpublish, onDelete }: {
  tpl: PsdTemplate; draft: Draft; onDraft: (d: Draft) => void; can: TplCan; projects: StudioListRow[]; themes: StudioTheme[];
  onSent: () => void; onLesson: () => void; onEdit: () => void; onApprove: () => void; onUnpublish: () => void; onDelete: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const phone = !useMediaQuery("(min-width: 768px)");
  const rz = useUploadResize("gift_card", { initial: 2400 });
  const size = tpl.sizes.find((s) => s.key === draft.size_key) ?? tpl.sizes[0];
  const [slot, setSlot] = useState("1");
  const [lib, setLib] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const project = projects.find((p) => p.id === draft.project_id) ?? null;
  // อัปโหลด/ตัดพื้นใช้เวลา ผู้ใช้อาจแก้อย่างอื่นไปแล้ว → เขียนทับจากค่าล่าสุดเสมอ
  const cur = useRef(draft); cur.current = draft;
  const set = (p: Partial<Draft>) => { const d = { ...cur.current, ...p }; cur.current = d; onDraft(d); };
  // ช่องไดคัต (ต้องใช้รูปพื้นใส) + สีฉากแนะนำ มากับไฟล์ตัวอย่างของแบบ
  const { doc, canLetter, dl, lettering } = useLook(tpl.id, size, draft);
  const [look, setLook] = useState<Legibility | null>(null);
  const picked = draft.jobId ? [size.key] : (draft.send ?? startSizes(tpl.sizes)).filter((k) => tpl.sizes.some((s) => s.key === k)), sending = tpl.sizes.filter((s) => picked.includes(s.key));
  const cutSlots = useMemo(() => new Set((doc?.layers ?? []).flatMap((l) => (l.t === "photo" && l.cut != null ? [l.slot] : []))), [doc]);
  useEffect(() => { setSlot("1"); setMore(false); }, [tpl.id]);
  const th = useDraftTheme(themes, draft), { brandTheme, festival, theme, themeWords } = th;

  const putPhotos = (add: Record<string, JobPhoto>) => {
    const photos = { ...cur.current.photos, ...add };
    set({ photos });
    const empty = size.slots.find((s) => !photos[s.n]);
    if (empty) setSlot(empty.n);
  };
  const cutNow = async (ns: string[]) => {
    let fail = 0;
    for (const n of ns) {
      const p = cur.current.photos[n];
      if (!p || p.raw || !cutSlots.has(n)) continue;
      setBusy("cut");
      try {
        const key = await cutOut(p.key, p.label, t("บันทึกรูปที่ตัดไม่สำเร็จ", "Couldn't save the cut-out")), now = cur.current.photos[n];
        if (now?.key === p.key) set({ photos: { ...cur.current.photos, [n]: { ...now, key, raw: p.key } } });
      } catch { fail++; }
    }
    setBusy(null);
    if (fail) toast.error(t(`ตัดพื้นหลังไม่สำเร็จ ${fail} รูป ใช้รูปเดิมไปก่อน กด "ตัดพื้นหลัง" ลองใหม่ได้`, `${fail} photo(s) couldn't be cut out. The original is used for now; press "Cut out" to try again`));
  };
  /** รูปจากคลัง/รหัสสินค้า: ใส่ช่อง แล้วตัดพื้นให้ถ้าเป็นช่องไดคัต */
  const pick = (p: JobPhoto) => { const n = slot; putPhotos({ [n]: p }); void cutNow([n]); };
  const upload = async (files: File[]) => {
    const d = await rz.resolve();
    if (!d) return;
    // รูปแรกลงช่องที่เลือก รูปถัดไปลงช่องว่างที่เหลือ
    const order = [slot, ...size.slots.map((s) => s.n).filter((n) => n !== slot && !draft.photos[n])];
    const add: Record<string, JobPhoto> = {}, toCut: string[] = [];
    setBusy("upload");
    try {
      for (let i = 0; i < Math.min(files.length, order.length); i++) {
        const isCut = cutSlots.has(order[i]), clear = isCut && await hasAlpha(files[i]), fd = new FormData();
        fd.append("file", clear && files[i].size < 4e6 ? files[i] : (await resizeAndCap(files[i], d, "long")).file); fd.append("title", files[i].name); fd.append("tags", "Creative Studio");
        const res = await apiFetch("/api/assets", { method: "POST", body: fd }), j = await res.json().catch(() => ({}));
        if (!res.ok || j.error || !j.data?.r2_key) throw new Error(j.error || t("อัปโหลดไม่สำเร็จ", "Upload failed"));
        add[order[i]] = { key: j.data.r2_key as string, label: files[i].name };
        if (isCut && !clear) toCut.push(order[i]);
      }
      if (files.length > order.length) toast.info(t(`แบบนี้ใช้ ${size.slots.length} รูป ที่เกินมาไม่ได้ใช้`, `This design uses ${size.slots.length} photo(s); the extra ones were not used`));
    } catch (e) { toast.error((e as Error).message); }
    finally { if (Object.keys(add).length) putPhotos(add); setBusy(null); }
    await cutNow(toCut);
  };

  const urls = useMemo(() => Object.fromEntries(Object.entries(draft.photos).map(([n, p]) => [n, r2ImageUrl(p.key, 1200) ?? ""])), [draft.photos]);
  const missing = size?.slots.filter((s) => !draft.photos[s.n]) ?? [];
  const openSize = (k: string) => { const z = tpl.sizes.find((s) => s.key === k); if (z) set({ size_key: k, words: wordsFor(z, draft.words) }); };
  const send = async () => {
    if (!sending.length) { toast.warning(t("ติ๊กขนาดที่จะส่งอย่างน้อย 1 ขนาด", "Tick at least one size to send")); return; }
    const lack = sending.find((z) => z.slots.some((s) => !draft.photos[s.n]));
    if (lack && !missing.length) { toast.warning(t(`ขนาด ${lack.label} ยังขาดรูป`, `${lack.label} still needs a photo`)); openSize(lack.key); return; }
    if (missing.length) { toast.warning(t(`ใส่รูปช่อง ${missing.map((s) => s.n).join(", ")} ก่อน`, `Add photo ${missing.map((s) => s.n).join(", ")} first`)); setSlot(missing[0].n); return; }
    setBusy("send");
    const each = await Promise.all(sending.map(async (z) => ({ size_key: z.key, words: wordsFor(z, draft.words), lettering: await letteringFor(tpl.id, z, draft) })));
    if (each.some((x) => x.lettering === false)) { setBusy(null); toast.error(t("หาตำแหน่งหัวเรื่องของแบบไม่ได้ ลองใหม่ หรือเอาตัวหนังสือแต่งออก", "Couldn't find the headline position. Try again, or remove the lettering")); return; }
    const body = { template_id: tpl.id, title: draft.title, project_id: draft.project_id || null, photos: draft.photos, color: draft.color, brand_theme_id: brandTheme?.id ?? null, festival_id: festival?.id ?? null };
    try {
      if (draft.jobId) { await studioWrite(`/api/studio/psd-jobs/${draft.jobId}`, "PATCH", { action: "edit", ...body, ...each[0] }); toast.success(t("แก้งานแล้ว รออยู่ในคิว Photoshop", "Job updated and waiting for Photoshop")); }
      else {
        const j = await studioWrite<{ data: PsdJob[] }>("/api/studio/psd-jobs", "POST", { ...body, sizes: each }), n = j.data.length;
        toast.undo(phone ? t(`ส่งไปรอที่คอมแล้ว ${n} ขนาด เปิดแผง ISG Studio ใน Photoshop`, `${n} size(s) sent. Open the ISG Studio panel in Photoshop on your computer`) : t(`ส่งแล้ว ${n} ขนาด เปิดแผง ISG Studio ใน Photoshop แล้วกด "ใส่รูปให้"`, `${n} size(s) sent. Open the ISG Studio panel in Photoshop and press "ใส่รูปให้"`),
          async () => { const r = await Promise.allSettled(j.data.map((x) => studioWrite(`/api/studio/psd-jobs/${x.id}`, "PATCH", { action: "cancel" }))), left = r.filter((x) => x.status === "rejected").length; if (left) toast.error(t(`ยกเลิกไม่ได้ ${left} ขนาด ดูที่แท็บ "งานที่ส่งไป"`, `${left} size(s) couldn't be cancelled. See "Sent jobs"`)); onSent(); });
      }
      onDraft({ ...draft, jobId: null });
      onSent();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  if (!size) return <ListDetailBody><p className="text-sm text-slate-500">{t("เทมเพลตนี้ยังไม่มีไฟล์", "This template has no files yet")}</p></ListDetailBody>;
  const main = size.texts.filter((x) => !(dl && isHeadText(x.id)) && /หัวเรื่อง|คำกลาง|ตัวอักษรสติกเกอร์|คอลเลกชัน|^อักษรจีน$|ราคา$/.test(x.label)), rest = size.texts.filter((x) => !main.includes(x) && !(dl && isHeadText(x.id)));
  const field = (x: (typeof size.texts)[number]) => {
    const v = draft.words[x.id] ?? x.text, on = (val: string) => { const words = { ...draft.words }; if (!val.trim() || val === x.text) delete words[x.id]; else words[x.id] = val; set({ words }); };
    return (
      <label key={x.id} className="min-w-0 text-[12px] text-slate-500">{t(x.label, x.label_en || x.label)}
        {x.text.includes("\n") ? <textarea rows={3} className={IN} maxLength={300} defaultValue={v} key={`${x.id}${v}`} onBlur={(e) => on(e.target.value)} /> : <TextBox value={v} onChange={on} />}
      </label>
    );
  };
  return (
    <>
      <ListDetailBody className="space-y-4 p-3">
        <DetailHead tpl={tpl} can={can} editing={!!draft.jobId} onNew={() => onDraft(newDraft(tpl))} onLesson={onLesson} onEdit={onEdit} onApprove={onApprove} onUnpublish={onUnpublish} onDelete={onDelete} />

        <Choice use="one" value={size.key} onChange={openSize} options={tpl.sizes.map((s) => ({ key: s.key, label: s.label, hint: `${s.w}×${s.h}` }))} />
        <TemplatePreview templateId={tpl.id} size={size} photos={urls} words={draft.words} color={draft.color} theme={theme} lettering={lettering} onLook={setLook} />

        {can.edit && themes.length > 0 && <ThemePick th={th} draft={draft} set={set} />}

        {can.edit && <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-700">{t("1. ใส่รูป", "1. Add photos")}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {size.slots.map((s) => {
              const p = draft.photos[s.n];
              return (
                <div key={s.n} className={`flex items-center gap-2 rounded-lg border p-1.5 ${slot === s.n ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-pressed={slot === s.n} onClick={() => setSlot(s.n)}>
                    {p // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r2ImageUrl(p.key, 160) ?? ""} alt="" className="h-14 w-11 shrink-0 rounded object-cover" />
                      : <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded border border-dashed border-slate-300 text-slate-400">{s.n}</span>}
                    <span className="min-w-0 text-[13px] text-slate-700">{t(s.th, s.en)}</span>
                  </button>
                  {p && cutSlots.has(s.n) && <button type="button" disabled={!!busy} className="shrink-0 text-[12px] text-slate-500 hover:text-violet-700 disabled:opacity-40" onClick={() => { if (p.raw) set({ photos: { ...draft.photos, [s.n]: { key: p.raw, label: p.label } } }); else void cutNow([s.n]); }}>{p.raw ? t("ใช้รูปเดิม", "Use original") : t("ตัดพื้นหลัง", "Cut out")}</button>}
                  {p && <button type="button" aria-label={t("เอารูปออก", "Remove photo")} title={t("เอารูปออก", "Remove photo")} className="p-1 text-slate-400 hover:text-rose-600" onClick={() => { const photos = { ...draft.photos }; delete photos[s.n]; set({ photos }); setSlot(s.n); toast.undo(t("เอารูปออกแล้ว", "Photo removed"), () => set({ photos: draft.photos })); }}><Icon name="x" /></button>}
                </div>
              );
            })}
          </div>
          <ImageDropBox rz={rz} busy={busy === "upload" || busy === "cut"} onFiles={(f) => void upload(f)} title={busy === "cut" ? t("กำลังตัดพื้นหลัง…", "Removing the background…") : busy === "upload" ? t("กำลังอัปโหลด…", "Uploading…") : t(`โยนรูปลงช่อง ${slot}`, `Drop a photo for slot ${slot}`)}
            extra={<button type="button" className={BTN} onClick={() => setLib(true)}><Icon name="library" /> {t("จากคลังรูป", "From the library")}</button>} />
          <SkuPicker value={null} placeholder={t("หรือใช้รูปสินค้า: ค้นรหัส SKU", "Or use a product photo: search SKU")} onChange={(v) => {
            if (!v) return;
            if (!v.image_key) { toast.error(t(`${v.code} ยังไม่มีรูป`, `${v.code} has no photo yet`)); return; }
            pick({ key: v.image_key, label: v.code });
          }} />
          {!!project?.products.some((p) => p.image_key) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500">{t("รูปในโปรเจกต์นี้", "Photos in this project")}
              {project.products.filter((p) => p.image_key).map((p) => (
                <button key={p.id} type="button" title={`${p.code} ${p.name}`} onClick={() => pick({ key: p.image_key as string, label: p.code })} className="h-12 w-12 overflow-hidden rounded border border-slate-200 hover:border-violet-500">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r2ImageUrl(p.image_key, 120) ?? ""} alt={p.code} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </section>}

        {can.edit && <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("2. เลือกคำ", "2. Choose the words")}</h3>
            {Object.keys(draft.words).length > 0 && <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700" onClick={() => { set({ words: {} }); toast.undo(t("กลับไปใช้คำของแบบแล้ว", "Back to the original words"), () => set({ words: draft.words })); }}>{t("ใช้คำของแบบ", "Use the original words")}</button>}</div>
          <WordBank texts={size.texts} canEdit={can.edit} themeWords={themeWords} themeName={theme ? t(theme.name, theme.name_en) : ""} onApply={(w, title) => { const words = { ...draft.words, ...w }; for (const x of size.texts) if (words[x.id] === x.text) delete words[x.id]; set({ words, title: draft.title || title }); }} />
          {(canLetter || draft.lettering) && <LetteringSection value={draft.lettering} usable={canLetter} size={size.key} look={look} onChange={(lettering) => set({ lettering })} />}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{main.map(field)}</div>
          {rest.length > 0 && <button type="button" className="text-[13px] text-violet-700 hover:underline" aria-expanded={more} onClick={() => setMore((v) => !v)}>{more ? t("ซ่อนคำเล็ก ๆ", "Hide small text") : t(`แก้คำเล็ก ๆ อีก ${rest.length} จุด`, `Edit ${rest.length} smaller texts`)}</button>}
          {more && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{rest.map(field)}</div>}
        </section>}

        {can.edit && <ColorPick draft={draft} set={set} theme={th.theme} base={size.color} scenes={doc?.scenes} />}

        {can.edit && !draft.jobId && tpl.sizes.length > 1 && <SendSizes tpl={tpl} draft={draft} photos={urls} theme={theme} active={size.key} picked={picked} onPicked={(send) => set({ send })} onOpen={openSize} />}

        {can.edit && <JobFields tpl={tpl} draft={draft} set={set} projects={projects} />}
      </ListDetailBody>
      <ListDetailFooter>
        <div className="flex flex-wrap items-center gap-2">
          <a className={BTN} href={psdDownloadHref(size.psd_file_id, `${tpl.code} ${size.key}`)} title={t("โหลดจาก Google Drive มีรูปนางแบบใส่มาให้ดูเป็นตัวอย่าง", "Downloads from Google Drive, with the model photo already in place")}><Icon name="download" /> {t("โหลด PSD", "Download PSD")}{size.psd_bytes ? <span className="text-[11px] text-slate-400">{Math.round(size.psd_bytes / 1048576)} MB</span> : null}</a>
          {can.edit && <button type="button" disabled={!!busy} onClick={() => void send()} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-violet-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">
            <Icon name="send" /> {busy === "send" ? t("กำลังส่ง…", "Sending…") : draft.jobId ? t("บันทึกงานที่แก้", "Save changes") : sending.length > 1 ? (phone ? t(`ส่ง ${sending.length} ขนาดไปรอที่คอม`, `Send ${sending.length} sizes to my computer`) : t(`ส่ง ${sending.length} ขนาดเข้า Photoshop`, `Send ${sending.length} sizes to Photoshop`)) : phone ? t("ส่งไปรอที่คอม", "Send to my computer") : t("ส่งไป Photoshop", "Send to Photoshop")}
          </button>}
        </div>
      </ListDetailFooter>
      {lib && <AssetPicker open typeFilter="image" title={t("เลือกรูปใส่เทมเพลต", "Pick a photo for the template")} favoriteKey="studio-template" onClose={() => setLib(false)}
        onSelect={(a) => { setLib(false); const x = a[0]; if (x?.r2_key) pick({ key: x.r2_key, label: x.title ?? x.file_name }); }} />}
    </>
  );
}
