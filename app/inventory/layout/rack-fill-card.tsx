"use client";
/**
 * จัดผัง: ของเต็มชั้น (2026-12-17 เจ้าของเลือก) — ใส่ม้วนผ้า/ม้วนซิป/สายกระเป๋า/หนัง/โฟม/กระสอบ/พาเลท/ราวแขวน ในชั้นวาง
 *   ทั้งระดับ หรือทีละช่อง · สีทีละชิ้น · ผูกวัตถุดิบ = ม้วนย่อตามคงเหลือจริง (ใกล้หมด = ขอบส้ม)
 *   แถบความเต็มต่อระดับ · คัดลอกรูปแบบไประดับอื่น/ชั้นวางอื่น (เอาแค่ชนิด/สี/จำนวน ไม่เอาวัตถุดิบที่ผูก)
 *   ของประดับล้วน: ไม่แตะสต๊อก/รอบนับ · กล่องจริงยังเพิ่มที่การ์ด "กล่องในชั้นวาง" เหมือนเดิม
 *   ทุกการแก้ = 1 ขั้นในประวัติ (Ctrl+Z / ปุ่มย้อนกลับในแจ้งผล) · บันทึกพร้อมผัง (มีประวัติผู้แก้)
 */
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { readRecentColors, rememberColor } from "@/lib/recent-colors";
import type { WhBinItem, WhBox, WhRack } from "@/lib/warehouse-layout";
import { FILL_KINDS, FILL_BY_KIND, copyFillPattern, fillAt, fillLabel, levelFullness, rollScale, type WhFillKind, type WhFillSpec, type WhRackFill } from "@/lib/warehouse-fill";

