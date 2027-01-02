"use client";

/**
 * ＋ เพิ่มแบบ/ไซส์ ให้สีที่มีอยู่ (สร้างหลาย SKU ลูกทีเดียว) — ใช้กับตาราง SKU ลูกที่จัดกลุ่มตามสี
 *   ส่ง bases มาได้หลายตัว = "ทุกสีที่ติ๊ก × ทุกแบบที่กรอก" ในครั้งเดียว
 * เจ้าของเลือก 2027-01-02 แบบ A: แยกชั้นที่ 1 (สี) กับชั้นที่ 2 (แบบ) · โชว์สิ่งที่ร้านจะเห็นก่อนสร้าง · ย้อนกลับได้ (ผู้เรียก toast.undo)
 * กติกาประกอบแถว = lib/variant-adder · ป๊อป = ERPModal · ความยาว = lib/platform-text-rules
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { useTextRules } from "@/components/platform-text-check";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { commonLabelEn } from "@/lib/content-i18n";
import { listingColorName } from "@/lib/listing-defaults";
import { checkShopText, tightestOver } from "@/lib/platform-text-rules";
import { baseColorTh, buildVariantDrafts, cleanOpts, duplicateOpts, variantBody, type VariantBase, type VariantOpt } from "@/lib/variant-adder";

type Preset = { id: string; label: string; option_name: string; items: VariantOpt[] };
const EMPTY: VariantOpt = { code: "", value: "", value_en: "" };
const PREVIEW_MAX = 12;
/** ชุดเก่าที่ยังไม่มีชื่ออังกฤษ → เติมคำมาตรฐานให้ (แก้ได้) */
const withEn = (items: VariantOpt[]): VariantOpt[] => items.map((i) => ({ ...i, value_en: i.value_en || commonLabelEn(i.value) }));
const inputCls = "h-9 w-full min-w-0 rounded-lg border border-slate-200 px-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-500";

