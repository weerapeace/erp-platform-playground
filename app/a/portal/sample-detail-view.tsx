"use client";
// งานตัวอย่าง 1 ใบ (หน้าตาเดียว ใช้ทั้งพอร์ทัลลูกค้า app/a/portal/samples.tsx และลิงก์แชร์ app/portal/sample/[token])
// เจ้าของเลือก 2026-12-11: รูป + แถบขั้นตอน + ใบเสนอราคา (ดู/บันทึก PDF) + คอมเมนต์
//   ข้อ 1 ลูกค้าพิมพ์คอมเมนต์ · ข้อ 2 ปุ่มอนุมัติ/ขอแก้ (เฉพาะ "รอคุณตอบ") · ข้อ 3 แนบรูป · ข้อ 4 ลิงก์แชร์ = ส่ง actions ว่าง (ดูอย่างเดียว)
// แก้/ลบคอมเมนต์ของตัวเองได้ · ลบแล้วมีปุ่มย้อนกลับ (ผู้เรียกจัดการผ่าน toast.undo)
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { EmptyState } from "@/components/state-views";
import { ImageLightbox } from "@/components/image-lightbox";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { withImageWidth } from "@/lib/r2-image";
import {
  COMMENT_MAX_IMAGES, COMMENT_MAX_LEN, QUOTE_STATUS_LABEL, SAMPLE_STEPS, SAMPLE_STEPS_EN,
  type PortalCommentKind, type PortalSample, type PortalSampleComment, type PortalSampleDetail,
} from "@/lib/customer-portal/samples-shared";

export type SampleActions = {
  add: (kind: PortalCommentKind, text: string, files: File[]) => Promise<void>;
  edit: (commentId: string, text: string) => Promise<void>;
  remove: (commentId: string) => Promise<void>;
};

export const fmtSampleDate = (iso: string | null, lang: "th" | "en" = "th") => {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
};

