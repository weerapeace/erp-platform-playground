"use client";
/**
 * ตัวเช็กข้อความต่อร้าน (ของกลาง) — ป้ายนับตัวอักษร "แต่ละร้าน" + ระบายส่วนที่ล้น + สัญลักษณ์ที่ร้านไม่รับ + คำต้องห้าม
 * เจ้าของเลือก 2026-12-14 · กติกา = lib/platform-text-rules (เก็บ ui_config · ตั้งได้ในป๊อป TextRulesModal · ย้อนกลับได้)
 *   <PlatformTextCheck text kind="title" lang="th" part="badge" />  ข้างชื่อช่อง Name Platform (TH/EN) ของลิ้นชักสินค้า · part="marks" ใต้ช่อง (ระบายส่วนล้น)
 *   ปกติซ่อนเป็นไอคอน ✓ (ชี้ดูตัวเลข) · เกิน/สัญลักษณ์ไม่รับ/คำต้องห้าม = ป้ายแดง/เหลืองเด่น (เจ้าของเลือก 2026-12-14)
 *   useTextRules()  ใช้ในตาราง SKU ลูก (เช็กชื่อสีทีละแถว) — โหลดครั้งเดียวต่อหน้า
 * ห้ามใช้: เป็นตัวกันตอนส่งขึ้นร้าน (ตัวส่งแต่ละร้านตรวจเองอีกชั้น) — อันนี้เตือนอย่างเดียว ไม่บล็อกการบันทึก
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { findBannedWords, type BannedWord } from "@/lib/banned-words";
import {
  PLATFORM_TEXT_RULES_KEY, DEFAULT_TEXT_RULES, normalizeTextRules, checkShopText, splitAtLimit, tightestOver, suggestShortOption, type ShopTextRule, type TextIssue,
} from "@/lib/platform-text-rules";

// ── โหลดกติกา + คำต้องห้าม ครั้งเดียวต่อหน้า (หลายช่องใช้ร่วมกัน) ──
let rulesCache: ShopTextRule[] | null = null;
let rulesLoading: Promise<ShopTextRule[]> | null = null;
const subs = new Set<(r: ShopTextRule[]) => void>();
function loadRules(force = false): Promise<ShopTextRule[]> {
  if (rulesCache && !force) return Promise.resolve(rulesCache);
  if (rulesLoading && !force) return rulesLoading;
  rulesLoading = apiFetch(`/api/ui-config?key=${PLATFORM_TEXT_RULES_KEY}`).then((r) => r.json())
    .then((j) => normalizeTextRules(j?.value)).catch(() => normalizeTextRules(null))
    .then((r) => { rulesCache = r; rulesLoading = null; subs.forEach((f) => f(r)); return r; });
  return rulesLoading;
}
async function saveRules(next: ShopTextRule[]): Promise<boolean> {
  const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: PLATFORM_TEXT_RULES_KEY, value: { shops: next } }) });
  if (!r.ok) return false;
  rulesCache = next; subs.forEach((f) => f(next));
  return true;
}
let wordsCache: BannedWord[] | null = null;
let wordsLoading: Promise<BannedWord[]> | null = null;
function loadWords(): Promise<BannedWord[]> {
  if (wordsCache) return Promise.resolve(wordsCache);
  if (!wordsLoading) wordsLoading = apiFetch("/api/platform-catalog/banned-words").then((r) => (r.ok ? r.json() : { words: [] }))
    .then((j) => { wordsCache = (Array.isArray(j?.words) ? j.words : []) as BannedWord[]; return wordsCache; }).catch(() => (wordsCache = []));
  return wordsLoading;
}

export function useTextRules(): { rules: ShopTextRule[]; ready: boolean } {
  const [rules, setRules] = useState<ShopTextRule[]>(rulesCache ?? DEFAULT_TEXT_RULES);
  const [ready, setReady] = useState(!!rulesCache);
  useEffect(() => {
    const f = (r: ShopTextRule[]) => { setRules(r); setReady(true); };
    subs.add(f); void loadRules().then(f);
    return () => { subs.delete(f); };
  }, []);
  return { rules, ready };
}

/** ป้ายร้าน 1 อัน — เขียว = พอดี · แดง = ล้น · เหลือง = มีสัญลักษณ์ที่ร้านไม่รับ */
export function ShopCountChip({ label, len, limit, bad }: { label: string; len: number; limit: number; bad: string[] }) {
  const t = useT();
  const over = limit > 0 && len > limit;
  const cls = over ? "bg-rose-50 border-rose-200 text-rose-700" : bad.length ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-white border-slate-200 text-emerald-700";
  return (
    <span className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border text-[11px] ${cls}`}
      title={bad.length ? t(`${label} ไม่รับ: ${bad.join(" ")}`, `${label} doesn't accept: ${bad.join(" ")}`) : undefined}>
      <Icon name={over || bad.length ? "warning" : "check"} size={11} />
      {label} {len}{limit ? `/${limit}` : ""}
      {over && <span className="font-medium">· {t(`เกิน ${len - limit}`, `${len - limit} over`)}</span>}
      {!over && bad.length > 0 && <span className="font-medium">· {bad.join(" ")}</span>}
    </span>
  );
}

