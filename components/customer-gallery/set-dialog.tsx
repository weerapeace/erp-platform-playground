"use client";
/**
 * SetDialog — ลูกค้ากดเข้าชุด: รูปทั้งหมด · ตั้งชื่อรุ่น/รหัสของตัวเอง (ย้อนกลับได้) · 4 ขั้น · คุยกับทีมงาน · อนุมัติ
 *   รูปที่เหลือกับข้อความโหลดตอนเปิดชุดเท่านั้น · ถามชื่อคนคุยครั้งเดียว · ลบข้อความที่เพิ่งส่งได้ใน 15 นาที (เครื่องที่ส่ง)
 * ของกลาง: ERPModal · SaveButton · ToneChip · toast.undo
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { ToneChip } from "@/components/tone-chip";
import { r2ImageUrl } from "@/lib/r2-image";
import { CARD_CODE_MAX, CARD_MESSAGE_MAX, CARD_NAME_MAX, MESSAGE_UNDO_MIN, type CardInfo, type CardStage } from "@/lib/sample-cards";
import { GALLERY_NAME_MAX, type GalleryDetail, type GalleryItem } from "@/lib/sample-gallery";
import { photoUrl } from "./photo-url";
import { StageSteps } from "./set-card";

export type GalleryActions = {
  open: (ref: string) => Promise<GalleryDetail>;
  /** ไม่มี = ดูอย่างเดียว (พนักงานดูตัวอย่าง) */
  act?: <T>(ref: string, body: Record<string, unknown>) => Promise<T>;
};

