"use client";
// ============================================================
// แท็บ "สลักชื่อ" ของหน้าทำตัวอย่างให้ลูกค้า (/order-ops/customer-preview)
// - เลือกรุ่น (ของกลาง ParentSkuPicker) · สี (เทียบได้ถึง 4 สี = ข้อเสนอ 1) · ชื่อ (เช็กตัวที่เครื่องทำไม่ได้ = ข้อเสนอ 3)
//   ฟอนต์ · แบบ (1 แบบ หรือทั้ง 3) · ตำแหน่ง
// - รูปจริง = EngraveLookImage (ค่าตำแหน่ง/เอฟเฟกต์ชุดเดียวกับเว็บร้าน) · รุ่นที่ยังไม่ตั้ง = ป้าย + ปุ่มตั้งตำแหน่ง (EngraveSetupModal)
// - แผ่นตัวอย่าง: หัวแผ่นโลโก้แบรนด์ + วันที่ + "ภาพตัวอย่าง" (ข้อเสนอ 2) · บันทึก/คัดลอกเป็นรูปเดียว (engraveSheetToBlob)
// ============================================================
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { usePermission } from "@/components/auth";
import { ParentSkuPicker } from "@/components/pickers";
import { EngraveLookImage, EngraveLookImageActions, engraveSheetToBlob, useEngraveLooks, type EngraveSheetTile } from "@/components/engrave-look";
import { LoadingState } from "@/components/state-views";
import { engraveLookReady, engravePositionOff, engravePositionsFor, type EngraveModelRow } from "@/lib/engrave-look";
import { opsJson } from "../shared";
import { DEFAULT_ENGRAVE_FONT, engraveCharCount, ENGRAVE_POSITIONS, ENGRAVE_POSITION_EN, ENGRAVE_POSITION_ICON, ENGRAVE_TYPES, ENGRAVE_TYPE_EN, type EngravePosition, type EngraveType } from "@/lib/order-ops";
import { PREVIEW_MAX_COLORS, sheetTiles, toggleColor, type PreviewEngrave, type PreviewStyle } from "@/lib/customer-preview";
import { r2ImageUrl } from "@/lib/r2-image";
import { tr } from "@/lib/lang";
import { EngraveNameInput } from "../shared";

export type PreviewBrand = { id: string; name: string; name_en?: string | null; logo_url?: string | null; color?: string | null };

const typeLabel = (x: string) => tr(x, ENGRAVE_TYPE_EN[x as EngraveType] ?? x);
const posLabel = (x: string) => tr(x, ENGRAVE_POSITION_EN[x as EngravePosition] ?? x);
const chip = (on: boolean) => `inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${on ? "border-sky-400 bg-sky-50 font-medium text-sky-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`;