/** ข้อความที่ระบายส่วนล้น (แดง) + สัญลักษณ์ที่ไม่รับ (เหลือง) */
function MarkedText({ text, code, limit, bad }: { text: string; code: string; limit: number; bad: string[] }) {
  const [fit, rest] = splitAtLimit(code, text, limit);
  const mark = (s: string, k: string) => [...s].map((ch, i) => bad.includes(ch)
    ? <span key={`${k}${i}`} className="bg-amber-100 text-amber-800 rounded px-px">{ch}</span> : ch);
  return <>{mark(fit, "a")}{rest && <span className="bg-rose-100 text-rose-700 rounded">{mark(rest, "b")}</span>}</>;
}

/** สรุปทุกร้านเป็นข้อความเดียว (ไว้ใส่ tooltip ของไอคอน) */
function summaryOf(issues: TextIssue[], t: (th: string, en: string) => string): string {
  return issues.map((i) => {
    const over = i.limit > 0 && i.len > i.limit;
    const head = `${over || i.bad.length ? "✗" : "✓"} ${i.label} ${i.len}${i.limit ? `/${i.limit}` : ""}`;
    return `${head}${over ? t(` (เกิน ${i.len - i.limit})`, ` (${i.len - i.limit} over)`) : ""}${i.bad.length ? t(` · ไม่รับ ${i.bad.join(" ")}`, ` · doesn't accept ${i.bad.join(" ")}`) : ""}`;
  }).join("\n");
}

/**
 * ตัวเช็กข้อความต่อร้าน — ปกติ "ซ่อน" (เจ้าของเลือก 2026-12-14): พอดีทุกร้าน = ไอคอน ✓ เล็ก ชี้ดูตัวเลขทุกร้าน · กดเปิดตั้งค่า
 * มีปัญหา = ป้ายเด่นเฉพาะร้านที่เกิน (แดง) / สัญลักษณ์ที่ร้านไม่รับ (เหลือง) / คำต้องห้าม — ไม่ต้องชี้ก็เห็น
 *   part="badge" = ไอคอน/ป้าย (วางข้างชื่อช่อง) · part="marks" = ข้อความระบายส่วนล้น (ใต้ช่อง · โชว์เฉพาะตอนมีปัญหา) · ไม่ส่ง = ทั้งสองแบบซ้อนกัน
 */
