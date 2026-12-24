"use client";
// ============================================================
// แท็บ "การ์ด" ของหน้าทำตัวอย่างให้ลูกค้า (/order-ops/customer-preview)
// - แม่แบบการ์ดชุดเดียวกับหน้าเขียนการ์ด (/api/order-gift-cards?view=templates) · แบรนด์ที่เลือกขึ้นก่อน
// - ข้อความ + ข้อความลัด (ของกลาง CardPhrasePicker) + ถึง/จาก (ถ้าแม่แบบมีช่อง)
// - บันทึก/คัดลอกรูป PNG = หน้าตาเดียวกับตอนพิมพ์ (lib/gift-card-png) · ไม่บันทึกการ์ดลงฐานข้อมูล
// - 2026-12-14 (เจ้าของเลือกข้อเสนอ 1-4): ป้าย กรอกได้/สำเร็จรูป ทุกแม่แบบ + ตัวกรอง · เตือนเมื่อเลือกสำเร็จรูปแต่มีข้อความค้าง
//   ป๊อปตั้งค่าการ์ด (card-settings.tsx · สิทธิ์ order_ops.manage) เปิดจากปุ่มมุมบน / ฟันเฟืองข้อความสำเร็จรูป / ฟันเฟืองแม่แบบ
//   แก้แม่แบบ = ป๊อปในหน้านี้ (EmbedModal · ไม่เด้งออกไป Chrome ตอนใช้แอปที่ติดตั้ง) → ปิดป๊อปแล้วโหลดรายการใหม่ให้เอง
// - 2026-12-17: แถบฟอนต์ข้อความ (ของกลาง CardFontBar) + ขนาดตัวอักษร — เก็บใน PreviewCard.font / scale ไม่แก้แม่แบบ
// - 2026-12-17 (บั๊กเจ้าของเจอ): การ์ดสำเร็จรูป (ไม่มีช่องข้อความลูกค้า) ห้ามใส่ข้อความที่พิมพ์ — เดิม fillTexts เพิ่มช่องข้อความกลางการ์ดให้เอง
//   ข้อความเลยไปโผล่ทับการ์ดสำเร็จรูป ทั้งตัวอย่าง · รูปที่บันทึก/คัดลอก · รูปย่อแม่แบบ (ข้อความยังเก็บไว้ในกล่อง สลับกลับไปแม่แบบกรอกได้ก็กลับมา)
// ============================================================
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { LoadingState, ErrorState } from "@/components/state-views";
import { CardPreview, useCardFonts, type UploadedFont } from "@/components/card-designer/preview";
import { CardFitNote, fitDoc, useFitTick } from "@/components/card-designer/fit";
import { messageBaseSize } from "@/lib/gift-card-fit";
import { CardFontBar } from "@/components/card-designer/font-bar";
import { acceptsMessage, faceDoc, fillTemplate, fillTexts, foldLine, groupTemplates, hasRole, isFolded, roleLook, stepRoleScale, TEMPLATE_FILL_LABEL, withRoleLook, type CardDoc } from "@/lib/gift-card-design";
import { copyBlobToClipboard, downloadBlob } from "@/lib/image-clipboard";
import { imageFileName } from "@/lib/html-to-png";
import type { PreviewCard } from "@/lib/customer-preview";
import { CardPhrasePicker } from "../card-phrase-picker";
import { inputCls, opsJson, type OptionRow } from "../shared";
import type { CardSettingsTab } from "./card-settings";

// ป๊อปตั้งค่า (ดึงตัวจัดการแม่แบบ + ตัวออกแบบ) โหลดเมื่อกดเปิดเท่านั้น
const CardSettingsModal = dynamic(() => import("./card-settings").then((m) => m.CardSettingsModal), { ssr: false });

type Tpl = { id: string; name: string; brand_id: string | null; doc: CardDoc; is_default: boolean; builtin: boolean; group?: string | null; sort_order?: number; replaces_builtin?: string | null };
const NO_GROUP = "ไม่มีกลุ่ม";

