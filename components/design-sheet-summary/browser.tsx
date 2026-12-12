"use client";

// ============================================================
// ▤ ป๊อปดูสรุปงานทั้งหมด (ของกลาง · เจ้าของขอ 2026-12-12) — เปิดจากเมนู ทำงาน ▸ สรุปงาน ▸ ดูทั้งหมด
// ค้นหา · กรอง ฉบับ/คนสร้าง/ช่วงวัน · เรียง · ต่อแถว: เปิด · 🖨 พิมพ์ · ทำสำเนา · ลบ (ถังขยะ + ย้อนกลับ)
// แท็บถังขยะ = กู้คืน · ติ๊กหลายอัน = พิมพ์รวมไฟล์เดียว / ลบพร้อมกัน
// คีย์ลัด (แป้นไทยใช้ได้ · shortcutKey): / ค้นหา · ↑↓ เลื่อน · Enter เปิด · P พิมพ์ · D ทำสำเนา · Del ลบ · Space ติ๊ก · N สรุปใหม่ · Esc ปิด
// API: /api/design-sheet-summaries (?trash=1) · POST /:id {restore|duplicate} · DELETE /:id (เก็บไว้ในถังขยะ)
// ============================================================

import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useAuth, usePermission } from "@/components/auth";
import { useT } from "@/components/i18n";
import { printReportHtmlInNewWindow } from "@/components/report";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { shortcutKey } from "@/lib/shortcut-key";
import { renderSummaryHtml, renderSummaryHtmlMulti, type SavedSummary, type SummaryListItem } from "@/lib/design-sheet-summary";
import { loadSummarySheetInfo } from "./load";
import { Kbd } from "./kbd";

const fmt = (iso: string) => new Date(iso).toLocaleDateString(tr("th-TH", "en-US"), { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });
const bkkDay = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
type DateFilter = "all" | "7" | "30" | "month";
type Sort = "recent" | "name";

/** พิมพ์สรุปที่บันทึกไว้ (1 อัน = เหมือนในป๊อป · หลายอัน = ไฟล์เดียว ขึ้นหน้าใหม่ต่ออัน) */
export async function printSavedSummaries(ids: string[], withPrice: boolean): Promise<void> {
  const docs: SavedSummary[] = [];
  for (const id of ids) {
    const j = await apiFetch(`/api/design-sheet-summaries/${id}`).then((r) => r.json());
    if (j.data) docs.push(j.data as SavedSummary);
  }
  if (docs.length === 0) throw new Error(tr("ไม่พบสรุปที่จะพิมพ์", "No summaries to print"));
  const sheets = await loadSummarySheetInfo(docs.flatMap((d) => d.items.map((i) => i.sheet_id)), { withPrice });
  const html = docs.length === 1
    ? renderSummaryHtml(docs[0], sheets)
    : renderSummaryHtmlMulti(docs.map((doc) => ({ doc, sheets })), tr(`สรุปงาน ${docs.length} ชุด`, `${docs.length} summaries`));
  printReportHtmlInNewWindow(html);
}