const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function SampleSteps({ step }: { step: number }) {
  const t = useT();
  const names = SAMPLE_STEPS.map((s, i) => t(s, SAMPLE_STEPS_EN[i]));
  return (
    <div className="mt-2" aria-label={t(`ขั้นที่ ${step} จาก ${names.length}: ${names[step - 1] ?? ""}`, `Step ${step} of ${names.length}: ${names[step - 1] ?? ""}`)}>
      <div className="flex gap-1">
        {names.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-sky-500" : "bg-slate-200"}`} />)}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        {names.map((s, i) => <span key={s} className={i === step - 1 ? "text-sky-700 font-medium" : ""}>{s}</span>)}
      </div>
    </div>
  );
}

export function SampleDateLine({ s }: { s: Pick<PortalSample, "appointment_date"> }) {
  const t = useT();
  const d = fmtSampleDate(s.appointment_date, t("th", "en") as "th" | "en");
  return (
    <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
      <Icon name="calendar" size={13} /> {d ? t(`นัดส่ง ${d}`, `Due ${d}`) : t("ยังไม่ได้นัดวัน", "No date yet")}
    </div>
  );
}

/** ดูใบเสนอราคา — ฝัง HTML ใบพิมพ์กลางในป๊อป + ปุ่มพิมพ์/บันทึก PDF + เปิดหน้าใหม่ */
function QuoteViewer({ doc, onClose }: { doc: { html: string; file_name: string; title: string } | null; onClose: () => void }) {
  const t = useT();
  const frame = useRef<HTMLIFrameElement>(null);
  const openNew = () => {
    if (!doc) return;
    const url = URL.createObjectURL(new Blob([doc.html], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  return (
    <ERPModal open={!!doc} onClose={onClose} title={doc?.title ?? ""} size="xl" storageKey="portal-quote-viewer"
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={openNew} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50">
            <Icon name="external-link" size={14} /> {t("เปิดหน้าใหม่", "Open in new tab")}
          </button>
          <button type="button" onClick={() => frame.current?.contentWindow?.print()} className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-700">
            <Icon name="file-type-pdf" size={14} /> {t("พิมพ์ / บันทึก PDF", "Print / save PDF")}
          </button>
        </div>
      )}>
      {doc && <iframe ref={frame} title={doc.title} srcDoc={doc.html} className="h-[70vh] w-full rounded-lg border border-slate-200 bg-white" />}
    </ERPModal>
  );
}

function CommentItem({ c, actions, onImage }: { c: PortalSampleComment; actions?: SampleActions; onImage: (urls: string[], i: number) => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.body);
  const [busy, setBusy] = useState(false);
  const [askDel, setAskDel] = useState(false);
  const mine = c.mine && !!actions;
  const who = c.who === "customer" ? (c.mine ? t("คุณ", "You") : c.name || t("ลูกค้า", "Customer")) : t("บันทึกโดยทีม ISG", "Noted by ISG team");
  const kindChip = c.kind === "approve" ? <ToneChip tone="success" size="xs">{t("อนุมัติ", "Approved")}</ToneChip>
    : c.kind === "revise" ? <ToneChip tone="warning" size="xs">{t("ขอแก้", "Revision")}</ToneChip> : null;
  const save = async () => {
    if (!actions) return;
    setBusy(true);
    try { await actions.edit(c.id, text); setEditing(false); } finally { setBusy(false); }
  };
  return (
    <div className={`rounded-xl border p-2.5 text-sm ${c.who === "customer" ? "border-sky-100 bg-sky-50/40" : "border-slate-200 bg-white"}`}>
      <div className="flex items-center gap-1.5 text-xs text-slate-500">
        <b className="font-medium text-slate-700">{who}</b><span>· {fmtSampleDate(c.date, t("th", "en") as "th" | "en")}</span>{kindChip}
        {mine && !editing && (
          <span className="ml-auto flex gap-1">
            <button type="button" onClick={() => { setText(c.body); setEditing(true); }} className="rounded p-1 hover:bg-slate-100" aria-label={t("แก้คอมเมนต์", "Edit comment")}><Icon name="pencil" size={13} /></button>
            <button type="button" onClick={() => setAskDel(true)} className="rounded p-1 text-red-500 hover:bg-red-50" aria-label={t("ลบคอมเมนต์", "Delete comment")}><Icon name="trash" size={13} /></button>
          </span>
        )}
      </div>
      {editing ? (
        <div className="mt-1.5 space-y-1.5">
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={COMMENT_MAX_LEN} rows={3} className="w-full rounded-lg border border-slate-200 p-2 text-sm" />
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg px-2.5 py-1 text-xs hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-sky-600 px-2.5 py-1 text-xs text-white">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
          </div>
        </div>
      ) : (c.body && <div className="mt-1 whitespace-pre-wrap text-slate-700">{c.body}</div>)}
      {c.images.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {c.images.map((u, i) => (
            <button key={u + i} type="button" onClick={() => onImage(c.images, i)} className="h-14 w-14 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={withImageWidth(u, 160) ?? u} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <ConfirmDialog open={askDel} onClose={() => setAskDel(false)} variant="danger"
        title={t("ลบคอมเมนต์นี้?", "Delete this comment?")} message={t("ลบแล้วกดย้อนกลับได้ทันที", "You can undo right after deleting")}
        confirmText={t("ลบ", "Delete")} cancelText={t("ยกเลิก", "Cancel")}
        onConfirm={() => { setAskDel(false); void actions?.remove(c.id); }} />
    </div>
  );
}

function CommentComposer({ s, actions }: { s: PortalSampleDetail; actions: SampleActions }) {
  const t = useT();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<PortalCommentKind>("comment");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [askApprove, setAskApprove] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const send = async (kind: PortalCommentKind) => {
    if (kind === "comment" && !text.trim() && !files.length) { setErr(t("พิมพ์ข้อความหรือแนบรูปก่อนส่ง", "Type a message or attach a photo first")); return; }
    if (kind === "revise" && !text.trim() && !files.length) { setErr(t("บอกทีมงานหน่อยว่าอยากให้แก้ตรงไหน", "Tell the team what to change")); box.current?.focus(); return; }
    setBusy(true); setErr("");
    try { await actions.add(kind, text, files); setText(""); setFiles([]); setMode("comment"); }
    catch (e) { setErr(e instanceof Error ? e.message : t("ส่งไม่สำเร็จ", "Couldn't send")); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-2">
      {s.can_respond && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
          <div className="text-xs text-amber-800">{t("งานนี้รอคุณตอบ — อนุมัติ หรือบอกจุดที่อยากให้แก้", "This sample is waiting for you — approve it or tell us what to change")}</div>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => setAskApprove(true)} className="flex-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
              <Icon name="check" size={15} /> {t("อนุมัติตัวอย่างนี้", "Approve this sample")}
            </button>
            <button type="button" disabled={busy} onClick={() => { setMode("revise"); box.current?.focus(); }} className={`flex-1 rounded-lg border px-3 py-2 text-sm ${mode === "revise" ? "border-amber-400 bg-amber-100 text-amber-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
              <Icon name="pencil" size={15} /> {t("ขอแก้", "Request changes")}
            </button>
          </div>
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-white p-2">
        {mode === "revise" && <div className="mb-1 text-xs text-amber-700">{t("พิมพ์จุดที่อยากให้แก้ แล้วกดส่งขอแก้", "Describe the changes, then send")}</div>}
        <textarea ref={box} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} maxLength={COMMENT_MAX_LEN} rows={2}
          placeholder={mode === "revise" ? t("เช่น ขอสีเข้มขึ้น หูยาวขึ้น 2 ซม.", "e.g. darker colour, handle 2 cm longer") : t("พิมพ์ความเห็นถึงทีมงาน", "Write a comment to the team")}
          className="w-full resize-y rounded-lg border-0 p-1.5 text-sm focus:outline-none" />
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1 pb-1">
            {files.map((f, i) => (
              <span key={f.name + i} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                <Icon name="photo" size={12} />{f.name.slice(0, 18)}
                <button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} aria-label={t("เอารูปออก", "Remove photo")}><Icon name="x" size={11} /></button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2 border-t border-slate-100 pt-1.5">
          <button type="button" onClick={() => fileRef.current?.click()} disabled={files.length >= COMMENT_MAX_IMAGES} className="rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-slate-100">
            <Icon name="photo-plus" size={14} /> {t(`แนบรูป (${files.length}/${COMMENT_MAX_IMAGES})`, `Photos (${files.length}/${COMMENT_MAX_IMAGES})`)}
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
            onChange={(e) => { const add = Array.from(e.target.files ?? []); e.target.value = ""; setFiles((x) => [...x, ...add].slice(0, COMMENT_MAX_IMAGES)); }} />
          {mode === "revise" && <button type="button" onClick={() => setMode("comment")} className="text-xs text-slate-500 hover:underline">{t("ยกเลิกขอแก้", "Cancel request")}</button>}
          <button type="button" disabled={busy} onClick={() => void send(mode)} className={`ml-auto rounded-lg px-3 py-1.5 text-sm text-white ${mode === "revise" ? "bg-amber-600 hover:bg-amber-700" : "bg-sky-600 hover:bg-sky-700"}`}>
            {busy ? t("กำลังส่ง…", "Sending…") : mode === "revise" ? t("ส่งขอแก้", "Send request") : t("ส่ง", "Send")}
          </button>
        </div>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <ConfirmDialog open={askApprove} onClose={() => setAskApprove(false)}
        title={t("อนุมัติตัวอย่างนี้?", "Approve this sample?")}
        message={t("ทีมงานจะได้รับแจ้งและเตรียมผลิตต่อ ถ้ามีอะไรเพิ่ม พิมพ์ในช่องคอมเมนต์ก่อนกดได้", "The team will be notified to prepare production. Add a note in the comment box first if needed.")}
        confirmText={t("อนุมัติ", "Approve")} cancelText={t("ยกเลิก", "Cancel")}
        onConfirm={() => { setAskApprove(false); void send("approve"); }} />
    </div>
  );
}

export function SampleDetailView({ s, multiBrand, onViewQuote, actions }: {
  s: PortalSampleDetail;
  multiBrand: boolean;
  onViewQuote: (quoteId: string) => Promise<{ html: string; file_name: string }>;
  /** ไม่ส่ง = ดูอย่างเดียว (ลิงก์แชร์ / พนักงานดูแทน) */
  actions?: SampleActions;
}) {
  const t = useT();
  const [lb, setLb] = useState<{ urls: string[]; i: number } | null>(null);
  const [quote, setQuote] = useState<{ html: string; file_name: string; title: string } | null>(null);
  const [quoteBusy, setQuoteBusy] = useState<string | null>(null);
  const [quoteErr, setQuoteErr] = useState("");
  const lang = t("th", "en") as "th" | "en";

  const openQuote = async (id: string, no: string) => {
    setQuoteBusy(id); setQuoteErr("");
    try { const r = await onViewQuote(id); setQuote({ ...r, title: t(`ใบเสนอราคา ${no}`, `Quotation ${no}`) }); }
    catch (e) { setQuoteErr(e instanceof Error ? e.message : t("เปิดใบเสนอราคาไม่ได้", "Couldn't open quotation")); }
    finally { setQuoteBusy(null); }
  };

  return (
    <div className="space-y-3 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:gap-4 md:space-y-0">
      <div className="space-y-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="font-semibold text-slate-800">{s.name || s.code}</div>
          <div className="text-[11px] text-slate-400">{s.code}{multiBrand && s.brand_name ? ` · ${s.brand_name}` : ""}</div>
          <div className="mt-1"><ToneChip tone={s.tone} size="xs">{t(s.stage_label, s.stage_label_en || s.stage_label)}</ToneChip></div>
          <SampleDateLine s={s} />
          <SampleSteps step={s.step} />
        </div>
        {s.images.length === 0
          ? <EmptyState icon={<Icon name="photo" size={28} />} title={t("ยังไม่มีรูปในงานนี้", "No photos yet")} hint={t("เมื่อทีมแนบรูปงานออกแบบแล้ว จะขึ้นที่นี่", "Design photos will appear here once the team adds them")} />
          : (
            <div className="grid grid-cols-3 gap-2 md:grid-cols-4">
              {s.images.map((u, i) => (
                <button key={u + i} type="button" onClick={() => setLb({ urls: s.images, i })} className="aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={withImageWidth(u, 400) ?? u} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
      </div>

      <div className="space-y-3">
        <section>
          <h3 className="mb-1.5 flex items-center gap-1 text-sm font-semibold text-slate-700"><Icon name="file-invoice" size={15} /> {t("ใบเสนอราคา", "Quotation")}</h3>
          {s.quotes.length === 0
            ? <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-400">{t("ยังไม่มีใบเสนอราคาสำหรับงานนี้", "No quotation for this sample yet")}</p>
            : (
              <div className="space-y-1.5">
                {s.quotes.map((q) => {
                  const st = QUOTE_STATUS_LABEL[q.status];
                  return (
                    <div key={q.id} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-800">{q.quote_number}</div>
                        <div className="text-[11px] text-slate-500">
                          {fmtSampleDate(q.quote_date, lang)}{st ? ` · ${t(st.th, st.en)}` : ""} · {t("รวม", "Total")} {money(q.grand_total)} ฿
                        </div>
                      </div>
                      <button type="button" disabled={quoteBusy === q.id} onClick={() => void openQuote(q.id, q.quote_number)} className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50">
                        <Icon name="file-type-pdf" size={14} /> {quoteBusy === q.id ? t("กำลังเปิด…", "Opening…") : t("ดู / PDF", "View / PDF")}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          {quoteErr && <p className="mt-1 text-xs text-red-600">{quoteErr}</p>}
        </section>

        <section>
          <h3 className="mb-1.5 flex items-center gap-1 text-sm font-semibold text-slate-700"><Icon name="message" size={15} /> {t(`คอมเมนต์ (${s.comments.length})`, `Comments (${s.comments.length})`)}</h3>
          <div className="space-y-1.5">
            {s.comments.length === 0 && <p className="text-xs text-slate-400">{t("ยังไม่มีคอมเมนต์", "No comments yet")}</p>}
            {s.comments.map((c) => <CommentItem key={c.id} c={c} actions={actions} onImage={(urls, i) => setLb({ urls, i })} />)}
          </div>
          {actions && s.can_comment && <div className="mt-2"><CommentComposer s={s} actions={actions} /></div>}
        </section>
      </div>

      <ImageLightbox images={(lb?.urls ?? []).map((u) => ({ url: u, thumbUrl: withImageWidth(u, 160) }))} index={lb ? lb.i : -1}
        onClose={() => setLb(null)} onIndex={(i) => setLb((x) => (x ? { ...x, i } : x))} thumbnails={(lb?.urls.length ?? 0) > 1} />
      <QuoteViewer doc={quote} onClose={() => setQuote(null)} />
    </div>
  );
}