export function CardTab({ value, onChange, brandId, options, customerName, fileName, onExported, settings = null, onSettings, onOptionsChanged }: {
  value: PreviewCard;
  onChange: (patch: Partial<PreviewCard>) => void;
  brandId: string | null;
  options: OptionRow[];
  customerName: string;
  fileName: string;
  onExported: () => void;
  /** ป๊อปตั้งค่าที่เปิดอยู่ (null = ปิด) — หน้าแม่คุมเพราะปุ่ม "ตั้งค่าการ์ด" อยู่แถวแท็บ */
  settings?: CardSettingsTab | null;
  /** ส่งมาเฉพาะคนที่มีสิทธิ์ order_ops.manage — ไม่ส่ง = ไม่มีปุ่มตั้งค่า */
  onSettings?: (tab: CardSettingsTab | null) => void;
  onOptionsChanged: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<Tpl[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fonts, setFonts] = useState<UploadedFont[]>([]);
  const [busy, setBusy] = useState<"" | "save" | "copy">("");
  const [kind, setKind] = useState<"" | "fill" | "fixed">("");
  const [setKey, setSetKey] = useState(0);
  const thumbMsg = useDeferredValue(value.message);   // รูปแม่แบบเล็กตามหลังได้ → พิมพ์ข้อความไม่หน่วง
  const touched = useRef(false);   // เคยเปิดป๊อปตั้งค่า = กลับมาที่หน้านี้แล้วโหลดแม่แบบใหม่ (แก้ในแท็บใหม่)
  useCardFonts(fonts);
  const fontTick = useFitTick();

  const load = useCallback(() => {
    setErr(null);
    Promise.all([
      opsJson<{ templates: Tpl[] }>("/api/order-gift-cards?view=templates"),
      opsJson<{ fonts: UploadedFont[] }>("/api/order-gift-cards?view=fonts").catch(() => ({ fonts: [] as UploadedFont[] })),
    ]).then(([a, b]) => { setList(a.templates ?? []); setFonts(b.fonts ?? []); }).catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  useEffect(() => { if (settings) touched.current = true; }, [settings]);
  useEffect(() => {
    const back = () => { if (!touched.current || document.visibilityState !== "visible") return; load(); setSetKey((k) => k + 1); };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, [load]);
  const openSettings = onSettings ? (tab: CardSettingsTab) => onSettings(tab) : undefined;
  const settingsModal = settings && onSettings ? (
    <CardSettingsModal tab={settings} onTab={onSettings} onClose={() => onSettings(null)} options={options} onOptionsChanged={onOptionsChanged}
      reloadKey={setKey} onTemplatesChanged={load} />
  ) : null;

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

  // สำเร็จรูป = ไม่ส่งข้อความ (ถึง/จาก ใส่ได้เฉพาะแม่แบบที่มีช่องนั้นอยู่แล้ว) · ฟอนต์/ขนาดที่เลือกใช้กับแม่แบบกรอกได้เท่านั้น (สำเร็จรูปไม่มีแถบฟอนต์ให้แก้)
  // ขนาด 100% = ย่อให้พอดีช่องเอง (แบบ A 2026-12-24) · ปรับ A-/A+ เอง = ใช้ตามนั้น เตือนอย่างเดียว
  const doc = useMemo(() => {
    if (!tpl) return null;
    if (!acceptsMessage(tpl.doc)) return fillTexts(tpl.doc, { to: value.to, from: value.from });
    const d = withRoleLook(fillTexts(tpl.doc, { message: value.message, to: value.to, from: value.from }), { font: value.font, scale: value.scale });
    return (value.scale ?? 1) === 1 ? fitDoc(d) : d;
  }, [tpl, value.message, value.to, value.from, value.font, value.scale, fontTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownScale = tpl && doc ? Math.round(((roleLook(doc)?.size ?? 1) / (messageBaseSize(tpl.doc) ?? roleLook(doc)?.size ?? 1)) * 100) / 100 : 1;
  const tplFont = useMemo(() => (tpl && acceptsMessage(tpl.doc) ? roleLook(fillTexts(tpl.doc, { message: value.message || " " }))?.font ?? null : null), [tpl, value.message]);
  const curFont = value.font || tplFont;
  const setFont = (f: string) => {
    const prev = value.font ?? "";
    const next = f === tplFont ? "" : f;
    if (next === prev) return;
    onChange({ font: next });
    toast.undo(t("เปลี่ยนฟอนต์ข้อความแล้ว", "Message font changed"), () => onChange({ font: prev }), { label: t("ย้อนกลับ", "Undo") });
  };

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

  if (err) return <>{settingsModal}<ErrorState title={t("โหลดแม่แบบการ์ดไม่สำเร็จ", "Couldn't load card templates")} hint={err} onRetry={load} /></>;
  if (!list) return <LoadingState label={t("กำลังโหลดแม่แบบการ์ด…", "Loading card templates…")} />;
  if (!tpl || !doc) return (
    <>
      {settingsModal}
      <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
        {t("ยังไม่มีแม่แบบการ์ด", "No card templates yet")}
        {openSettings
          ? <button type="button" onClick={() => openSettings("templates")} className="ml-2 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:settings" className="h-3.5 w-3.5" />{t("สร้างแม่แบบ", "Create a template")}</button>
          : t(" — ขอคนที่มีสิทธิ์จัดการสร้างได้ที่ คำสั่งพิเศษ & การ์ด › ตั้งค่า", " — ask a manager to create one in Special orders & cards › Settings")}
      </div>
    </>
  );

  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const gearBtn = "inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-600 hover:bg-slate-50";
  const fillable = acceptsMessage(tpl.doc);
  const passKind = (x: Tpl) => (kind === "fill" ? acceptsMessage(x.doc) : kind === "fixed" ? !acceptsMessage(x.doc) : true);
  const shownGroups = groupTemplates(templates.filter((x) => !x.builtin), templates.filter((x) => x.builtin))
    .map(({ group, items }) => ({ group, items: items.filter(passKind) })).filter((g) => g.items.length);
  return (
    <>
    {settingsModal}
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      {/* ซ้าย: ข้อความ + แม่แบบ */}
      <div className="order-2 min-w-0 space-y-3 lg:order-1">
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          {fillable ? (
            <>
              <label className="text-xs font-medium text-slate-500" htmlFor="pv-card-msg">{t("ข้อความในการ์ด", "Card message")}</label>
              <textarea id="pv-card-msg" value={value.message} onChange={(e) => onChange({ message: e.target.value })} rows={4} className={inputCls}
                placeholder={t("พิมพ์ข้อความที่ลูกค้าอยากได้ หรือกดข้อความลัดด้านล่าง", "Type the customer's message, or tap a shortcut below")} />
              <CardPhrasePicker options={options} message={value.message} onMessage={(v) => onChange({ message: v })} customerName={customerName || null}
                onSettings={openSettings ? () => openSettings("phrases") : undefined} />
            </>
          ) : value.message.trim() ? (
            // ข้อเสนอ 3: เลือกการ์ดสำเร็จรูปแต่ยังมีข้อความค้าง → บอกชัดว่าไม่ขึ้นบนการ์ด (ข้อความยังเก็บไว้ สลับกลับไปแม่แบบกรอกได้ก็กลับมา)
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
              <Icon value="i:lock" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0">
                {t("แม่แบบนี้เป็นการ์ดสำเร็จรูป (พิมพ์ข้อความมาแล้ว) — ข้อความที่พิมพ์ไว้จะไม่ขึ้นบนการ์ดนี้:", "This is a pre-printed card — the message you typed won't appear on it:")}{" "}
                <b className="break-words font-medium">“{value.message.trim().length > 60 ? `${value.message.trim().slice(0, 60)}…` : value.message.trim()}”</b>
                <span className="block text-amber-800/80">{t("ข้อความยังเก็บไว้ · เลือกแม่แบบที่ \"กรอกได้\" ถ้าจะใช้ข้อความนี้", "The message is kept · pick a \"Fillable\" template to use it")}</span>
              </span>
            </div>
          ) : <p className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500"><Icon value="i:lock" className="h-3.5 w-3.5" />{t("การ์ดสำเร็จรูป — ข้อความพิมพ์มาในตัว (ไม่มีช่องกรอก)", "Pre-printed card — the text is printed in (no message box)")}</p>}
          {fillable && (
            <CardFontBar font={curFont} templateFont={tplFont} text={value.message} uploaded={fonts} onFont={setFont}
              scale={shownScale} onSize={(dir) => onChange({ scale: stepRoleScale(shownScale, dir) })} />
          )}
          {(hasRole(tpl.doc, "to") || hasRole(tpl.doc, "from")) && (
            <div className="grid gap-2 sm:grid-cols-2">
              {hasRole(tpl.doc, "to") && <label className="text-xs text-slate-500">{t("ถึง", "To")}<input value={value.to} onChange={(e) => onChange({ to: e.target.value })} className={`${inputCls} mt-1`} /></label>}
              {hasRole(tpl.doc, "from") && <label className="text-xs text-slate-500">{t("จาก", "From")}<input value={value.from} onChange={(e) => onChange({ from: e.target.value })} className={`${inputCls} mt-1`} /></label>}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-slate-500">{t("แม่แบบ", "Template")}</span>
            {([["", t("ทั้งหมด", "All")], ["fill", t(TEMPLATE_FILL_LABEL.fillable.th, TEMPLATE_FILL_LABEL.fillable.en)], ["fixed", t(TEMPLATE_FILL_LABEL.fixed.th, TEMPLATE_FILL_LABEL.fixed.en)]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                className={`h-6 rounded-full border px-2.5 text-[11px] ${kind === k ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
            ))}
            <span className="flex-1" />
            {openSettings && <button type="button" onClick={() => openSettings("templates")} className={gearBtn}><Icon value="i:settings" className="h-3.5 w-3.5" />{t("ตั้งค่าแม่แบบ", "Template settings")}</button>}
          </div>
          <div className="space-y-3">
            {!shownGroups.length && <p className="py-3 text-center text-[12px] text-slate-400">{t("ไม่มีแม่แบบแบบนี้", "No templates of this kind")}</p>}
            {shownGroups.map(({ group, items }) => (
              <div key={group}>
                <div className="mb-1 text-[11px] font-medium text-slate-500">{group === NO_GROUP ? t("ไม่มีกลุ่ม", "No group") : group}</div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                  {items.map((x) => (
                    <button key={x.id} type="button" onClick={() => onChange({ templateId: x.id })} aria-pressed={x.id === tpl.id}
                      className={`rounded-lg border p-1.5 text-left ${x.id === tpl.id ? "border-violet-400 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`}>
                      <CardPreview doc={faceDoc(fillTemplate(x.doc, { message: thumbMsg || t("ข้อความ", "Message") }), "out")} fit maxHeight={64} fold={foldLine(x.doc)} />
                      <div className="mt-1 truncate text-[11px] text-slate-600" title={x.name}>{x.name}</div>
                      {acceptsMessage(x.doc)
                        ? <span className="mt-0.5 inline-block rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">{t(TEMPLATE_FILL_LABEL.fillable.th, TEMPLATE_FILL_LABEL.fillable.en)}</span>
                        : <span className="mt-0.5 inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 text-[10px] text-amber-800"><Icon value="i:lock" className="h-2.5 w-2.5" />{t(TEMPLATE_FILL_LABEL.fixed.th, TEMPLATE_FILL_LABEL.fixed.en)}</span>}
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
          {fillable && <CardFitNote doc={doc} className="mt-2" onFit={() => onChange({ scale: 1 })} />}
          <div className="mt-2 text-center text-[11px] text-slate-500">{t(`ขนาดจริง ${doc.w / 10} × ${doc.h / 10} ซม. · หน้าตาตอนพิมพ์`, `Actual size ${doc.w / 10} × ${doc.h / 10} cm · as it will print`)}</div>
        </div>
      </div>
    </div>
    </>
  );
}