export function SetDialog({ item, name, actions, person, onPerson, mine, onMine, liked, onLike, onPhoto, onInfo, onStage, formatDue, onClose }: {
  item: GalleryItem | null; name: string; actions: GalleryActions;
  person: string; onPerson: (name: string) => void;
  /** ข้อความที่เครื่องนี้ส่งเอง */
  mine: readonly string[]; onMine: (id: string) => void;
  liked: ReadonlySet<string>; onLike: (photoId: string, el: Element) => void;
  onPhoto: (photos: GalleryDetail["photos"], at: number) => void;
  onInfo: (ref: string, info: CardInfo) => void;
  onStage: (ref: string, stage: CardStage | null) => void;
  formatDue: (d: string) => string;
  onClose: () => void;
}) {
  const t = useT(), toast = useToast(), { lang } = useLang();
  const ref = item?.ref ?? null, act = actions.act;
  const [detail, setDetail] = useState<GalleryDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState({ name: "", code: "" });
  const [body, setBody] = useState("");
  const [who, setWho] = useState(person);
  const [sending, setSending] = useState(false);
  const current = useRef(ref);
  current.current = ref;

  const load = useCallback(async () => {
    if (!ref) return;
    setError(null);
    try { const d = await actions.open(ref); if (current.current === ref) { setDetail(d); onStage(ref, d.stage); } }
    catch (e) { if (current.current === ref) setError((e as Error).message); }
  }, [ref, actions, onStage]);
  useEffect(() => { setDetail(null); setBody(""); void load(); }, [load]);
  useEffect(() => { setInfo({ name: item?.customer_name ?? "", code: item?.customer_code ?? "" }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ref]);
  if (!item || !ref) return null;

  const changed = info.name.trim() !== (item.customer_name ?? "") || info.code.trim() !== (item.customer_code ?? "");
  const store = async (next: CardInfo) => {
    const r = await act!<{ before: CardInfo; info: CardInfo }>(ref, { info: { ...next, author: person } });
    onInfo(ref, r.info);
    if (current.current === ref) setInfo({ name: r.info.name ?? "", code: r.info.code ?? "" });
    return r.before;
  };
  const save = async () => {
    try {
      const before = await store(info);
      toast.undo(t("บันทึกชื่อแล้ว", "Name saved"), async () => { try { await store(before); toast.success(t("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); } }, { label: t("ย้อนกลับ", "Undo") });
    } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (id: string) => {
    try { await act!(ref, { remove: id }); toast.success(t("ลบข้อความแล้ว", "Message deleted")); await load(); } catch (e) { toast.error((e as Error).message); }
  };
  const post = async (kind: "comment" | "approve") => {
    const author = (person || who).trim();
    if (!author) { toast.warning(t("ใส่ชื่อคุณก่อนส่ง", "Please add your name first")); return; }
    setSending(true);
    try {
      const { id } = await act!<{ id: string }>(ref, { message: { kind, body, author } });
      onPerson(author); onMine(id); setBody("");
      await load();
      if (kind === "approve") toast.undo(t("อนุมัติแล้ว ทีมงานได้รับแจ้งแล้ว", "Approved. Our team has been notified."), () => remove(id), { label: t("ย้อนกลับ", "Undo"), ms: 10_000 });
    } catch (e) { toast.error((e as Error).message); } finally { setSending(false); }
  };
  const when = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const field = "mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-[16px] text-[#12395b] focus:border-[#12395b] focus:outline-none disabled:bg-slate-50";
  const stage = detail ? detail.stage : item.stage, due = detail ? detail.due : item.due;
  const photos = detail?.photos ?? item.photos;

  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="customer-gallery-set" defaultExpanded={false} zIndex={act ? undefined : 9100} hasUnsavedChanges={!!act && (changed || !!body.trim())} title={name}
      description={[item.customer_name ? item.name && t(item.name, item.name_en || item.name) : null, item.customer_code, t(`${item.total} รูป`, `${item.total} photos`), due && t(`นัดส่ง ${formatDue(due)}`, `Due ${formatDue(due)}`)].filter(Boolean).join(" · ")}>
      <div className="cg-set grid gap-6 text-[#12395b] md:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0 space-y-4">
          {stage && <div className="space-y-2"><ToneChip tone={stage.tone}>{t(stage.label, stage.label_en)}</ToneChip><StageSteps stage={stage} labels /></div>}
          {/* มือถือ = แถวเลื่อนข้าง จะได้เห็นช่องชื่อ/คุยงานโดยไม่ต้องเลื่อนผ่านรูปทั้งหมด */}
          <div className="flex snap-x gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-3 md:overflow-visible">
            {photos.map((p, i) => (
              <div key={p.id} className="relative w-[62%] shrink-0 snap-start md:w-auto">
                <button type="button" className="block w-full overflow-hidden rounded-md bg-slate-100" onClick={() => onPhoto(photos, i)} aria-label={t(`ดูรูปที่ ${i + 1}`, `View photo ${i + 1}`)}><img src={photoUrl(p, 360)} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" /></button>
                <button type="button" className="cg-heart small" aria-pressed={liked.has(p.id)} aria-label={t(`ถูกใจรูปที่ ${i + 1}`, `Like photo ${i + 1}`)} onClick={(e) => onLike(p.id, e.currentTarget)}>{liked.has(p.id) ? "♥" : "♡"}</button>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-6">
          <section aria-label={t("ชื่อรุ่นของคุณ", "Your model name")}>
            <h3 className="text-[16px] font-semibold">{t("ตั้งชื่อรุ่นของคุณเอง", "Give it your own name")}</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-[1.6fr_1fr]">
              <label className="text-[14px]">{t("ชื่อรุ่น", "Model name")}<input className={field} disabled={!act} maxLength={CARD_NAME_MAX} placeholder={item.name ? t(item.name, item.name_en || item.name) : name} value={info.name} onChange={(e) => setInfo((x) => ({ ...x, name: e.target.value }))} /></label>
              <label className="text-[14px]">{t("รหัสสินค้า", "Product code")}<input className={field} disabled={!act} maxLength={CARD_CODE_MAX} value={info.code} onChange={(e) => setInfo((x) => ({ ...x, code: e.target.value }))} /></label>
            </div>
            {act && <div className="mt-2 flex justify-end"><SaveButton onSave={save} disabled={!changed} className="!h-11 !bg-[#12395b]" /></div>}
          </section>
          <section aria-label={t("คุยกับทีมงาน", "Talk to our team")}>
            <h3 className="text-[16px] font-semibold">{t("คุยกับทีมงาน", "Talk to our team")}</h3>
            {error ? <ErrorState title={t("โหลดไม่สำเร็จ", "Couldn't load")} hint={error} onRetry={() => void load()} /> : !detail ? <LoadingState className="py-6" /> : <>
              {!detail.messages.length && <p className="mt-2 text-[14px] text-slate-500">{t("ยังไม่มีข้อความ ถามหรือบอกสิ่งที่อยากปรับได้เลย", "No messages yet. Ask us anything or tell us what to change.")}</p>}
              <ul className="mt-2 max-h-[46vh] space-y-2 overflow-y-auto">
                {detail.messages.map((m) => (
                  <li key={m.id} className={`rounded-lg px-3 py-2 text-[15px] ${m.who === "customer" ? "ml-6 bg-[#e8f0f7]" : "mr-6 bg-slate-100"}`}>
                    <div className="flex items-baseline gap-2 text-[13px] text-slate-500"><span className="font-medium text-[#12395b]">{m.who === "team" ? t("ทีมงาน", "Our team") : m.author ?? t("คุณ", "You")}</span><span>{when(m.at)}</span>
                      {act && m.deletable && mine.includes(m.id) && <button type="button" className="ml-auto min-h-[32px] px-1 text-[#b3261e] underline underline-offset-2" onClick={() => void remove(m.id)}>{t("ลบ", "Delete")}</button>}</div>
                    {m.kind === "approve" && <p className="font-semibold text-[#1b7a43]">{t("อนุมัติตัวอย่าง", "Approved the sample")}</p>}
                    {m.kind === "revise" && <p className="font-semibold">{t("ขอแก้", "Requested changes")}</p>}
                    {m.body && <p className="whitespace-pre-line break-words">{m.body}</p>}
                    {m.images.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{m.images.map((k) => <a key={k} href={r2ImageUrl(k, 1800) ?? "#"} target="_blank" rel="noopener noreferrer"><img src={r2ImageUrl(k, 200) ?? ""} alt={t("รูปแนบ", "Attached photo")} loading="lazy" className="h-20 w-20 rounded object-cover" /></a>)}</div>}
                  </li>
                ))}
              </ul>
              {act ? (
                <div className="mt-3 space-y-2">
                  {!person && <label className="block text-[14px]">{t("ชื่อของคุณ (ถามครั้งเดียว)", "Your name (we only ask once)")}<input className={field} maxLength={GALLERY_NAME_MAX} autoComplete="name" value={who} onChange={(e) => setWho(e.target.value)} /></label>}
                  <textarea aria-label={t("ข้อความถึงทีมงาน", "Message to our team")} rows={3} maxLength={CARD_MESSAGE_MAX} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("พิมพ์ข้อความ…", "Write a message…")} className={`${field} !h-auto py-2`} />
                  <div className="flex flex-wrap justify-end gap-2">
                    {detail.can_approve && <button type="button" disabled={sending} className="min-h-[44px] rounded-md bg-[#1b7a43] px-4 text-[15px] font-semibold text-white disabled:opacity-50" onClick={() => void post("approve")}>{t("อนุมัติตัวอย่างนี้", "Approve this sample")}</button>}
                    <button type="button" disabled={sending || !body.trim()} className="min-h-[44px] rounded-md bg-[#12395b] px-5 text-[15px] font-semibold text-white disabled:opacity-50" onClick={() => void post("comment")}>{sending ? t("กำลังส่ง…", "Sending…") : t("ส่ง", "Send")}</button>
                  </div>
                  <p className="text-[13px] text-slate-500">{t(`ลบข้อความที่เพิ่งส่งได้ภายใน ${MESSAGE_UNDO_MIN} นาที`, `You can delete a message within ${MESSAGE_UNDO_MIN} minutes.`)}</p>
                </div>
              ) : <p className="mt-3 text-[13px] text-slate-500">{t("ตัวอย่างสำหรับทีมงาน ยังส่งข้อความไม่ได้", "Staff preview, messaging is off")}</p>}
            </>}
          </section>
        </div>
      </div>
    </ERPModal>
  );
}
