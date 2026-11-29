"use client";

/**
 * 🎓 ศูนย์เรียนรู้ — ป๊อปสร้าง/แก้บทเรียน (ERPModal กลาง · เตือนก่อนปิดถ้ายังไม่บันทึก)
 *   ช่องบท: ชื่อ · ไอคอน · หมวด (เลือกจากที่มี หรือพิมพ์ใหม่) · คำอธิบาย · ลิงก์ที่มา (คลิปหลัก) · สถานะ ร่าง/เผยแพร่
 *   ขั้นตอน: หัวข้อ · รายละเอียด · ลิงก์คลิป + นาที · คลิปสั้นอัปเอง (MediaUploadField → คลังกลาง R2 ≤200MB) · รูป · เช็กลิสต์ · ลิงก์
 *   คลิปยาว/ไฟล์ใหญ่ → DriveUploadBox (โฟลเดอร์ Drive ของบท · บันทึกบทก่อนถึงอัปได้)
 *   2 ภาษา: ปุ่ม 🇹🇭 ไทย | 🇬🇧 EN บนสุด (ContentLangSwitch ของกลาง) สลับทุกช่องเนื้อหา · โหมด EN เห็นไทยเทียบใต้ช่อง
 *     เช็กลิสต์อังกฤษ = บรรทัดตรงกับไทยทีละบรรทัด · ช่องอังกฤษว่าง = พนักงานเห็นไทยแทน
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { BilingualField, ContentLangProvider, ContentLangSwitch } from "@/components/bilingual-field";
import { translationStatus, type ContentLang } from "@/lib/content-i18n";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { ERPModal } from "@/components/modal";
import { ImageInput } from "@/components/image-input";
import { MediaUploadField, type MediaValue } from "@/components/media-upload-field";
import { DriveUploadBox } from "@/components/drive-upload-box";
import { formatTimeText, parseTimeText, parseVideoLink, type Lesson, type LessonStatus } from "@/lib/learn";
import type { LessonDraft } from "./use-learn";
import { AnimPicker } from "./anim-picker";
import { ShotPickerModal } from "./shots/shot-picker";
import type { LessonAnimation } from "@/lib/lesson-anim";

type StepForm = {
  title: string; title_en: string; body: string; body_en: string; checklist_en: string; image_r2_key: string; link_url: string;
  video_url: string; video_start: string; video_end: string; video_r2_key: string; checklist: string;
  animation: LessonAnimation | null;
};

const blankStep = (): StepForm => ({ title: "", title_en: "", body: "", body_en: "", checklist_en: "", image_r2_key: "", link_url: "", video_url: "", video_start: "", video_end: "", video_r2_key: "", checklist: "", animation: null });

function toForm(l: Lesson | null) {
  return {
    title: l?.title ?? "", title_en: l?.title_en ?? "", icon: l?.icon ?? "", category: l?.category ?? "", description: l?.description ?? "", description_en: l?.description_en ?? "",
    source_url: l?.source_url ?? "", source_title: l?.source_title ?? "", status: (l?.status ?? "draft") as LessonStatus,
    steps: (l?.steps ?? []).map((s) => ({
      title: s.title, title_en: s.title_en ?? "", body: s.body ?? "", body_en: s.body_en ?? "", checklist_en: s.checklist.map((_, j) => s.checklist_en?.[j] ?? "").join("\n").replace(/\n+$/, ""), image_r2_key: s.image_r2_key ?? "", link_url: s.link_url ?? "",
      video_url: s.video_url ?? "", video_start: formatTimeText(s.video_start_sec), video_end: formatTimeText(s.video_end_sec), video_r2_key: s.video_r2_key ?? "",
      checklist: s.checklist.join("\n"), animation: s.animation ?? null,
    })) as StepForm[],
  };
}

const inp = "w-full h-9 px-3 text-[13px] border border-slate-200 rounded-lg bg-white";
const area = "w-full px-3 py-2 text-[13px] border border-slate-200 rounded-lg bg-white";
const lbl = "mb-0.5 block text-[11px] text-slate-500";
const st = (th: string, en: string) => translationStatus(th, en, null);

/** เช็กลิสต์อังกฤษให้ตรงกับไทยทีละข้อ (บรรทัดไทยที่ว่างถูกตัด → ตัดบรรทัดอังกฤษคู่กันด้วย) */
function pairChecklist(th: string, en: string): { th: string[]; en: string[] | null } {
  const a = th.split(/\r?\n/), b = en.split(/\r?\n/);
  const outTh: string[] = [], outEn: string[] = [];
  a.forEach((x, i) => { if (x.trim()) { outTh.push(x.trim()); outEn.push((b[i] ?? "").trim()); } });
  return { th: outTh, en: outEn.some(Boolean) ? outEn : null };
}