export function SummaryBrowser({ open, onClose, onOpen, onNew, reloadKey = 0, onChanged }: {
  open: boolean;
  onClose: () => void;
  /** เปิดสรุป (ป๊อปจัดสรุป) */
  onOpen: (id: string) => void;
  /** ＋ สรุปใหม่ (เข้าโหมดติ๊กใบงานบนบอร์ด) */
  onNew?: () => void;
  reloadKey?: number;
  /** หลังลบ/กู้/ทำสำเนา — ให้เมนูโหลดใหม่ */
  onChanged?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const canEdit = usePermission("products.edit");
  const { can } = useAuth();
  const canSeePrice = can("qt.view" as Parameters<typeof can>[0]);
  const [tab, setTab] = useState<"all" | "trash">("all");
  const [list, setList] = useState<SummaryListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [q, setQ] = useState("");
  const [aud, setAud] = useState<"" | "internal" | "customer">("");
  const [author, setAuthor] = useState("");
  const [dateF, setDateF] = useState<DateFilter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);   // id ที่กำลังทำ · "bulk" = หลายอัน
  const [menuFor, setMenuFor] = useState<string | null>(null);   // มือถือ: แถวที่กาง ⋯
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setList(null); setError(null); setPicked(new Set()); setCursor(0); setMenuFor(null);
    apiFetch(`/api/design-sheet-summaries${tab === "trash" ? "?trash=1" : ""}`).then((r) => r.json())
      .then((j) => { if (!alive) return; if (j.error) setError(j.error); else setList(j.data as SummaryListItem[]); })
      .catch(() => { if (alive) setError(tr("โหลดสรุปไม่สำเร็จ กรุณาลองใหม่", "Couldn't load summaries. Try again.")); });
    return () => { alive = false; };
  }, [open, tab, reload, reloadKey]);

  const authors = useMemo(() => [...new Set((list ?? []).map((s) => s.created_by_name).filter((x): x is string => !!x))].sort(), [list]);
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const today = bkkDay(new Date().toISOString());
    const since = dateF === "7" ? bkkDay(new Date(Date.now() - 6 * 86400_000).toISOString())
      : dateF === "30" ? bkkDay(new Date(Date.now() - 29 * 86400_000).toISOString())
      : dateF === "month" ? `${today.slice(0, 7)}-01` : "";
    const r = (list ?? []).filter((s) => (!term || s.title.toLowerCase().includes(term) || (s.created_by_name ?? "").toLowerCase().includes(term))
      && (!aud || s.audience === aud) && (!author || s.created_by_name === author) && (!since || bkkDay(s.updated_at) >= since));
    return sort === "name" ? [...r].sort((a, b) => a.title.localeCompare(b.title, "th")) : r;
  }, [list, q, aud, author, dateF, sort]);
  useEffect(() => { setCursor((c) => Math.min(c, Math.max(0, rows.length - 1))); }, [rows.length]);
  useEffect(() => { listRef.current?.querySelector(`[data-row="${cursor}"]`)?.scrollIntoView({ block: "nearest" }); }, [cursor]);

  const refresh = () => { setReload((k) => k + 1); onChanged?.(); };
  const openOne = (id: string) => { onOpen(id); onClose(); };
  const print = async (ids: string[]) => {
    if (!ids.length || busy) return;
    setBusy(ids.length > 1 ? "bulk" : ids[0]);
    try { await printSavedSummaries(ids, canSeePrice); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("พิมพ์ไม่สำเร็จ", "Couldn't print")); }
    finally { setBusy(null); }
  };
  const duplicate = async (s: SummaryListItem) => {
    if (!canEdit || busy) return;
    setBusy(s.id);
    try {
      const j = await apiFetch(`/api/design-sheet-summaries/${s.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "duplicate" }) }).then((r) => r.json());
      if (!j.data) throw new Error(j.error || t("ทำสำเนาไม่สำเร็จ", "Couldn't duplicate"));
      const id = (j.data as SavedSummary).id;
      toast.action(t(`ทำสำเนา "${s.title}" แล้ว`, `Duplicated "${s.title}"`), t("เปิด", "Open"), () => openOne(id));
      refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำสำเนาไม่สำเร็จ", "Couldn't duplicate")); }
    finally { setBusy(null); }
  };
  const restoreIds = async (ids: string[]) => {
    for (const id of ids) await apiFetch(`/api/design-sheet-summaries/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) }).catch(() => null);
    refresh();
  };
  const remove = async (ids: string[]) => {
    if (!canEdit || !ids.length || busy) return;
    setBusy(ids.length > 1 ? "bulk" : ids[0]);
    const done: string[] = [];
    try {
      for (const id of ids) {
        const r = await apiFetch(`/api/design-sheet-summaries/${id}`, { method: "DELETE" }).then((x) => x.json()).catch(() => ({ ok: false }));
        if (r.ok) done.push(id);
      }
      if (done.length) toast.undo(t(`ย้ายไปถังขยะ ${done.length} สรุป`, `Moved ${done.length} to trash`), () => restoreIds(done), { ms: 10000, label: t("ย้อนกลับ", "Undo") });
      if (done.length < ids.length) toast.error(t(`ลบไม่สำเร็จ ${ids.length - done.length} สรุป`, `${ids.length - done.length} couldn't be deleted`));
      setPicked(new Set()); refresh();
    } finally { setBusy(null); }
  };
  const restore = async (ids: string[]) => {
    if (!canEdit || !ids.length || busy) return;
    setBusy(ids.length > 1 ? "bulk" : ids[0]);
    try { await restoreIds(ids); toast.success(t(`กู้คืน ${ids.length} สรุปแล้ว`, `Restored ${ids.length}`)); setPicked(new Set()); }
    finally { setBusy(null); }
  };
  const togglePick = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // ⌨ คีย์ลัด — ไม่ทำงานตอนพิมพ์ในช่อง (ยกเว้น ↓ ออกจากช่องค้นหาไปที่รายการ)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (typing) {
        if (el === searchRef.current && e.key === "ArrowDown") { e.preventDefault(); el.blur(); setCursor(0); }
        return;
      }
      if (!el?.closest("[data-erp-modal]") && document.querySelector("[data-erp-modal] [data-summary-browser]") === null) return;
      const k = shortcutKey(e);
      const cur = rows[cursor];
      const act = (fn: () => void) => { e.preventDefault(); fn(); };
      if (k === "/") act(() => searchRef.current?.focus());
      else if (e.key === "ArrowDown") act(() => setCursor((c) => Math.min(rows.length - 1, c + 1)));
      else if (e.key === "ArrowUp") act(() => setCursor((c) => Math.max(0, c - 1)));
      else if (e.key === "Enter" && cur && tab === "all") act(() => openOne(cur.id));
      else if (k === " " && cur) act(() => togglePick(cur.id));
      else if (k === "p" && tab === "all" && (picked.size || cur)) act(() => void print(picked.size ? [...picked] : [cur!.id]));
      else if (k === "d" && cur && tab === "all") act(() => void duplicate(cur));
      else if (e.key === "Delete" && tab === "all" && (picked.size || cur)) act(() => void remove(picked.size ? [...picked] : [cur!.id]));
      else if (k === "n" && onNew && canEdit) act(() => { onClose(); onNew(); });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  const sel = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs";
  const trash = tab === "trash";

  return (
    <ERPModal open={open} onClose={onClose} size="lg" storageKey="ds-summary-browser" defaultExpanded={false}
      title={t(`▤ สรุปงานทั้งหมด${list ? ` (${list.length})` : ""}`, `▤ All summaries${list ? ` (${list.length})` : ""}`)}
      description={t("เปิด · พิมพ์ · ทำสำเนา · ลบ สรุปที่บันทึกไว้ · คีย์ลัดอยู่ท้ายปุ่ม", "Open, print, duplicate or delete saved summaries · shortcuts shown on buttons")}
      headerActions={onNew && canEdit ? (
        <button type="button" onClick={() => { onClose(); onNew(); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800">
          ＋ {t("สรุปใหม่", "New summary")} <Kbd k="N" />
        </button>
      ) : undefined}>
      <div data-summary-browser className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative min-w-[180px] flex-1">
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาชื่อสรุป / คนสร้าง...", "Search summary name / author...")}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <Kbd k="/" className="absolute right-2 top-2.5 text-slate-500" />
          </div>
          <select value={aud} onChange={(e) => setAud(e.target.value as typeof aud)} className={sel} aria-label={t("ฉบับ", "Version")}>
            <option value="">{t("ทุกฉบับ", "All versions")}</option><option value="internal">{t("ฉบับภายใน", "Internal")}</option><option value="customer">{t("ฉบับลูกค้า", "Customer")}</option>
          </select>
          <select value={author} onChange={(e) => setAuthor(e.target.value)} className={sel} aria-label={t("คนสร้าง", "Author")}>
            <option value="">{t("ทุกคน", "Everyone")}</option>{authors.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select value={dateF} onChange={(e) => setDateF(e.target.value as DateFilter)} className={sel} aria-label={t("ช่วงวัน", "Date range")}>
            <option value="all">{t("ทุกวัน", "Any date")}</option><option value="7">{t("7 วันล่าสุด", "Last 7 days")}</option><option value="30">{t("30 วันล่าสุด", "Last 30 days")}</option><option value="month">{t("เดือนนี้", "This month")}</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={sel} aria-label={t("เรียง", "Sort")}>
            <option value="recent">{t("ล่าสุดก่อน", "Most recent")}</option><option value="name">{t("ชื่อ ก-ฮ", "Name A-Z")}</option>
          </select>
        </div>

        <div className="flex items-center gap-4 border-b border-slate-200 text-sm">
          {(["all", "trash"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-0.5 pb-1.5 ${tab === k ? "border-slate-900 font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
              {k === "all" ? t("ทั้งหมด", "All") : t("🗑 ถังขยะ", "🗑 Trash")}
            </button>
          ))}
          {picked.size > 0 && (
            <div className="mb-1 ml-auto flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">{t(`ติ๊กไว้ ${picked.size}`, `${picked.size} ticked`)}</span>
              {trash ? (
                canEdit && <button type="button" disabled={!!busy} onClick={() => void restore([...picked])} className={btn}>↺ {t("กู้คืน", "Restore")}</button>
              ) : (<>
                <button type="button" disabled={!!busy} onClick={() => void print([...picked])} className={btn}>🖨 {busy === "bulk" ? t("กำลังเตรียม...", "Preparing...") : t("พิมพ์รวม", "Print together")} <Kbd k="P" /></button>
                {canEdit && <button type="button" disabled={!!busy} onClick={() => void remove([...picked])} className={`${btn} text-rose-600`}>{t("ลบ", "Delete")} <Kbd k="Del" /></button>}
              </>)}
              <button type="button" onClick={() => setPicked(new Set())} className={btn}>{t("ล้าง", "Clear")}</button>
            </div>
          )}
        </div>

        <div ref={listRef} className="max-h-[60vh] min-h-[200px] overflow-auto">
          {error ? (
            <div className="py-8 text-center text-sm text-rose-600">⚠ {error} <button type="button" onClick={() => setReload((k) => k + 1)} className="ml-2 underline">{t("ลองใหม่", "Retry")}</button></div>
          ) : list === null ? (
            <div className="space-y-1.5 py-1">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}</div>
          ) : rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              {list.length === 0 ? (trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีสรุปที่บันทึกไว้ — กด ＋ สรุปใหม่ เพื่อเริ่ม", "No saved summaries yet — press ＋ New summary to start")) : t("ไม่พบสรุปที่ตรงกับคำค้น/ตัวกรอง", "No summaries match your search/filters")}
            </div>
          ) : rows.map((s, i) => {
            const on = i === cursor;
            const rowBusy = busy === s.id;
            return (
              <div key={s.id} data-row={i} onMouseEnter={() => setCursor(i)}
                className={`border-b border-slate-100 ${on ? "bg-blue-50/60" : ""}`}>
                <div className="flex items-center gap-2 px-2 py-2">
                  <input type="checkbox" checked={picked.has(s.id)} onChange={() => togglePick(s.id)} className="h-4 w-4 shrink-0" aria-label={t("ติ๊กเลือก", "Tick")} />
                  <span className="text-sm">{s.audience === "customer" ? "👤" : "🏠"}</span>
                  <button type="button" onClick={() => (trash ? undefined : openOne(s.id))} className={`min-w-0 flex-1 text-left ${trash ? "cursor-default" : ""}`}>
                    <span className="block truncate text-sm text-slate-800">{s.title}</span>
                    <span className="block truncate text-[11px] text-slate-400">
                      {s.audience === "customer" ? t("ฉบับลูกค้า", "Customer") : t("ฉบับภายใน", "Internal")} · {t(`${s.item_count} ใบงาน`, `${s.item_count} sheets`)} · {fmt(s.updated_at)}{s.created_by_name ? ` · ${s.created_by_name}` : ""}
                    </span>
                  </button>
                  {trash ? (
                    canEdit && <button type="button" disabled={!!busy} onClick={() => void restore([s.id])} className={btn}>↺ {t("กู้คืน", "Restore")}</button>
                  ) : (<>
                    <button type="button" onClick={() => openOne(s.id)} className={`${btn} hidden sm:inline-flex`}>{t("เปิด", "Open")}{on && <Kbd k="Enter" />}</button>
                    <button type="button" disabled={!!busy} onClick={() => void print([s.id])} className={btn} title={t("พิมพ์ / PDF", "Print / PDF")}>🖨<span className="hidden sm:inline">{rowBusy ? t("กำลังเตรียม...", "Preparing...") : t("พิมพ์", "Print")}</span>{on && <Kbd k="P" />}</button>
                    {canEdit && <button type="button" disabled={!!busy} onClick={() => void duplicate(s)} className={`${btn} hidden sm:inline-flex`}>{t("ทำสำเนา", "Duplicate")}{on && <Kbd k="D" />}</button>}
                    {canEdit && <button type="button" disabled={!!busy} onClick={() => void remove([s.id])} className={`${btn} hidden text-rose-600 sm:inline-flex`}>{t("ลบ", "Delete")}{on && <Kbd k="Del" />}</button>}
                    <button type="button" onClick={() => setMenuFor((m) => (m === s.id ? null : s.id))} className={`${btn} sm:hidden`} aria-label={t("คำสั่งเพิ่มเติม", "More actions")}>⋯</button>
                  </>)}
                </div>
                {menuFor === s.id && !trash && (
                  <div className="flex flex-wrap gap-1.5 px-9 pb-2 sm:hidden">
                    <button type="button" onClick={() => openOne(s.id)} className={btn}>{t("เปิด", "Open")}</button>
                    {canEdit && <button type="button" disabled={!!busy} onClick={() => void duplicate(s)} className={btn}>{t("ทำสำเนา", "Duplicate")}</button>}
                    {canEdit && <button type="button" disabled={!!busy} onClick={() => void remove([s.id])} className={`${btn} text-rose-600`}>{t("ลบ", "Delete")}</button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="hidden text-[11px] text-slate-400 sm:block">{t("ลบแล้วไปอยู่ในถังขยะ กู้คืนได้ · Space = ติ๊ก · ติ๊กหลายอันแล้วกด P = พิมพ์รวมไฟล์เดียว", "Deleted summaries go to Trash and can be restored · Space = tick · tick several then P = print as one file")}</p>
      </div>
    </ERPModal>
  );
}
