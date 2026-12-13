"use client";
// ============================================================
// แท็บ "การ์ด" ของหน้าทำตัวอย่างให้ลูกค้า (/order-ops/customer-preview)
// - แม่แบบการ์ดชุดเดียวกับหน้าเขียนการ์ด (/api/order-gift-cards?view=templates) · แบรนด์ที่เลือกขึ้นก่อน
// - ข้อความ + ข้อความลัด (ของกลาง CardPhrasePicker) + ถึง/จาก (ถ้าแม่แบบมีช่อง)
// - บันทึก/คัดลอกรูป PNG = หน้าตาเดียวกับตอนพิมพ์ (lib/gift-card-png) · ไม่บันทึกการ์ดลงฐานข้อมูล
// ============================================================
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { LoadingState, ErrorState } from "@/components/state-views";
import { CardPreview, useCardFonts, type UploadedFont } from "@/components/card-designer/preview";
import { acceptsMessage, faceDoc, fillTexts, foldLine, groupTemplates, hasRole, isFolded, type CardDoc } from "@/lib/gift-card-design";
import { copyBlobToClipboard, downloadBlob } from "@/lib/image-clipboard";
import { imageFileName } from "@/lib/html-to-png";
import type { PreviewCard } from "@/lib/customer-preview";
import { CardPhrasePicker } from "../card-phrase-picker";
import { inputCls, opsJson, type OptionRow } from "../shared";

type Tpl = { id: string; name: string; brand_id: string | null; doc: CardDoc; is_default: boolean; builtin: boolean; group?: string | null; sort_order?: number; replaces_builtin?: string | null };
const NO_GROUP = "ไม่มีกลุ่ม";