export function LessonEditor({ lesson, categories, defaultCategory, onClose, onSave }: {
  lesson: Lesson | null;
  categories: string[];
  defaultCategory?: string;
  onClose: () => void;
  /** คืน true = บันทึกสำเร็จ (ปิดป๊อป) */
  onSave: (d: LessonDraft) => Promise<boolean>;
}) {
  const initial = useMemo(() => {
    const f = toForm(lesson);
    if (!lesson) { f.category = defaultCategory ?? ""; f.steps = [blankStep()]; }
    return f;
  }, [lesson, defaultCategory]);
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [driveUrl, setDriveUrl] = useState(lesson?.drive_folder_url ?? null);
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [elang, setElang] = useState<ContentLang>("th");
  const t = useT();
  const en = elang === "en";
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const patchStep = (i: number, p: Partial<StepForm>) => setF((x) => ({ ...x, steps: x.steps.map((s, j) => (j === i ? { ...s, ...p } : s)) }));
  const move = (i: number, dir: -1 | 1) => setF((x) => {
    const j = i + dir; if (j < 0 || j >= x.steps.length) return x;
    const s = [...x.steps]; [s[i], s[j]] = [s[j], s[i]]; return { ...x, steps: s };
  });
  const sourceVideo = parseVideoLink(f.source_url);

  const save = async () => {
    if (!f.title.trim()) { setErr(t("ต้องใส่ชื่อบทเรียน (ภาษาไทย)", "Enter the lesson title (Thai)")); setElang("th"); return; }
    if (f.source_url.trim() && !/^https?:\/\//i.test(f.source_url.trim())) { setErr(t("ลิงก์ที่มาต้องขึ้นต้นด้วย https://", "The source link must start with https://")); return; }
    const badTime = f.steps.findIndex((s) => s.video_start.trim() && parseTimeText(s.video_start) === null);
    if (badTime >= 0) { setErr(t(`ขั้นที่ ${badTime + 1}: นาทีในคลิปต้องเป็นแบบ 1:20 หรือ 80`, `Step ${badTime + 1}: time must look like 1:20 or 80`)); return; }
    const badEnd = f.steps.findIndex((s) => s.video_end.trim() && (parseTimeText(s.video_end) === null || (parseTimeText(s.video_start) ?? -1) >= (parseTimeText(s.video_end) ?? 0)));
    if (badEnd >= 0) { setErr(t(`ขั้นที่ ${badEnd + 1}: เวลาจบต้องเป็นแบบ 1:20 และมากกว่าเวลาเริ่ม`, `Step ${badEnd + 1}: end time must look like 1:20 and be after the start`)); return; }
    setErr(null); setBusy(true);
    const ok = await onSave({
      title: f.title.trim(), title_en: f.title_en.trim() || null, icon: f.icon.trim() || null, category: f.category.trim() || null,
      description: f.description.trim() || null, description_en: f.description_en.trim() || null,
      source_url: f.source_url.trim() || null, source_title: f.source_title.trim() || null, status: f.status,
      steps: f.steps.map((s) => {
        const cl = pairChecklist(s.checklist, s.checklist_en);
        return {
        title: s.title.trim(), title_en: s.title_en.trim() || null, body: s.body.trim() || null, body_en: s.body_en.trim() || null, image_r2_key: s.image_r2_key || null, link_url: s.link_url.trim() || null,
        video_url: s.video_url.trim() || null, video_start_sec: parseTimeText(s.video_start), video_end_sec: parseTimeText(s.video_end), video_r2_key: s.video_r2_key || null,
        checklist: cl.th, checklist_en: cl.en,
        animation: s.animation,
      };
      }),
    });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="learn-lesson-editor" hasUnsavedChanges={dirty && !busy}
      title={lesson ? t(`แก้บทเรียน: ${lesson.title}`, `Edit lesson: ${lesson.title_en || lesson.title}`) : t("สร้างบทเรียนใหม่", "New lesson")}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 p-0.5 text-[12px]">
            {(["draft", "published"] as const).map((s) => (
              <button key={s} type="button" onClick={() => set("status", s)}
                className={`rounded-md px-2.5 py-1 ${f.status === s ? (s === "draft" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800") : "text-slate-500 hover:bg-slate-50"}`}>
                {s === "draft" ? t("ร่าง (พนักงานยังไม่เห็น)", "Draft (hidden from staff)") : t("เผยแพร่", "Published")}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {err && <span className="text-[12px] text-rose-600">{err}</span>}
            <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={save} disabled={busy} className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              <Icon name="device-floppy" /> {busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}
            </button>
          </div>
        </div>
      }>
      <ContentLangProvider lang={elang} onLangChange={setElang}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
          <ContentLangSwitch />
          <p className="min-w-0 flex-1 text-[11px] text-slate-500">{en ? t("กำลังแก้ภาษาอังกฤษ — ภาษาไทยโชว์เทียบใต้ช่อง · ช่องที่ว่างพนักงานจะเห็นภาษาไทยแทน", "Editing English — Thai shows under each field · empty fields fall back to Thai") : t("เนื้อหาบทเรียนมี 2 ภาษา — กด 🇬🇧 EN เพื่อกรอกภาษาอังกฤษ", "Lessons have 2 languages — press 🇬🇧 EN to fill in English")}</p>
        </div>
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="md:col-span-2 flex gap-2">
            <IconField value={f.icon} onChange={(v) => set("icon", v)} suggestFrom={f.title} placeholderIcon="i:book" title={t("ไอคอน", "Icon")} />
            <div className="flex-1">
              <BilingualField label={t("ชื่อบทเรียน *", "Lesson title *")} status={st(f.title, f.title_en)} thRef={f.title}
                thNode={<input value={f.title} onChange={(e) => { set("title", e.target.value); setErr(null); }} placeholder="ถ่ายวิดีโอสินค้าด้วยมือถือ" className={inp} />}
                enNode={<input value={f.title_en} onChange={(e) => set("title_en", e.target.value)} placeholder="Shooting product videos on a phone" className={inp} lang="en" />} />
            </div>
          </div>
          <div>
            <label className={lbl}>{t("หมวด (เลือกที่มี หรือพิมพ์หมวดใหม่)", "Category (pick one or type a new one)")}</label>
            <input value={f.category} onChange={(e) => set("category", e.target.value)} list="learn-cats" placeholder="ถ่ายวิดีโอ/รูป" className={inp} />
            <datalist id="learn-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <label className={lbl}>{t("ลิงก์ที่มา / คลิปหลัก (YouTube · TikTok · Drive)", "Source link / main clip (YouTube · TikTok · Drive)")}</label>
            <input value={f.source_url} onChange={(e) => set("source_url", e.target.value)} placeholder="https://youtu.be/…" className={inp} />
            {f.source_url.trim() && <p className="mt-0.5 text-[11px] text-slate-400">{sourceVideo?.embedUrl ? t(`เล่นในบทได้ (${sourceVideo.label}) · ขั้นที่ใส่ "นาที" จะมีปุ่มกระโดดไปตรงนั้น`, `Plays in the lesson (${sourceVideo.label}) · steps with a time get a jump button`) : t("ลิงก์นี้ฝังเล่นไม่ได้ — จะเป็นปุ่มเปิดที่ต้นทาง", "This link can't play in the page — it becomes an open button")}</p>}
          </div>
          <div className="md:col-span-2">
            <label className={lbl}>{t("ชื่อที่มา / เครดิต (ไม่ใส่ก็ได้)", "Source name / credit (optional)")}</label>
            <input value={f.source_title} onChange={(e) => set("source_title", e.target.value)} placeholder="YouTube · ช่อง ProductPhoto" className={inp} />
          </div>
          <div className="md:col-span-2">
            <BilingualField label={t("คำอธิบายสั้น ๆ — บทนี้สอนอะไร ใช้ตอนไหน", "Short description — what this teaches and when to use it")} status={st(f.description, f.description_en)} thRef={f.description}
              thNode={<textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={2} className={area} />}
              enNode={<textarea value={f.description_en} onChange={(e) => set("description_en", e.target.value)} rows={2} className={area} lang="en" />} />
          </div>
        </section>

        <section>
          <p className="mb-1.5 text-[13px] font-medium text-slate-700">{t(`ขั้นตอน (${f.steps.length})`, `Steps (${f.steps.length})`)}</p>
          <div className="space-y-2.5">
            {f.steps.map((s, i) => {
              const clip: MediaValue | null = s.video_r2_key ? { kind: "video", key: s.video_r2_key } : null;
              return (
                <div key={i} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[12px] font-bold text-indigo-700">{i + 1}</span>
                    {en ? (
                      <div className="min-w-0 flex-1">
                        <input value={s.title_en} onChange={(e) => patchStep(i, { title_en: e.target.value })} placeholder={s.title || "Step title, e.g. Set up the scene and light"} className={`${inp} border-indigo-200`} lang="en" />
                        {s.title && <p className="mt-0.5 truncate text-[11px] text-slate-400">🇹🇭 {s.title}</p>}
                      </div>
                    ) : (
                      <input value={s.title} onChange={(e) => patchStep(i, { title: e.target.value })} placeholder={t("หัวข้อขั้นตอน เช่น จัดฉากและแสง", "Step title (Thai)")} className={`${inp} flex-1`} />
                    )}
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="px-1 text-slate-400 hover:text-indigo-600 disabled:opacity-30" title={t("เลื่อนขึ้น", "Move up")} aria-label={t("เลื่อนขึ้น", "Move up")}><Icon name="chevron-up" /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === f.steps.length - 1} className="px-1 text-slate-400 hover:text-indigo-600 disabled:opacity-30" title={t("เลื่อนลง", "Move down")} aria-label={t("เลื่อนลง", "Move down")}><Icon name="chevron-down" /></button>
                    <button type="button" onClick={() => setF((x) => ({ ...x, steps: x.steps.filter((_, j) => j !== i) }))} className="px-1 text-slate-400 hover:text-rose-500" title={t("ลบขั้นตอนนี้", "Delete this step")} aria-label={t("ลบขั้นตอนนี้", "Delete this step")}><Icon name="trash" /></button>
                  </div>
                  <BilingualField label={t("วิธีทำ", "How to")} status={st(s.body, s.body_en)} thRef={s.body}
                    thNode={<textarea value={s.body} onChange={(e) => patchStep(i, { body: e.target.value })} rows={3} placeholder="อธิบายวิธีทำ (หลายบรรทัดได้)" className={area} />}
                    enNode={<textarea value={s.body_en} onChange={(e) => patchStep(i, { body_en: e.target.value })} rows={3} placeholder="Explain how to do it (multiple lines OK)" className={area} lang="en" />} />
                  <div className="mt-2"><AnimPicker value={s.animation} onChange={(a) => patchStep(i, { animation: a })} /></div>
                  <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                    <div>
                      <label className={lbl}>{t("คลิปของขั้นนี้ (ลิงก์ YouTube/TikTok/Pinterest/Drive)", "Clip for this step (YouTube/TikTok/Pinterest/Drive link)")}</label>
                      <div className="flex gap-1.5">
                        <input value={s.video_url} onChange={(e) => patchStep(i, { video_url: e.target.value })} placeholder={t("ว่าง = ใช้คลิปหลักของบท", "Empty = use the lesson's main clip")} className={`${inp} min-w-0 flex-1`} />
                        <button type="button" onClick={() => setPickFor(i)} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-[12px] font-medium text-indigo-700 hover:bg-indigo-100" title={t("เลือกช็อตจากคลัง Video Shot", "Pick a shot from the Video Shot library")}><Icon name="movie" /> {t("คลังช็อต", "Shot library")}</button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={lbl}>{t("เริ่มที่ (เช่น 1:20)", "Start at (e.g. 1:20)")}</label>
                        <input value={s.video_start} onChange={(e) => patchStep(i, { video_start: e.target.value })} placeholder="1:20" className={inp} />
                      </div>
                      <div>
                        <label className={lbl}>{t("จบที่ (คลิปของขั้นนี้)", "End at (this step's clip)")}</label>
                        <input value={s.video_end} onChange={(e) => patchStep(i, { video_end: e.target.value })} placeholder={t("ว่าง = ถึงจบ", "Empty = to the end")} className={inp} />
                      </div>
                    </div>
                    <BilingualField label={t("เช็กลิสต์ (1 บรรทัด = 1 ข้อ)", "Checklist (1 line = 1 item)")} status={st(s.checklist, s.checklist_en)} thRef={s.checklist}
                      enNote={t("บรรทัดที่ 1 คู่กับบรรทัดไทยที่ 1 ไล่ไปทีละบรรทัด", "Line 1 pairs with Thai line 1, and so on")}
                      thNode={<textarea value={s.checklist} onChange={(e) => patchStep(i, { checklist: e.target.value })} rows={3} placeholder={"เช็ดฝุ่นสินค้าแล้ว\nถอดป้ายราคา"} className={area} />}
                      enNode={<textarea value={s.checklist_en} onChange={(e) => patchStep(i, { checklist_en: e.target.value })} rows={Math.max(3, s.checklist.split("\n").length)} placeholder={"Dust wiped off\nPrice tag removed"} className={area} lang="en" />} />
                    <div>
                      <label className={lbl}>{t("ลิงก์เพิ่มเติม (หน้าในระบบ หรือเว็บ)", "Extra link (ERP page or website)")}</label>
                      <input value={s.link_url} onChange={(e) => patchStep(i, { link_url: e.target.value })} placeholder={t("https://… หรือ /tasks", "https://… or /tasks")} className={inp} />
                    </div>
                    <div>
                      <label className={lbl}>{t("รูปประกอบ", "Image")}</label>
                      <ImageInput value={s.image_r2_key} onChange={(k) => patchStep(i, { image_r2_key: k ?? "" })} folder="learn" compact />
                    </div>
                    <div>
                      <MediaUploadField label={t("คลิปสั้นอัปเอง (≤200MB)", "Upload a short clip (≤200MB)")} hint={t("คลิปยาวกว่านี้ อัปขึ้น Drive ด้านล่าง", "Longer clips go to Drive below")} value={clip} folder="learn"
                        onChange={(m) => patchStep(i, { video_r2_key: m?.kind === "video" ? m.key : "", ...(m?.kind === "image" && !s.image_r2_key ? { image_r2_key: m.key } : {}) })} />
                    </div>
                  </div>
                </div>
              );
            })}
            <button type="button" onClick={() => setF((x) => ({ ...x, steps: [...x.steps, blankStep()] }))}
              className="flex h-10 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 text-[13px] text-slate-500 hover:bg-slate-50"><Icon name="plus" /> {t("เพิ่มขั้นตอน", "Add step")}</button>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 p-3">
          <p className="mb-1 text-[13px] font-medium text-slate-700">{t("คลิปยาว / ไฟล์ประกอบ (Google Drive)", "Long clips / files (Google Drive)")}</p>
          {lesson ? (
            <DriveUploadBox folderUrl={driveUrl} hint={t("หรือลากมาวาง · คลิป MP4/MOV ไฟล์ใหญ่ได้ถึง 5GB", "or drag and drop · MP4/MOV up to 5GB")}
              emptyText={t("ยังไม่มีไฟล์ — แนบไฟล์แรกแล้วระบบสร้างโฟลเดอร์ให้", "No files yet — add the first one and a folder is created")}
              startUpload={async (file) => {
                const j = await apiFetch(`/api/learn/${lesson.id}/drive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, mime: file.type, size: file.size }) }).then((r) => r.json());
                if (j.error) throw new Error(j.error);
                return { upload_url: j.data.upload_url, folder_url: j.data.folder_url };
              }}
              onUploaded={({ folderUrl }) => setDriveUrl(folderUrl)} />
          ) : <p className="text-[12px] text-slate-400">{t("บันทึกบทเรียนก่อน แล้วเปิดแก้อีกครั้งเพื่ออัปคลิปยาวขึ้น Drive", "Save the lesson first, then reopen it to upload long clips to Drive")}</p>}
        </section>
      </div>
      </ContentLangProvider>
      {pickFor !== null && (
        <ShotPickerModal onClose={() => setPickFor(null)}
          onPick={(sh) => {
            const i = pickFor;
            setPickFor(null);
            patchStep(i, {
              video_url: sh.url, video_start: formatTimeText(sh.start_sec), video_end: formatTimeText(sh.end_sec),
              ...(f.steps[i]?.title.trim() ? {} : { title: sh.title }),
            });
          }} />
      )}
    </ERPModal>
  );
}