export function O2MVariantAdder({ moduleKey, fkField, parentValue, titleField, groupField, bases, existingCodes, onDone, onClose }: {
  moduleKey: string; fkField: string; parentValue: string | number;
  titleField: string; groupField: string;
  bases: VariantBase[]; existingCodes: Set<string>;
  /** ids = รายการที่สร้างได้ (ผู้เรียกทำปุ่มย้อนกลับ) · failed = ข้อความของตัวที่ไม่สำเร็จ */
  onDone: (ids: string[], failed: string[]) => void; onClose: () => void;
}) {
  const t = useT();
  const { rules } = useTextRules();
  const multi = bases.length > 1;
  const idOf = (b: VariantBase) => String(b.id);
  const codeOf = (b: VariantBase) => String(b[titleField] ?? "");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(bases.map(idOf)));
  const [names, setNames] = useState<Record<string, string>>({});
  const [optName, setOptName] = useState("แบบพิมพ์");
  const [opts, setOpts] = useState<VariantOpt[]>([{ ...EMPTY }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const chosen = multi ? bases.filter((b) => picked.has(idOf(b))) : bases;
  const noName = chosen.filter((b) => !baseColorTh(b));
  const drafts = useMemo(() => buildVariantDrafts(multi ? bases.filter((b) => picked.has(String(b.id))) : bases, opts, existingCodes, titleField, names),
    [bases, multi, picked, opts, existingCodes, titleField, names]);
  const fresh = drafts.filter((d) => !d.exists);
  const dirty = cleanOpts(opts).length > 0 || Object.values(names).some((v) => v.trim());

  // ชุดสำเร็จ — erp_variant_presets (เพิ่ม/แก้/ลบเองได้)
  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [presetEdit, setPresetEdit] = useState<{ id?: string; label: string } | null>(null);
  const [presetDel, setPresetDel] = useState<Preset | null>(null);
  const [presetBusy, setPresetBusy] = useState(false);
  const loadPresets = useCallback(async () => {
    try { const j = await apiFetch("/api/variant-presets").then((r) => r.json()); setPresets((j.data ?? []) as Preset[]); }
    catch { setPresets([]); }
  }, []);
  useEffect(() => { void loadPresets(); }, [loadPresets]);
  const savePreset = async () => {
    if (!presetEdit) return;
    const items = cleanOpts(opts);
    if (!presetEdit.label.trim()) { setMsg(tr("ตั้งชื่อชุดก่อน", "Name the preset first")); return; }
    if (!items.length) { setMsg(tr("กรอกตัวย่อ + ชื่อ อย่างน้อย 1 บรรทัด ก่อนบันทึกเป็นชุด", "Enter a code + name on at least 1 line before saving as a preset")); return; }
    setPresetBusy(true); setMsg(null);
    try {
      const old = presets?.find((p) => p.id === presetEdit.id) as (Preset & { sort_order?: number }) | undefined;
      const j = await apiFetch("/api/variant-presets", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: presetEdit.id, label: presetEdit.label.trim(), option_name: optName.trim(), items, sort_order: old?.sort_order }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setPresetEdit(null); void loadPresets();
    } catch (e) { setMsg(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setPresetBusy(false); }
  };
  const deletePreset = async (p: Preset) => {
    setPresetBusy(true);
    try {
      const j = await apiFetch(`/api/variant-presets?id=${encodeURIComponent(p.id)}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      void loadPresets();
    } catch (e) { setMsg(e instanceof Error ? e.message : tr("ลบไม่สำเร็จ", "Delete failed")); }
    finally { setPresetBusy(false); setPresetDel(null); }
  };

  const setOpt = (i: number, k: keyof VariantOpt, v: string) => { setMsg(null); setOpts((p) => p.map((o, j) => (j === i ? { ...o, [k]: v } : o))); };

  const create = async () => {
    if (!cleanOpts(opts).length) { setMsg(tr("กรอกตัวย่อ + ชื่อแบบ อย่างน้อย 1 บรรทัด", "Enter a code + name on at least 1 line")); return; }
    if (!chosen.length) { setMsg(tr("ติ๊กเลือกสีอย่างน้อย 1 สี", "Tick at least 1 color")); return; }
    const miss = noName.find((b) => !(names[idOf(b)] ?? "").trim());
    if (miss) { setMsg(tr(`กรอกชื่อสีของ ${codeOf(miss)} ก่อน`, `Enter the color name of ${codeOf(miss)} first`)); return; }
    const dup = duplicateOpts(opts);
    if (dup.length) { setMsg(tr(`ตัวย่อหรือชื่อแบบซ้ำกัน: ${dup.join(", ")}`, `Duplicate code or name: ${dup.join(", ")}`)); return; }
    if (!fresh.length) { setMsg(tr("ทุกรหัสมีอยู่แล้ว ไม่มีรายการใหม่ให้สร้าง", "Every code already exists — nothing new to create")); return; }
    setSaving(true); setMsg(null);
    const json = { "Content-Type": "application/json" };
    const ids: string[] = []; const failed: string[] = [];
    try {
      // ตัวหลักที่ยังไม่มีชื่อสี → ใส่ชื่อที่กรอกให้ตัวหลักด้วย (ชื่อสีต้องตรงกันทั้งกลุ่ม)
      for (const b of noName) {
        const res = await apiFetch(`/api/master-v2/${moduleKey}/${encodeURIComponent(idOf(b))}`, { method: "PATCH", headers: json, body: JSON.stringify({ color_th: names[idOf(b)].trim() }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) { setMsg(tr(`บันทึกชื่อสีของ ${codeOf(b)} ไม่สำเร็จ: ${j.error ?? res.status}`, `Couldn't save the color name of ${codeOf(b)}: ${j.error ?? res.status}`)); return; }
      }
      for (const d of fresh) {
        try {
          const res = await apiFetch(`/api/master-v2/${moduleKey}`, { method: "POST", headers: json, body: JSON.stringify(variantBody(d, { fkField, parentValue, titleField, optName })) });
          const j = await res.json().catch(() => ({}));
          if (!res.ok || j.error || !j.data?.id) throw new Error(j.error || `HTTP ${res.status}`);
          ids.push(String(j.data.id));
        } catch (e) { failed.push(`${d.code}: ${e instanceof Error ? e.message : tr("ผิดพลาด", "Error")}`); }
      }
      if (!ids.length) { setMsg(failed.slice(0, 3).join(" · ")); return; }
      onDone(ids, failed);
    } finally { setSaving(false); }
  };

  /** จำนวนตัวอักษรของร้านที่เพดานต่ำสุด (เกิน = แดง + ชื่อร้าน) */
  const count = (text: string) => {
    const iss = checkShopText(text, rules, "option").filter((i) => i.limit > 0);
    if (!iss.length) return null;
    const over = tightestOver(iss); const i = over ?? [...iss].sort((a, b) => (a.limit - a.len) - (b.limit - b.len))[0];
    return <span title={iss.map((x) => `${x.label} ${x.len}/${x.limit}`).join(" · ")} className={`ml-1 whitespace-nowrap text-[11px] tabular-nums ${over ? "font-medium text-rose-600" : "text-emerald-700"}`}>{over ? `${i.label} ` : ""}{i.len}/{i.limit}</span>;
  };
  const label = (b: VariantBase) => baseColorTh(b) || String(b[groupField] ?? "").trim() || codeOf(b);
  const levelCls = "text-[13px] font-semibold text-slate-800";

  return (
    <>
      <ERPModal open onClose={onClose} size="lg" hasUnsavedChanges={dirty} loading={saving} storageKey="variant-adder"
        title={multi ? t(`เพิ่มแบบ/ไซส์ ให้หลายสี (${bases.length} สี)`, `Add options/sizes to several colors (${bases.length} colors)`) : t(`เพิ่มแบบ/ไซส์ ให้ ${codeOf(bases[0])}`, `Add options/sizes to ${codeOf(bases[0])}`)}
        description={t("รหัสใหม่ = รหัสของสี + ตัวย่อ · ราคาคัดลอกจากสีนั้น", "New code = the color's code + short code · price copied from that color")}
        footer={<div className="flex w-full flex-wrap items-center justify-end gap-2">
          {msg && <p role="alert" className="min-w-0 flex-1 basis-full text-[13px] text-rose-600 sm:basis-0">{msg}</p>}
          <button type="button" onClick={onClose} disabled={saving} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <SaveButton noIcon onSave={create} saving={saving} savingLabel={t("กำลังสร้าง…", "Creating…")} label={fresh.length ? t(`สร้าง ${fresh.length} รายการ`, `Create ${fresh.length} items`) : t("สร้าง", "Create")} />
        </div>}>
        <div className="space-y-5">
          <section>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <h4 className={levelCls}>{t("ชั้นที่ 1 · สี", "Level 1 · Color")}</h4>
              {multi && <>
                <button type="button" onClick={() => setPicked(new Set(bases.map(idOf)))} className="text-[12px] text-blue-600 hover:underline">{t("เลือกทั้งหมด", "Select all")}</button>
                <button type="button" onClick={() => setPicked(new Set())} className="text-[12px] text-slate-500 hover:underline">{t("ล้าง", "Clear")}</button>
                <span className="ml-auto text-[12px] text-slate-500">{picked.size}/{bases.length}</span>
              </>}
            </div>
            {multi ? (
              <div className="flex flex-wrap gap-1.5">
                {bases.map((b) => {
                  const on = picked.has(idOf(b));
                  return <button key={idOf(b)} type="button" aria-pressed={on} title={codeOf(b)}
                    onClick={() => setPicked((p) => { const n = new Set(p); if (n.has(idOf(b))) n.delete(idOf(b)); else n.add(idOf(b)); return n; })}
                    className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] ${on ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>
                    {on && <Icon name="check" size={12} />}{label(b)}</button>;
                })}
              </div>
            ) : baseColorTh(bases[0]) ? <p className="text-[13px] text-slate-700">{baseColorTh(bases[0])}{bases[0].color ? <span className="text-slate-500"> · {String(bases[0].color)}</span> : null}</p> : null}
            {noName.map((b) => (
              <label key={idOf(b)} className="mt-2 block">
                <span className="mb-1 block text-[12px] text-amber-700">{t(`${codeOf(b)} ยังไม่มีชื่อสี กรอกก่อน (บันทึกให้ตัวหลักด้วย)`, `${codeOf(b)} has no color name yet — enter it first (saved on the main SKU too)`)}</span>
                <input value={names[idOf(b)] ?? ""} maxLength={80} onChange={(e) => { setMsg(null); setNames((n) => ({ ...n, [idOf(b)]: e.target.value })); }} placeholder={t("เช่น ดำ", "e.g. Black")} className={inputCls} />
              </label>
            ))}
          </section>

          <section>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <h4 className={levelCls}>{t("ชั้นที่ 2 · ชื่อชุด", "Level 2 · Option name")}</h4>
              <input value={optName} maxLength={40} onChange={(e) => setOptName(e.target.value)} aria-label={t("ชื่อชุดตัวเลือก", "Option name")} placeholder={t("เช่น แบบพิมพ์ / ไซส์", "e.g. Print style / Size")} className={`${inputCls} sm:max-w-[220px]`} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(presets ?? []).map((p) => (
                <span key={p.id} className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200">
                  <button type="button" title={p.items.map((i) => `${i.code} = ${i.value}`).join(" · ")} className="h-8 px-2.5 text-[12px] text-slate-700 hover:bg-slate-50"
                    onClick={() => { setMsg(null); if (p.option_name) setOptName(p.option_name); setOpts(p.items.length ? withEn(p.items) : [{ ...EMPTY }]); }}>{p.label}</button>
                  <button type="button" title={t("แก้ชุดนี้ (ใช้รายการที่กรอกอยู่)", "Edit this preset (uses the lines entered now)")} aria-label={t(`แก้ชุด ${p.label}`, `Edit preset ${p.label}`)}
                    onClick={() => { setOptName(p.option_name || optName); setOpts(withEn(p.items)); setPresetEdit({ id: p.id, label: p.label }); }} className="inline-flex h-8 w-7 items-center justify-center border-l border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-blue-600"><Icon name="edit" size={12} /></button>
                  <button type="button" title={t("ลบชุดนี้", "Delete this preset")} aria-label={t(`ลบชุด ${p.label}`, `Delete preset ${p.label}`)} disabled={presetBusy}
                    onClick={() => setPresetDel(p)} className="inline-flex h-8 w-7 items-center justify-center border-l border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-rose-600 disabled:opacity-40"><Icon name="delete" size={12} /></button>
                </span>
              ))}
              {presets === null && <span className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</span>}
              <button type="button" onClick={() => setPresetEdit({ label: "" })} className="h-8 rounded-lg border border-dashed border-slate-300 px-2.5 text-[12px] text-slate-500 hover:bg-slate-50">{t("＋ บันทึกเป็นชุด", "＋ Save as preset")}</button>
            </div>
            {presetEdit && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/60 p-2.5">
                <p className="basis-full text-[12px] text-blue-800">{presetEdit.id ? t("แก้ชุดสำเร็จ จากรายการที่กรอกด้านล่าง", "Edit the preset from the lines below") : t("บันทึกรายการด้านล่างเป็นชุดใหม่", "Save the lines below as a new preset")}</p>
                <input value={presetEdit.label} autoFocus maxLength={60} onChange={(e) => setPresetEdit({ ...presetEdit, label: e.target.value })} aria-label={t("ชื่อปุ่ม", "Button name")} placeholder={t("ชื่อปุ่ม เช่น ไซส์ S–XXL", "Button name, e.g. Size S–XXL")} className={`${inputCls} bg-white sm:max-w-[240px]`} />
                <button type="button" onClick={() => void savePreset()} disabled={presetBusy} className="h-9 rounded-lg bg-blue-600 px-3 text-[13px] font-medium text-white hover:bg-blue-700 disabled:opacity-50">{presetBusy ? t("กำลังบันทึก…", "Saving…") : t("บันทึกชุด", "Save preset")}</button>
                <button type="button" onClick={() => setPresetEdit(null)} className="h-9 px-2 text-[13px] text-slate-500">{t("ยกเลิก", "Cancel")}</button>
              </div>
            )}
            <div className="mt-2 space-y-2 sm:space-y-1.5">
              <div className="hidden gap-2 text-[11px] text-slate-500 sm:grid sm:grid-cols-[80px_minmax(0,1fr)_minmax(0,1fr)_32px]"><span>{t("ตัวย่อ", "Code")}</span><span>{t("ชื่อไทย", "Thai name")}</span><span>{t("ชื่ออังกฤษ", "English name")}</span></div>
              {opts.map((o, i) => (
                <div key={i} className="grid grid-cols-[72px_minmax(0,1fr)_32px] gap-2 sm:grid-cols-[80px_minmax(0,1fr)_minmax(0,1fr)_32px]">
                  <input value={o.code} maxLength={12} onChange={(e) => setOpt(i, "code", e.target.value)} aria-label={t("ตัวย่อ", "Code")} placeholder="D/1" className={`${inputCls} font-mono`} />
                  <input value={o.value} maxLength={80} onChange={(e) => setOpt(i, "value", e.target.value)} aria-label={t("ชื่อไทย", "Thai name")} placeholder={t("เช่น พิมพ์จม / S", "e.g. Debossed / S")} className={inputCls}
                    onBlur={() => { if (!o.value_en?.trim()) { const en = commonLabelEn(o.value); if (en) setOpt(i, "value_en", en); } }} />
                  <input value={o.value_en ?? ""} maxLength={80} onChange={(e) => setOpt(i, "value_en", e.target.value)} aria-label={t("ชื่ออังกฤษ", "English name")} placeholder={commonLabelEn(o.value) || t("ชื่ออังกฤษ", "English name")} className={`${inputCls} col-start-2 row-start-2 sm:col-start-auto sm:row-start-auto`} />
                  <button type="button" aria-label={t("ลบบรรทัด", "Remove line")} title={t("ลบบรรทัด", "Remove line")} disabled={opts.length === 1} onClick={() => setOpts((p) => p.filter((_, j) => j !== i))}
                    className="col-start-3 row-start-1 inline-flex h-9 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-30 sm:col-start-auto sm:row-start-auto"><Icon name="close" size={13} /></button>
                </div>
              ))}
              <button type="button" onClick={() => setOpts((p) => [...p, { ...EMPTY }])} className="text-[13px] text-blue-600 hover:underline">{t("＋ เพิ่มบรรทัด", "＋ Add line")}</button>
            </div>
          </section>

          <section aria-label={t("ที่ร้านจะเห็น", "What shops will show")}>
            <h4 className={`${levelCls} mb-1`}>{t("ที่ร้านจะเห็น", "What shops will show")}</h4>
            {!drafts.length ? <p className="text-[13px] text-slate-500">{t("กรอกตัวย่อและชื่อแบบ แล้วตัวอย่างจะขึ้นที่นี่", "Enter a code and name to see the preview here")}</p> : (
              <div className="divide-y divide-slate-100 border-y border-slate-100">
                {drafts.slice(0, PREVIEW_MAX).map((d) => {
                  const colorName = d.color_th ? listingColorName({ color_platform_th: d.code.includes("-") ? `${d.color_th} (${d.code.match(/[^-]+$/)?.[0] ?? ""})` : d.color_th, attribute_values: { variant_option: d.opt } }) : "";
                  return (
                    <div key={d.code} className={`grid grid-cols-2 gap-x-3 gap-y-0.5 py-1.5 text-[13px] sm:grid-cols-[150px_minmax(0,1fr)_minmax(0,1.3fr)] ${d.exists ? "text-slate-400" : "text-slate-700"}`}>
                      <span className="col-span-2 font-mono text-[12px] sm:col-span-1">{d.code}{d.exists && <span className="ml-1.5 font-sans text-[11px]">{t("มีแล้ว ข้าม", "exists, skipped")}</span>}</span>
                      <span className="min-w-0 break-words">{t("สี", "Color")}: {colorName ? <>{colorName}{count(colorName)}</> : <span className="text-rose-600">{t("รอชื่อสี", "needs a color name")}</span>}</span>
                      <span className="min-w-0 break-words">{optName.trim() || t("ตัวเลือก", "Option")}: {d.opt.value}{count(d.opt.value)}</span>
                    </div>
                  );
                })}
                {drafts.length > PREVIEW_MAX && <p className="py-1.5 text-[12px] text-slate-500">{t(`และอีก ${drafts.length - PREVIEW_MAX} รายการ`, `and ${drafts.length - PREVIEW_MAX} more`)}</p>}
              </div>
            )}
          </section>
        </div>
      </ERPModal>
      {presetDel && <ConfirmDialog open variant="danger" loading={presetBusy} onClose={() => setPresetDel(null)} onConfirm={() => void deletePreset(presetDel)}
        title={t("ลบชุดสำเร็จ", "Delete preset")} message={t(`ลบชุด “${presetDel.label}”? SKU ที่สร้างไปแล้วไม่เปลี่ยน`, `Delete preset “${presetDel.label}”? SKUs already created do not change`)} />}
    </>
  );
}