export function PlatformTextCheck({ text, kind = "title", lang = "th", compact = false, part }: {
  text: string;
  kind?: "title" | "option";
  lang?: "th" | "en";
  /** true = ไม่โชว์ข้อความระบายสี */
  compact?: boolean;
  part?: "badge" | "marks";
}) {
  const t = useT();
  const { rules } = useTextRules();
  const [words, setWords] = useState<BannedWord[]>(wordsCache ?? []);
  const [setOpen, setSetOpen] = useState(false);
  useEffect(() => { void loadWords().then(setWords); }, []);
  const s = String(text ?? "").trim();
  const issues = useMemo(() => checkShopText(s, rules, kind, lang), [s, rules, kind, lang]);
  const hits = useMemo(() => (s ? findBannedWords(s, words, null, "name") : []), [s, words]);
  if (!s || !issues.length) return null;
  const tight = tightestOver(issues);
  const badAll = [...new Set(issues.flatMap((i) => i.bad))];
  const problem = !!tight || badAll.length > 0 || hits.length > 0;
  const marks = !compact && (!!tight || badAll.length > 0) ? (
    <div className="text-[12px] leading-relaxed text-slate-600 px-2 py-1 rounded border border-slate-100 bg-white break-words">
      <MarkedText text={s} code={tight?.code ?? issues[0].code} limit={tight?.limit ?? 0} bad={badAll} />
    </div>
  ) : null;
  if (part === "marks") return marks ? <div className="mt-1" onClick={(e) => e.stopPropagation()}>{marks}</div> : null;
  const tip = summaryOf(issues, t);
  const badge = (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle" onClick={(e) => e.stopPropagation()}>
      <button type="button" onClick={(e) => { e.preventDefault(); setSetOpen(true); }}
        title={`${problem ? t("ตัวอักษรต่อร้าน", "Characters per shop") : t("พอดีทุกร้าน", "Fits every shop")}\n${tip}\n${t("กดเพื่อตั้งเพดาน/สัญลักษณ์ต่อร้าน", "Click to set shop limits and symbols")}`}
        aria-label={problem ? t("ตัวอักษรต่อร้าน มีร้านที่ไม่ผ่าน", "Characters per shop: some shops fail") : t("ตัวอักษรพอดีทุกร้าน", "Characters fit every shop")}
        className={`ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full ${problem ? "text-rose-500 hover:bg-rose-50" : "text-emerald-600 hover:bg-emerald-50"}`}>
        <Icon name={problem ? "info-circle" : "check"} size={12} />
      </button>
      {issues.filter((i) => (i.limit > 0 && i.len > i.limit) || i.bad.length > 0).map((i) => <ShopCountChip key={i.code} label={i.label} len={i.len} limit={i.limit} bad={i.bad} />)}
      {hits.map((h) => (
        <span key={h.word} className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border text-[11px] ${h.kind === "ban" ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-amber-50 border-amber-200 text-amber-800"}`}
          title={h.suggestion ? t(`แนะนำ: ${h.suggestion}`, `Suggested: ${h.suggestion}`) : undefined}>
          <Icon name="warning" size={11} />{h.kind === "ban" ? t("คำต้องห้าม", "Banned word") : t("คำไม่อยากใช้", "Word to avoid")}: {h.word}
        </span>
      ))}
      {setOpen && <TextRulesModal onClose={() => setSetOpen(false)} />}
    </span>
  );
  if (part === "badge") return badge;
  return <div className="mt-1 space-y-1">{marks}{badge}</div>;
}

/** ป๊อปตั้งค่า เพดานชื่อสินค้า / ชื่อสี / สัญลักษณ์ต้องห้าม / ใช้ชื่อ EN — ต่อร้าน (แก้ได้ · ย้อนกลับได้ · ลบร้านที่เพิ่มเองได้) */
export function TextRulesModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const canEdit = usePermission("products.edit");
  const { rules } = useTextRules();
  const [rows, setRows] = useState<ShopTextRule[]>(() => rules.map((r) => ({ ...r })));
  const [saving, setSaving] = useState(false);
  useEffect(() => { setRows(rules.map((r) => ({ ...r }))); }, [rules]);
  const dirty = JSON.stringify(rows) !== JSON.stringify(rules);
  const set = (i: number, p: Partial<ShopTextRule>) => setRows((x) => x.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const save = async () => {
    const before = rules.map((r) => ({ ...r }));
    const next = normalizeTextRules({ shops: rows });
    setSaving(true);
    const ok = await saveRules(next).catch(() => false);
    setSaving(false);
    if (!ok) { toast.error(tr("บันทึกไม่สำเร็จ", "Couldn't save")); return; }
    toast.undo(tr("บันทึกกติกาข้อความต่อร้านแล้ว", "Shop text rules saved"), async () => { await saveRules(before); });
    onClose();
  };
  const cell = "h-8 px-2 text-[12.5px] border border-slate-200 rounded-md w-full";
  return (
    <ERPModal open onClose={onClose} size="lg" title={t("เพดานตัวอักษร + สัญลักษณ์ต่อร้าน", "Character limits and symbols per shop")}
      description={t("ใช้เตือนตอนพิมพ์ชื่อสินค้า/ชื่อสี · 0 = ไม่ตรวจ · ไม่บล็อกการบันทึก", "Used to warn while typing product and colour names · 0 = don't check · never blocks saving")}
      hasUnsavedChanges={dirty}
      footer={
        <div className="flex items-center gap-2 w-full flex-wrap">
          {canEdit && <button type="button" onClick={() => setRows((x) => [...x, { code: `shop_${x.length + 1}`, label: t("ร้านใหม่", "New shop"), title: 0, option: 0, symbols: "", noEmoji: false, en: false }])}
            className="h-9 px-3 text-[13px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Icon name="add" size={14} />{t("เพิ่มร้าน", "Add shop")}</button>}
          {canEdit && <button type="button" onClick={() => setRows(DEFAULT_TEXT_RULES.map((r) => ({ ...r })))}
            className="h-9 px-3 text-[13px] rounded-lg text-slate-500 hover:bg-slate-50">{t("คืนค่าเริ่มต้น", "Reset to defaults")}</button>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-9 px-3 text-[13px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
          {canEdit && <button type="button" disabled={!dirty || saving} onClick={() => void save()}
            className="h-9 px-4 text-[13px] rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>}
        </div>
      }>
      <div className="overflow-x-auto">
        <table className="w-full text-[12.5px] min-w-[560px]">
          <thead className="text-[11px] text-slate-500 bg-slate-50">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">{t("ร้าน", "Shop")}</th>
              <th className="px-2 py-1.5 text-left font-medium w-24">{t("ชื่อสินค้า", "Product name")}</th>
              <th className="px-2 py-1.5 text-left font-medium w-24">{t("ชื่อสี/ตัวเลือก", "Colour / option")}</th>
              <th className="px-2 py-1.5 text-left font-medium">{t("สัญลักษณ์ที่ไม่รับ", "Symbols not accepted")}</th>
              <th className="px-2 py-1.5 text-center font-medium">{t("ไม่รับ emoji", "No emoji")}</th>
              <th className="px-2 py-1.5 text-center font-medium">{t("ใช้ชื่อ EN", "Uses EN name")}</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => {
              const builtIn = DEFAULT_TEXT_RULES.some((d) => d.code === r.code);
              return (
                <tr key={i}>
                  <td className="px-2 py-1"><input value={r.label} disabled={!canEdit} onChange={(e) => set(i, { label: e.target.value })} className={cell} /></td>
                  <td className="px-2 py-1"><input type="number" min={0} value={r.title} disabled={!canEdit} onChange={(e) => set(i, { title: Math.max(0, Number(e.target.value) || 0) })} className={`${cell} tabular-nums`} /></td>
                  <td className="px-2 py-1"><input type="number" min={0} value={r.option} disabled={!canEdit} onChange={(e) => set(i, { option: Math.max(0, Number(e.target.value) || 0) })} className={`${cell} tabular-nums`} /></td>
                  <td className="px-2 py-1"><input value={r.symbols} disabled={!canEdit} placeholder="★♥<>" onChange={(e) => set(i, { symbols: e.target.value })} className={cell} /></td>
                  <td className="px-2 py-1 text-center"><input type="checkbox" checked={r.noEmoji} disabled={!canEdit} onChange={(e) => set(i, { noEmoji: e.target.checked })} /></td>
                  <td className="px-2 py-1 text-center"><input type="checkbox" checked={r.en} disabled={!canEdit} onChange={(e) => set(i, { en: e.target.checked })} /></td>
                  <td className="px-1 py-1 text-center">
                    {canEdit && !builtIn && (
                      <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} title={t("ลบร้านนี้", "Remove this shop")}
                        className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="delete" size={13} /></button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!canEdit && <p className="mt-2 text-[11.5px] text-slate-400">{t("ดูได้อย่างเดียว — แก้ได้เฉพาะผู้มีสิทธิ์แก้สินค้า", "View only — only people allowed to edit products can change this")}</p>}
    </ERPModal>
  );
}

/** ป๊อปย่อชื่อตัวเลือกให้พอดีทุกร้าน (เจ้าของเลือก 2026-12-14 ข้อ 3) — ระบบเสนอชื่อที่ย่อแล้ว (suggestShortOption) แก้เองได้ทุกช่อง
 *  ตัวนับต่อร้านสด · กดใช้ = onApply (ผู้เรียกบันทึก + ปุ่มย้อนกลับ) · ห้ามบันทึกเองเงียบ ๆ
 *  rows[].suffix = ส่วนที่ระบบต่อท้ายเอง (เช่น " (07)") นับรวมด้วย */
export function ShortenNamesModal({ rows, lang = "th", onApply, onClose }: {
  rows: { id: string; label: string; name: string; suffix: string }[];
  lang?: "th" | "en";
  onApply: (edits: { id: string; name: string }[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  const { rules } = useTextRules();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setVals(Object.fromEntries(rows.map((r) => [r.id, suggestShortOption(r.name, r.suffix, rules, lang).name])));
  }, [rows, rules, lang]);
  const changed = rows.filter((r) => (vals[r.id] ?? r.name).trim() && (vals[r.id] ?? r.name).trim() !== r.name.trim());
  const stillOver = rows.filter((r) => checkShopText((vals[r.id] ?? r.name).trim() + r.suffix, rules, "option", lang).some((i) => i.over > 0)).length;
  const apply = async () => {
    setBusy(true);
    try { if (await onApply(changed.map((r) => ({ id: r.id, name: (vals[r.id] ?? r.name).trim() })))) onClose(); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} size="md" hasUnsavedChanges={changed.length > 0}
      title={t("ย่อชื่อสีให้พอดีทุกร้าน", "Shorten colour names to fit every shop")}
      description={t("ระบบเสนอชื่อที่ย่อแล้ว แก้เองได้ทุกช่อง · ตัวเลขนับรวมรหัสท้ายชื่อ · แก้ชื่อสีในระบบด้วย · ย้อนกลับได้", "Suggested short names, edit any of them · counts include the code at the end · changes the colour name in the system · undoable")}
      footer={<div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className={`text-[12px] ${stillOver ? "text-rose-600" : "text-emerald-700"}`}>
          {stillOver ? t(`ยังเกินอีก ${stillOver} แถว — แก้ชื่อในช่องได้`, `${stillOver} row${stillOver > 1 ? "s" : ""} still too long — edit the names`) : t("พอดีทุกร้านแล้ว", "Fits every shop")}
        </span>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" onClick={onClose} className="h-9 px-3 text-[13px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={busy || !changed.length} onClick={() => void apply()} className="h-9 px-4 text-[13px] rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50">
            {busy ? t("กำลังบันทึก…", "Saving…") : t(`ใช้กับ ${changed.length} แถว`, `Apply to ${changed.length} row${changed.length === 1 ? "" : "s"}`)}</button>
        </div>
      </div>}>
      <div className="divide-y divide-slate-100">
        {rows.map((r) => {
          const v = vals[r.id] ?? r.name;
          const iss = checkShopText(v.trim() + r.suffix, rules, "option", lang).filter((i) => i.limit > 0);
          return (
            <div key={r.id} className="py-2 grid gap-1 sm:grid-cols-[64px_minmax(0,1fr)] sm:gap-3">
              <span className="text-[12px] text-slate-500 sm:pt-2">{r.label}</span>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400 line-through">{r.name}{r.suffix}</div>
                <div className="flex items-center gap-1">
                  <input value={v} maxLength={120} onChange={(e) => setVals((x) => ({ ...x, [r.id]: e.target.value }))}
                    aria-label={t(`ชื่อใหม่ ${r.label}`, `New name ${r.label}`)}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  <span className="shrink-0 text-[12px] text-slate-400">{r.suffix.trim()}</span>
                  {v !== r.name && <button type="button" onClick={() => setVals((x) => ({ ...x, [r.id]: r.name }))} title={t("คืนชื่อเดิม", "Restore original")} aria-label={t("คืนชื่อเดิม", "Restore original")}
                    className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"><Icon name="history" size={13} /></button>}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">{iss.map((i) => <ShopCountChip key={i.code} label={i.label} len={i.len} limit={i.limit} bad={i.bad} />)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </ERPModal>
  );
}