// ตัวเลือกวัตถุดิบ (ของกลาง) — โหลดเมื่อกดผูกเท่านั้น ไม่ถ่วงหน้าคลัง
const ComponentPicker = dynamic(() => import("@/components/material-picker").then((m) => m.ComponentPicker), { ssr: false });

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const input = "h-8 w-full rounded-lg border border-slate-200 px-2 text-sm focus:border-blue-400 focus:outline-none";
const chip = (on: boolean) => `h-7 rounded-full border px-2.5 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

export type FillApi = { fillRacks: (next: Record<string, WhRackFill | null>, label: string) => void };

export function RackFillCard({ rack, racks, boxes, items, stock, api, selLevel, selBin }: {
  rack: WhRack; racks: WhRack[]; boxes: WhBox[]; items: WhBinItem[]; stock?: Record<string, number>;
  api: FillApi; selLevel?: number; selBin?: number;
}) {
  const t = useT();
  const [level, setLevel] = useState(() => Math.min(selLevel ?? 1, rack.levels));
  const [bin, setBin] = useState<number | 0>(() => (selBin && selLevel ? Math.min(selBin, rack.bins) : 0));   // 0 = ทั้งระดับ
  const [linking, setLinking] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyTo, setCopyTo] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>(() => readRecentColors());
  const L = Math.min(level, rack.levels), B = Math.min(bin, rack.bins);
  const key = B ? `${L}:${B}` : String(L);
  const fill = rack.fill ?? null;
  const own = fill?.[key] ?? null;                         // ตั้งไว้ตรงจุดนี้
  const shown = B ? fillAt(fill, L, B) : own;              // ที่เห็นจริง (ช่องที่ไม่ได้ตั้ง = ตามทั้งระดับ)
  const fullness = useMemo(() => levelFullness(rack, boxes, items), [rack, boxes, items]);
  const where = B ? t(`ระดับ ${L} ช่อง ${B}`, `Level ${L} bin ${B}`) : t(`ทั้งระดับ ${L}`, `Whole level ${L}`);

  const write = (next: WhRackFill | null, label: string) => api.fillRacks({ [rack.id]: next && Object.keys(next).length ? next : null }, label);
  const setSpec = (spec: WhFillSpec | null, label: string) => {
    const next: WhRackFill = { ...(fill ?? {}) };
    if (spec) next[key] = spec; else delete next[key];
    // ตั้งทั้งระดับ = ล้างค่ารายช่องของระดับนั้น (ไม่งั้นช่องเก่าบังของใหม่) · ล้างทั้งระดับ = ล้างทั้งหมดของระดับ
    if (!B) for (const k of Object.keys(next)) if (k.startsWith(`${L}:`)) delete next[k];
    write(next, label);
  };
  const patch = (p: Partial<WhFillSpec>, label: string) => { if (own) setSpec({ ...own, ...p }, label); };
  const pickKind = (k: WhFillKind | null) => {
    if (!k) { setSpec(null, t(`เอาของออก ${rack.code} ${where}`, `Cleared ${rack.code} ${where}`)); return; }
    setSpec({ ...(own?.kind === k ? own : {}), kind: k }, t(`ใส่${fillLabel(t, k)} ${rack.code} ${where}`, `${fillLabel(t, k)} in ${rack.code} ${where}`));
  };
  const addColor = (c: string) => {
    if (!own) return;
    rememberColor(c); setRecent(readRecentColors());
    patch({ colors: [...(own.colors ?? []), c.toLowerCase()].slice(0, 60) }, t("เพิ่มสีม้วน", "Added colour"));
  };
  const copyLevelToAll = () => {
    const spec = fill?.[String(L)]; if (!spec) return;
    const next: WhRackFill = {};
    for (let l = 1; l <= rack.levels; l++) next[String(l)] = l === L ? spec : copyFillPattern(spec);
    write(next, t(`คัดลอกระดับ ${L} ไปทุกระดับของ ${rack.code}`, `Copied level ${L} to every level of ${rack.code}`));
  };
  const copyToRacks = () => {
    if (!fill || !copyTo.length) return;
    const pat: WhRackFill = Object.fromEntries(Object.entries(fill).map(([k, v]) => [k, copyFillPattern(v)]));
    api.fillRacks(Object.fromEntries(copyTo.map((id) => [id, pat])), t(`คัดลอกของในชั้นจาก ${rack.code} ไป ${copyTo.length} ชั้นวาง`, `Copied fill from ${rack.code} to ${copyTo.length} racks`));
    setCopyOpen(false); setCopyTo([]);
  };
  const def = own ? FILL_BY_KIND[own.kind] : null;
  const sc = own?.sku_id ? rollScale(own, stock?.[own.sku_id]) : null;
  const others = racks.filter((r) => r.id !== rack.id);

  return (
    <div className={card}>
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-slate-800">{t("ของในชั้น (ให้ภาพดูเต็ม)", "Shelf fill (look)")}</div>
        {fill && <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => write(null, t(`ล้างของในชั้นทั้งหมด ${rack.code}`, `Cleared all fill of ${rack.code}`))}>{t("ล้างทั้งหมด", "Clear all")}</button>}
      </div>
      <p className="text-[11px] text-slate-500">{t("ของประดับ ไม่นับสต๊อก/รอบนับ · กล่องจริงเพิ่มที่การ์ด \"กล่องในชั้นวาง\"", "Decoration only — no stock or counts. Real boxes: use the \"Boxes in rack\" card.")}</p>

      {/* แถบความเต็มต่อระดับ (บนสุดอยู่บน) — กด = เลือกระดับ */}
      <div className="mt-2 space-y-0.5">
        {fullness.map((p, i) => i).reverse().map((i) => (
          <button key={i} type="button" onClick={() => { setLevel(i + 1); setBin(0); }} className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left ${L === i + 1 ? "bg-blue-50" : "hover:bg-slate-50"}`}>
            <span className="w-14 shrink-0 text-[11px] text-slate-600">{t(`ระดับ ${i + 1}`, `Level ${i + 1}`)}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${fullness[i] >= 80 ? "bg-emerald-500" : fullness[i] >= 40 ? "bg-amber-400" : "bg-slate-300"}`} style={{ width: `${fullness[i]}%` }} /></span>
            <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-slate-500">{fullness[i]}%</span>
          </button>
        ))}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <select className={input} value={L} onChange={(e) => setLevel(Number(e.target.value))} aria-label={t("ระดับ", "Level")}>
          {Array.from({ length: rack.levels }, (_, i) => i + 1).map((l) => <option key={l} value={l}>{t(`ระดับ ${l}`, `Level ${l}`)}</option>)}
        </select>
        <select className={input} value={B} onChange={(e) => setBin(Number(e.target.value))} aria-label={t("ช่อง", "Bin")}>
          <option value={0}>{t("ทั้งระดับ", "Whole level")}</option>
          {Array.from({ length: rack.bins }, (_, i) => i + 1).map((b) => <option key={b} value={b}>{t(`ช่อง ${b}`, `Bin ${b}`)}</option>)}
        </select>
      </div>
      {B > 0 && !own && shown && <p className="mt-1 text-[11px] text-slate-500">{t(`ตอนนี้ตามทั้งระดับ (${fillLabel(t, shown.kind)}) · เลือกชนิดเพื่อตั้งเฉพาะช่องนี้`, `Follows the whole level (${fillLabel(t, shown.kind)}) — pick a kind to set this bin only`)}</p>}

      <div className="mt-2 flex flex-wrap gap-1">
        <button type="button" className={chip(!own)} onClick={() => pickKind(null)}>{B && !own && shown ? t("ตามทั้งระดับ", "Follow level") : t("ว่าง", "Empty")}</button>
        {FILL_KINDS.map((k) => (
          <button key={k.kind} type="button" className={`${chip(own?.kind === k.kind)} inline-flex items-center gap-1`} onClick={() => pickKind(k.kind)}>
            <span className="h-2.5 w-2.5 rounded-full border border-black/10" style={{ background: k.color }} />{t(k.th, k.en)}
          </button>
        ))}
      </div>

      {own && def && (
        <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-2">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>{t("สีทีละชิ้น (วนซ้ำ)", "Colours per piece (repeat)")}</span>
              {!!own.colors?.length && <button type="button" className="text-blue-700 hover:underline" onClick={() => patch({ colors: undefined }, t("ใช้สีเริ่ม", "Default colour"))}>{t("ใช้สีเริ่ม", "Use default")}</button>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {(own.colors?.length ? own.colors : [def.color]).map((c, i) => (
                <button key={`${c}${i}`} type="button" title={t("กดเพื่อเอาออก", "Click to remove")} disabled={!own.colors?.length}
                  onClick={() => patch({ colors: own.colors!.filter((_, j) => j !== i) }, t("เอาสีออก", "Removed colour"))}
                  className="h-6 w-6 rounded-full border border-black/10 disabled:cursor-default" style={{ background: c }} />
              ))}
            </div>
            {!!recent.length && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-slate-400">{t("ใช้ล่าสุด", "Recent")}</span>
                {recent.map((c) => <button key={c} type="button" onClick={() => addColor(c)} className="h-5 w-5 rounded-full border border-black/10" style={{ background: c }} aria-label={c} />)}
              </div>
            )}
            <details className="mt-1 text-xs">
              <summary className="cursor-pointer select-none text-slate-500 hover:text-slate-800">{t("เพิ่มสี", "Add colour")}</summary>
              <div className="mt-1"><ColorFamilyPicker set="general" value={null} allowClear={false} onChange={(v) => { if (v) addColor(v.color); }} /></div>
            </details>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <span className="shrink-0">{t("จำนวนชิ้น", "Pieces")}</span>
            <input type="number" min={0} max={60} className={`${input} h-7 w-20`} key={`${key}:${own.n ?? ""}`} defaultValue={own.n ?? ""} placeholder={t("เต็มช่อง", "Fill")}
              onBlur={(e) => { const v = e.target.value.trim(); const n = v === "" ? null : Math.max(0, Math.min(60, Math.round(Number(v)))); if (n !== (own.n ?? null)) patch({ n }, t("แก้จำนวนชิ้น", "Changed pieces")); }} />
            <span className="text-[11px] text-slate-400">{t("ว่าง = เต็มช่องพอดี", "Blank = fill the slot")}</span>
          </label>
          {def.roll && own.kind !== "zip" && (
            <div className="text-xs">
              <div className="text-slate-600">{t("ผูกวัตถุดิบ (ม้วนย่อตามคงเหลือจริง)", "Link material (roll shrinks with stock)")}</div>
              {own.sku_id ? (
                <div className="mt-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-slate-700">{own.sku_code} · {own.sku_name}</span>
                    <button type="button" className="text-red-600" onClick={() => patch({ sku_id: null, sku_code: null, sku_name: null }, t("เลิกผูกวัตถุดิบ", "Unlinked material"))} aria-label={t("เลิกผูก", "Unlink")}><Icon name="x" /></button>
                  </div>
                  <div className={`text-[11px] ${sc?.low ? "font-medium text-orange-600" : "text-slate-500"}`}>
                    {stock?.[own.sku_id] == null ? t("คงเหลือ: บันทึกแล้วจะเห็นตอนโหลดผังครั้งถัดไป", "Stock shows after the next load") : t(`คงเหลือ ${stock[own.sku_id].toLocaleString()} · ม้วน ${Math.round((sc?.k ?? 1) * 100)}%${sc?.low ? " · ใกล้หมด" : ""}`, `Left ${stock[own.sku_id].toLocaleString()} · roll ${Math.round((sc?.k ?? 1) * 100)}%${sc?.low ? " · running low" : ""}`)}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-slate-500">{t("เต็มม้วน (หน่วยวัตถุดิบ)", "Full roll (material unit)")}
                      <input type="number" min={1} className={`${input} h-7`} key={`fm${own.full_m ?? ""}`} defaultValue={own.full_m ?? 50} onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && v !== (own.full_m ?? 50)) patch({ full_m: v }, t("แก้เต็มม้วน", "Changed full roll")); }} />
                    </label>
                    <label className="text-[11px] text-slate-500">{t("ใกล้หมดเมื่อต่ำกว่า %", "Low below %")}
                      <input type="number" min={0} max={100} className={`${input} h-7`} key={`lp${own.low_pct ?? ""}`} defaultValue={own.low_pct ?? 20} onBlur={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 100 && v !== (own.low_pct ?? 20)) patch({ low_pct: Math.round(v) }, t("แก้เกณฑ์ใกล้หมด", "Changed low level")); }} />
                    </label>
                  </div>
                </div>
              ) : linking ? (
                <div className="mt-1"><ComponentPicker sku="" name="" onPick={(c) => { setLinking(false); patch({ sku_id: c.id, sku_code: c.code, sku_name: c.name }, t(`ผูก ${c.code}`, `Linked ${c.code}`)); }} /></div>
              ) : (
                <button type="button" className={`${btn} mt-1 h-7 text-xs`} onClick={() => setLinking(true)}><Icon name="link" />{t("เลือกวัตถุดิบ", "Pick material")}</button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-1.5">
        {!B && fill?.[String(L)] && rack.levels > 1 && <button type="button" className={`${btn} flex-1 text-xs`} onClick={copyLevelToAll}><Icon name="copy" />{t(`ระดับ ${L} → ทุกระดับ`, `Level ${L} → all levels`)}</button>}
        {fill && others.length > 0 && <button type="button" className={`${btn} flex-1 text-xs`} onClick={() => setCopyOpen(!copyOpen)}><Icon name="copy" />{t("คัดลอกไปชั้นวางอื่น", "Copy to other racks")}</button>}
      </div>
      {copyOpen && (
        <div className="mt-1.5 rounded-lg border border-slate-200 p-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>{t("เอาแค่ชนิด/สี/จำนวน · ไม่เอาวัตถุดิบที่ผูก · ทับของเดิมของชั้นวางที่ติ๊ก", "Kinds/colours/pieces only — not linked materials. Replaces the ticked racks' fill.")}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            <button type="button" className={chip(copyTo.length === others.length)} onClick={() => setCopyTo(copyTo.length === others.length ? [] : others.map((r) => r.id))}>{t("ทั้งหมด", "All")}</button>
            {others.map((r) => {
              const on = copyTo.includes(r.id);
              return <button key={r.id} type="button" className={chip(on)} onClick={() => setCopyTo(on ? copyTo.filter((x) => x !== r.id) : [...copyTo, r.id])}>{on && <Icon name="check" />}{r.code}{r.fill ? " •" : ""}</button>;
            })}
          </div>
          <button type="button" className={`${btn} mt-1.5 w-full`} disabled={!copyTo.length} onClick={copyToRacks}>{t(`คัดลอกไป ${copyTo.length} ชั้นวาง`, `Copy to ${copyTo.length} racks`)}</button>
        </div>
      )}
    </div>
  );
}