export function EngraveTab({ value, onChange, brand, onBrandGuess, specials, fonts, dateLabel, fileName, showHeader, onShowHeader, onExported, onSetup }: {
  value: PreviewEngrave;
  onChange: (patch: Partial<PreviewEngrave>) => void;
  brand: PreviewBrand | null;
  /** รุ่นมีแบรนด์ แต่ยังไม่ได้เลือกแบรนด์หัวแผ่น → เติมให้ */
  onBrandGuess: (brandId: string) => void;
  specials: string[];
  fonts: string[];
  dateLabel: string;
  fileName: string;
  showHeader: boolean;
  onShowHeader: (on: boolean) => void;
  onExported: () => void;
  /** เปิดป๊อปตั้งตำแหน่งสลักของรุ่นนี้ */
  onSetup: (code: string) => void;
}) {
  const t = useT();
  const canSetupPos = usePermission("products.edit");
  // ช่องเลือกรุ่น = เฉพาะรุ่นสลักชื่อ (เคยมีงานสลัก + รุ่นที่ตั้ง "สินค้าสลักชื่อ" · ชุดเดียวกับ ตั้งค่า › สลักชื่อรายรุ่น)
  // undefined = กำลังโหลด · null = โหลดไม่ได้ (เปิดให้เลือกทุกรุ่นแทน จะได้ไม่ติด)
  const [engraveIds, setEngraveIds] = useState<string[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    opsJson<{ models: EngraveModelRow[] }>("/api/order-ops?t=engrave_models")
      .then((r) => { if (alive) setEngraveIds(r.models.map((m) => m.parent_id)); })
      .catch(() => { if (alive) setEngraveIds(null); });
    return () => { alive = false; };
  }, []);
  const code = value.model?.code ?? "";
  const { looks, loading, failed } = useEngraveLooks(code ? [code] : []);
  const look = code ? looks[code] ?? null : null;
  const font = value.font || fonts[0] || DEFAULT_ENGRAVE_FONT;

  /** ตำแหน่งนี้ปิดอยู่ในค่าตั้งของรุ่น (ตั้งไว้แล้วแต่ไม่ได้เปิดตำแหน่งนี้) */
  const posOff = (x: EngravePosition) => !!look && engraveLookReady(look) && engravePositionOff(look.config, x);
  /** ตำแหน่งที่รุ่นนี้เปิดไว้ (ยังไม่ได้ตั้ง = ทุกตำแหน่ง) · ที่เลือกอยู่แต่ปิด = ต่อท้ายให้เห็น */
  const positions = engravePositionsFor(look && engraveLookReady(look) ? look.config : null, value.position);
  // รุ่นโหลดเสร็จ: ยังไม่ได้เลือกสี = สีแรก · สีที่จำไว้แต่ไม่มีในรุ่นแล้ว = ตัดออก · ตำแหน่งที่เลือกปิดอยู่ = ย้ายไปตำแหน่งที่เปิด · เดาแบรนด์หัวแผ่นจากรุ่น
  useEffect(() => {
    if (!look) return;
    const ids = value.colorIds.filter((id) => look.colors.some((c) => c.id === id));
    if (!ids.length && look.colors[0]) ids.push(look.colors[0].id);
    const patch: Partial<PreviewEngrave> = {};
    if (ids.join() !== value.colorIds.join()) patch.colorIds = ids;
    if (posOff(value.position)) { const on = ENGRAVE_POSITIONS.find((x) => !posOff(x)); if (on) patch.position = on; }
    if (Object.keys(patch).length) onChange(patch);
    if (look.parent.brandId) onBrandGuess(look.parent.brandId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ทำครั้งเดียวต่อรุ่นที่โหลดมา
  }, [look]);

  const tiles = useMemo(() => sheetTiles(value.style, value.colorIds), [value.style, value.colorIds]);
  const colorName = (id: string | null) => (look ? (look.colors.find((c) => c.id === id) ?? look.colors[0])?.label ?? "" : "");
  const cols = value.style === "all" ? 3 : Math.min(Math.max(value.colorIds.length, 1), value.colorIds.length === 3 ? 3 : 2);
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);
  const brandName = brand ? t(brand.name, brand.name_en || brand.name) : look?.shop?.name ?? "";
  const headTitle = [brandName, t("ตัวอย่างงานสลักชื่อ", "Engraving preview")].filter(Boolean).join(" · ");
  const note = t("ภาพตัวอย่าง สีและตำแหน่งจริงอาจต่างเล็กน้อย", "Sample image — actual colour and position may differ slightly");
  const ready = look ? engraveLookReady(look) : false;
  // จำนวนตัวอักษร (นับช่องว่าง) + จำนวนที่รุ่นนี้รับ (ค่าเว็บร้าน) · แถบรายละเอียด "สลักคำว่าอะไร" บนแผ่น + ในรูปที่บันทึก/คัดลอก
  const charCount = engraveCharCount(value.text);
  const charLimit = look?.config && ready ? look.config.maxChars : null;
  const detail = charCount > 0 ? {
    main: t(`ข้อความที่สลัก: "${value.text.trim()}"`, `Engraved text: "${value.text.trim()}"`),
    sub: [t(`${charCount} ตัวอักษร (นับช่องว่าง)`, `${charCount} characters (incl. spaces)`), t(`ฟอนต์ ${font}`, `Font ${font}`), `${t("ตำแหน่ง", "Position")} ${posLabel(value.position)}`].join(" · "),
  } : null;

  const getBlob = (type: "image/jpeg" | "image/png") => {
    const list: EngraveSheetTile[] = tiles.flatMap((x, i) => {
      const box = tileRefs.current[i];
      return box ? [{ box, label: `${typeLabel(x.type)} · ${colorName(x.colorId)}` }] : [];
    });
    return engraveSheetToBlob(list, { cols, type, detail, header: showHeader ? { title: headTitle, sub: dateLabel, logoKey: brand?.logo_url ?? null, color: brand?.color ?? null, note } : null });
  };

  const styleBtn = (s: PreviewStyle, label: string) => (
    <button key={s} type="button" onClick={() => onChange({ style: s })} className={chip(value.style === s)}>{label}</button>
  );

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      {/* ซ้าย: ตั้งค่า */}
      <div className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {t("รุ่นสินค้า", "Product model")}
              {engraveIds && <span className="ml-1 font-normal text-slate-400">{t(`· เฉพาะรุ่นสลักชื่อ ${engraveIds.length} รุ่น`, `· engraving models only (${engraveIds.length})`)}</span>}
            </span>
            {code && canSetupPos && (
              <button type="button" onClick={() => onSetup(code)} title={t("ตำแหน่ง · รูปสลักต่อสี · เอฟเฟกต์ — ค่าชุดเดียวกับเว็บร้าน", "Position · per-colour photos · effects — same settings as the web shop")}
                className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-600 hover:border-violet-300 hover:text-violet-700">
                <Icon name="settings" className="h-3.5 w-3.5" />{t("ตั้งค่าสลักชื่อ", "Engraving settings")}
              </button>
            )}
          </div>
          <ParentSkuPicker value={value.model ? { id: value.model.id, code: value.model.code, name: value.model.name, image_key: value.model.image_key ?? null } : null}
            onChange={(v) => onChange({ model: v ? { id: v.id, code: v.code, name: v.name, image_key: v.image_key ?? null } : null, colorIds: [] })}
            onlyIds={engraveIds ?? undefined} disabled={engraveIds === undefined}
            placeholder={engraveIds === undefined ? t("กำลังโหลดรุ่นสลักชื่อ…", "Loading engraving models…") : t("ค้นรหัสหรือชื่อรุ่น…", "Search model code or name…")} disableCreate />
        </div>
        {look && look.colors.length > 0 && (
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">{t("สี", "Colour")}</span>
              <span>{t(`เลือกเทียบได้ถึง ${PREVIEW_MAX_COLORS} สี`, `Compare up to ${PREVIEW_MAX_COLORS} colours`)}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {look.colors.map((c) => {
                const on = value.colorIds.includes(c.id);
                const img = r2ImageUrl(c.images[0] ?? null, 80);
                return (
                  <button key={c.id} type="button" onClick={() => onChange({ colorIds: toggleColor(value.colorIds, c.id) })} aria-pressed={on} title={c.code}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border pl-1 pr-2.5 text-xs ${on ? "border-sky-400 bg-sky-50 font-medium text-sky-700 ring-1 ring-sky-200" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {img ? <img src={img} alt="" className="h-7 w-7 rounded object-cover" /> : <span className="h-7 w-7 rounded bg-slate-100" />}
                    {c.label}
                    {on && <Icon name="check" className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <EngraveNameInput value={value.text} onChange={(v) => onChange({ text: v })} specials={specials} label={t("ชื่อที่จะสลัก", "Name to engrave")}
          fixHint={t("ลองชื่ออื่น หรือแจ้งลูกค้าก่อน", "try another name or tell the customer first")} maxLength={40} showCount countLimit={charLimit} />
        {fonts.length > 1 && (
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">{t("ฟอนต์", "Font")}</div>
            <div className="flex flex-wrap gap-1">{fonts.map((f) => <button key={f} type="button" onClick={() => onChange({ font: f })} className={chip(font === f)} style={{ fontFamily: f }}>{f}</button>)}</div>
          </div>
        )}
        <div>
          <div className="mb-1 text-xs font-medium text-slate-500">{t("แบบ", "Style")}</div>
          <div className="flex flex-wrap gap-1">
            {ENGRAVE_TYPES.map((x) => styleBtn(x, typeLabel(x)))}
            {styleBtn("all", t("ดูทั้ง 3 แบบ", "All 3 styles"))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-slate-500">{t("ตำแหน่ง", "Position")}</div>
          <div className="flex flex-wrap gap-1">
            {positions.map((x) => {
              const off = posOff(x);
              const icon = ENGRAVE_POSITION_ICON[x];
              return (
                <button key={x} type="button" onClick={() => onChange({ position: x })} className={`${chip(value.position === x)} ${off ? "opacity-60" : ""}`}
                  title={off ? t("ตำแหน่งนี้ปิดอยู่ในค่าตั้งของรุ่นนี้", "This position is turned off for this model") : undefined}>
                  {icon && <Icon name={icon} className="mr-1 h-3.5 w-3.5" />}{posLabel(x)}{off && <span className="text-[10px] text-slate-400">{t("(ปิด)", "(off)")}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={showHeader} onChange={(e) => onShowHeader(e.target.checked)} />
          {t("หัวแผ่น: โลโก้แบรนด์ + วันที่ + \"ภาพตัวอย่าง\"", "Sheet header: brand logo + date + \"sample image\"")}
        </label>
      </div>

      {/* ขวา: แผ่นตัวอย่าง */}
      <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 lg:sticky lg:top-3 lg:self-start">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-700">{t("ตัวอย่างที่จะส่งลูกค้า", "Preview to send")}</span>
          <span className="flex-1" />
          {look && <EngraveLookImageActions getBlob={getBlob} fileName={fileName} onDone={onExported} />}
        </div>
        {!code ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
            <Icon value="i:wand" className="h-8 w-8 text-slate-300" />
            {t("เลือกรุ่นสินค้าทางซ้าย แล้วพิมพ์ชื่อที่ลูกค้าอยากได้", "Pick a product model on the left, then type the customer's name")}
          </div>
        ) : loading ? <LoadingState label={t("กำลังโหลดรูปรุ่นนี้…", "Loading this model…")} />
          : !look ? (
            <div className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700">
              {failed(code) ? t("โหลดรูปไม่สำเร็จ ลองเลือกรุ่นใหม่อีกครั้ง", "Couldn't load the images — pick the model again") : t("ไม่พบรูปของรุ่นนี้", "No images found for this model")}
            </div>
          ) : (
            <>
              {!ready && (
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <Icon name="alert-triangle" className="h-4 w-4" />
                  <span className="min-w-0 flex-1">{t("รุ่นนี้ยังไม่ได้ตั้งตำแหน่งสลักบนรูป — ตั้งครั้งเดียว ใช้ได้ทั้งหน้านี้ งานพิเศษ และเว็บร้าน", "This model has no engraving position yet — set it once and it works here, in special jobs and on the web shop")}</span>
                  {canSetupPos && <button type="button" onClick={() => onSetup(code)} className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-white px-2 text-amber-800 hover:bg-amber-100"><Icon name="settings" className="h-3.5 w-3.5" />{t("ตั้งตำแหน่ง", "Set position")}</button>}
                </div>
              )}
              <div className="rounded-lg border border-dashed border-slate-300 p-3">
                {showHeader && (
                  <div className="mb-3 flex items-center gap-3 border-b-2 pb-2" style={{ borderColor: brand?.color || "#e2e8f0" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {brand?.logo_url && <img key={brand.logo_url} src={r2ImageUrl(brand.logo_url, 200) ?? ""} alt="" className="h-9 w-auto max-w-[120px] object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{headTitle}</span>
                    <span className="shrink-0 text-xs text-slate-500">{dateLabel}</span>
                  </div>
                )}
                {detail && (
                  <div className="mb-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="break-words text-sm font-semibold text-slate-900">{detail.main}</div>
                    <div className="text-[11px] text-slate-600">{detail.sub}</div>
                  </div>
                )}
                <div className={`grid gap-2 ${cols === 3 ? "grid-cols-2 sm:grid-cols-3" : cols === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
                  {tiles.map((x, i) => (
                    <div key={`${x.type}-${x.colorId ?? "first"}`} className="min-w-0">
                      <div ref={(el) => { tileRefs.current[i] = el; }}>
                        <EngraveLookImage look={look} text={value.text} type={x.type} position={value.position} colorId={x.colorId} font={font} className="w-full rounded-lg" />
                      </div>
                      <div className="mt-1 truncate text-center text-[11px] text-slate-600">{typeLabel(x.type)} · {colorName(x.colorId)}</div>
                    </div>
                  ))}
                </div>
                {showHeader && <div className="mt-2 text-center text-[11px] text-slate-400">{note}</div>}
              </div>
            </>
          )}
      </div>
    </div>
  );
}