export function CardTab({ value, onChange, brandId, options, customerName, fileName, onExported }: {
  value: PreviewCard;
  onChange: (patch: Partial<PreviewCard>) => void;
  brandId: string | null;
  options: OptionRow[];
  customerName: string;
  fileName: string;
  onExported: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<Tpl[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fonts, setFonts] = useState<UploadedFont[]>([]);
  const [busy, setBusy] = useState<"" | "save" | "copy">("");
  useCardFonts(fonts);

  const load = () => {
    setErr(null);
    Promise.all([
      opsJson<{ templates: Tpl[] }>("/api/order-gift-cards?view=templates"),
      opsJson<{ fonts: UploadedFont[] }>("/api/order-gift-cards?view=fonts").catch(() => ({ fonts: [] as UploadedFont[] })),
    ]).then(([a, b]) => { setList(a.templates ?? []); setFonts(b.fonts ?? []); }).catch((e: Error) => setErr(e.message));
  };
  useEffect(load, []);

  // แบรนด์ที่เลือกขึ้นก่อน → ไม่ผูกแบรนด์ → แบรนด์อื่น
  const templates = useMemo(() => {
    const all = list ?? [];
    return [...all.filter((x) => brandId && x.brand_id === brandId), ...all.filter((x) => !x.brand_id), ...all.filter((x) => x.brand_id && x.brand_id !== brandId)];
  }, [list, brandId]);
  const tpl = templates.find((x) => x.id === value.templateId)
    ?? templates.find((x) => x.is_default && brandId && x.brand_id === brandId)
    ?? templates.find((x) => x.is_default && !x.brand_id) ?? templates.find((x) => x.builtin) ?? templates[0] ?? null;
  // ยังไม่ได้เลือกแม่แบบ / แม่แบบที่จำไว้ถูกลบ → จำตัวที่ใช้อยู่
  useEffect(() => { if (tpl && tpl.id !== value.templateId) onChange({ templateId: tpl.id }); }, [tpl?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const doc = useMemo(() => (tpl ? fillTexts(tpl.doc, { message: value.message, to: value.to, from: value.from }) : null), [tpl, value.message, value.to, value.from]);

  const run = async (kind: "save" | "copy") => {
    if (!doc) return;
    setBusy(kind);
    try {
      const { cardToPngBlob } = await import("@/lib/gift-card-png");
      if (kind === "save") { downloadBlob(await cardToPngBlob(doc), imageFileName(fileName, "png")); toast.success(t("บันทึกรูปการ์ดแล้ว — ดูในโฟลเดอร์ดาวน์โหลด", "Card image saved — check your Downloads folder")); }
      else { await copyBlobToClipboard(cardToPngBlob(doc)); toast.success(t("คัดลอกรูปการ์ดแล้ว — วางในแชทลูกค้าได้เลย", "Card image copied — paste it into the chat")); }
      onExported();
    } catch (e) { toast.error((e as Error).message || t("สร้างรูปไม่สำเร็จ (ลองใช้ Chrome/Edge)", "Couldn't create the image (try Chrome/Edge)")); }
    finally { setBusy(""); }
  };

  if (err) return <ErrorState title={t("โหลดแม่แบบการ์ดไม่สำเร็จ", "Couldn't load card templates")} hint={err} onRetry={load} />;
  if (!list) return <LoadingState label={t("กำลังโหลดแม่แบบการ์ด…", "Loading card templates…")} />;
  if (!tpl || !doc) return <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">{t("ยังไม่มีแม่แบบการ์ด — สร้างได้ที่ คำสั่งพิเศษ & การ์ด › ตั้งค่า", "No card templates yet — create one in Special orders & cards › Settings")}</div>;

  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      {/* ซ้าย: ข้อความ + แม่แบบ */}
      <div className="order-2 min-w-0 space-y-3 lg:order-1">
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          {acceptsMessage(tpl.doc) ? (
            <>
              <label className="text-xs font-medium text-slate-500" htmlFor="pv-card-msg">{t("ข้อความในการ์ด", "Card message")}</label>
              <textarea id="pv-card-msg" value={value.message} onChange={(e) => onChange({ message: e.target.value })} rows={4} className={inputCls}
                placeholder={t("พิมพ์ข้อความที่ลูกค้าอยากได้ หรือกดข้อความลัดด้านล่าง", "Type the customer's message, or tap a shortcut below")} />
              <CardPhrasePicker options={options} message={value.message} onMessage={(v) => onChange({ message: v })} customerName={customerName || null} />
            </>
          ) : <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{t("แม่แบบนี้มีข้อความพิมพ์มาในตัว (ไม่มีช่องกรอก)", "This template has fixed printed text (no message box)")}</p>}
          {(hasRole(tpl.doc, "to") || hasRole(tpl.doc, "from")) && (
            <div className="grid gap-2 sm:grid-cols-2">
              {hasRole(tpl.doc, "to") && <label className="text-xs text-slate-500">{t("ถึง", "To")}<input value={value.to} onChange={(e) => onChange({ to: e.target.value })} className={`${inputCls} mt-1`} /></label>}
              {hasRole(tpl.doc, "from") && <label className="text-xs text-slate-500">{t("จาก", "From")}<input value={value.from} onChange={(e) => onChange({ from: e.target.value })} className={`${inputCls} mt-1`} /></label>}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 text-xs font-medium text-slate-500">{t("แม่แบบ", "Template")}</div>
          <div className="space-y-3">
            {groupTemplates(templates.filter((x) => !x.builtin), templates.filter((x) => x.builtin)).map(({ group, items }) => (
              <div key={group}>
                <div className="mb-1 text-[11px] font-medium text-slate-500">{group === NO_GROUP ? t("ไม่มีกลุ่ม", "No group") : group}</div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                  {items.map((x) => (
                    <button key={x.id} type="button" onClick={() => onChange({ templateId: x.id })} aria-pressed={x.id === tpl.id}
                      className={`rounded-lg border p-1.5 text-left ${x.id === tpl.id ? "border-violet-400 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`}>
                      <CardPreview doc={faceDoc(fillTexts(x.doc, { message: value.message || t("ข้อความ", "Message") }), "out")} maxHeight={64} fold={foldLine(x.doc)} />
                      <div className="mt-1 truncate text-[11px] text-slate-600">{x.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* ขวา: ตัวอย่างการ์ด */}
      <div className="order-1 min-w-0 lg:order-2">
        <div className="rounded-xl bg-slate-100 p-3 lg:sticky lg:top-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-700">{t("ตัวอย่างการ์ด", "Card preview")}</span>
            <span className="flex-1" />
            <button type="button" onClick={() => void run("save")} disabled={!!busy} className={btn}><Icon name="download" className="h-4 w-4" />{busy === "save" ? t("กำลังทำรูป…", "Making…") : t("บันทึกรูป", "Save image")}</button>
            <button type="button" onClick={() => void run("copy")} disabled={!!busy} className={btn}><Icon name="copy" className="h-4 w-4" />{busy === "copy" ? t("กำลังคัดลอก…", "Copying…") : t("คัดลอกรูป", "Copy image")}</button>
          </div>
          {isFolded(doc) ? (
            <div className="space-y-3">
              <div><div className="mb-1 text-[11px] font-medium text-slate-500">{t("ด้านนอก (หลัง + ปกหน้า)", "Outside (back + front cover)")}</div><CardPreview doc={faceDoc(doc, "out")} maxHeight={220} fold={foldLine(doc)} /></div>
              <div><div className="mb-1 text-[11px] font-medium text-slate-500">{t("ด้านใน (ข้อความจากลูกค้า)", "Inside (customer message)")}</div><CardPreview doc={faceDoc(doc, "in")} maxHeight={220} fold={foldLine(doc)} /></div>
            </div>
          ) : <CardPreview doc={doc} maxHeight={420} />}
          <div className="mt-2 text-center text-[11px] text-slate-500">{t(`ขนาดจริง ${doc.w / 10} × ${doc.h / 10} ซม. · หน้าตาตอนพิมพ์`, `Actual size ${doc.w / 10} × ${doc.h / 10} cm · as it will print`)}</div>
        </div>
      </div>
    </div>
  );
}
