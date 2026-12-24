"use client";
/**
 * SampleSheetMatchDialog — จับคู่อัลบั้มตัวอย่างกับใบงานออกแบบ ทีละหลายชุด (เจ้าของเลือกข้อ 5 · 2026-12-24)
 *   ผูกแล้วลูกค้าเห็นสถานะ/วันนัดส่งของใบงานในลิงก์ · ระบบเสนอคู่จากรูปเดียวกัน/รุ่นเดียวกัน · บันทึกทั้งหมดครั้งเดียว ย้อนกลับได้
 *   เห็นชื่อ/รหัสที่ลูกค้าตั้งเอง + ตอบข้อความของชุดที่ยังไม่มีใบงาน (ชุดที่ผูกแล้วคุยต่อในแท็บ Comment ลูกค้าของใบงาน)
 * ที่เก็บคู่ = ที่เดียวกับปุ่ม "เชื่อม SAMPLE Images" ในใบงาน
 * ของกลาง: ERPModal · Choice · SearchableSelect · SaveButton · AlbumCover · toast.undo — API /api/sample-gallery/sheets
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlbumCover } from "@/components/album-cover";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { SearchableSelect } from "@/components/searchable-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { CARD_MESSAGE_MAX, type SheetMatchBoard, type SheetMatchItem, type SheetMatchRow } from "@/lib/sample-cards";
import type { SkuMatchTarget } from "./sku-match-dialog";

type Filter = "all" | "suggested" | "none" | "linked" | "talk";
async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const r = await apiFetch("/api/sample-gallery/sheets", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
  return j.data as T;
}
/** การ์ดสินค้า (sku:…) มีไว้คุยอย่างเดียว · จับคู่ใบงานที่แถวอัลบั้ม */
const isAlbum = (r: SheetMatchRow) => r.ref.startsWith("album:");
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function SampleSheetMatchDialog({ target, brandName, canEdit, onClose }: {
  /** null = ปิด · albumIds ว่าง = ทุกอัลบั้มของแบรนด์ */
  target: SkuMatchTarget | null;
  brandName: string | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = useT(), toast = useToast(), { lang } = useLang();
  const [board, setBoard] = useState<SheetMatchBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string[]>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!target) return;
    setError(null);
    try { setBoard(await call("POST", { brand_id: target.brandId, album_ids: target.albumIds })); } catch (e) { setError((e as Error).message); }
  }, [target]);
  useEffect(() => { setBoard(null); setEdits({}); setReplies({}); setFilter("all"); void load(); }, [load]);

  const rows = useMemo(() => board?.rows ?? [], [board]);
  const sheets = useMemo(() => new Map((board?.sheets ?? []).map((s) => [s.id, s])), [board]);
  const options = useMemo(() => (board?.sheets ?? []).map((s) => ({ value: s.id, label: [s.code, s.name].filter(Boolean).join(" · "), sublabel: s.status_label })), [board]);
  const idsOf = (r: SheetMatchRow) => edits[r.album_id] ?? r.sheet_ids;
  const put = (r: SheetMatchRow, ids: string[]) => setEdits((e) => ({ ...e, [r.album_id]: ids }));
  const changed = rows.filter((r) => isAlbum(r) && edits[r.album_id] && !same(edits[r.album_id], r.sheet_ids));
  const suggested = rows.filter((r) => r.suggest && !idsOf(r).length);
  // กรองตามค่าที่บันทึกแล้ว แถวที่กำลังแก้จะได้ไม่หายไปจากหน้า
  const groups: Record<Filter, SheetMatchRow[]> = { all: rows, suggested: rows.filter((r) => r.suggest), none: rows.filter((r) => isAlbum(r) && !r.sheet_ids.length), linked: rows.filter((r) => r.sheet_ids.length), talk: rows.filter((r) => r.customer || r.messages.length) };
  const shown = groups[filter];
  const nameOf = (id: string) => { const s = sheets.get(id); return s ? [s.code, s.name].filter(Boolean).join(" · ") : id; };
  const dirty = changed.length > 0 || Object.values(replies).some((x) => x.trim());

  const store = async (items: SheetMatchItem[]): Promise<SheetMatchItem[]> => {
    const { before } = await call<{ before: SheetMatchItem[] }>("PATCH", { brand_id: target!.brandId, items });
    const now = new Map(items.map((i) => [i.album_id, i.sheet_ids]));
    setBoard((b) => b && { ...b, rows: b.rows.map((r) => ({ ...r, sheet_ids: now.get(r.album_id) ?? r.sheet_ids })) });
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => !now.has(id))));
    return before;
  };
  const save = async () => {
    if (!changed.length) return;
    try {
      const before = await store(changed.map((r) => ({ album_id: r.album_id, sheet_ids: edits[r.album_id] })));
      toast.undo(t(`บันทึกแล้ว ${before.length} ชุด`, `${before.length} sets saved`), async () => {
        try { await store(before); toast.success(t("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); }
      }, { label: t("ย้อนกลับ", "Undo"), ms: 10_000 });
    } catch (e) { toast.error((e as Error).message); }
  };
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  // โหลดใหม่เฉพาะข้อความ ไม่ล้างคู่ที่กำลังแก้
  const reply = (r: SheetMatchRow) => run(async () => { await call("PATCH", { brand_id: target!.brandId, ref: r.ref, reply: replies[r.ref] }); setReplies((x) => ({ ...x, [r.ref]: "" })); await load(); });
  const removeMessage = (id: string, deleted: boolean): Promise<void> => run(async () => {
    await call("PATCH", { brand_id: target!.brandId, message_id: id, deleted }); await load();
    if (deleted) toast.undo(t("ลบข้อความแล้ว", "Message deleted"), () => removeMessage(id, false), { label: t("ย้อนกลับ", "Undo") });
  });
  const when = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const btn = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50 max-sm:min-h-11";

  return (
    <ERPModal open={!!target} onClose={onClose} size="xl" storageKey="sample-sheet-match" hasUnsavedChanges={dirty}
      title={brandName ? t(`จับคู่กับใบงานออกแบบ · ${brandName}`, `Match to design sheets · ${brandName}`) : t("จับคู่กับใบงานออกแบบ", "Match to design sheets")}
      description={t("จับคู่แล้ว ลูกค้าเห็นสถานะและวันนัดส่งของใบงานในลิงก์ (ไม่เห็นชื่อใบงาน)", "Matched sets show the sheet's status and due date to the customer, never its name")}
      footer={canEdit && board ? <div className="flex items-center justify-end gap-3"><span className="text-[13px] text-slate-500">{t(`แก้ ${changed.length} ชุด`, `${changed.length} changed`)}</span><SaveButton onSave={save} disabled={!changed.length} label={t("บันทึกทั้งหมด", "Save all")} /></div> : undefined}>
      {error ? <ErrorState title={t("โหลดรายการไม่สำเร็จ", "Could not load the list")} hint={error} onRetry={() => void load()} /> : !board ? <LoadingState className="py-10" /> : (
        <div className="space-y-3">
          <p className="rounded-lg bg-amber-50 p-3 text-[13px] text-amber-800">{t("บันทึกแล้ว รูปในอัลบั้มจะเข้าใบงานด้วย และใบงานอาจเปลี่ยนเป็น \"รอส่งลูกค้า\" เอง ถ้าแบรนด์นี้เปิดสวิตช์ไว้", "After saving, album photos are added to the sheet, and the sheet may move to \"Ready to send\" by itself if this brand has that switch on.")}</p>
          {!board.ready && <p className="rounded-lg bg-slate-50 p-3 text-[13px] text-slate-600">{t("ชื่อที่ลูกค้าตั้งและข้อความจากลิงก์ยังไม่เปิดใช้ ระบบยังไม่ได้เพิ่มที่เก็บข้อมูล", "Customer names and link messages are not on yet. Storage has not been added.")}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Choice use="one" value={filter} onChange={setFilter} options={([["all", t("ทั้งหมด", "All")], ["suggested", t("มีคู่ที่เสนอ", "Suggested")], ["none", t("ยังไม่จับคู่", "Not matched")], ["linked", t("จับคู่แล้ว", "Matched")], ["talk", t("ลูกค้าตั้งชื่อ/คุย", "Customer input")]] as [Filter, string][]).map(([key, label]) => ({ key, label, count: groups[key].length }))} />
            {canEdit && suggested.length > 0 && <button type="button" className={`${btn} ml-auto`} onClick={() => setEdits((e) => ({ ...e, ...Object.fromEntries(suggested.map((r) => [r.album_id, [r.suggest!.sheet_id]])) }))}><Icon value="i:check" />{t(`ใช้คู่ที่เสนอทั้งหมด (${suggested.length})`, `Use all suggestions (${suggested.length})`)}</button>}
          </div>
          {!shown.length ? <EmptyState title={t("ไม่มีชุดในกลุ่มนี้", "No sets in this group")} /> : (
            <div className="grid gap-2 lg:grid-cols-2">
              {shown.map((r) => {
                const ids = isAlbum(r) ? idsOf(r) : [];
                return (
                  <div key={r.ref} className={`flex gap-3 rounded-xl border bg-white p-2 [contain-intrinsic-size:auto_118px] [content-visibility:auto] ${changed.includes(r) ? "border-violet-300" : "border-slate-200"}`}>
                    <div className="w-[112px] shrink-0 self-start overflow-hidden rounded-lg"><AlbumCover keys={r.keys} total={r.total} /></div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="truncate text-[13px] font-medium text-slate-800" title={r.label}>{r.label}</p>
                      {r.customer && <p className="text-[12px] text-slate-600">{t("ลูกค้าเรียก", "Customer calls it")}: {[r.customer.name, r.customer.code].filter(Boolean).join(" · ")}</p>}
                      {ids.map((id) => (
                        <div key={id} className="flex items-center gap-1 rounded-lg bg-violet-50 py-0.5 pl-2.5 text-[13px] text-violet-800">
                          <span className="min-w-0 flex-1 truncate" title={nameOf(id)}>{nameOf(id)} <span className="text-slate-500">{sheets.get(id)?.status_label}</span></span>
                          {canEdit && <button type="button" className="grid h-8 w-8 shrink-0 place-items-center hover:text-rose-600 max-sm:h-11 max-sm:w-11" aria-label={t(`เอา ${nameOf(id)} ออก`, `Remove ${nameOf(id)}`)} onClick={() => put(r, ids.filter((x) => x !== id))}><Icon value="i:x" /></button>}
                        </div>
                      ))}
                      {canEdit && !ids.length && r.suggest && <button type="button" className={`${btn} w-full min-w-0`} title={nameOf(r.suggest.sheet_id)} onClick={() => put(r, [r.suggest!.sheet_id])}><Icon value="i:check" /><span className="truncate">{r.suggest.why === "photo" ? t("รูปเดียวกัน", "Same photo") : t("รุ่นเดียวกัน", "Same model")}: {nameOf(r.suggest.sheet_id)}</span></button>}
                      {canEdit && isAlbum(r) && <SearchableSelect value="" options={options.filter((o) => !ids.includes(o.value))} onChange={(v) => v && put(r, [...ids, v])} placeholder={ids.length ? t("เพิ่มใบงานอีกใบ…", "Add another sheet…") : t("เลือกใบงาน…", "Choose a sheet…")} />}
                      {r.messages.length > 0 && (
                        <div className="space-y-1.5 rounded-lg bg-slate-50 p-2 text-[13px]">
                          {r.messages.map((m) => <div key={m.id} className="flex gap-2"><p className="min-w-0 flex-1 whitespace-pre-line break-words text-slate-700"><span className="font-medium text-slate-900">{m.who === "team" ? t("ทีมงาน", "Team") : m.author ?? t("ลูกค้า", "Customer")}</span> <span className="text-[12px] text-slate-500">{when(m.at)}</span>{"\n"}{m.body}</p>{canEdit && <button type="button" disabled={busy} className="shrink-0 self-start text-rose-600 hover:underline" onClick={() => void removeMessage(m.id, true)}>{t("ลบ", "Delete")}</button>}</div>)}
                          {canEdit && <div className="flex items-end gap-2"><textarea rows={1} maxLength={CARD_MESSAGE_MAX} value={replies[r.ref] ?? ""} onChange={(e) => setReplies((x) => ({ ...x, [r.ref]: e.target.value }))} aria-label={t("ตอบลูกค้า", "Reply to customer")} placeholder={t("ตอบลูกค้า…", "Reply…")} className="min-h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 focus:border-violet-400 focus:outline-none max-sm:min-h-11 max-sm:text-base" /><button type="button" className={btn} disabled={busy || !replies[r.ref]?.trim()} onClick={() => void reply(r)}>{t("ส่ง", "Send")}</button></div>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}
